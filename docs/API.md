# HTTP API contract (server.js ⇄ public/js)

Same-origin JSON API served by `server.js` (Node 24, **zero npm dependencies**: only `node:` built-ins).
Errors always look like `{ "error": "short-code", "message": "Human readable" }` with a proper status code.
The front-end must keep working if the server is missing (static hosting): every call is optional.

## Health
`GET /api/health` → `200 { "ok": true, "version": "1.0.0", "ai": { "gemini": bool, "openai": bool } }`

## Auth (cookie session)
Cookie `sid`: random 32-byte token (base64url), `HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000` (+ `Secure` when
behind https / `NODE_ENV=production`). Sessions stored server-side, expire after 30 days.

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `POST /api/auth/signup` | `{ email, password, displayName? }` | `201 { user }` + cookie | 400 `invalid-email` / `weak-password` (min 8 chars) / `invalid-name`; 409 `email-taken` |
| `POST /api/auth/login` | `{ email, password }` | `200 { user }` + cookie | 401 `invalid-credentials` |
| `POST /api/auth/logout` | – | `204` (cookie cleared) | – |
| `GET /api/auth/me` | – | `200 { user }` or `200 { user: null }` | – |

`user = { id, email, displayName, createdAt }` — never return hashes. Passwords: `crypto.scrypt` (N=16384, r=8,
p=1, 64-byte key, 16-byte random salt), compared with `timingSafeEqual`. Emails are lower-cased + trimmed.

## Saved results (auth required → 401 `auth-required`)
| Method & path | Body | Success |
|---|---|---|
| `POST /api/results` | `{ title?, profile, result }` (≤ 256 KB) | `201 { id, createdAt }` |
| `GET /api/results` | – | `200 { results: [ { id, title, createdAt, profile, result } ] }` newest first |
| `GET /api/results/:id` | – | `200 { result: {…} }` / 404 `not-found` (also when not owner) |
| `DELETE /api/results/:id` | – | `204` / 404 |

## AI (optional; keys only from environment, never sent to the client)
`GET /api/ai/status` → `{ "providers": { "gemini": bool, "openai": bool }, "active": "gemini" | "openai" | null }`
Provider preference: `AI_PROVIDER` env (`gemini`/`openai`) else Gemini if `GEMINI_API_KEY` set, else OpenAI if
`OPENAI_API_KEY` set. If none: AI endpoints return `503 { error: "no-provider" }` and the front-end falls back to its
on-device engine.

### `POST /api/ai/analyze-image`
Request (≤ 8 MB):
```json
{ "image": "data:image/jpeg;base64,....",
  "hairstyles": [ { "id": "wolf-cut", "name": "Wolf Cut" } ],
  "colors": [ { "id": "silver", "name": "Silver" } ] }
```
Response:
```json
{ "provider": "gemini",
  "isAnime": true,
  "subject": "anime character | real person | illustration | no person",
  "description": "One or two sentences describing the hairstyle in the picture.",
  "hairstyles": [ { "id": "wolf-cut", "confidence": 0.82 } ],
  "hairColors": [ { "id": "silver", "confidence": 0.7 } ],
  "length": "medium", "texture": "wavy", "presentation": "unisex" }
```
Only ids from the request lists may be returned (server filters anything else). Max 5 hairstyles, 3 colors.

### `POST /api/ai/stylist`
Request: `{ "profile": {…quiz answers…}, "picks": { "hairstyles": [names], "colors": [names], "fashion": [names], "characters": [names] } }`
Response: `{ "provider": "gemini", "text": "2–3 short friendly paragraphs, plain text, no markdown" }`

Both AI routes: rate limit 20 requests / 10 min / IP (429 `rate-limited`), 30 s upstream timeout (504 `ai-timeout`),
upstream failure → 502 `ai-failed`. Use structured JSON output (Gemini `responseMimeType: application/json` +
`responseSchema`; OpenAI `response_format: json_schema`).

## Static files
Everything else is served from `public/` with correct MIME types (html, css, js/mjs, json, svg, png, jpg, webp, avif,
gif, mp3, ogg, wav, woff2, ico, txt, webmanifest). `index.html` for `/` and for unknown non-`/api` GET paths without a
file extension (SPA fallback). Path traversal must be impossible. `Cache-Control: no-cache` for html/json,
`public, max-age=604800` for assets.

Security headers on every response: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
`X-Frame-Options: SAMEORIGIN`, and a CSP that allows: self; images from `self data: blob: https://s4.anilist.co
https://upload.wikimedia.org https://images-ng.pixai.art`; scripts from `self https://cdn.jsdelivr.net`
(+ `'wasm-unsafe-eval'`); connect to `self https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co
https://*.hf.co https://storage.googleapis.com`; fonts/styles from `self https://fonts.googleapis.com https://fonts.gstatic.com`
(+ `'unsafe-inline'` styles); workers `self blob:`; media `self`.

## Config (`.env`, parsed by server without dotenv)
```
PORT=3000
GEMINI_API_KEY=
GEMINI_MODEL=            # optional override
OPENAI_API_KEY=
OPENAI_MODEL=            # optional override
AI_PROVIDER=             # optional: gemini | openai
```
Storage: `storage/db.json` (users, sessions, results) written atomically (tmp file + rename), created on first run.
