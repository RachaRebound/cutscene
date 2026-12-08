// Google Gemini through the REST generateContent endpoint.
//
// Request/response shapes checked in December 2026 in the official docs (via Context7):
// - https://ai.google.dev/api/generate-content and https://ai.google.dev/gemini-api/docs/generate-content/structured-output
//   POST {base}/models/{model}:generateContent with the key in the `x-goog-api-key` header.
//   Structured output: generationConfig.responseFormat = { text: { mimeType: 'APPLICATION_JSON', schema } }
//   (the older responseMimeType + responseSchema pair is marked deprecated: "Use responseFormat instead").
//   Answer: candidates[0].content.parts[].text; a blocked prompt has promptFeedback.blockReason.
// - https://ai.google.dev/gemini-api/docs/generate-content/image-understanding: images as inline base64 parts,
//   placed before the text prompt for single-image prompts (20 MB request limit).
// - Sampling parameters (temperature/topP/topK) are deprecated for Gemini 3.6+ and newer models reject them,
//   so none are sent. Gemini 3.5 Flash-Lite already defaults to the "minimal" thinking level.
import { HttpError } from '../http.js';
import { postJson, upstreamFailure, upstreamMessage } from './upstream.js';

export async function geminiGenerate(cfg, { system, text, image, schema }, signal, log) {
  const url = `${cfg.baseUrl}/models/${encodeURIComponent(cfg.model)}:generateContent`;
  const parts = [];
  if (image) parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
  parts.push({ text });
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts }],
    generationConfig: { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema } } },
  };
  const headers = { 'x-goog-api-key': cfg.apiKey };

  let res = await postJson(url, headers, body, signal);
  if (res.status === 400 && /response_?format/i.test(upstreamMessage(res))) {
    // A model/endpoint that predates responseFormat: use the legacy JSON mode with a JSON Schema.
    log.warn(`[ai] gemini (${cfg.model}) does not accept responseFormat; retrying with responseMimeType + responseJsonSchema`);
    body.generationConfig = { responseMimeType: 'application/json', responseJsonSchema: schema };
    res = await postJson(url, headers, body, signal);
  }
  if (!res.ok) throw upstreamFailure('gemini', res, log);

  const blockReason = res.json?.promptFeedback?.blockReason;
  if (blockReason) {
    log.warn(`[ai] gemini blocked the request: ${blockReason}`);
    throw new HttpError(502, 'ai-failed', 'The AI could not process this request (safety filter). Try a different picture.');
  }
  const candidate = res.json?.candidates?.[0];
  const output = (candidate?.content?.parts ?? [])
    .filter((part) => typeof part?.text === 'string' && !part.thought)
    .map((part) => part.text)
    .join('');
  if (!output.trim()) {
    log.warn(`[ai] gemini returned no text (finishReason: ${candidate?.finishReason ?? 'none'})`);
    throw new HttpError(502, 'ai-failed', 'The AI returned an empty answer. Please try again.');
  }
  return output;
}
