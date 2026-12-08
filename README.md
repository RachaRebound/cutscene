# CUTSCENE

A website that recommends a haircut, a way to style it, a hair color and an outfit, and shows anime, fictional and real people with similar hair. You pick your face shape, tell it your taste and point at hair you like. No account is needed. After the result you can create a free account to save reports.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer. There is nothing to install: the server has no dependencies.

- **Windows:** double-click `start.cmd`. It starts the server and opens the site.
- **Anywhere:** run `npm start` in this folder, then open http://localhost:3000.

Opening `public/index.html` directly as a file does not work, because browsers block the scripts and data the site loads. The page says so if you try.

The server listens on this computer only. To reach it from your phone on the same Wi-Fi, set `HOST=0.0.0.0` in `.env`.

## Settings and AI

Copy `.env.example` to `.env` to change settings. Every value is optional.

Out of the box, all the "AI" runs in the visitor's browser:

- **Recommendations:** a scoring engine in `public/js/engine/` matches 115 haircuts, 39 hair colors, 24 outfits and about 300 characters to the answers. It runs instantly and offline.
- **Upload a picture of hair you like:** an image model (CLIP) identifies the haircut and color on the device. The browser downloads it once, 53–89 MB depending on the device.
- **Face shape from a selfie:** a face-landmark model (MediaPipe, about 7 MB) measures the face on the device.

Pictures are never uploaded in this mode. Details are in `public/js/ai/README.md`.

With a `GEMINI_API_KEY` or `OPENAI_API_KEY` in `.env`, the server also uses that service. It identifies uploaded pictures (the picture is sent to the provider and not stored) and writes the stylist notes on the result page. The keys stay on the server.

## Accounts

Accounts are optional and only store saved reports. Users, sessions and reports live in `storage/db.json`. Passwords are hashed with scrypt, and the session is an HttpOnly cookie. Everything else stays in the visitor's browser (`localStorage`).

## Project layout

| Path | What it is |
| --- | --- |
| `server.js`, `server/` | Static files, accounts, saved reports, optional AI proxy. The API is documented in `docs/API.md`. |
| `public/` | The site: plain HTML, CSS and JavaScript modules, no build step |
| `public/js/ui/` | Pages and components: loader, home, scan, picker, result, browse, saved reports |
| `public/js/engine/` | Recommendation engine |
| `public/js/ai/` | On-device image and face models, plus the client that picks on-device or server AI |
| `public/data/` | Haircuts, anime characters, real and fictional people, colors, outfits, taste options. The format is in `docs/DATA_SCHEMA.md`. |
| `public/assets/` | Illustrations, icons, sounds |
| `tools/` | Scripts that rebuild and check the data |
| `test/` | Tests |

## Data

- `node tools/validate-data.mjs --all` checks every data file and the links between them.
- `node tools/fetch-anilist.mjs` rebuilds `anime.json` from AniList.
- `node tools/fetch-wiki.mjs` rebuilds `icons.json` from Wikipedia and Wikimedia Commons, with image credits.

## Tests

`npm test` runs the server tests. `node --test test/engine.test.mjs` runs the recommendation engine tests.

## Credits

- Haircut and outfit illustrations, the hero art and the mascot were generated with PixAI.
- Anime character names and images come from AniList. They belong to their creators and studios.
- Photos of real people come from Wikimedia Commons under free licenses. Each photo's author, license and source is listed on the site's Credits page.
- Fonts: Dela Gothic One and M PLUS 1 (SIL Open Font License), from Google Fonts.

The recommendations are suggestions. A good stylist will adjust any cut for your hair.
