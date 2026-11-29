// Theme definitions. Add more here, then point THEME_NAME at it in config.js.

const DEFAULT_THEME = {
  id: 'default',

  // Colors
  colors: {
    cream: '#f4ede0',
    creamDark: '#ebe2d2',
    espresso: '#2a1810',
    espressoLight: '#4a2e1f',
    copper: '#b8743d',
    copperDark: '#8f5526',
    paper: '#fbf7ee',
    ice: '#5a8ea8',
    accent: '#b8743d',
    danger: '#c25555',
    // Primary CTA button (Place Order, Confirm, Add, etc.)
    ctaBg: '#2a1810',
    ctaText: '#f4ede0',
    hotColor: '#8f5526',
    // Selected state (drink picker, open-order cards)
    selectedBg: '#2a1810',  // espresso
    selectedText: '#f4ede0', // cream
    starfield: false,
    leaves: false,
    snow: false,
    // Featured (seasonal) drink card
    featuredBg: 'linear-gradient(135deg, #b8743d 0%, #8f5526 100%)',
    featuredText: '#fbf7ee',
    featuredGlow: '#b8743d',
  },

  // Fonts
  fontsLink:
    'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap',
  serifFont: "'Fraunces', serif",
  sansFont: "'DM Sans', sans-serif",
  monoFont: "'JetBrains Mono', monospace",

  // Copy
  brandName: 'Caffè',
  tagline: 'Est. Today',
  heroPre: '— The Menu',
  heroLine: ['Build your ', 'perfect', ' shot.'],
  brewingLabel: 'BREWING...',
  ownerHeroPre: '— Owner panel',
  ownerHeroLine: ['Curate the ', 'menu', '.'],
  notifyTitle: 'New order ☕',

  // Per-theme drinks added to the base list. Set [] for none.
  // Same shape as ESPRESSO_BASES: { id, name, desc, group, temps }
  exclusiveDrinks: [],
};

const STAR_WARS_THEME = {
  id: 'starwars',

  // Dark theme: surfaces are dark, "espresso" semantically means
  // the high-contrast text color (so it's now near-white, not black).
  colors: {
    paper: '#06060d',          // page background — deep space
    cream: '#16161f',          // panel surface
    creamDark: '#1f1f2c',      // raised panel / hover
    espresso: '#f0e6c8',       // PRIMARY TEXT — warm parchment cream
    espressoLight: '#c9bfa6',  // secondary text
    copper: '#ffb700',         // lightsaber gold — selected chips
    copperDark: '#ffd95a',     // bright gold accents (italic emphasis)
    ice: '#3ea6ff',            // lightsaber blue — Jedi (iced)
    accent: '#ffb700',
    danger: '#ff2e2e',         // sith red
    sithRed: '#ff2e2e',        // for the hot button
    starfield: true,           // signal to App.jsx to render starfield
    // Primary CTA — gold so it pops against deep space
    ctaBg: '#ffb700',
    ctaText: '#06060d',
    hotColor: '#ff2e2e', // sith red lightsaber
    // Selected drink — gold-bordered dark panel for stark contrast
    selectedBg: '#2a2418',     // dark olive-brown (raised gold-tinted panel)
    selectedText: '#ffb700',   // bright gold
    leaves: false,
    snow: false,
    featuredBg: 'linear-gradient(135deg, #ffb700 0%, #c98a00 100%)',
    featuredText: '#06060d',
    featuredGlow: '#ffb700',
  },

  fontsLink:
    'https://fonts.googleapis.com/css2?family=Orbitron:wght@500;700;900&family=Russo+One&family=Inter:wght@400;500;600&family=Share+Tech+Mono&display=swap',
  serifFont: "'Orbitron', sans-serif",   // distinct sci-fi display
  sansFont: "'Inter', sans-serif",
  monoFont: "'Share Tech Mono', monospace",

  brandName: 'CANTINA',
  tagline: 'A long time ago...',
  heroPre: '— Episode IV · The Holomenu',
  heroLine: ['These are the brews you ', 'are', ' looking for.'],
  brewingLabel: 'JUMPING TO LIGHTSPEED...',
  ownerHeroPre: '— Imperial Archives',
  ownerHeroLine: ['Curate the ', 'galaxy', '.'],
  notifyTitle: 'A new order has awakened ⚔️',

  exclusiveDrinks: [
    {
      id: 'darkside',
      name: 'The Dark Side',
      desc: 'Triple ristretto, dark chocolate, black sea salt, smoke',
      group: 'milk',
      temps: ['hot', 'iced'],
    },
    {
      id: 'jedi',
      name: 'Jedi Mind Trick',
      desc: 'Honey-vanilla latte with cardamom and orange peel',
      group: 'milk',
      temps: ['hot', 'iced'],
    },
    {
      id: 'bluemilk',
      name: 'Blue Milk',
      desc: 'Cold oat milk, blueberry, almond — caffeine-free',
      group: 'milk',
      temps: ['iced'],
    },
    {
      id: 'wookiee',
      name: 'The Wookiee',
      desc: 'Quad-shot mocha with hazelnut and toasted marshmallow',
      group: 'milk',
      temps: ['hot'],
    },
    {
      id: 'tatooine',
      name: 'Twin Suns of Tatooine',
      desc: 'Iced double shot, salted caramel, orange zest',
      group: 'milk',
      temps: ['iced'],
    },
  ],
};

const FOURTH_OF_JULY_THEME = {
  id: 'fourthofjuly',

  // Night-sky theme: deep navy surfaces, bright text, red/white/blue accents.
  // Like Star Wars, "espresso" semantically means the high-contrast text color.
  colors: {
    paper: '#0a1633',          // page background — twilight navy sky
    cream: '#122047',          // panel surface
    creamDark: '#1a2c5e',      // raised panel / hover
    espresso: '#f4f7ff',       // PRIMARY TEXT — bright star white
    espressoLight: '#aebbe0',  // secondary text
    copper: '#e23b4e',         // firework red — selected chips / accents
    copperDark: '#ff5a6a',     // bright red (italic emphasis)
    ice: '#5b8def',            // sparkler blue — Jedi/iced indicator
    accent: '#e23b4e',
    danger: '#e23b4e',         // firework red
    fireworks: true,           // signal to App.jsx to render the fireworks layer
    leaves: false,
    snow: false,
    featuredBg: 'linear-gradient(135deg, #e23b4e 0%, #5b8def 100%)',
    featuredText: '#ffffff',
    featuredGlow: '#e23b4e',
    // Primary CTA — bold red so it pops against the navy night
    ctaBg: '#cf2d3f',
    ctaText: '#ffffff',
    hotColor: '#e23b4e',       // red
    // Selected drink — solid red with white text for a star-spangled pop
    selectedBg: '#cf2d3f',
    selectedText: '#ffffff',
  },

  fontsLink:
    'https://fonts.googleapis.com/css2?family=Rye&family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap',
  serifFont: "'Rye', serif",   // vintage Americana poster display
  sansFont: "'DM Sans', sans-serif",
  monoFont: "'JetBrains Mono', monospace",

  brandName: 'Liberty Caffè',
  tagline: 'Land of the free refills',
  heroPre: '— The 4th of July Menu',
  heroLine: ['Pour yourself some ', 'liberty', '.'],
  brewingLabel: 'LIGHTING THE FUSE...',
  ownerHeroPre: '— Owner panel',
  ownerHeroLine: ['Curate the ', 'celebration', '.'],
  notifyTitle: 'New order 🎆',

  exclusiveDrinks: [],
};

const AUTUMN_THEME = {
  id: 'autumn',

  colors: {
    paper: '#fbf3e6',          // warm parchment page
    cream: '#f6e8d3',          // card surface
    creamDark: '#ecd8b8',      // raised / hover
    espresso: '#3b2113',       // primary text — deep roast
    espressoLight: '#6b3f22',
    copper: '#c4612d',         // burnt orange — selected chips
    copperDark: '#8a3b12',     // rust — italic accents, labels
    ice: '#5f8a9e',            // cool overcast blue for iced
    accent: '#c4612d',
    danger: '#b8433a',
    ctaBg: '#7a2e12',          // deep rust CTA
    ctaText: '#fbf3e6',
    hotColor: '#b5451b',
    selectedBg: '#5a2b12',
    selectedText: '#fbe9d0',
    starfield: false,
    leaves: true,              // signal to App.jsx to render falling leaves
    snow: false,
    featuredBg: 'linear-gradient(135deg, #e07a2f 0%, #b8451b 60%, #8a2f12 100%)',
    featuredText: '#fff3e0',
    featuredGlow: '#e07a2f',
  },

  fontsLink:
    'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap',
  serifFont: "'Fraunces', serif",
  sansFont: "'DM Sans', sans-serif",
  monoFont: "'JetBrains Mono', monospace",

  brandName: 'Caffè',
  tagline: 'Autumn edition',
  heroPre: '— The Harvest Menu',
  heroLine: ['Cozy up with a ', 'warm', ' cup.'],
  brewingLabel: 'STEEPING...',
  ownerHeroPre: '— Owner panel',
  ownerHeroLine: ['Curate the ', 'harvest', '.'],
  notifyTitle: 'New order 🍂',

  exclusiveDrinks: [],
};

const CHRISTMAS_THEME = {
  id: 'christmas',

  // Dark evergreen night so the white snow reads. Like Star Wars,
  // "espresso" is the light text color here.
  colors: {
    paper: '#0d2118',          // deep evergreen night
    cream: '#163324',          // card surface
    creamDark: '#1d3f2d',      // raised / hover
    espresso: '#f7f0e3',       // PRIMARY TEXT — warm snow white
    espressoLight: '#c8d5c9',
    copper: '#e0b354',         // tinsel gold — selected chips
    copperDark: '#f0cd78',     // bright gold accents, labels
    ice: '#9fd6ff',
    accent: '#e0b354',
    danger: '#ff6b5e',
    ctaBg: '#c8202e',          // Santa red
    ctaText: '#fff7ec',
    hotColor: '#ff6b4a',
    selectedBg: '#7e1520',     // cranberry
    selectedText: '#fff2e0',
    starfield: false,
    leaves: false,
    snow: true,                // signal to App.jsx to render falling snow + holiday easter eggs
    featuredBg: 'repeating-linear-gradient(135deg, #b3121f 0px, #b3121f 14px, #c8202e 14px, #c8202e 28px)',
    featuredText: '#fffaf3',
    featuredGlow: '#e8323f',
  },

  fontsLink:
    'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap',
  serifFont: "'Fraunces', serif",
  sansFont: "'DM Sans', sans-serif",
  monoFont: "'JetBrains Mono', monospace",

  brandName: 'Caffè',
  tagline: 'Holiday edition',
  heroPre: '— The Holiday Menu',
  heroLine: ['Pour yourself some ', 'cheer', '.'],
  brewingLabel: 'CHECKING IT TWICE...',
  ownerHeroPre: "— Santa's workshop",
  ownerHeroLine: ['Curate the ', 'cheer', '.'],
  notifyTitle: 'New order 🎄',

  exclusiveDrinks: [],
};

const THEMES = {
  default: DEFAULT_THEME,
  starwars: STAR_WARS_THEME,
  fourthofjuly: FOURTH_OF_JULY_THEME,
  autumn: AUTUMN_THEME,
  christmas: CHRISTMAS_THEME,
};

export function getTheme(name) {
  return THEMES[name] || DEFAULT_THEME;
}
