# Data schema & shared vocabularies — "CUTSCENE" haircut / style recommender

All data lives in `public/data/*.json` (UTF-8, 2-space indent, a top-level JSON **array** unless noted).
The front-end recommendation engine reads these files directly, so **IDs must match the vocabularies below exactly**
(kebab-case, lowercase). Never invent new IDs for the vocabularies in section 1; if something is missing, pick the
nearest existing ID. Agents may ADD hairstyles beyond the canonical list (section 2) only if they are genuinely distinct.

---------------------------------------------------------------------------------------------------------------------
## 1. Controlled vocabularies

### faceShapes (7)
`oval, round, square, heart, diamond, oblong, triangle`
(triangle = pear: jaw wider than forehead; oblong = long/rectangular)

### vibes (16) — the "taste DNA" axes everything is scored on
| id | meaning |
|----|---------|
| cute | kawaii, playful, sweet, soft-cute |
| cool | calm, sleek, effortless, mysterious-cool |
| edgy | punk, grunge, rock, rebellious |
| elegant | classy, refined, polished, luxurious |
| sporty | athletic, clean, practical, energetic |
| street | streetwear, hip-hop, urban, hype |
| natural | minimal, low-key, earthy, effortless |
| romantic | soft, dreamy, flowy, delicate |
| bold | statement, dramatic, avant-garde, attention-grabbing |
| retro | vintage 1920s–Y2K, nostalgic, old Hollywood |
| gothic | dark, moody, Victorian, emo |
| cyber | futuristic, techwear, neon, sci-fi |
| preppy | academic, neat, smart, old-money |
| idol | K-pop / J-pop idol, trendy, polished pop |
| artsy | indie, creative, quirky, alternative |
| fantasy | ethereal, magical, otherworldly, cosplay-ready |

### lengths
`buzz, short, medium, long, extra-long` (the MINIMUM hair length the style needs)

### textures
`straight, wavy, curly, coily`

### presentation
`masc, fem, unisex` (how the style is usually read; the engine never forbids anything, it only nudges)

### skinDepths (6)
`very-fair, fair, medium, tan, brown, deep`

### undertones (4)
`cool, neutral, warm, olive`

### favoriteColors (16) — colors the user likes (for clothes/aesthetic, not hair)
`red, pink, orange, yellow, green, teal, blue, purple, black, white, gray, brown, beige, pastel, neon, metallic`

### music (18)
`pop, k-pop, j-pop, rock, metal, punk, hip-hop, r-and-b, edm, lo-fi, jazz, classical, indie, city-pop, vocaloid, anime-ost, folk, latin`

### animeGenres (14)
`shonen, shojo, slice-of-life, isekai, sci-fi, dark-fantasy, horror, sports, idol, comedy, psychological, magical-girl, romance, seinen`

### fashion (24) — ids used by fashion.json, characters and taste
`streetwear, techwear, y2k, harajuku, k-fashion, minimalist, old-money, preppy, smart-casual, gothic, punk, grunge,
e-style, vintage, bohemian, cottagecore, athleisure, dark-academia, city-boy, coquette, visual-kei, workwear,
avant-garde, soft-aesthetic`

### hairColors (39) — ids used by colors.json, hairstyles.bestColors and characters.hairColor
Natural: `jet-black, blue-black, soft-black, dark-brown, chestnut, mocha, ash-brown, caramel, honey-blonde,
golden-blonde, ash-blonde, platinum-blonde, strawberry-blonde, auburn, copper, ginger`
Fashion: `silver, snow-white, pastel-pink, hot-pink, rose-gold, peach, coral, cherry-red, fire-red, burgundy,
lavender, purple, mint, teal, emerald, electric-blue, navy, ice-blue, tangerine, pastel-yellow`
Multi-tone: `sunset-ombre, galaxy-ombre, split-dye`

---------------------------------------------------------------------------------------------------------------------
## 2. Canonical hairstyle IDs (130) — `id | name | length | presentation`

bald | Bald / Clean-Shaven Head | buzz | unisex
buzz-cut | Buzz Cut | buzz | unisex
butch-cut | Butch Cut | buzz | masc
crew-cut | Crew Cut | short | masc
flat-top | Flat Top | short | masc
french-crop | French Crop | short | masc
textured-crop | Textured Crop | short | unisex
caesar-cut | Caesar Cut | short | masc
ivy-league | Ivy League | short | masc
high-and-tight | High and Tight | buzz | masc
edgar-cut | Edgar Cut | short | masc
buzz-design | Shaved Hair Design | buzz | unisex
taper-fade | Taper Fade | short | masc
skin-fade | High Skin Fade | short | masc
drop-fade | Drop Fade | short | masc
burst-fade | Burst Fade | short | masc
blowout-taper | Blowout Taper | short | masc
undercut | Undercut | short | unisex
disconnected-undercut | Disconnected Undercut | medium | masc
side-part | Classic Side Part | short | masc
hard-part-comb-over | Hard Part Comb Over | short | masc
pompadour | Pompadour | short | unisex
quiff | Quiff | short | masc
slick-back | Slicked-Back Hair | short | unisex
long-slick-back | Long Slicked-Back Hair | long | masc
faux-hawk | Faux Hawk | short | unisex
mohawk | Mohawk | short | unisex
liberty-spikes | Liberty Spikes | medium | unisex
spiky-hair | Spiky Anime Hair | short | unisex
two-block | Two-Block Cut | short | masc
comma-hair | Comma Hair | short | masc
curtain-hair | Curtain Hair (Middle Part) | medium | unisex
middle-part-flow | Middle Part Flow | medium | masc
korean-perm | Korean Down Perm | short | unisex
messy-fringe | Messy Fringe | short | unisex
mushroom-cut | Mushroom Cut | short | unisex
bowl-cut | Bowl Cut | short | unisex
visual-kei | Visual Kei Layers | medium | unisex
emo-fringe | Emo Side Fringe | medium | unisex
scene-hair | Scene Hair | medium | unisex
hair-over-eye | Peekaboo Fringe (Hair Over One Eye) | medium | unisex
mullet | Modern Mullet | medium | unisex
wolf-cut | Wolf Cut | medium | unisex
shag | Shag Cut | medium | unisex
bro-flow | Bro Flow | medium | masc
surfer-hair | Surfer Hair | medium | masc
man-bun | Man Bun | long | masc
top-knot | Samurai Top Knot | long | masc
long-layers-masc | Long Rocker Layers | long | masc
tousled-medium | Tousled Textured Medium | medium | unisex
rocker-long | Long Rocker Hair | long | masc
curly-fringe | Curly Fringe | short | unisex
curly-top-fade | Curly Top Fade | short | masc
afro | Afro | medium | unisex
tapered-afro | Tapered Afro (TWA) | short | unisex
high-top-fade | High Top Fade | short | masc
frohawk | Frohawk | short | unisex
waves-360 | 360 Waves | buzz | masc
twists | Two-Strand Twists | short | unisex
locs | Locs | long | unisex
cornrows | Cornrows | short | unisex
box-braids | Box Braids | long | unisex
fulani-braids | Fulani Braids | long | fem
bantu-knots | Bantu Knots | short | fem
silk-press | Silk Press | long | fem
curly-shag | Curly Shag | medium | unisex
curly-bob | Curly Bob | short | fem
spiral-curls | Spiral Ringlet Curls | long | fem
pixie-cut | Pixie Cut | short | fem
long-pixie | Long Pixie | short | fem
bixie | Bixie Cut | short | fem
side-shave | Side Shave | medium | unisex
bob-cut | Classic Bob | short | fem
french-bob | French Bob | short | fem
blunt-bob | Blunt Bob | short | fem
cleopatra-bob | Cleopatra Bob | short | fem
a-line-bob | A-Line Bob | short | fem
asymmetric-bob | Asymmetric Bob | short | fem
choppy-bob | Choppy Textured Bob | short | unisex
lob | Lob (Long Bob) | medium | fem
y2k-flip | Flipped Ends (Y2K Flick) | medium | fem
jellyfish-cut | Jellyfish Cut | medium | unisex
hush-cut | Hush Cut | medium | fem
hime-cut | Hime Cut | long | fem
butterfly-cut | Butterfly Cut | long | fem
octopus-cut | Octopus Cut | medium | fem
shoulder-layers | Shoulder-Length Layers | medium | fem
long-layers | Long Layers | long | fem
v-cut | V-Cut Layers | long | fem
sleek-straight | Sleek Glass Hair | long | fem
waist-length | Waist-Length Straight | extra-long | fem
feathered-70s | 70s Feathered Hair | medium | unisex
beach-waves | Beach Waves | long | fem
hollywood-waves | Hollywood Waves | long | fem
curtain-bangs | Curtain Bangs | medium | fem
blunt-bangs | Blunt Bangs | medium | fem
baby-bangs | Baby Bangs | medium | fem
see-through-bangs | See-Through Bangs | medium | fem
side-swept-bangs | Side-Swept Bangs | medium | fem
bettie-bangs | Bettie Bangs | medium | fem
high-ponytail | High Ponytail | long | unisex
low-ponytail | Low Ponytail | long | unisex
samurai-ponytail | Samurai Ponytail | long | masc
side-ponytail | Side Ponytail | long | fem
twin-tails | Twin Tails | long | fem
low-pigtails | Low Pigtails | long | fem
bubble-ponytail | Bubble Ponytail | long | fem
braided-ponytail | Braided Ponytail | long | fem
space-buns | Space Buns (Odango) | long | fem
messy-bun | Messy Bun | long | fem
ballerina-bun | Ballerina Top Bun | long | fem
half-up | Half-Up Half-Down | long | fem
half-up-bun | Half-Up Bun | medium | unisex
chignon | Low Chignon | long | fem
french-twist | French Twist | long | fem
elegant-updo | Elegant Updo | long | fem
drill-curls | Drill Curls (Ojou-sama) | long | fem
ahoge | Ahoge (Antenna Strand) | short | unisex
odango-twintails | Odango Twin Tails | long | fem
wild-mane | Wild Mane | long | masc
french-braid | French Braid | long | fem
dutch-braids | Dutch Boxer Braids | long | unisex
fishtail-braid | Fishtail Braid | long | fem
crown-braid | Crown Braid | long | fem
side-braid | Side Braid | long | fem
twin-braids | Twin Braids | long | fem
back-braid | Single Back Braid | long | unisex
finger-waves | Finger Waves | short | fem
victory-rolls | Victory Rolls | medium | fem
beehive | Beehive | long | fem

---------------------------------------------------------------------------------------------------------------------
## 3. File formats

### public/data/hairstyles.json
```json
{
  "id": "wolf-cut",
  "name": "Wolf Cut",
  "aka": ["Shag Mullet"],
  "length": "medium",
  "presentation": "unisex",
  "textures": ["straight", "wavy", "curly"],
  "faceShapes": { "oval": 5, "round": 3, "square": 4, "heart": 4, "diamond": 5, "oblong": 3, "triangle": 4 },
  "vibes": { "edgy": 3, "street": 2, "artsy": 2, "cool": 1 },
  "maintenance": 3,
  "daring": 3,
  "thickness": ["medium", "thick"],
  "bestColors": ["ash-brown", "silver", "pastel-pink", "jet-black"],
  "fashion": ["streetwear", "grunge", "e-style"],
  "description": "1–2 sentences, plain friendly English, what it is and why people love it.",
  "whyItWorks": "1 sentence on which face shapes it flatters and why (proportions, volume, angles).",
  "barberTalk": "What to literally say to a barber/stylist (guard numbers, layering, texture, length in cm).",
  "styling": ["3–4 short daily styling steps"],
  "products": ["2–4 product types, no brand names"],
  "pixaiPrompt": "Danbooru-style tags for an anime illustration of ONE person showing this hairstyle clearly (see 4)."
}
```
- `faceShapes`: integer 1–5 for **all 7** shapes (5 = ideal, 3 = fine, 1 = generally avoid). Use real stylist logic.
- `vibes`: 2–5 entries from the 16 vibes, weights 1–3 (3 = defining).
- `maintenance`, `daring`: integers 1–5.
- `thickness`: subset of `fine, medium, thick`.
- `bestColors`: 3–6 hairColor ids that suit the cut. `fashion`: 2–4 fashion ids.

### public/data/anime.json  (anime / manga characters)
```json
{
  "id": "satoru-gojo",
  "name": "Satoru Gojo",
  "series": "Jujutsu Kaisen",
  "gender": "male",
  "hairstyles": ["spiky-hair", "messy-fringe"],
  "hairColor": "snow-white",
  "hairHex": "#F1F1F4",
  "hairNote": "Short spiky white hair, usually pushed up by his blindfold.",
  "vibes": ["cool", "bold"],
  "fashion": ["techwear", "minimalist"],
  "anilistId": 127691,
  "image": "https://s4.anilist.co/file/anilistcdn/character/large/....png",
  "url": "https://anilist.co/character/127691"
}
```
- `gender`: `male | female | nonbinary`. `hairstyles`: 1–5 hairstyle ids (the look they are known for first, then other versions of their hair). `vibes`: 1–3 vibe ids.
- `image` and `anilistId` MUST come from a real AniList API response (no guessing).

### public/data/icons.json  (real celebrities + non-anime fictional characters)
```json
{
  "id": "harry-styles",
  "name": "Harry Styles",
  "kind": "irl",
  "knownFor": "Singer-songwriter",
  "country": "UK",
  "gender": "male",
  "hairstyles": ["shag", "curly-fringe"],
  "hairColor": "chestnut",
  "hairHex": "#5A3423",
  "hairNote": "Tousled medium curls with a soft fringe.",
  "vibes": ["retro", "artsy"],
  "fashion": ["vintage", "avant-garde"],
  "image": "https://upload.wikimedia.org/...jpg",
  "imageCredit": { "author": "…", "license": "CC BY-SA 4.0", "source": "https://commons.wikimedia.org/wiki/File:…" },
  "url": "https://en.wikipedia.org/wiki/Harry_Styles"
}
```
- `kind`: `irl | fictional`. For `fictional` the `knownFor` names the work, e.g. `"Tomb Raider (game)"`.
- `image` may be `null` when no freely licensed image exists — never use a non-free or guessed URL.

### public/data/colors.json  (hair colors) — one object per hairColor id
```json
{
  "id": "pastel-pink",
  "name": "Pastel Pink",
  "hex": "#F6B9CB",
  "gradient": ["#F9D3DE", "#F6B9CB", "#E995AE"],
  "family": "pastel",
  "undertones": { "cool": 3, "neutral": 3, "warm": 2, "olive": 2 },
  "skinDepths": { "very-fair": 3, "fair": 3, "medium": 2, "tan": 2, "brown": 1, "deep": 1 },
  "vibes": { "cute": 3, "idol": 2, "romantic": 2 },
  "bleach": 3,
  "maintenance": 4,
  "daring": 3,
  "description": "1 sentence.",
  "tip": "1 sentence care/technique tip (e.g. purple shampoo, gloss every 4 weeks)."
}
```
- `family`: `natural | warm | cool | pastel | vivid | multi`. `bleach`: 0 none … 3 heavy lift. Scores 1–3.

### public/data/fashion.json — one object per fashion id
```json
{
  "id": "streetwear",
  "name": "Streetwear",
  "vibes": { "street": 3, "cool": 2, "bold": 1 },
  "description": "1–2 sentences.",
  "pieces": ["oversized hoodie", "cargo pants", "chunky sneakers", "crossbody bag", "cap"],
  "palette": ["#111111", "#F2F2F2", "#E8424F", "#8A8F98"],
  "accessories": ["…"],
  "music": ["hip-hop", "r-and-b"],
  "pixaiPrompt": "tags for a full-body anime outfit illustration"
}
```

### public/data/taste.json — an OBJECT mapping every taste option to vibe weights
```json
{
  "favoriteColors": { "red": { "vibes": { "bold": 2, "edgy": 1 }, "hairColors": ["cherry-red", "fire-red"] }, "...": {} },
  "music": { "metal": { "vibes": { "edgy": 3, "gothic": 2 } }, "...": {} },
  "animeGenres": { "shojo": { "vibes": { "romantic": 3, "cute": 2 } }, "...": {} },
  "fashion": { "streetwear": { "vibes": { "street": 3, "cool": 1 } }, "...": {} },
  "labels": { "music": { "r-and-b": "R&B" }, "animeGenres": { "shonen": "Shōnen action" } }
}
```
Every id from the vocabularies in section 1 must appear. `hairColors` is optional per entry.

---------------------------------------------------------------------------------------------------------------------
### wigs.json (optional): hand-picked wig listings

The Wigs page (#/wigs) shows these first on the matching character's card; every card also links to each shop's own search.
Only real listings that were looked at by hand go here (`checked` is the date), never invented ones.

```json
{ "id": "gojo-tesshair", "for": ["satoru-gojo"], "type": "cosplay", "title": "TESSHAIR Satoru Gojo fluffy white short wig",
  "shop": "Amazon", "url": "https://www.amazon.com/...", "price": "optional text", "image": "optional URL", "checked": "2026-12-10" }
```

- `for`: character ids (anime.json or icons.json). `type`: `cosplay` or `daily`.

### outfits.json (generated): what each character wears

`public/data/outfits.json` maps a character id (anime or fictional icon) to one line about their usual outfit, shown under
"Outfit" in the character details. The lines are written by hand in `tools/seeds/outfits/*.json` (same shape) and merged
by `node tools/build-outfits.mjs`, which also lists characters still without a line. Real people get none.

```json
{ "satoru-gojo": "Navy high-collared Jujutsu High jacket and trousers, a black blindfold or round black sunglasses." }
```

### assets/outfit/manifest.json (generated): full-body outfit art

`node tools/fetch-outfits.mjs` saves official full-body art from Fandom wikis to `public/assets/outfit/<id>.<ext>` and writes
`{ "<id>": { "file", "wiki", "page" } }`. Game characters use their page in `tools/seeds/fandom-seed.json`; anime characters
use their series wiki from `tools/seeds/outfit-wikis.json`. Pictures that cannot show an outfit (head-and-shoulder crops,
black-and-white manga panels) are left out. The details view shows a Hair / Outfit switch when a character has one.

### wig-listings.json (generated): shop search results

Written by `node tools/fetch-wigs.mjs` (resumes from `tools/cache/wigs/`). For each fictional character it keeps
up to 4 Amazon and 4 AliExpress search results whose title names the character (a surname several characters share
does not count on its own; one-word names also need the title). The Wigs page loads it only when opened and shows
these after the hand-picked ones, as a sliding row of photos.

```json
{ "satoru-gojo": [{ "t": "listing title", "shop": "Amazon", "url": "https://www.amazon.com/dp/...", "img": "https://..." }] }
```

## 4. PixAI prompt style (for `pixaiPrompt`)
Danbooru tags, comma separated, ONE subject, hair clearly visible, consistent house style:
`1boy` or `1girl`, `solo`, `upper body` (or `portrait`), `looking at viewer`, then the hairstyle tags
(e.g. `wolf cut, layered hair, messy hair, hair between eyes`), a natural or fashion hair color tag,
`simple background, light pink background`, `soft lighting`. No artist names, no copyrighted character names,
no NSFW. Keep it under ~40 tags.
