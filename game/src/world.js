// Sundara Isles — world data: one big island, five regions, roads that
// actually connect the towns, landmarks, quest givers and collectables.
// Everything is placed by hand or by a seeded scatter so the island is the
// same for every player and every screenshot.
// Revision: lantern route order follows the road network west to east.

export const WORLD = { w: 4200, h: 3000 };

// Deterministic RNG so trees/rocks/flowers never move between runs.
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Island silhouette: a blobby coast made of overlapping ellipses. A point is
// land when it sits inside any ellipse (with a soft edge for beaches).
const BLOBS = [
  [2100, 1500, 1750, 1180], [1100, 1100, 950, 720], [3200, 1050, 900, 680],
  [1250, 2150, 980, 700], [3150, 2100, 950, 720], [2100, 700, 900, 520],
  [2100, 2350, 1000, 560],
];
export function landness(x, y) {
  let best = -1;
  for (const [cx, cy, rx, ry] of BLOBS) {
    const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
    best = Math.max(best, 1 - d);
  }
  return best; // >0.06 grass, 0..0.06 beach, <0 sea
}
export const isLand = (x, y) => landness(x, y) > 0.005;
export const isDeepWater = (x, y) => landness(x, y) < -0.05;

// Regions tint the ground and name the place you are standing in.
export const REGIONS = [
  { name: 'Ember Highlands', x: 3150, y: 800, r: 780, tint: '#8a6a4a', grass: '#a8895c' },
  { name: 'Whisperwood', x: 1050, y: 1000, r: 820, tint: '#2e5d3a', grass: '#3f7a4c' },
  { name: 'Sunmeadow Vale', x: 2100, y: 1600, r: 900, tint: '#6f9a44', grass: '#84b356' },
  { name: 'Mistral Coast', x: 1200, y: 2250, r: 800, tint: '#5d8a6a', grass: '#74a37e' },
  { name: 'Duskfen Marsh', x: 3250, y: 2200, r: 780, tint: '#4a5d4f', grass: '#5f7563' },
];
export function regionAt(x, y) {
  let best = REGIONS[2], bd = 1e18;
  for (const r of REGIONS) {
    const d = (x - r.x) ** 2 + (y - r.y) ** 2;
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}

// Towns and landmarks. `kind` drives the drawing; `label` shows on the map.
export const PLACES = [
  { id: 'lanternwick', name: 'Lanternwick', kind: 'town', x: 2050, y: 1750, r: 210 },
  { id: 'portmistral', name: 'Port Mistral', kind: 'port', x: 980, y: 2380, r: 180 },
  { id: 'emberfall', name: 'Emberfall Forge', kind: 'forge', x: 3220, y: 880, r: 170 },
  { id: 'whispergate', name: 'Whispergate', kind: 'ruin', x: 980, y: 860, r: 150 },
  { id: 'duskfen', name: 'Duskfen Village', kind: 'village', x: 3300, y: 2280, r: 170 },
  { id: 'beacon', name: 'The First Beacon', kind: 'beacon', x: 2150, y: 620, r: 130 },
  { id: 'falls', name: 'Sundara Falls', kind: 'falls', x: 1650, y: 1050, r: 140 },
  { id: 'stones', name: 'Standing Stones', kind: 'stones', x: 2650, y: 1400, r: 140 },
  { id: 'lighthouse', name: 'Gullspire Light', kind: 'lighthouse', x: 620, y: 2650, r: 110 },
  { id: 'market', name: 'Crossroads Market', kind: 'market', x: 2450, y: 1950, r: 150 },
];

// Roads: polylines between places. The route line on the map and the dirt
// track on the ground both come from these.
export const ROADS = [
  [[2050,1750],[2280,1860],[2450,1950],[2850,2150],[3300,2280]],
  [[2050,1750],[1750,2050],[1350,2280],[980,2380]],
  [[2050,1750],[2150,1400],[2150,1050],[2150,620]],
  [[2050,1750],[2400,1500],[2650,1400],[2950,1150],[3220,880]],
  [[2050,1750],[1750,1450],[1650,1050],[1300,930],[980,860]],
  [[980,2380],[760,2520],[620,2650]],
  [[2450,1950],[2600,1650],[2650,1400]],
];
export function distToRoads(x, y) {
  let best = 1e9;
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, ay] = road[i], [bx, by] = road[i + 1];
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      const px = ax + dx * t, py = ay + dy * t;
      best = Math.min(best, Math.hypot(x - px, y - py));
    }
  }
  return best;
}

// A river running from the falls down to the coast; bridges where roads cross.
export const RIVER = [[1650,980],[1580,1250],[1660,1550],[1500,1900],[1380,2200],[1250,2520],[1180,2850]];
export function distToRiver(x, y) {
  let best = 1e9;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, ay] = RIVER[i], [bx, by] = RIVER[i + 1];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - (ax + dx * t), y - (ay + dy * t)));
  }
  return best;
}

// Buildings per town, generated around each place centre.
export function buildHouses() {
  const rnd = mulberry(12345);
  const houses = [];
  for (const p of PLACES) {
    if (!['town','port','village','market','forge'].includes(p.kind)) continue;
    const n = p.kind === 'town' ? 16 : 10;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, d = 40 + rnd() * (p.r - 60);
      const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d * 0.8;
      if (distToRoads(x, y) < 46) continue;
      houses.push({ x, y, w: 44 + rnd() * 30, h: 36 + rnd() * 22,
        roof: ['#a34a32','#8c5a2b','#6b7f8c','#7a3b4f','#b06a35'][Math.floor(rnd() * 5)],
        wall: ['#e8dcc0','#dfcfae','#d8c4a0','#efe4cc'][Math.floor(rnd() * 4)] });
    }
  }
  return houses;
}

// Scatter: trees, pines, rocks, flowers, reeds — kept off roads and water.
export function buildScatter() {
  const rnd = mulberry(987654);
  const items = [];
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * WORLD.w, y = rnd() * WORLD.h;
    const l = landness(x, y);
    if (l < 0.02) continue;
    if (distToRoads(x, y) < 34 || distToRiver(x, y) < 30) continue;
    const reg = regionAt(x, y);
    const roll = rnd();
    let kind = 'tree';
    if (reg.name === 'Whisperwood') kind = roll < 0.75 ? 'pine' : 'tree';
    else if (reg.name === 'Ember Highlands') kind = roll < 0.45 ? 'rock' : roll < 0.7 ? 'pine' : 'tree';
    else if (reg.name === 'Duskfen Marsh') kind = roll < 0.4 ? 'reed' : roll < 0.7 ? 'tree' : 'rock';
    else kind = roll < 0.55 ? 'tree' : roll < 0.8 ? 'flower' : 'rock';
    items.push({ x, y, kind, s: 0.8 + rnd() * 0.7, hue: rnd() });
  }
  return items;
}

// The eight lost lanterns of the main quest chain, one per far corner.
export const LANTERNS = [
  { x: 2150, y: 560, name: 'Beacon Lantern' },
  { x: 930, y: 800, name: 'Whisper Lantern' },
  { x: 3280, y: 820, name: 'Ember Lantern' },
  { x: 620, y: 2580, name: 'Gullspire Lantern' },
  { x: 3360, y: 2350, name: 'Duskfen Lantern' },
  { x: 2650, y: 1330, name: 'Stone Lantern' },
  { x: 1600, y: 990, name: 'Falls Lantern' },
  { x: 2050, y: 1660, name: 'Lanternwick Lantern' },
];

// Fireflies / shrine motes: optional collectables scattered island-wide.
export function buildMotes() {
  const rnd = mulberry(4242);
  const motes = [];
  while (motes.length < 40) {
    const x = 300 + rnd() * (WORLD.w - 600), y = 300 + rnd() * (WORLD.h - 600);
    if (landness(x, y) > 0.04) motes.push({ x, y, taken: false });
  }
  return motes;
}

export const NPCS = [
  { name: 'Elder Mira', role: 'Lantern Keeper', x: 2050, y: 1700, color: '#7a3b4f',
    lines: ['The eight lanterns went dark in the storm, traveller.',
            'Light them again and the road will remember itself.',
            'Take the cart by the gate — the island is wide.'] },
  { name: 'Bram the Smith', role: 'Emberfall Forge', x: 3180, y: 920, color: '#8c5a2b',
    lines: ['Mind the ash drifts up here, they bite.',
            'A lit lantern makes the high road safe at dusk.'] },
  { name: 'Sella', role: 'Fisher of Port Mistral', x: 1010, y: 2420, color: '#2b6a8c',
    lines: ['The Gullspire light has been dark for a week.',
            'Sailors steer by it. Someone should climb up there.'] },
  { name: 'Old Fenwick', role: 'Duskfen Village', x: 3260, y: 2240, color: '#4a5d4f',
    lines: ['Fireflies gather where the old shrines sleep.',
            'Gather their motes, they hum a kind tune.'] },
  { name: 'Pip', role: 'Crossroads Market', x: 2420, y: 1920, color: '#b06a35',
    lines: ['Every road in Sundara crosses my stall!',
            'North to the beacon, east to the forge, west to the sea.'] },
  { name: 'Wren', role: 'Whisperwood Scout', x: 1030, y: 900, color: '#2e5d3a',
    lines: ['The pines whisper when rain is coming.',
            'The ruin gate only opens for a lit lantern.'] },
];
