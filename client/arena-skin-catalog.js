const art = new URL("./art/environment/", import.meta.url);
const phase = (lighting, ambient, brightness, saturation, light) => ({ lighting, ambient, brightness, saturation, light });

function skin(name, slug, benchName, board, stone, trim, prep, combat) {
  return {
    name, art: new URL(`arena-skins/${slug}.webp`, art).href,
    benchName, benchArt: new URL(`arena-skins/benches/${slug}.webp`, art).href,
    board, stone, trim, prep, combat,
  };
}

export const DEFAULT_ARENA_SKIN = "verdant";
export const ARENA_SKINS = Object.freeze({
  verdant: {
    name: "Verdant Blossom Terrace",
    benchName: "Original stone bench",
    art: new URL("verdant-blossom-terrace.webp", art).href,
    prep: phase("Terrace daylight", "Blossom petals · Waterfalls", 1, 1, 0xffe3b5),
    combat: phase("Terrace daylight", "Blossom petals · Waterfalls", 1, 1, 0xffe3b5),
  },
  ember: skin("Emberglass Caldera", "emberglass-caldera", "Basalt Forge", [[.254,.382],[.728,.382],[.848,.782],[.151,.782]],
    0x59403a, 0xc67e43,
    phase("Copper sunset", "Rising embers · Flowing lava", 1.04, .96, 0xffcb8b),
    phase("Amber beacon flare", "Lava ribbons · Ember gusts", .82, 1.12, 0xffba65)),
  moon: skin("Moonwake Observatory", "moonwake-observatory", "Armillary Walk", [[.249,.401],[.739,.401],[.842,.751],[.143,.751]],
    0x4c5776, 0x88cbd1,
    phase("Silver-blue moonlight", "Rolling surf · Sea mist", 1.02, .93, 0xb7d5ff),
    phase("Teal lighthouse sweep", "Glowing breakers · Sea mist", .86, 1.20, 0x9ff4e8)),
  frost: skin("Frostspire Sanctuary", "frostspire-sanctuary", "Aurora Steps", [[.287,.406],[.717,.406],[.86,.782],[.129,.782]],
    0x6d728e, 0xc8c1ed,
    phase("Blue hour with warm lanterns", "Snow flurries · Soft aurora", 1.03, .92, 0xcfe6ff),
    phase("Violet ward light", "Aurora ribbons · Frost gusts", .87, 1.14, 0xd9c6ff)),
  dune: skin("Sunspire Caravanserai", "sunspire-caravanserai", "Turquoise Arcade", [[.255,.403],[.749,.403],[.898,.815],[.106,.815]],
    0xa56843, 0x82c6b9,
    phase("Honey-gold sunlight", "Windblown sand · Palm shadows", 1.05, .96, 0xffe2ac),
    phase("Bronze mirror flares", "Sand gusts · Glints of sunlight", .91, 1.12, 0xffdc91)),
  jade: skin("Jade Canopy Ruins", "jade-canopy-ruins", "Mossstone Inlay", [[.251,.390],[.741,.390],[.879,.805],[.119,.805]],
    0x4f6250, 0x92b37a,
    phase("Sun through the canopy", "Falling water · Fireflies", 1.02, .94, 0xe9f8bb),
    phase("Rain-darkened jade", "Rain showers · Waterfall spray", .82, 1.11, 0xb0efc7)),
  rail: skin("Neon Junction", "neon-junction", "Platform Line", [[.254,.393],[.746,.393],[.893,.795],[.108,.795]],
    0x435571, 0x77d6ed,
    phase("Cool station lighting", "Passing trains · Neon glow", 1.05, .95, 0xb5e2ff),
    phase("Cyan and magenta rail lights", "Passing trains · Racing edge lights", .89, 1.18, 0x85f0ff)),
  rose: skin("Roseglass Grotto", "roseglass-grotto", "Prism Ledge", [[.251,.386],[.750,.386],[.887,.801],[.115,.801]],
    0x72536c, 0xd8a6de,
    phase("Pearlescent daylight", "Floating motes · Gem glints", 1.03, .93, 0xffd9f0),
    phase("Rose and violet crystal light", "Prismatic rays · Crystal pulses", .87, 1.14, 0xffd4f9)),
});

export function normalizeArenaSkin(id) {
  return typeof id === "string" && Object.hasOwn(ARENA_SKINS, id) ? id : DEFAULT_ARENA_SKIN;
}
