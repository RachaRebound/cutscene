// Adds real and non-anime fictional characters to tools/seeds/icons-seed.json (skips ids already there).
// Row: [id, name, kind, knownFor, country, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wiki]
import fs from 'node:fs';
const SEED = 'tools/seeds/icons-seed.json';
const ROWS = [
  ['sek-loso', 'Sek Loso', 'irl', 'Rock singer & guitarist (Loso)', 'Thailand', 'male', ['rocker-long', 'shag'], 'jet-black', '#141215', 'Long, loose rock-star hair, often under a bandana or a cap: Thai rock royalty.', ['edgy', 'retro', 'cool'], ['grunge', 'vintage'], 'Sek Loso'],
  // games
  ['cj-san-andreas', 'Carl "CJ" Johnson', 'fictional', 'Grand Theft Auto: San Andreas (game)', 'USA', 'male', ['buzz-cut', 'bald'], 'jet-black', '#151315', 'A close buzz down to the skin (the barber-shop "bald" option, of course). Grove Street, home.', ['street', 'bold'], ['streetwear', 'athleisure'], 'Carl Johnson (Grand Theft Auto)'],
  ['kratos', 'Kratos', 'fictional', 'God of War (game)', 'Greece', 'male', ['bald'], 'jet-black', '#1A1817', 'A shaved bald head and a thick beard: the Ghost of Sparta.', ['bold', 'edgy'], ['workwear'], 'Kratos (God of War)'],
  ['agent-47', 'Agent 47', 'fictional', 'Hitman (game)', 'Unknown', 'male', ['bald'], 'jet-black', '#151415', 'Perfectly bald, with a barcode tattooed on the back of the head.', ['cool', 'elegant'], ['smart-casual', 'minimalist'], 'Agent 47'],
  ['sephiroth', 'Sephiroth', 'fictional', 'Final Fantasy VII (game)', 'Unknown', 'male', ['waist-length', 'long-layers-masc'], 'silver', '#D5D8DE', 'Extremely long, straight silver hair with two strands framing the face.', ['elegant', 'gothic', 'fantasy'], ['gothic', 'avant-garde'], 'Sephiroth (Final Fantasy)'],
  ['zack-fair', 'Zack Fair', 'fictional', 'Final Fantasy VII (game)', 'Unknown', 'male', ['spiky-hair'], 'jet-black', '#121216', 'Long black spikes swept back, with one strand falling forward.', ['cool', 'sporty'], ['techwear'], 'Zack Fair'],
  ['kazuya-mishima', 'Kazuya Mishima', 'fictional', 'Tekken (game)', 'Japan', 'male', ['slick-back', 'spiky-hair'], 'jet-black', '#121115', 'Black hair gelled straight up and back into stiff spikes.', ['bold', 'edgy'], ['smart-casual'], 'Kazuya Mishima'],
  ['jin-kazama', 'Jin Kazama', 'fictional', 'Tekken (game)', 'Japan', 'male', ['spiky-hair', 'messy-fringe'], 'jet-black', '#121115', 'Spiky black hair with a pointed fringe falling between the eyes.', ['cool', 'sporty'], ['athleisure'], 'Jin Kazama'],
  ['ryu-street-fighter', 'Ryu', 'fictional', 'Street Fighter (game)', 'Japan', 'male', ['textured-crop', 'messy-fringe'], 'jet-black', '#161417', 'Short, rough black hair tied with a long red headband.', ['sporty', 'natural'], ['athleisure'], 'Ryu (Street Fighter)'],
  ['ken-masters', 'Ken Masters', 'fictional', 'Street Fighter (game)', 'USA', 'male', ['bro-flow', 'surfer-hair'], 'golden-blonde', '#E3C063', 'Long, flowing blonde hair pushed back: the flashy rival.', ['bold', 'sporty'], ['athleisure', 'streetwear'], 'Ken Masters'],
  ['dante-dmc', 'Dante', 'fictional', 'Devil May Cry (game)', 'Unknown', 'male', ['shag', 'curtain-hair'], 'snow-white', '#E8E9EE', 'Messy white hair parted in the middle and falling over the eyes.', ['cool', 'edgy'], ['grunge', 'punk'], 'Dante (Devil May Cry)'],
  ['vergil-dmc', 'Vergil', 'fictional', 'Devil May Cry (game)', 'Unknown', 'male', ['slick-back'], 'snow-white', '#E9EAEF', 'White hair slicked straight back: Dante\'s colder twin.', ['elegant', 'cool'], ['dark-academia', 'smart-casual'], 'Vergil (Devil May Cry)'],
  ['kazuma-kiryu', 'Kazuma Kiryu', 'fictional', 'Yakuza / Like a Dragon (game)', 'Japan', 'male', ['slick-back', 'pompadour'], 'chestnut', '#4A3328', 'Brown hair combed up and back in a tidy slick: the Dragon of Dojima.', ['cool', 'retro'], ['smart-casual'], 'Kazuma Kiryu'],
  // Marvel
  ['wolverine', 'Wolverine (Logan)', 'fictional', 'X-Men (Marvel comics & films)', 'Canada', 'male', ['faux-hawk', 'spiky-hair'], 'jet-black', '#151316', 'Black hair flared up into two points at the sides, plus the mutton chops.', ['bold', 'edgy'], ['workwear', 'grunge'], 'Wolverine (character)'],
  ['thor-marvel', 'Thor', 'fictional', 'Marvel comics & films', 'Asgard', 'male', ['long-layers-masc', 'undercut'], 'golden-blonde', '#D8B45A', 'Long golden hair (or a short undercut after Ragnarok).', ['bold', 'fantasy'], ['workwear'], 'Thor (Marvel Comics)'],
  ['loki-marvel', 'Loki', 'fictional', 'Marvel comics & films', 'Asgard', 'male', ['slick-back', 'long-layers-masc'], 'jet-black', '#101012', 'Black hair slicked back and grown long behind the ears.', ['elegant', 'gothic'], ['dark-academia', 'smart-casual'], 'Loki (Marvel Comics)'],
  ['black-widow', 'Black Widow (Natasha Romanoff)', 'fictional', 'Marvel comics & films', 'Russia', 'female', ['lob', 'hollywood-waves'], 'copper', '#B5492B', 'Red hair in soft, glossy waves around the collarbone.', ['cool', 'elegant'], ['minimalist', 'techwear'], 'Black Widow (Natasha Romanova)'],
  ['storm-marvel', 'Storm', 'fictional', 'X-Men (Marvel comics & films)', 'Kenya', 'female', ['waist-length', 'mohawk'], 'snow-white', '#F1F1F4', 'Long, flowing white hair (and, famously, a punk mohawk in the 80s).', ['bold', 'elegant', 'fantasy'], ['avant-garde'], 'Storm (Marvel Comics)'],
  ['scarlet-witch', 'Scarlet Witch (Wanda)', 'fictional', 'Marvel comics & films', 'Sokovia', 'female', ['long-layers', 'beach-waves'], 'auburn', '#7A2E25', 'Long auburn hair in loose waves.', ['romantic', 'fantasy'], ['bohemian'], 'Scarlet Witch'],
  // DC
  ['superman', 'Superman (Clark Kent)', 'fictional', 'DC comics & films', 'USA', 'male', ['side-part', 'hard-part-comb-over'], 'jet-black', '#121318', 'Short black hair in a clean side part with the famous S-curl in front.', ['preppy', 'bold'], ['preppy', 'smart-casual'], 'Superman'],
  ['wonder-woman', 'Wonder Woman', 'fictional', 'DC comics & films', 'Themyscira', 'female', ['long-layers', 'beach-waves'], 'jet-black', '#121216', 'Long, thick black waves under a golden tiara.', ['bold', 'elegant'], ['athleisure'], 'Wonder Woman'],
  ['joker-dc', 'The Joker', 'fictional', 'DC comics & films', 'USA', 'male', ['slick-back', 'shag'], 'emerald', '#3E8A3A', 'Green hair slicked back, or shaggy and greasy in the film versions.', ['edgy', 'gothic', 'bold'], ['avant-garde', 'vintage'], 'Joker (character)'],
  ['aquaman', 'Aquaman', 'fictional', 'DC comics & films', 'Atlantis', 'male', ['rocker-long', 'beach-waves'], 'chestnut', '#5A3E2B', 'Long, salty brown waves to the chest with a full beard.', ['bold', 'natural'], ['bohemian'], 'Aquaman'],
  ['raven-dc', 'Raven', 'fictional', 'Teen Titans (DC)', 'Azarath', 'female', ['bob-cut', 'blunt-bob'], 'purple', '#5B3F8C', 'A short, sleek violet bob under a dark hood.', ['gothic', 'cool'], ['gothic'], 'Raven (DC Comics)'],
  ['starfire-dc', 'Starfire', 'fictional', 'Teen Titans (DC)', 'Tamaran', 'female', ['waist-length', 'sleek-straight'], 'fire-red', '#D2402A', 'Extremely long, straight bright-red hair.', ['cute', 'bold'], ['y2k'], 'Starfire (character)'],
  ['poison-ivy', 'Poison Ivy', 'fictional', 'DC comics', 'USA', 'female', ['long-layers', 'hollywood-waves'], 'fire-red', '#B7322A', 'Long, wild red waves woven with leaves.', ['romantic', 'fantasy'], ['bohemian', 'cottagecore'], 'Poison Ivy'],
];
const seed = JSON.parse(fs.readFileSync(SEED, 'utf8'));
const have = new Set(seed.map((s) => s.id));
let n = 0;
for (const [id, name, kind, knownFor, country, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wiki] of ROWS) {
  if (have.has(id)) continue;
  seed.push({ id, name, kind, knownFor, country, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wiki });
  n++;
}
fs.writeFileSync(SEED, JSON.stringify(seed, null, 2) + '\n');
console.log(`added ${n}, seed now ${seed.length}`);
