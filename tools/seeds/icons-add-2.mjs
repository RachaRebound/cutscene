// Batch 2 for tools/seeds/icons-seed.json: actors. Skips ids already there.
// Row: [id, name, knownFor, country, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wiki]
import fs from 'node:fs';
const SEED = 'tools/seeds/icons-seed.json';
const ROWS = [
  ['brad-pitt', 'Brad Pitt', 'Actor (Fight Club, Troy, F1)', 'USA', 'male', ['tousled-medium', 'butch-cut', 'long-layers-masc', 'slick-back', 'bro-flow'], 'ash-blonde', '#BFA27A', 'Every hair era: the tousled 90s cut, Fight Club\'s butch buzz, Troy\'s long locks, Fury\'s slick undercut and the grown-out flow.', ['cool', 'natural', 'retro'], ['smart-casual', 'vintage'], 'Brad Pitt'],
  ['johnny-depp', 'Johnny Depp', 'Actor (Pirates of the Caribbean)', 'USA', 'male', ['rocker-long', 'shag', 'slick-back'], 'dark-brown', '#3B2A22', 'Long, messy rocker hair with bandanas and hats; slicked back for the red carpet.', ['edgy', 'artsy', 'retro'], ['bohemian', 'grunge'], 'Johnny Depp'],
  ['tom-hardy', 'Tom Hardy', 'Actor (Mad Max: Fury Road, Venom)', 'UK', 'male', ['butch-cut', 'buzz-cut', 'textured-crop'], 'dark-brown', '#3E2E25', 'A short butch cut or buzz most of the time, longer and messy between films.', ['bold', 'cool'], ['workwear', 'smart-casual'], 'Tom Hardy'],
  ['ryan-gosling', 'Ryan Gosling', 'Actor (Drive, La La Land, Barbie)', 'Canada', 'male', ['slick-back', 'side-part', 'textured-crop'], 'ash-blonde', '#B79B70', 'Short sides with a combed-back top in Drive, soft side part in La La Land, bleached for Ken.', ['cool', 'retro'], ['smart-casual', 'vintage'], 'Ryan Gosling'],
  ['henry-cavill', 'Henry Cavill', 'Actor (Superman, The Witcher)', 'UK', 'male', ['side-part', 'curly-fringe', 'long-layers-masc'], 'jet-black', '#151318', 'A neat side part with the Superman curl, or long white hair as Geralt.', ['elegant', 'bold'], ['smart-casual', 'old-money'], 'Henry Cavill'],
  ['chris-hemsworth', 'Chris Hemsworth', 'Actor (Thor)', 'Australia', 'male', ['long-layers-masc', 'undercut', 'textured-crop'], 'golden-blonde', '#C9A85E', 'Long golden Thor hair, then a short undercut after Ragnarok.', ['bold', 'sporty'], ['athleisure', 'smart-casual'], 'Chris Hemsworth'],
  ['robert-pattinson', 'Robert Pattinson', 'Actor (The Batman, Twilight)', 'UK', 'male', ['tousled-medium', 'messy-fringe', 'pompadour'], 'ash-brown', '#7C6550', 'Messy, piecey hair that is always slightly undone (a tall quiff in Twilight).', ['cool', 'gothic', 'artsy'], ['grunge', 'smart-casual'], 'Robert Pattinson'],
  ['christian-bale', 'Christian Bale', 'Actor (American Psycho, The Dark Knight)', 'UK', 'male', ['slick-back', 'side-part', 'textured-crop'], 'dark-brown', '#3B2B22', 'American Psycho\'s perfect slicked side part; short and neat as Bruce Wayne.', ['elegant', 'cool'], ['old-money', 'smart-casual'], 'Christian Bale'],
  ['tom-cruise', 'Tom Cruise', 'Actor (Top Gun, Mission: Impossible)', 'USA', 'male', ['tousled-medium', 'side-part', 'textured-crop'], 'dark-brown', '#3A2A21', 'Thick, swept hair with lots of volume: Maverick forever.', ['sporty', 'cool'], ['smart-casual', 'vintage'], 'Tom Cruise'],
  ['hugh-jackman', 'Hugh Jackman', 'Actor (Wolverine, The Greatest Showman)', 'Australia', 'male', ['faux-hawk', 'side-part', 'textured-crop'], 'dark-brown', '#3A2A20', 'Wolverine\'s two flared points, or a short polished side part.', ['bold', 'elegant'], ['smart-casual'], 'Hugh Jackman'],
  ['dwayne-johnson', 'Dwayne Johnson', 'Actor & wrestler (The Rock)', 'USA', 'male', ['bald', 'buzz-cut'], 'jet-black', '#171516', 'A gleaming shaved head (early-career flat top aside).', ['bold', 'sporty'], ['athleisure'], 'Dwayne Johnson'],
  ['jason-statham', 'Jason Statham', 'Actor (The Transporter, Fast & Furious)', 'UK', 'male', ['buzz-cut', 'bald'], 'dark-brown', '#3B2C22', 'A close buzz or a fully shaved head with stubble.', ['cool', 'bold'], ['minimalist', 'smart-casual'], 'Jason Statham'],
  ['vin-diesel', 'Vin Diesel', 'Actor (Fast & Furious)', 'USA', 'male', ['bald'], 'jet-black', '#171516', 'A shaved bald head. Family.', ['bold', 'cool'], ['streetwear', 'minimalist'], 'Vin Diesel'],
  ['samuel-l-jackson', 'Samuel L. Jackson', 'Actor (Pulp Fiction)', 'USA', 'male', ['bald', 'afro'], 'jet-black', '#171516', 'Pulp Fiction\'s jheri curls, an afro, and a shaved head with a Kangol cap.', ['cool', 'retro'], ['vintage', 'smart-casual'], 'Samuel L. Jackson'],
  ['denzel-washington', 'Denzel Washington', 'Actor (Training Day, Malcolm X)', 'USA', 'male', ['buzz-cut', 'taper-fade'], 'jet-black', '#151315', 'A short, clean buzz with a neat taper.', ['elegant', 'cool'], ['smart-casual', 'old-money'], 'Denzel Washington'],
  ['will-smith', 'Will Smith', 'Actor & rapper (The Fresh Prince, Men in Black)', 'USA', 'male', ['high-top-fade', 'buzz-cut', 'waves-360'], 'jet-black', '#151315', 'The Fresh Prince\'s high-top fade, then a short buzz with waves.', ['bold', 'street', 'retro'], ['streetwear'], 'Will Smith'],
  ['pedro-pascal', 'Pedro Pascal', 'Actor (The Last of Us, The Mandalorian)', 'Chile', 'male', ['tousled-medium', 'curly-fringe', 'side-part'], 'dark-brown', '#3A2A22', 'Thick, wavy salt-and-pepper hair pushed back, with the moustache.', ['natural', 'romantic'], ['smart-casual', 'workwear'], 'Pedro Pascal'],
  ['austin-butler', 'Austin Butler', 'Actor (Elvis, Dune: Part Two)', 'USA', 'male', ['pompadour', 'bald', 'tousled-medium'], 'ash-blonde', '#A88C68', 'Elvis\'s black pompadour, a shaved head as Feyd-Rautha, wavy blond off screen.', ['retro', 'edgy'], ['vintage'], 'Austin Butler'],
  ['jacob-elordi', 'Jacob Elordi', 'Actor (Euphoria, Saltburn)', 'Australia', 'male', ['curly-fringe', 'tousled-medium', 'butch-cut'], 'jet-black', '#151318', 'Dark, curly-wavy hair worn messy, or buzzed short.', ['cool', 'romantic'], ['old-money', 'smart-casual'], 'Jacob Elordi'],
  ['mads-mikkelsen', 'Mads Mikkelsen', 'Actor (Hannibal, Casino Royale)', 'Denmark', 'male', ['slick-back', 'side-part', 'long-layers-masc'], 'dark-brown', '#3D2C23', 'Hannibal\'s slicked-back hair, or longer and swept back.', ['elegant', 'gothic'], ['old-money', 'dark-academia'], 'Mads Mikkelsen'],
  ['tony-leung', 'Tony Leung Chiu-wai', 'Actor (In the Mood for Love, Shang-Chi)', 'Hong Kong', 'male', ['side-part', 'slick-back'], 'jet-black', '#141215', 'A soft, classic side part with a gentle sweep back.', ['elegant', 'romantic'], ['old-money', 'smart-casual'], 'Tony Leung Chiu-wai'],
  ['takeshi-kaneshiro', 'Takeshi Kaneshiro', 'Actor (Chungking Express, Red Cliff)', 'Taiwan', 'male', ['tousled-medium', 'curtain-hair', 'long-layers-masc'], 'jet-black', '#131216', 'Soft, longer hair with a loose middle part: the 90s heartthrob.', ['romantic', 'cool'], ['smart-casual'], 'Takeshi Kaneshiro'],
  ['donnie-yen', 'Donnie Yen', 'Actor (Ip Man, Rogue One)', 'Hong Kong', 'male', ['side-part', 'textured-crop'], 'jet-black', '#141215', 'A short, neat side part: Ip Man\'s quiet look.', ['elegant', 'sporty'], ['smart-casual'], 'Donnie Yen'],
  ['gong-yoo', 'Gong Yoo', 'Actor (Goblin, Train to Busan, Squid Game)', 'South Korea', 'male', ['comma-hair', 'two-block', 'side-part'], 'jet-black', '#141216', 'A soft comma fringe or a neat side part: the K-drama gentleman.', ['romantic', 'elegant'], ['smart-casual', 'k-fashion'], 'Gong Yoo'],
  ['lee-jung-jae', 'Lee Jung-jae', 'Actor (Squid Game)', 'South Korea', 'male', ['side-part', 'slick-back', 'tousled-medium'], 'jet-black', '#151316', 'A slick side part on the red carpet; red-dyed and grown out in Squid Game 2.', ['elegant', 'cool'], ['smart-casual'], 'Lee Jung-jae'],
  ['hyun-bin', 'Hyun Bin', 'Actor (Crash Landing on You)', 'South Korea', 'male', ['two-block', 'comma-hair', 'side-part'], 'jet-black', '#141215', 'A clean two-block cut with a soft fringe.', ['romantic', 'cool'], ['k-fashion', 'smart-casual'], 'Hyun Bin'],
  ['zendaya', 'Zendaya', 'Actress (Euphoria, Dune)', 'USA', 'female', ['curly-bob', 'sleek-straight', 'hollywood-waves'], 'dark-brown', '#3B2A22', 'Every look: natural curls, sleek straight lengths, short curly bobs and red-carpet waves.', ['elegant', 'bold'], ['avant-garde', 'minimalist'], 'Zendaya'],
  ['margot-robbie', 'Margot Robbie', 'Actress (Barbie, Harley Quinn)', 'Australia', 'female', ['hollywood-waves', 'twin-tails', 'beach-waves'], 'golden-blonde', '#E3C77E', 'Barbie\'s glossy blonde flip, Harley Quinn\'s two-tone pigtails.', ['romantic', 'bold'], ['coquette', 'vintage'], 'Margot Robbie'],
  ['anya-taylor-joy', 'Anya Taylor-Joy', 'Actress (The Queen\'s Gambit, Furiosa)', 'USA', 'female', ['bob-cut', 'sleek-straight', 'buzz-cut'], 'cherry-red', '#9E3A2C', 'Beth Harmon\'s copper bob, platinum lengths, and Furiosa\'s shaved head.', ['elegant', 'artsy'], ['vintage', 'dark-academia'], 'Anya Taylor-Joy'],
  ['charlize-theron', 'Charlize Theron', 'Actress (Mad Max: Fury Road, Atomic Blonde)', 'South Africa', 'female', ['buzz-cut', 'bob-cut', 'long-layers'], 'platinum-blonde', '#E9DFC2', 'Furiosa\'s shaved head, Atomic Blonde\'s platinum bob.', ['bold', 'cool'], ['minimalist', 'smart-casual'], 'Charlize Theron'],
  ['natalie-portman', 'Natalie Portman', 'Actress (Léon, V for Vendetta, Black Swan)', 'Israel', 'female', ['bob-cut', 'bald', 'chignon'], 'dark-brown', '#3A2A21', 'Mathilda\'s bob in Léon, a shaved head in V for Vendetta, the ballet bun in Black Swan.', ['elegant', 'bold'], ['minimalist', 'old-money'], 'Natalie Portman'],
  ['scarlett-johansson', 'Scarlett Johansson', 'Actress (Black Widow, Lost in Translation)', 'USA', 'female', ['lob', 'hollywood-waves', 'pixie-cut'], 'copper', '#B05A35', 'Black Widow\'s red waves, a pixie, and soft blonde lobs.', ['cool', 'elegant'], ['minimalist'], 'Scarlett Johansson'],
];
const seed = JSON.parse(fs.readFileSync(SEED, 'utf8'));
const have = new Set(seed.map((x) => x.id));
let n = 0;
for (const [id, name, knownFor, country, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wiki] of ROWS) {
  if (have.has(id)) continue;
  seed.push({ id, name, kind: 'irl', knownFor, country, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wiki });
  n++;
}
// hair variants for people and characters already on the site
const VARIANTS = {
  'keanu-reeves': ['rocker-long', 'slick-back'], 'leonardo-dicaprio': ['slick-back', 'curtain-hair'], 'jason-momoa': ['rocker-long', 'man-bun'],
  'david-beckham': ['mohawk', 'man-bun', 'buzz-cut'], 'cristiano-ronaldo': ['buzz-design', 'slick-back'], 'harry-styles': ['curly-shag', 'long-layers-masc'],
  'grace-jones': ['flat-top'], 'audrey-hepburn': ['baby-bangs', 'chignon'], 'louise-brooks': ['cleopatra-bob'], 'kurt-cobain': ['rocker-long'],
  'loki-marvel': ['long-slick-back'], 'raven-dc': ['cleopatra-bob'], 'mr-t': ['mohawk'], 'zayn-malik': ['pompadour', 'buzz-cut'],
  'timothee-chalamet': ['curly-fringe', 'tousled-medium'], 'cillian-murphy': ['undercut', 'buzz-cut'], 'michael-b-jordan': ['drop-fade', 'buzz-cut'],
  'drake': ['drop-fade', 'waves-360'], 'cj-san-andreas': ['butch-cut'], 'billie-eilish': ['shag', 'jellyfish-cut'],
};
let v = 0;
for (const e of seed) for (const id of VARIANTS[e.id] || []) if (!e.hairstyles.includes(id) && e.hairstyles.length < 5) { e.hairstyles.push(id); v++; }
fs.writeFileSync(SEED, JSON.stringify(seed, null, 2) + '\n');
console.log(`added ${n}, ${v} hair variants; seed now ${seed.length}`);
