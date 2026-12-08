// OpenAI through the Responses API.
//
// Request/response shapes checked in December 2026 in the official docs (via Context7):
// - https://developers.openai.com/api/docs/guides/structured-outputs : POST {base}/responses,
//   text.format = { type: 'json_schema', name, strict: true, schema } (strict: every property required,
//   additionalProperties: false). Handle status 'incomplete' (max_output_tokens / content_filter) and
//   `refusal` content parts.
// - https://developers.openai.com/api/docs/guides/images-vision : images as
//   { type: 'input_image', image_url: 'data:image/png;base64,...', detail: 'auto' }.
// - https://developers.openai.com/api/docs/guides/reasoning : reasoning.effort 'low' is accepted by every
//   GPT-6.x model (gpt-6.2-astra / gpt-6.2-sol reject 'none'). Older non-reasoning models reject the
//   parameter entirely, so the request is retried once without it.
// The answer text is the `output_text` part of the `message` item in `output`.
import { HttpError } from '../http.js';
import { postJson, upstreamFailure, upstreamMessage } from './upstream.js';

export async function openaiGenerate(cfg, { system, text, image, schema, schemaName }, signal, log) {
  const url = `${cfg.baseUrl}/responses`;
  const content = [{ type: 'input_text', text }];
  if (image) content.push({ type: 'input_image', image_url: image.dataUrl, detail: 'auto' });
  const body = {
    model: cfg.model,
    instructions: system,
    input: [{ role: 'user', content }],
    text: { format: { type: 'json_schema', name: schemaName, strict: true, schema } },
    reasoning: { effort: 'low' },
    store: false, // do not keep users' pictures on OpenAI's side
  };
  const headers = { Authorization: `Bearer ${cfg.apiKey}` };

  let res = await postJson(url, headers, body, signal);
  if (res.status === 400 && /reasoning/i.test(`${upstreamMessage(res)} ${res.json?.error?.param ?? ''}`)) {
    log.warn(`[ai] openai (${cfg.model}) does not accept reasoning settings; retrying without them`);
    delete body.reasoning;
    res = await postJson(url, headers, body, signal);
  }
  if (!res.ok) throw upstreamFailure('openai', res, log);

  const data = res.json ?? {};
  if (data.status === 'incomplete' || data.status === 'failed' || data.error) {
    log.warn(`[ai] openai response ${data.status ?? 'error'}: ${data.incomplete_details?.reason ?? data.error?.message ?? 'no details'}`);
    throw new HttpError(502, 'ai-failed', 'The AI could not finish its answer. Please try again.');
  }
  let output = '';
  for (const item of Array.isArray(data.output) ? data.output : []) {
    if (item?.type !== 'message' || !Array.isArray(item.content)) continue;
    for (const part of item.content) {
      if (part?.type === 'refusal') {
        log.warn(`[ai] openai refused: ${String(part.refusal ?? '').slice(0, 200)}`);
        throw new HttpError(502, 'ai-failed', 'The AI declined this request. Please try something else.');
      }
      if (part?.type === 'output_text' && typeof part.text === 'string') output += part.text;
    }
  }
  if (!output.trim() && typeof data.output_text === 'string') output = data.output_text;
  if (!output.trim()) {
    log.warn('[ai] openai returned no output_text');
    throw new HttpError(502, 'ai-failed', 'The AI returned an empty answer. Please try again.');
  }
  return output;
}
