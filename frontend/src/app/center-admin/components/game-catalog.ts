// Catalog of station / game types found in Indian gaming cafes, cue-sports parlours,
// family entertainment centres and sports turfs. Rates are suggested starting prices in INR
// (owners can change them per station). `model` picks the 3D model used on the Live Floor.

export type GameModel =
  | "console"
  | "pc"
  | "vr"
  | "sim"
  | "pool"
  | "board"
  | "tabletennis"
  | "gametable"
  | "arcade"
  | "court"
  | "lane"
  | "room";

export type GameCategory =
  | "Consoles"
  | "PC & Esports"
  | "VR & Simulators"
  | "Cue Sports"
  | "Table & Board Games"
  | "Arcade"
  | "Courts & Turfs"
  | "Rooms & Experiences";

export interface GameType {
  /** Saved as the station's type. */
  type: string;
  /** Short prefix for auto-naming stations, e.g. "PS5" -> "PS5 3". */
  short: string;
  category: GameCategory;
  model: GameModel;
  halfHourInr: number;
  hourlyInr: number;
  specs: string;
  /** Extra words people may search with. */
  keywords: string;
}

export const GAME_CATEGORIES: GameCategory[] = [
  "Consoles",
  "PC & Esports",
  "VR & Simulators",
  "Cue Sports",
  "Table & Board Games",
  "Arcade",
  "Courts & Turfs",
  "Rooms & Experiences",
];

export const GAME_CATALOG: GameType[] = [
  // Consoles
  { type: "PS5", short: "PS5", category: "Consoles", model: "console", halfHourInr: 80, hourlyInr: 150, specs: "4K TV • 2 DualSense controllers", keywords: "playstation 5 sony fifa fc gta cod" },
  { type: "PS4", short: "PS4", category: "Consoles", model: "console", halfHourInr: 60, hourlyInr: 100, specs: "Full HD TV • 2 DualShock 4", keywords: "playstation 4 sony" },
  { type: "Xbox Series X", short: "Xbox", category: "Consoles", model: "console", halfHourInr: 80, hourlyInr: 150, specs: "4K TV • 2 controllers", keywords: "microsoft xbox series s game pass" },
  { type: "Xbox One", short: "Xbox", category: "Consoles", model: "console", halfHourInr: 60, hourlyInr: 100, specs: "Full HD TV • 2 controllers", keywords: "microsoft" },
  { type: "Nintendo Switch", short: "Switch", category: "Consoles", model: "console", halfHourInr: 60, hourlyInr: 100, specs: "TV dock • 2 Joy-Con pairs", keywords: "mario kart smash nintendo" },
  { type: "Retro Console", short: "Retro", category: "Consoles", model: "console", halfHourInr: 30, hourlyInr: 50, specs: "Classic games collection", keywords: "ps2 ps3 sega nes old" },

  // PC & Esports
  { type: "Gaming PC", short: "PC", category: "PC & Esports", model: "pc", halfHourInr: 30, hourlyInr: 50, specs: "RTX GPU • 144Hz monitor", keywords: "pc computer valorant csgo cs2 bgmi free fire" },
  { type: "Pro Esports PC", short: "Pro PC", category: "PC & Esports", model: "pc", halfHourInr: 50, hourlyInr: 90, specs: "RTX 4070+ • 240Hz • pro peripherals", keywords: "esports high end tournament" },
  { type: "Streaming Booth", short: "Booth", category: "PC & Esports", model: "pc", halfHourInr: 150, hourlyInr: 250, specs: "PC • camera • mic • lighting", keywords: "stream youtube creator studio" },
  { type: "Mobile Gaming Pod", short: "Mobile", category: "PC & Esports", model: "pc", halfHourInr: 30, hourlyInr: 50, specs: "Phone cooler • headset • fast Wi-Fi", keywords: "bgmi free fire cod mobile phone" },

  // VR & Simulators
  { type: "VR Headset", short: "VR", category: "VR & Simulators", model: "vr", halfHourInr: 150, hourlyInr: 250, specs: "Meta Quest • room-scale play area", keywords: "virtual reality oculus quest" },
  { type: "VR Motion Simulator", short: "VR Sim", category: "VR & Simulators", model: "vr", halfHourInr: 200, hourlyInr: 350, specs: "9D motion chair • VR headset", keywords: "9d 360 roller coaster egg chair" },
  { type: "Racing Simulator", short: "Sim", category: "VR & Simulators", model: "sim", halfHourInr: 150, hourlyInr: 250, specs: "Wheel • pedals • triple screens", keywords: "racing sim f1 forza gran turismo wheel rig" },
  { type: "Flight Simulator", short: "Flight", category: "VR & Simulators", model: "sim", halfHourInr: 200, hourlyInr: 350, specs: "Yoke • throttle • triple screens", keywords: "plane aircraft msfs" },
  { type: "Cricket Simulator", short: "Cricket", category: "VR & Simulators", model: "court", halfHourInr: 300, hourlyInr: 500, specs: "Bowling machine • projected stadium", keywords: "cricket net batting bowling machine simulator" },

  // Cue sports
  { type: "Pool Table", short: "Pool", category: "Cue Sports", model: "pool", halfHourInr: 100, hourlyInr: 180, specs: "7ft/8ft slate • 8-ball", keywords: "8 ball 9 ball billiards cue" },
  { type: "Snooker", short: "Snooker", category: "Cue Sports", model: "pool", halfHourInr: 150, hourlyInr: 280, specs: "12ft championship table", keywords: "snooker cue full size" },
  { type: "Mini Snooker", short: "Mini Snooker", category: "Cue Sports", model: "pool", halfHourInr: 100, hourlyInr: 180, specs: "8ft/10ft snooker table", keywords: "small snooker" },
  { type: "Billiards", short: "Billiards", category: "Cue Sports", model: "pool", halfHourInr: 120, hourlyInr: 220, specs: "English billiards table", keywords: "english billiards cue" },

  // Table & board games
  { type: "Carrom", short: "Carrom", category: "Table & Board Games", model: "board", halfHourInr: 40, hourlyInr: 70, specs: "Tournament board • 4 players", keywords: "carrom board striker" },
  { type: "Chess", short: "Chess", category: "Table & Board Games", model: "board", halfHourInr: 30, hourlyInr: 50, specs: "Tournament board • clock", keywords: "chess board clock" },
  { type: "Ludo", short: "Ludo", category: "Table & Board Games", model: "board", halfHourInr: 30, hourlyInr: 50, specs: "Ludo board • 4 players", keywords: "ludo king board" },
  { type: "Board Game Table", short: "Board", category: "Table & Board Games", model: "board", halfHourInr: 60, hourlyInr: 100, specs: "Monopoly, UNO, Jenga & more", keywords: "monopoly uno jenga cards cafe" },
  { type: "Table Tennis", short: "TT", category: "Table & Board Games", model: "tabletennis", halfHourInr: 80, hourlyInr: 150, specs: "Full-size table • 2 bats", keywords: "ping pong tt table tennis" },
  { type: "Foosball", short: "Foosball", category: "Table & Board Games", model: "gametable", halfHourInr: 60, hourlyInr: 100, specs: "4-player foosball table", keywords: "table football soccer foosball" },
  { type: "Air Hockey", short: "Air Hockey", category: "Table & Board Games", model: "gametable", halfHourInr: 60, hourlyInr: 100, specs: "2-player air hockey", keywords: "air hockey puck" },
  { type: "Shuffleboard", short: "Shuffle", category: "Table & Board Games", model: "gametable", halfHourInr: 60, hourlyInr: 100, specs: "Table shuffleboard", keywords: "shuffle puck" },
  { type: "Darts", short: "Darts", category: "Table & Board Games", model: "room", halfHourInr: 50, hourlyInr: 80, specs: "Electronic dartboard", keywords: "dart board" },

  // Arcade
  { type: "Arcade Machine", short: "Arcade", category: "Arcade", model: "arcade", halfHourInr: 50, hourlyInr: 80, specs: "Classic cabinet • 2 players", keywords: "arcade cabinet tekken street fighter coin" },
  { type: "Basketball Arcade", short: "Hoops", category: "Arcade", model: "arcade", halfHourInr: 50, hourlyInr: 80, specs: "Hoop shooting machine", keywords: "basketball hoop shoot" },
  { type: "Dance Machine", short: "Dance", category: "Arcade", model: "arcade", halfHourInr: 60, hourlyInr: 100, specs: "Dance pad • music game", keywords: "dance dance revolution ddr pump" },
  { type: "Bowling Lane", short: "Lane", category: "Arcade", model: "lane", halfHourInr: 300, hourlyInr: 500, specs: "Lane • shoes • auto scoring", keywords: "bowling ten pin lane" },
  { type: "Mini Bowling", short: "Mini Bowl", category: "Arcade", model: "lane", halfHourInr: 100, hourlyInr: 180, specs: "Short lane • light balls", keywords: "mini bowling kids" },

  // Courts & turfs
  { type: "Box Cricket Turf", short: "Turf", category: "Courts & Turfs", model: "court", halfHourInr: 600, hourlyInr: 1000, specs: "Netted turf • floodlights", keywords: "cricket turf box ground" },
  { type: "Futsal Turf", short: "Futsal", category: "Courts & Turfs", model: "court", halfHourInr: 600, hourlyInr: 1000, specs: "5-a-side turf • floodlights", keywords: "football soccer 5 a side turf" },
  { type: "Badminton Court", short: "Badminton", category: "Courts & Turfs", model: "court", halfHourInr: 200, hourlyInr: 350, specs: "Wooden/synthetic court", keywords: "badminton shuttle court" },
  { type: "Pickleball Court", short: "Pickleball", category: "Courts & Turfs", model: "court", halfHourInr: 250, hourlyInr: 400, specs: "Outdoor/indoor court • paddles", keywords: "pickleball paddle" },
  { type: "Basketball Court", short: "Court", category: "Courts & Turfs", model: "court", halfHourInr: 300, hourlyInr: 500, specs: "Half/full court", keywords: "basketball hoop court" },

  // Rooms & experiences
  { type: "Private Gaming Room", short: "Room", category: "Rooms & Experiences", model: "room", halfHourInr: 300, hourlyInr: 500, specs: "Big screen • console • sofa", keywords: "private room party vip lounge" },
  { type: "Party Room", short: "Party", category: "Rooms & Experiences", model: "room", halfHourInr: 500, hourlyInr: 900, specs: "Birthday • group bookings", keywords: "birthday party room group" },
  { type: "Karaoke Room", short: "Karaoke", category: "Rooms & Experiences", model: "room", halfHourInr: 300, hourlyInr: 500, specs: "Mic • screen • speakers", keywords: "karaoke singing music" },
  { type: "Laser Tag Arena", short: "Laser Tag", category: "Rooms & Experiences", model: "room", halfHourInr: 250, hourlyInr: 400, specs: "Per-player vests", keywords: "laser tag shooting" },
  { type: "Escape Room", short: "Escape", category: "Rooms & Experiences", model: "room", halfHourInr: 400, hourlyInr: 700, specs: "60-minute puzzle room", keywords: "escape puzzle mystery" },
  { type: "Trampoline Park", short: "Trampoline", category: "Rooms & Experiences", model: "court", halfHourInr: 250, hourlyInr: 400, specs: "Per-person jump zone", keywords: "trampoline jump kids" },
];

const BY_TYPE = new Map(GAME_CATALOG.map((g) => [g.type.toLowerCase(), g]));

/** Finds a catalog entry for a saved station type; tolerant of older free-text types. */
export function findGameType(stationType: string): GameType | undefined {
  const t = stationType.trim().toLowerCase();
  if (!t) return undefined;
  const exact = BY_TYPE.get(t);
  if (exact) return exact;
  // Older stations were saved with short names like "PC", "VR" or "Billiards".
  const legacy: Record<string, string> = {
    pc: "gaming pc",
    vr: "vr headset",
    pool: "pool table",
    "8 ball": "pool table",
    sim: "racing simulator",
    "sim racing": "racing simulator",
    xbox: "xbox series x",
    switch: "nintendo switch",
    tt: "table tennis",
    "ping pong": "table tennis",
    turf: "box cricket turf",
    bowling: "bowling lane",
  };
  if (legacy[t]) return BY_TYPE.get(legacy[t]);
  return GAME_CATALOG.find((g) => t.includes(g.short.toLowerCase()) || g.keywords.split(" ").includes(t));
}

/** Ranked search over name, category and keywords. Empty query returns everything. */
export function searchGameTypes(query: string): GameType[] {
  const q = query.trim().toLowerCase();
  if (!q) return GAME_CATALOG;
  const words = q.split(/\s+/);
  return GAME_CATALOG.map((g) => {
    const name = g.type.toLowerCase();
    const hay = `${name} ${g.short.toLowerCase()} ${g.category.toLowerCase()} ${g.keywords}`;
    if (!words.every((w) => hay.includes(w))) return { g, score: -1 };
    const score = name.startsWith(q) ? 3 : name.includes(q) ? 2 : 1;
    return { g, score };
  })
    .filter((r) => r.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.g);
}

/** Next free auto-name for a type, e.g. "PS5 3" when "PS5 1" and "PS5 2" exist. */
export function suggestStationName(game: GameType | undefined, typed: string, existingNames: string[]): string {
  const prefix = game?.short || typed.trim() || "Station";
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  let n = 1;
  while (taken.has(`${prefix} ${n}`.toLowerCase())) n += 1;
  return `${prefix} ${n}`;
}
