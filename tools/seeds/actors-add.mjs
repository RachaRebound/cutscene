// Co-stars so that films on the "Anime & games" page show at least 3 people, plus extra films for actors already listed.
// Row: [id, name, knownFor, country, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wiki]
// FILMS adds films to existing actors' "Actor (...)" lists (only real roles).
import fs from 'node:fs';
const SEED = 'tools/seeds/icons-seed.json';
const ROWS = [
  ['chiwetel-ejiofor', 'Chiwetel Ejiofor', 'Actor (12 Years a Slave, Doctor Strange)', 'United Kingdom', 'male', ['buzz-cut', 'bald'], 'jet-black', '#151315', 'A clean, very close buzz.', ['elegant', 'natural'], ['smart-casual'], 'Chiwetel Ejiofor'],
  ['michael-fassbender', 'Michael Fassbender', 'Actor (12 Years a Slave, X-Men: First Class)', 'Ireland', 'male', ['side-part', 'textured-crop'], 'auburn', '#6B3A28', 'Short reddish-brown hair, neatly parted.', ['elegant', 'cool'], ['smart-casual'], 'Michael Fassbender'],
  ['jared-leto', 'Jared Leto', 'Actor (American Psycho, Suicide Squad)', 'USA', 'male', ['rocker-long', 'man-bun'], 'chestnut', '#5A3E2B', 'Long, centre-parted hair, often tied up.', ['artsy', 'edgy'], ['avant-garde', 'grunge'], 'Jared Leto'],
  ['willem-dafoe', 'Willem Dafoe', 'Actor (American Psycho, Spider-Man)', 'USA', 'male', ['slick-back', 'side-part'], 'silver', '#BDBDC0', 'Swept-back hair with a high forehead.', ['cool', 'artsy'], ['smart-casual'], 'Willem Dafoe'],
  ['mathieu-kassovitz', 'Mathieu Kassovitz', 'Actor (Amélie, La Haine)', 'France', 'male', ['buzz-cut'], 'dark-brown', '#3D2A20', 'Short, dark cropped hair.', ['natural', 'artsy'], ['minimalist'], 'Mathieu Kassovitz'],
  ['jamel-debbouze', 'Jamel Debbouze', 'Actor (Amélie, Asterix & Obelix)', 'France', 'male', ['curly-top-fade'], 'jet-black', '#151315', 'Short black curls.', ['cute', 'natural'], ['streetwear'], 'Jamel Debbouze'],
  ['nicole-kidman', 'Nicole Kidman', 'Actress (Aquaman, Lion, Moulin Rouge!)', 'Australia', 'female', ['sleek-straight', 'spiral-curls'], 'strawberry-blonde', '#D9A27A', 'From tight red curls to sleek strawberry-blonde.', ['elegant', 'romantic'], ['old-money'], 'Nicole Kidman'],
  ['patrick-wilson', 'Patrick Wilson', 'Actor (Aquaman, The Conjuring)', 'USA', 'male', ['side-part', 'ivy-league'], 'golden-blonde', '#B8955A', 'A neat, light-brown side part.', ['preppy', 'natural'], ['smart-casual'], 'Patrick Wilson (American actor)'],
  ['james-mcavoy', 'James McAvoy', 'Actor (Atomic Blonde, Split, X-Men: First Class)', 'United Kingdom', 'male', ['textured-crop', 'buzz-cut'], 'chestnut', '#5A3E2B', 'Short brown hair, or shaved for Split.', ['cool', 'natural'], ['smart-casual'], 'James McAvoy'],
  ['sofia-boutella', 'Sofia Boutella', 'Actress (Atomic Blonde, Kingsman)', 'Algeria', 'female', ['pixie-cut', 'long-layers'], 'jet-black', '#151315', 'Dark hair, from a crop to long.', ['bold', 'sporty'], ['streetwear'], 'Sofia Boutella'],
  ['america-ferrera', 'America Ferrera', 'Actress (Barbie, Ugly Betty)', 'USA', 'female', ['long-layers', 'curtain-bangs'], 'dark-brown', '#3D2A20', 'Long dark-brown layers.', ['natural', 'cute'], ['smart-casual'], 'America Ferrera'],
  ['issa-rae', 'Issa Rae', 'Actress (Barbie, Insecure)', 'USA', 'female', ['twists', 'curly-bob'], 'jet-black', '#151315', 'Natural curls, twists and bold short cuts.', ['bold', 'natural'], ['streetwear'], 'Issa Rae'],
  ['chadwick-boseman', 'Chadwick Boseman', 'Actor (Black Panther, 42)', 'USA', 'male', ['buzz-cut', 'waves-360'], 'jet-black', '#151315', 'A clean, short buzz.', ['elegant', 'cool'], ['smart-casual'], 'Chadwick Boseman'],
  ['letitia-wright', 'Letitia Wright', 'Actress (Black Panther)', 'United Kingdom', 'female', ['box-braids', 'buzz-cut'], 'jet-black', '#151315', 'Braids or a close crop.', ['cute', 'bold'], ['streetwear'], 'Letitia Wright'],
  ['angela-bassett', 'Angela Bassett', 'Actress (Black Panther, Malcolm X)', 'USA', 'female', ['silk-press', 'elegant-updo'], 'jet-black', '#151315', 'Sleek, glossy hair and regal updos.', ['elegant', 'bold'], ['old-money'], 'Angela Bassett'],
  ['mila-kunis', 'Mila Kunis', 'Actress (Black Swan, That \'70s Show)', 'USA', 'female', ['long-layers', 'beach-waves'], 'dark-brown', '#3D2A20', 'Long, dark-brown waves.', ['natural', 'romantic'], ['smart-casual'], 'Mila Kunis'],
  ['florence-pugh', 'Florence Pugh', 'Actress (Black Widow, Oppenheimer, Little Women)', 'United Kingdom', 'female', ['pixie-cut', 'messy-bun'], 'honey-blonde', '#C8A26B', 'Honey-blonde hair, often cropped or tied up loosely.', ['natural', 'bold'], ['smart-casual'], 'Florence Pugh'],
  ['david-harbour', 'David Harbour', 'Actor (Black Widow, Stranger Things)', 'USA', 'male', ['tousled-medium', 'side-part'], 'dark-brown', '#3D2A20', 'Messy dark hair and a beard.', ['natural'], ['workwear'], 'David Harbour'],
  ['george-peppard', 'George Peppard', 'Actor (Breakfast at Tiffany\'s, The A-Team)', 'USA', 'male', ['side-part', 'ivy-league'], 'golden-blonde', '#C8A26B', 'A neat 60s side part (white-haired by the A-Team).', ['retro', 'preppy'], ['vintage'], 'George Peppard'],
  ['dirk-benedict', 'Dirk Benedict', 'Actor (The A-Team, Battlestar Galactica)', 'USA', 'male', ['feathered-70s'], 'golden-blonde', '#C8A26B', 'Feathered 80s hair.', ['retro', 'cool'], ['vintage'], 'Dirk Benedict'],
  ['daniel-craig', 'Daniel Craig', 'Actor (Casino Royale, Knives Out)', 'United Kingdom', 'male', ['crew-cut', 'french-crop'], 'ash-blonde', '#B9A27E', 'A short, sharp blond crop: James Bond.', ['cool', 'elegant'], ['smart-casual', 'old-money'], 'Daniel Craig'],
  ['eva-green', 'Eva Green', 'Actress (Casino Royale, Penny Dreadful)', 'France', 'female', ['long-layers', 'curtain-bangs'], 'jet-black', '#151315', 'Long, dark hair with a gothic edge.', ['gothic', 'elegant'], ['gothic'], 'Eva Green'],
  ['jaclyn-smith', 'Jaclyn Smith', 'Actress (Charlie\'s Angels)', 'USA', 'female', ['feathered-70s', 'long-layers'], 'dark-brown', '#3D2A20', 'Long, glossy 70s brunette hair.', ['retro', 'elegant'], ['vintage'], 'Jaclyn Smith'],
  ['kate-jackson', 'Kate Jackson', 'Actress (Charlie\'s Angels)', 'USA', 'female', ['shag', 'feathered-70s'], 'dark-brown', '#3D2A20', 'A short, feathered 70s shag.', ['retro', 'cool'], ['vintage'], 'Kate Jackson'],
  ['faye-wong', 'Faye Wong', 'Singer & actress (Chungking Express)', 'Hong Kong', 'female', ['pixie-cut'], 'jet-black', '#151315', 'A tiny, boyish crop.', ['cool', 'artsy'], ['minimalist'], 'Faye Wong'],
  ['sylvester-stallone', 'Sylvester Stallone', 'Actor (Rocky III, Creed, Rambo)', 'USA', 'male', ['slick-back', 'side-part'], 'jet-black', '#151315', 'Dark hair slicked back.', ['bold', 'retro'], ['athleisure'], 'Sylvester Stallone'],
  ['tessa-thompson', 'Tessa Thompson', 'Actress (Creed, Thor: Ragnarok)', 'USA', 'female', ['curly-bob', 'tapered-afro'], 'jet-black', '#151315', 'Short natural curls.', ['cool', 'artsy'], ['streetwear'], 'Tessa Thompson'],
  ['carey-mulligan', 'Carey Mulligan', 'Actress (Drive, The Great Gatsby)', 'United Kingdom', 'female', ['pixie-cut', 'bob-cut'], 'honey-blonde', '#C8A26B', 'A soft, short pixie.', ['elegant', 'natural'], ['old-money'], 'Carey Mulligan'],
  ['oscar-isaac', 'Oscar Isaac', 'Actor (Drive, Dune, Star Wars)', 'USA', 'male', ['curly-fringe', 'tousled-medium'], 'jet-black', '#151315', 'Thick, wavy black hair.', ['cool', 'natural'], ['smart-casual'], 'Oscar Isaac'],
  ['javier-bardem', 'Javier Bardem', 'Actor (Dune, F1, No Country for Old Men)', 'Spain', 'male', ['tousled-medium', 'bowl-cut'], 'dark-brown', '#3D2A20', 'Thick dark hair (and an infamous bowl cut).', ['bold', 'cool'], ['smart-casual'], 'Javier Bardem'],
  ['julianna-margulies', 'Julianna Margulies', 'Actress (ER, The Good Wife)', 'USA', 'female', ['long-layers', 'spiral-curls'], 'dark-brown', '#3D2A20', 'Long dark curls.', ['elegant'], ['smart-casual'], 'Julianna Margulies'],
  ['noah-wyle', 'Noah Wyle', 'Actor (ER, The Pitt)', 'USA', 'male', ['side-part', 'textured-crop'], 'chestnut', '#5A3E2B', 'Short brown hair.', ['natural', 'preppy'], ['smart-casual'], 'Noah Wyle'],
  ['tom-hanks', 'Tom Hanks', 'Actor (Elvis, Forrest Gump, Cast Away)', 'USA', 'male', ['side-part', 'crew-cut'], 'silver', '#BDBDC0', 'Short, neat hair.', ['natural', 'preppy'], ['smart-casual'], 'Tom Hanks'],
  ['olivia-dejonge', 'Olivia DeJonge', 'Actress (Elvis, The Visit)', 'Australia', 'female', ['hollywood-waves', 'beehive'], 'jet-black', '#151315', 'Big 60s volume as Priscilla.', ['retro', 'romantic'], ['vintage'], 'Olivia DeJonge'],
  ['sydney-sweeney', 'Sydney Sweeney', 'Actress (Euphoria, Anyone but You)', 'USA', 'female', ['long-layers', 'beach-waves'], 'golden-blonde', '#E3C063', 'Long, soft blonde waves.', ['romantic', 'cute'], ['coquette'], 'Sydney Sweeney'],
  ['damson-idris', 'Damson Idris', 'Actor (F1, Snowfall)', 'United Kingdom', 'male', ['buzz-cut', 'waves-360'], 'jet-black', '#151315', 'A clean, close buzz.', ['cool', 'sporty'], ['streetwear'], 'Damson Idris'],
  ['kerry-condon', 'Kerry Condon', 'Actress (F1, The Banshees of Inisherin)', 'Ireland', 'female', ['long-layers', 'spiral-curls'], 'copper', '#B5492B', 'Long, curly red hair.', ['natural', 'romantic'], ['bohemian'], 'Kerry Condon'],
  ['michelle-rodriguez', 'Michelle Rodriguez', 'Actress (Fast & Furious, Avatar)', 'USA', 'female', ['sleek-straight', 'high-ponytail'], 'dark-brown', '#3D2A20', 'Straight dark hair, often pulled back.', ['cool', 'street'], ['streetwear'], 'Michelle Rodriguez'],
  ['paul-walker', 'Paul Walker', 'Actor (Fast & Furious)', 'USA', 'male', ['textured-crop', 'surfer-hair'], 'golden-blonde', '#C8A26B', 'Short, sandy blond hair.', ['sporty', 'natural'], ['streetwear'], 'Paul Walker'],
  ['edward-norton', 'Edward Norton', 'Actor (Fight Club, American History X)', 'USA', 'male', ['side-part', 'buzz-cut'], 'chestnut', '#5A3E2B', 'A plain side part (or a skinhead buzz).', ['natural', 'preppy'], ['smart-casual'], 'Edward Norton'],
  ['helena-bonham-carter', 'Helena Bonham Carter', 'Actress (Fight Club, Harry Potter)', 'United Kingdom', 'female', ['wild-mane', 'messy-bun'], 'jet-black', '#151315', 'Big, wild dark hair piled up anyhow.', ['gothic', 'artsy'], ['gothic', 'avant-garde'], 'Helena Bonham Carter'],
  ['tom-burke', 'Tom Burke', 'Actor (Furiosa, Strike)', 'United Kingdom', 'male', ['tousled-medium'], 'dark-brown', '#3D2A20', 'Messy dark hair and stubble.', ['natural'], ['workwear'], 'Tom Burke (actor)'],
  ['laurence-fishburne', 'Laurence Fishburne', 'Actor (The Matrix, Hannibal, John Wick)', 'USA', 'male', ['bald'], 'jet-black', '#151315', 'A clean, shaved head: Morpheus.', ['cool', 'elegant'], ['smart-casual'], 'Laurence Fishburne'],
  ['hugh-dancy', 'Hugh Dancy', 'Actor (Hannibal)', 'United Kingdom', 'male', ['curly-fringe', 'tousled-medium'], 'chestnut', '#5A3E2B', 'Messy brown curls: Will Graham.', ['natural', 'romantic'], ['dark-academia'], 'Hugh Dancy'],
  ['maggie-cheung', 'Maggie Cheung', 'Actress (In the Mood for Love, Hero)', 'Hong Kong', 'female', ['elegant-updo', 'victory-rolls'], 'jet-black', '#151315', 'Sculpted 60s updos with a qipao.', ['elegant', 'retro'], ['vintage', 'old-money'], 'Maggie Cheung'],
  ['ian-mcshane', 'Ian McShane', 'Actor (John Wick, Deadwood)', 'United Kingdom', 'male', ['slick-back'], 'silver', '#BDBDC0', 'Grey hair swept back.', ['elegant', 'cool'], ['old-money'], 'Ian McShane'],
  ['halle-berry', 'Halle Berry', 'Actress (John Wick, X-Men, Die Another Day)', 'USA', 'female', ['pixie-cut', 'long-layers'], 'dark-brown', '#3D2A20', 'Famous for her short pixie.', ['elegant', 'bold'], ['smart-casual'], 'Halle Berry'],
  ['emma-stone', 'Emma Stone', 'Actress (La La Land, Poor Things, Cruella)', 'USA', 'female', ['lob', 'long-layers'], 'copper', '#B5492B', 'Red or honey hair, often a soft lob.', ['cute', 'romantic'], ['vintage'], 'Emma Stone'],
  ['john-legend', 'John Legend', 'Singer & actor (La La Land)', 'USA', 'male', ['buzz-cut', 'waves-360'], 'jet-black', '#151315', 'A close, neat buzz.', ['elegant', 'preppy'], ['smart-casual'], 'John Legend'],
  ['bill-murray', 'Bill Murray', 'Actor (Lost in Translation, Ghostbusters)', 'USA', 'male', ['tousled-medium', 'side-part'], 'silver', '#BDBDC0', 'Messy grey hair.', ['natural', 'retro'], ['vintage'], 'Bill Murray'],
  ['jean-reno', 'Jean Reno', 'Actor (Léon, Mission: Impossible)', 'France', 'male', ['slick-back', 'crew-cut'], 'silver', '#BDBDC0', 'Short, swept-back hair and stubble.', ['cool'], ['smart-casual'], 'Jean Reno'],
  ['gary-oldman', 'Gary Oldman', 'Actor (Léon, The Dark Knight, Dracula)', 'United Kingdom', 'male', ['slick-back', 'side-part'], 'ash-brown', '#8A7A68', 'Swept-back hair, changing for every role.', ['cool', 'retro'], ['smart-casual'], 'Gary Oldman'],
  ['nicholas-hoult', 'Nicholas Hoult', 'Actor (Mad Max: Fury Road, X-Men, Superman)', 'United Kingdom', 'male', ['textured-crop', 'bald'], 'chestnut', '#5A3E2B', 'Short brown hair (shaved bald as Nux and Lex Luthor).', ['cool', 'natural'], ['smart-casual'], 'Nicholas Hoult'],
  ['tommy-lee-jones', 'Tommy Lee Jones', 'Actor (Men in Black, No Country for Old Men)', 'USA', 'male', ['side-part', 'crew-cut'], 'silver', '#BDBDC0', 'Short, neat grey hair.', ['cool'], ['smart-casual'], 'Tommy Lee Jones'],
  ['rebecca-ferguson', 'Rebecca Ferguson', 'Actress (Mission: Impossible, Dune)', 'Sweden', 'female', ['long-layers', 'elegant-updo'], 'honey-blonde', '#C8A26B', 'Long, honey-blonde hair.', ['elegant', 'cool'], ['old-money'], 'Rebecca Ferguson'],
  ['emily-blunt', 'Emily Blunt', 'Actress (Oppenheimer, A Quiet Place)', 'United Kingdom', 'female', ['lob', 'long-layers'], 'chestnut', '#5A3E2B', 'A soft brown lob.', ['elegant', 'natural'], ['smart-casual'], 'Emily Blunt'],
  ['robert-downey-jr', 'Robert Downey Jr.', 'Actor (Oppenheimer, Iron Man)', 'USA', 'male', ['quiff', 'textured-crop'], 'dark-brown', '#3D2A20', 'A short, textured quiff and goatee.', ['cool', 'bold'], ['smart-casual'], 'Robert Downey Jr.'],
  ['keira-knightley', 'Keira Knightley', 'Actress (Pirates of the Caribbean, Pride & Prejudice)', 'United Kingdom', 'female', ['long-layers', 'lob'], 'chestnut', '#5A3E2B', 'Long brown hair, period-drama ready.', ['elegant', 'romantic'], ['old-money'], 'Keira Knightley'],
  ['orlando-bloom', 'Orlando Bloom', 'Actor (Pirates of the Caribbean, Troy, Lord of the Rings)', 'United Kingdom', 'male', ['tousled-medium', 'curly-fringe'], 'dark-brown', '#3D2A20', 'Dark waves (and Legolas\'s long blond hair).', ['romantic', 'cool'], ['smart-casual'], 'Orlando Bloom'],
  ['john-travolta', 'John Travolta', 'Actor (Pulp Fiction, Grease)', 'USA', 'male', ['pompadour', 'slick-back'], 'jet-black', '#151315', 'Greased-back hair: Danny Zuko and Vincent Vega.', ['retro', 'cool'], ['vintage'], 'John Travolta'],
  ['uma-thurman', 'Uma Thurman', 'Actress (Pulp Fiction, Kill Bill)', 'USA', 'female', ['blunt-bob', 'blunt-bangs'], 'jet-black', '#151315', 'The black Mia Wallace bob with blunt bangs.', ['cool', 'retro'], ['minimalist'], 'Uma Thurman'],
  ['bruce-willis', 'Bruce Willis', 'Actor (Pulp Fiction, Die Hard, The Fifth Element)', 'USA', 'male', ['bald', 'buzz-cut'], 'ash-brown', '#8A7A68', 'Shaved or a short buzz.', ['cool', 'bold'], ['workwear'], 'Bruce Willis'],
  ['lin-chi-ling', 'Lin Chi-ling', 'Actress (Red Cliff)', 'Taiwan', 'female', ['long-layers', 'sleek-straight'], 'jet-black', '#151315', 'Long, straight black hair.', ['elegant', 'romantic'], ['old-money'], 'Lin Chi-ling'],
  ['carl-weathers', 'Carl Weathers', 'Actor (Rocky III, The Mandalorian, Predator)', 'USA', 'male', ['buzz-cut'], 'jet-black', '#151315', 'Short hair and a moustache: Apollo Creed.', ['bold', 'sporty'], ['athleisure'], 'Carl Weathers'],
  ['felicity-jones', 'Felicity Jones', 'Actress (Rogue One, The Theory of Everything)', 'United Kingdom', 'female', ['messy-bun', 'shoulder-layers'], 'chestnut', '#5A3E2B', 'Brown hair tied back for action.', ['natural'], ['workwear'], 'Felicity Jones'],
  ['diego-luna', 'Diego Luna', 'Actor (Rogue One, Andor)', 'Mexico', 'male', ['textured-crop', 'messy-fringe'], 'jet-black', '#151315', 'Short dark hair and stubble.', ['natural', 'cool'], ['workwear'], 'Diego Luna'],
  ['gregory-peck', 'Gregory Peck', 'Actor (Roman Holiday, To Kill a Mockingbird)', 'USA', 'male', ['side-part', 'slick-back'], 'jet-black', '#151315', 'Classic slicked side part.', ['elegant', 'retro'], ['old-money', 'vintage'], 'Gregory Peck'],
  ['barry-keoghan', 'Barry Keoghan', 'Actor (Saltburn, The Banshees of Inisherin)', 'Ireland', 'male', ['buzz-cut', 'curly-fringe'], 'chestnut', '#5A3E2B', 'Short curls or a buzz.', ['edgy', 'cute'], ['streetwear'], 'Barry Keoghan'],
  ['rosamund-pike', 'Rosamund Pike', 'Actress (Saltburn, Gone Girl)', 'United Kingdom', 'female', ['lob', 'sleek-straight'], 'golden-blonde', '#E3C063', 'A sleek blonde lob.', ['elegant', 'cool'], ['old-money'], 'Rosamund Pike'],
  ['simu-liu', 'Simu Liu', 'Actor (Shang-Chi, Barbie)', 'Canada', 'male', ['two-block', 'textured-crop'], 'jet-black', '#151315', 'Short black hair, textured on top.', ['sporty', 'cool'], ['streetwear'], 'Simu Liu'],
  ['awkwafina', 'Awkwafina', 'Actress & rapper (Shang-Chi, The Farewell)', 'USA', 'female', ['long-layers', 'curtain-bangs'], 'jet-black', '#151315', 'Long dark hair with bangs.', ['cute', 'street'], ['streetwear'], 'Awkwafina'],
  ['maggie-smith', 'Maggie Smith', 'Actress (Sister Act, Harry Potter, Downton Abbey)', 'United Kingdom', 'female', ['pixie-cut', 'chignon'], 'silver', '#BDBDC0', 'Short grey hair or a tight bun.', ['elegant', 'retro'], ['old-money'], 'Maggie Smith'],
  ['amy-adams', 'Amy Adams', 'Actress (Superman, Enchanted, Arrival)', 'USA', 'female', ['long-layers', 'hollywood-waves'], 'copper', '#B5492B', 'Long, red waves.', ['romantic', 'elegant'], ['smart-casual'], 'Amy Adams'],
  ['zoe-kravitz', 'Zoë Kravitz', 'Actress (The Batman, Big Little Lies)', 'USA', 'female', ['box-braids', 'pixie-cut'], 'jet-black', '#151315', 'From long braids to a tiny crop.', ['cool', 'edgy'], ['minimalist'], 'Zoë Kravitz'],
  ['paul-dano', 'Paul Dano', 'Actor (The Batman, There Will Be Blood)', 'USA', 'male', ['messy-fringe', 'side-part'], 'chestnut', '#5A3E2B', 'Floppy brown hair.', ['artsy', 'natural'], ['dark-academia'], 'Paul Dano'],
  ['heath-ledger', 'Heath Ledger', 'Actor (The Dark Knight, 10 Things I Hate About You)', 'Australia', 'male', ['shag', 'curly-fringe'], 'golden-blonde', '#C8A26B', 'Shaggy, curly hair (green and greasy as the Joker).', ['edgy', 'romantic'], ['grunge'], 'Heath Ledger'],
  ['alfonso-ribeiro', 'Alfonso Ribeiro', 'Actor (The Fresh Prince)', 'USA', 'male', ['high-top-fade', 'buzz-cut'], 'jet-black', '#151315', 'A short, neat fade: Carlton.', ['preppy', 'cute'], ['preppy'], 'Alfonso Ribeiro'],
  ['zac-efron', 'Zac Efron', 'Actor (The Greatest Showman, High School Musical)', 'USA', 'male', ['side-swept-bangs', 'textured-crop'], 'chestnut', '#5A3E2B', 'From a swoopy 2000s fringe to a short crop.', ['cute', 'sporty'], ['athleisure'], 'Zac Efron'],
  ['bella-ramsey', 'Bella Ramsey', 'Actor (The Last of Us, Game of Thrones)', 'United Kingdom', 'nonbinary', ['pixie-cut', 'messy-fringe'], 'chestnut', '#5A3E2B', 'Short, messy brown hair.', ['natural', 'cool'], ['streetwear'], 'Bella Ramsey'],
  ['carrie-anne-moss', 'Carrie-Anne Moss', 'Actress (The Matrix)', 'Canada', 'female', ['pixie-cut', 'slick-back'], 'jet-black', '#151315', 'A sleek, slicked-back black crop: Trinity.', ['cool', 'cyber'], ['techwear'], 'Carrie-Anne Moss'],
  ['hugo-weaving', 'Hugo Weaving', 'Actor (The Matrix, V for Vendetta, Lord of the Rings)', 'Australia', 'male', ['slick-back', 'side-part'], 'dark-brown', '#3D2A20', 'Neat, slicked hair: Agent Smith.', ['cool', 'elegant'], ['smart-casual'], 'Hugo Weaving'],
  ['thomas-brodie-sangster', 'Thomas Brodie-Sangster', 'Actor (The Queen\'s Gambit, Love Actually)', 'United Kingdom', 'male', ['curtain-hair', 'messy-fringe'], 'golden-blonde', '#C8A26B', 'Floppy, light hair.', ['cute', 'retro'], ['dark-academia'], 'Thomas Brodie-Sangster'],
  ['shu-qi', 'Shu Qi', 'Actress (The Transporter, The Assassin)', 'Taiwan', 'female', ['long-layers', 'blunt-bangs'], 'jet-black', '#151315', 'Long black hair.', ['elegant', 'cool'], ['minimalist'], 'Shu Qi'],
  ['anya-chalotra', 'Anya Chalotra', 'Actress (The Witcher)', 'United Kingdom', 'female', ['spiral-curls', 'long-layers'], 'jet-black', '#151315', 'Long, dark curls: Yennefer.', ['elegant', 'gothic'], ['gothic'], 'Anya Chalotra'],
  ['freya-allan', 'Freya Allan', 'Actress (The Witcher)', 'United Kingdom', 'female', ['long-layers', 'low-ponytail'], 'platinum-blonde', '#ECE2C2', 'Pale blonde hair: Ciri.', ['natural', 'cool'], ['workwear'], 'Freya Allan'],
  ['tom-hiddleston', 'Tom Hiddleston', 'Actor (Thor, Loki)', 'United Kingdom', 'male', ['slick-back', 'curly-fringe'], 'jet-black', '#151315', 'Black hair slicked long as Loki; short ginger curls off-screen.', ['elegant', 'cool'], ['smart-casual'], 'Tom Hiddleston'],
  ['kate-winslet', 'Kate Winslet', 'Actress (Titanic, Mare of Easttown)', 'United Kingdom', 'female', ['spiral-curls', 'long-layers'], 'copper', '#B5492B', 'Long, curly red hair as Rose.', ['romantic', 'elegant'], ['vintage'], 'Kate Winslet'],
  ['billy-zane', 'Billy Zane', 'Actor (Titanic)', 'USA', 'male', ['slick-back', 'bald'], 'jet-black', '#151315', 'Slicked-back hair in Titanic, shaved since.', ['elegant', 'cool'], ['old-money'], 'Billy Zane'],
  ['val-kilmer', 'Val Kilmer', 'Actor (Top Gun, Batman Forever)', 'USA', 'male', ['surfer-hair', 'textured-crop'], 'golden-blonde', '#C8A26B', 'Spiky blond hair: Iceman.', ['cool', 'retro'], ['vintage'], 'Val Kilmer'],
  ['miles-teller', 'Miles Teller', 'Actor (Top Gun: Maverick, Whiplash)', 'USA', 'male', ['textured-crop', 'crew-cut'], 'chestnut', '#5A3E2B', 'Short hair and a big moustache.', ['retro', 'sporty'], ['vintage'], 'Miles Teller'],
  ['ethan-hawke', 'Ethan Hawke', 'Actor (Training Day, Before Sunrise)', 'USA', 'male', ['tousled-medium', 'slick-back'], 'chestnut', '#5A3E2B', 'Messy, mid-length hair.', ['natural', 'artsy'], ['grunge'], 'Ethan Hawke'],
  ['eric-bana', 'Eric Bana', 'Actor (Troy, Munich)', 'Australia', 'male', ['crew-cut', 'side-part'], 'dark-brown', '#3D2A20', 'Short, neat dark hair.', ['cool', 'natural'], ['smart-casual'], 'Eric Bana'],
  ['kristen-stewart', 'Kristen Stewart', 'Actress (Twilight, Spencer)', 'USA', 'female', ['mullet', 'buzz-cut'], 'platinum-blonde', '#ECE2C2', 'Long brown hair in Twilight, later a bleached mullet or buzz.', ['edgy', 'cool'], ['grunge'], 'Kristen Stewart'],
  ['michelle-williams', 'Michelle Williams', 'Actress (Venom, Brokeback Mountain)', 'USA', 'female', ['pixie-cut'], 'platinum-blonde', '#ECE2C2', 'A short, pale blonde pixie.', ['natural', 'elegant'], ['minimalist'], 'Michelle Williams (actress)'],
  ['dafne-keen', 'Dafne Keen', 'Actress (Logan, His Dark Materials)', 'Spain', 'female', ['long-layers', 'messy-fringe'], 'dark-brown', '#3D2A20', 'Dark, messy hair: X-23.', ['edgy', 'natural'], ['streetwear'], 'Dafne Keen'],
  ['hugh-grant', 'Hugh Grant', 'Actor (Wonka, Notting Hill, Love Actually)', 'United Kingdom', 'male', ['curtain-hair', 'side-part'], 'chestnut', '#5A3E2B', 'Floppy, curtained 90s hair.', ['preppy', 'romantic'], ['old-money'], 'Hugh Grant'],
  ['olivia-colman', 'Olivia Colman', 'Actress (Wonka, The Crown, The Favourite)', 'United Kingdom', 'female', ['bob-cut', 'lob'], 'chestnut', '#5A3E2B', 'A neat brown bob.', ['natural', 'elegant'], ['smart-casual'], 'Olivia Colman'],
  ['rooney-mara', 'Rooney Mara', 'Actress (Lion, The Girl with the Dragon Tattoo)', 'USA', 'female', ['baby-bangs', 'blunt-bangs'], 'jet-black', '#151315', 'Black hair with very short bangs as Lisbeth Salander.', ['gothic', 'edgy'], ['punk', 'minimalist'], 'Rooney Mara'],
  ['sharlto-copley', 'Sharlto Copley', 'Actor (Monkey Man, District 9)', 'South Africa', 'male', ['buzz-cut', 'textured-crop'], 'ash-brown', '#8A7A68', 'Short, cropped hair.', ['natural'], ['workwear'], 'Sharlto Copley'],
  ['ranveer-singh', 'Ranveer Singh', 'Actor (Padmaavat, Gully Boy)', 'India', 'male', ['long-layers-masc', 'pompadour'], 'jet-black', '#151315', 'Long, wild hair as Khilji; bold quiffs off-screen.', ['bold', 'edgy'], ['avant-garde'], 'Ranveer Singh'],
  ['shahid-kapoor', 'Shahid Kapoor', 'Actor (Padmaavat, Kabir Singh)', 'India', 'male', ['quiff', 'tousled-medium'], 'jet-black', '#151315', 'A thick, styled quiff.', ['cool', 'romantic'], ['smart-casual'], 'Shahid Kapoor'],
  ['shah-rukh-khan', 'Shah Rukh Khan', 'Actor (Pathaan, Dilwale Dulhania Le Jayenge)', 'India', 'male', ['rocker-long', 'tousled-medium'], 'jet-black', '#151315', 'Long, thick hair in Pathaan; the classic SRK floppy cut.', ['romantic', 'bold'], ['smart-casual'], 'Shah Rukh Khan'],
  ['john-abraham', 'John Abraham', 'Actor (Pathaan, Dhoom)', 'India', 'male', ['long-layers-masc', 'slick-back'], 'jet-black', '#151315', 'Long hair (Dhoom) or slicked back.', ['bold', 'cool'], ['athleisure'], 'John Abraham'],
  ['ruth-wilson', 'Ruth Wilson', 'Actress (Luther, His Dark Materials)', 'United Kingdom', 'female', ['lob', 'curtain-bangs'], 'dark-brown', '#3D2A20', 'Dark hair with a fringe.', ['cool', 'gothic'], ['minimalist'], 'Ruth Wilson'],
  ['donald-sutherland', 'Donald Sutherland', 'Actor (Klute, The Hunger Games)', 'Canada', 'male', ['side-part', 'shag'], 'silver', '#BDBDC0', 'Long white hair as President Snow; a 70s shag in Klute.', ['elegant', 'retro'], ['old-money'], 'Donald Sutherland'],
  ['jung-ho-yeon', 'HoYeon Jung', 'Model & actress (Squid Game)', 'South Korea', 'female', ['low-ponytail', 'long-layers'], 'jet-black', '#151315', 'Long black hair, often tied back.', ['cool', 'natural'], ['minimalist'], 'Jung Ho-yeon'],
  ['son-ye-jin', 'Son Ye-jin', 'Actress (Crash Landing on You)', 'South Korea', 'female', ['long-layers', 'beach-waves'], 'chestnut', '#5A3E2B', 'Long, soft brown waves.', ['elegant', 'romantic'], ['old-money'], 'Son Ye-jin'],
  ['seo-ji-hye', 'Seo Ji-hye', 'Actress (Crash Landing on You)', 'South Korea', 'female', ['lob', 'long-layers'], 'jet-black', '#151315', 'Sleek dark hair.', ['elegant'], ['smart-casual'], 'Seo Ji-hye'],
  ['kim-go-eun', 'Kim Go-eun', 'Actress (Goblin, Exhuma)', 'South Korea', 'female', ['bob-cut', 'see-through-bangs'], 'jet-black', '#151315', 'A soft bob with see-through bangs.', ['cute', 'natural'], ['k-fashion'], 'Kim Go-eun'],
  ['lee-dong-wook', 'Lee Dong-wook', 'Actor (Goblin)', 'South Korea', 'male', ['comma-hair', 'side-part'], 'jet-black', '#151315', 'Neat, swept hair: the Grim Reaper.', ['elegant', 'cool'], ['smart-casual'], 'Lee Dong-wook'],
  ['ku-hye-sun', 'Ku Hye-sun', 'Actress (Boys Over Flowers)', 'South Korea', 'female', ['long-layers', 'see-through-bangs'], 'jet-black', '#151315', 'Long dark hair with light bangs.', ['cute', 'natural'], ['k-fashion'], 'Ku Hye-sun'],
  ['kim-hyun-joong', 'Kim Hyun-joong', 'Singer & actor (Boys Over Flowers)', 'South Korea', 'male', ['tousled-medium', 'curtain-hair'], 'caramel', '#B8865A', 'Soft, lighter hair: Ji-hoo.', ['romantic', 'cool'], ['k-fashion'], 'Kim Hyun-joong'],
  ['kim-da-mi', 'Kim Da-mi', 'Actress (Itaewon Class, The Witch)', 'South Korea', 'female', ['bob-cut', 'choppy-bob'], 'snow-white', '#E4E6EC', 'A short, choppy bleached bob as Jo Yi-seo.', ['edgy', 'cool'], ['streetwear'], 'Kim Da-mi'],
  ['ma-dong-seok', 'Ma Dong-seok', 'Actor (Train to Busan, The Roundup)', 'South Korea', 'male', ['crew-cut', 'buzz-cut'], 'jet-black', '#151315', 'A short, no-fuss crop.', ['bold'], ['workwear'], 'Ma Dong-seok'],
  ['jung-yu-mi', 'Jung Yu-mi', 'Actress (Train to Busan, Kim Ji-young: Born 1982)', 'South Korea', 'female', ['lob', 'long-layers'], 'jet-black', '#151315', 'Soft dark hair.', ['natural', 'cute'], ['k-fashion'], 'Jung Yu-mi'],
  ['ohm-pawat', 'Ohm Pawat', 'Actor (Bad Buddy)', 'Thailand', 'male', ['comma-hair', 'two-block'], 'jet-black', '#151315', 'Neat, swept black hair.', ['cute', 'cool'], ['k-fashion'], 'Pawat Chittsawangdee'],
  ['gulf-kanawut', 'Gulf Kanawut', 'Actor (TharnType)', 'Thailand', 'male', ['two-block', 'messy-fringe'], 'jet-black', '#151315', 'Soft, short black hair.', ['cute', 'natural'], ['k-fashion'], 'Kanawut Traipipattanapong'],
  ['yaya-urassaya', 'Urassaya Sperbund', 'Actress (Kleun Cheewit, Khun Chai Puttipong)', 'Thailand', 'female', ['long-layers', 'beach-waves'], 'dark-brown', '#3D2A20', 'Long, glossy waves: Yaya.', ['elegant', 'romantic'], ['old-money'], 'Urassaya Sperbund'],
  ['witwisit-hiranyawongkul', 'Witwisit Hiranyawongkul', 'Singer & actor (The Love of Siam)', 'Thailand', 'male', ['mushroom-cut', 'curtain-hair'], 'jet-black', '#151315', 'A soft 2000s mop.', ['cute', 'artsy'], ['preppy'], 'Witwisit Hiranyawongkul'],
];
const FILMS = {
  'brad-pitt': ['12 Years a Slave'], 'tony-leung-chiu-wai': ['Chungking Express', 'Red Cliff'], 'dwayne-johnson': ['Fast & Furious'],
  'timothee-chalamet': ['Dune: Part Two'], 'zendaya': ['Dune: Part Two', 'The Greatest Showman'], 'chris-hemsworth': ['Furiosa'],
  'henry-cavill': ['Mission: Impossible'], 'tom-hardy': ['Peaky Blinders'], 'anya-taylor-joy': ['Peaky Blinders'],
  'natalie-portman': ['Thor'], 'bright-vachirawit': ['F4 Thailand'], 'win-metawin': ['F4 Thailand'], 'mario-maurer': ['Crazy Little Thing Called Love'],
  'jason-momoa': ['Fast & Furious'], 'florence-pugh': ['Dune: Part Two'], 'rebecca-ferguson': ['Dune'],
};
const seed = JSON.parse(fs.readFileSync(SEED, 'utf8'));
const have = new Set(seed.map((x) => x.id));
let n = 0, f = 0;
for (const [id, name, knownFor, country, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wiki] of ROWS) {
  if (have.has(id)) continue;
  seed.push({ id, name, kind: 'irl', knownFor, country, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wiki });
  have.add(id);
  n++;
}
for (const e of seed) {
  const add = FILMS[e.id];
  if (!add) continue;
  const m = e.knownFor.match(/^(.*?)\((.*)\)\s*$/);
  if (!m) { console.warn(`! ${e.id}: knownFor has no film list: ${e.knownFor}`); continue; }
  const films = m[2].split(/\s*,\s*/);
  for (const film of add) if (!films.includes(film)) { films.push(film); f++; }
  e.knownFor = `${m[1].trim()} (${films.join(', ')})`;
}
for (const id of Object.keys(FILMS)) if (!have.has(id)) console.warn(`! FILMS: no entry ${id}`);
fs.writeFileSync(SEED, JSON.stringify(seed, null, 2) + '\n');
console.log(`added ${n} actors, ${f} films to existing actors; seed now ${seed.length}`);
