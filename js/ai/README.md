# On-device AI (`public/js/ai/`)

Two browser-only modules that need no API key. Pictures are processed inside the page and never uploaded. Only model
files are downloaded, once, and the browser caches them.

| File | What it does |
| --- | --- |
| `vision-local.js` | "Which hairstyle is this?" Zero-shot hairstyle, colour, length, texture and presentation for a photo or an anime picture, using CLIP ViT-B/32 through Transformers.js. |
| `faceshape-local.js` | Face shape from a selfie, using MediaPipe Face Landmarker (478 landmarks) and simple stylist rules you can read in the code. |
| `client.js` | Chooses between the online AI and these modules. Loads them with `import()` only when they are needed (maintained by the UI owner). |

## vision-local.js

```js
import { analyzeImageLocal, isVisionSupported, preloadVisionModel } from './ai/vision-local.js';

if (!isVisionSupported()) { /* no WebAssembly SIMD: offer manual picking */ }
const r = await analyzeImageLocal(image, { hairstyles, colors, onProgress });
```

- `image`: a File or Blob, a data/blob/http(s) URL (remote images need CORS), an `HTMLImageElement`, a canvas, an `ImageBitmap` or `ImageData`.
- `hairstyles` and `colors`: the arrays from `public/data/hairstyles.json` and `colors.json`. Only `id`, `name`, `length`, `presentation` and `pixaiPrompt` are read.
- Result, the same shape as `POST /api/ai/analyze-image`:

  ```js
  {
    engine: 'on-device', provider: 'on-device',
    isAnime, subject,              // 'real person' | 'anime character' | 'illustration' | 'no person'
    description,                   // template sentence
    hairstyles: [{ id, confidence }],   // top 5, best first
    hairColors: [{ id, confidence }],   // top 3
    length,                        // 'buzz' | 'short' | 'medium' | 'long'
    texture,                       // 'straight' | 'wavy' | 'curly' | 'coily'
    presentation,                  // 'masc' | 'fem' | 'unisex'
    meta: { model, device: 'webgpu' | 'wasm', dtype, grayscale, subjectScores, timings },
  }
  ```

- `onProgress({ stage, progress, message, loaded?, total? })` reports `progress` from 0 to 1. The stages, in order, are `load-library`, `download-model` (bytes in `loaded` and `total`), `prepare-labels`, `analyze` and `done`. `prepare-labels` only appears for labels that are missing from the built-in table. `preloadVisionModel(onProgress)` warms everything up early, for example when the upload panel opens, and finishes with a `ready` stage.
- Errors are `Error` objects with a message you can show to users and `code: 'on-device-ai-failed'`. The technical error is in `cause`.
- Extras: `getImageEmbedding()` and `getTextEmbeddings()` return 512-d CLIP vectors, for features like "find similar". `configureVisionLocal({ device: 'auto' | 'webgpu' | 'wasm', ... })` overrides the defaults. `buildTextEmbeddingTable()` is a developer tool, described below.

How it works:

1. Each label is turned into short prompts. For hairstyles that is "a photo of a person with a *name* hairstyle", an anime phrasing, and a plain visual description.
2. The picture is embedded twice and the two results are averaged: once whole and letterboxed, and once as a square crop biased towards the head.
3. Cosine similarity times 100 goes through a softmax.
4. An "anime / photo / illustration / no person" classifier decides how much weight the anime and photo phrasings get.
5. The directly read hair length gently re-weights the styles.

### Downloads (first use only; repeat visits load from Cache Storage)

| Device path (picked automatically) | Image model | Size |
| --- | --- | --- |
| WebGPU, GPU with `shader-f16` (most desktop and laptop GPUs) | `vision_model_q4f16` | 53 MB |
| WebGPU, GPU without `shader-f16` | `vision_model_q4` | 64 MB |
| WebAssembly (no usable GPU) | `vision_model_quantized` (8-bit) | 89 MB |

Every path also downloads Transformers.js 3.8.1 (0.2 MB) and the ONNX Runtime WASM (3 MB, brotli) from jsDelivr.

The text half of CLIP is not downloaded for the built-in labels. All 467 built-in prompts (115 styles, 39 colours, lengths, textures, presentations and subject types) were embedded with the full-precision (fp32) text encoder and ship inside `vision-local.js` as `TEXT_TABLE`. That is about 330 KB of int8 data, with a cosine of 0.99999 to the originals.

Labels that are not in the table still work. This happens when a hairstyle or colour is renamed or added. The missing prompts are embedded once on the device and cached in IndexedDB (`cutscene-ai`). That costs a 73 MB text model and about 0.6 s per prompt on WASM; on WebGPU it is fast.

To refresh the table after editing names, open the site and run this in the console (it takes about 1 minute and downloads the 254 MB fp32 text model):

```js
const m = await import('/js/ai/vision-local.js');
m.configureVisionLocal({ textDtype: 'fp32' });
const [hairstyles, colors] = await Promise.all(['/data/hairstyles.json', '/data/colors.json'].map((u) => fetch(u).then((r) => r.json())));
copy(await m.buildTextEmbeddingTable({ hairstyles, colors })); // paste over `const TEXT_TABLE = {...}` at the end of vision-local.js
```

### Speed

Measured in headless Chromium on the dev machine (desktop GPU).

| | First use (fresh profile, fast connection) | Repeat visit (cached) | Each picture |
| --- | --- | --- | --- |
| WebAssembly (`q8`) | 5.7 s (89 MB download) | 0.9–1.1 s | 0.36–0.72 s (average 0.57 s) |
| WebGPU (`q4f16`) | 5.2 s (53 MB download) | 1.1–1.7 s | 0.15–0.37 s (average 0.31 s); the first picture takes about 1.6 s while shaders compile |

- Download time depends on the connection and on the Hugging Face CDN: one fresh WebGPU run took 111 s.
- Phones on WASM will be several times slower.
- WASM runs single-threaded in a worker, so the page never freezes; the longest main-thread block was 0.2 s.
- On WebGPU, model start-up blocks the main thread once, for 0.3–1 s. Show the progress UI before it starts.

### Accuracy (our test set) and caveats

We used 21 Wikimedia Commons pictures: 16 photos and 5 anime-style drawings, each with the acceptable style ids written down by hand.

| | Top-1 style | Style in top 5 | Colour in top 3 | Anime vs photo |
| --- | --- | --- | --- | --- |
| WebAssembly | 13/21 | 21/21 | 14/16 | 21/21 |
| WebGPU | 13/21 | 20/21 | 13/16 | 21/21 |

- The test set is small. Expect top-5 to be right most of the time and top-1 about half the time. Names that look alike are often confused, for example bob variants, buzz cut vs high-and-tight, and twin-tails vs low pigtails.
- CLIP is a general model. It knows common cuts and colours well, but rare names less so; the built-in visual descriptions help with those.
- Anime pictures lean towards the most iconic anime styles (twin-tails, hime cut). The module treats anime hair as straight unless it clearly is not.
- Black-and-white pictures carry no colour, so colour confidence is cut to a quarter.
- Pictures without a visible person or character get `subject: 'no person'` and low confidences.
- Confidences are calibrated scores (about 0.6–0.9 for a clear top match), not probabilities.
- Why not the 8-bit text model: its embeddings drift from fp32 (mean cosine 0.84) and it lost 2–4 top-5 hits. That is why the table is fp32 and the fallback text model is `q4f16` (cosine 0.97).

## faceshape-local.js

```js
import { detectFaceShape, isFaceShapeSupported, preloadFaceModel, FACE_SHAPES } from './ai/faceshape-local.js';

const r = await detectFaceShape(file, { onProgress });
// {
//   shape: 'oval',
//   scores: { oval, round, square, heart, diamond, oblong, triangle },   // 0–1, sum 1
//   measurements: { unit: 'px', faceLength, foreheadWidth, cheekboneWidth, jawWidth, jawAngle, chinAngle,
//                   ratios: { lengthToWidth, foreheadToCheekbone, jawToCheekbone, foreheadToJaw },
//                   headPose: { rollDeg, yawDeg } },
//   confidence,      // 0.05–0.85
//   note,            // one or two short sentences for the user
//   engine: 'on-device',
// }
```

- It accepts the same image types as above.
- If no face is found, it throws an `Error` with a friendly message ("We couldn't find a face in that photo. Try a well-lit, front-facing selfie…") and `code: 'face-shape-failed'`.
- Progress stages: `load-library`, `download-model`, `analyze`, `done`.
- Downloads: MediaPipe Tasks Vision 1.3.0 from jsDelivr (45 KB module, 67 KB loader and a 3.4 MB WASM, brotli) and `face_landmarker.task` (3.8 MB, float16) from storage.googleapis.com. Google allows only 1 hour of HTTP caching, so the model is copied into Cache Storage (`cutscene-ai-models`).
- Speed:
  - Downloading the files takes about 1.2 s on the first visit.
  - The first detection takes 0.4–4.7 s while the GPU delegate starts (it falls back to CPU automatically).
  - After that, each photo takes 35–100 ms with a GPU, or about 0.25 s with software rendering.
- Measurements use landmarks 21/251 and 54/284 for forehead width (the wider of the two pairs), 234/454 for cheekbones, 172/397 for the jaw angles (gonion) and 149/152/378 for the chin angle.
- Face length runs from the chin (152) to a hairline estimate. The mesh stops below the hairline at landmark 10, so the upper third is estimated with the rule of thirds as the mean of brow-to-nose and nose-to-chin.
- Distances are 3-D, so a slightly turned head barely changes them.
- The rules are soft 0–1 versions of the usual salon definitions and are documented next to `classify()`.
- Caveats:
  - The rules are heuristics with no ground-truth data behind them.
  - The thresholds are set relative to the range seen on 11 Commons portraits. On those, oval came out most often, followed by square, round and heart. Treat the result as a suggestion; the UI already lets people change it.
  - Hair over the forehead, glasses, beards, strong head tilt or turn, and wide-angle selfie distortion all shift the ratios. A turned head, tilted head or small face lowers `confidence` and adds a tip to `note`.
  - Drawn and anime faces are not detected.

## Browser support

- Required: WebAssembly with SIMD, ES modules, canvas and fetch. That means Chrome or Edge 91+, Firefox 89+, or Safari 16.4+. `isVisionSupported()` and `isFaceShapeSupported()` check for these.
- WebGPU is used automatically when there is a real GPU adapter: Chrome or Edge 113+, Safari 26+, Firefox with WebGPU. Software adapters such as SwiftShader are ignored because WASM is faster than them. If WebGPU fails, the module falls back to WASM.
- No COOP/COEP headers are needed. The page is not cross-origin isolated, so WASM runs single-threaded.
- Memory: expect a few hundred MB while the CLIP model is loaded. The fallback text model is freed after use.

## CSP and licences

- Both modules work under the server CSP in `server/security.js` with no changes:
  - `script-src https://cdn.jsdelivr.net 'wasm-unsafe-eval'`
  - `connect-src https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co https://storage.googleapis.com`
  - `worker-src blob:`, for the ONNX Runtime worker.
- The CDN and model URLs are pinned at the top of each file (`TRANSFORMERS_URL`, `MP_BASE`, `MODEL_URL`).
- Licences:
  - CLIP ViT-B/32: MIT (OpenAI). The ONNX export is by Xenova.
  - Transformers.js: Apache-2.0.
  - ONNX Runtime Web: MIT.
  - MediaPipe Tasks Vision and the Face Landmarker model: Apache-2.0.
- Not used: Apple MobileCLIP is smaller and faster, but its model licence only allows research use.
