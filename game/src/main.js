// Sundara Isles — The Lantern Road
// An original open-world game: cross a whole island on foot or by cart,
// follow the roads between five towns, talk to the people who live there,
// and relight the eight lanterns that went dark in the storm.
//
// Controls: WASD/arrows move · Shift sprint · E talk / light / mount cart
//           M map · Space hop · P pause · R restart quest run

import { WORLD, PLACES, ROADS, RIVER, LANTERNS, NPCS, landness, isLand,
  regionAt, distToRoads, distToRiver, buildHouses, buildScatter, buildMotes,
  mulberry } from './world.js';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = cv.width, H = cv.height;
const houses = buildHouses();
const scatter = buildScatter();
let motes = buildMotes();

// ---------- state ----------
const S = {
  mode: 'title', // title | play | map | talk | win | pause
  t: 0, dayT: 0.32, // dayT 0..1, starts mid-morning
  cam: { x: 2050, y: 1750 },
  player: { x: 2050, y: 1820, vx: 0, vy: 0, dir: 1, walk: 0, stamina: 1, hop: 0 },
  cart: { x: 1960, y: 1860, angle: 0.4, mounted: false, speed: 0 },
  lit: new Set(), moteCount: 0, startedAt: 0, finishedAt: 0,
  talk: null, talkLine: 0, toast: '', toastT: 0, regionName: '',
  weather: 'clear', weatherT: 40, rain: [],
  keys: {}, pointer: { x: 0, y: 0, down: false },
  discovered: new Set(['lanternwick']),
};
const rndFx = mulberry(777);
for (let i = 0; i < 140; i++) S.rain.push({ x: rndFx() * W, y: rndFx() * H, s: 500 + rndFx() * 400 });

// ---------- audio (synthesised, no files) ----------
let AC = null, muted = false;
function audio() { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); return AC; }
function tone(f, d = 0.15, type = 'sine', g = 0.06, slide = 0) {
  if (muted) return;
  try {
    const ac = audio(), o = ac.createOscillator(), gn = ac.createGain();
    o.type = type; o.frequency.value = f;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), ac.currentTime + d);
    gn.gain.setValueAtTime(g, ac.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d);
    o.connect(gn).connect(ac.destination); o.start(); o.stop(ac.currentTime + d);
  } catch (e) { /* audio is optional */ }
}
const sfx = {
  step: () => tone(90 + Math.random() * 30, 0.05, 'triangle', 0.015),
  bell: () => { tone(880, 0.7, 'sine', 0.07); setTimeout(() => tone(1318, 0.9, 'sine', 0.05), 120); },
  mote: () => tone(1560, 0.25, 'sine', 0.04, 600),
  talk: () => tone(520, 0.08, 'triangle', 0.03),
  cart: () => tone(140, 0.2, 'sawtooth', 0.02, 60),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.8, 'sine', 0.06), i * 180)),
};

// ---------- input ----------
addEventListener('keydown', (e) => {
  S.keys[e.key.toLowerCase()] = true;
  if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(e.key.toLowerCase())) e.preventDefault();
  if (S.mode === 'title' && (e.key === 'Enter' || e.key === ' ')) startRun();
  else if (e.key.toLowerCase() === 'm' && (S.mode === 'play' || S.mode === 'map'))
    S.mode = S.mode === 'map' ? 'play' : 'map';
  else if (e.key.toLowerCase() === 'p' && (S.mode === 'play' || S.mode === 'pause'))
    S.mode = S.mode === 'pause' ? 'play' : 'pause';
  else if (e.key.toLowerCase() === 'e') interact();
  else if (e.key === ' ' && S.mode === 'play' && S.player.hop <= 0) { S.player.hop = 0.38; tone(300, 0.12, 'sine', 0.03, 200); }
  else if (e.key.toLowerCase() === 'r' && (S.mode === 'win' || S.mode === 'play')) startRun();
});
addEventListener('keyup', (e) => { S.keys[e.key.toLowerCase()] = false; });
cv.addEventListener('pointermove', (e) => {
  const r = cv.getBoundingClientRect();
  S.pointer.x = (e.clientX - r.left) * (W / r.width);
  S.pointer.y = (e.clientY - r.top) * (H / r.height);
});
cv.addEventListener('pointerdown', () => {
  S.pointer.down = true;
  if (S.mode === 'title') startRun();
  else if (S.mode === 'talk') interact();
});
addEventListener('pointerup', () => { S.pointer.down = false; });

function startRun() {
  S.mode = 'play'; S.lit = new Set(); S.moteCount = 0; motes = buildMotes();
  S.player.x = 2050; S.player.y = 1820; S.cart.x = 1960; S.cart.y = 1860;
  S.cart.mounted = false; S.dayT = 0.32; S.startedAt = performance.now();
  S.discovered = new Set(['lanternwick']);
  toast('Relight the 8 lanterns of Sundara. Elder Mira waits in Lanternwick.');
}

function toast(msg) { S.toast = msg; S.toastT = 5; }

// Nearest thing E can act on, in priority order.
function nearestInteract() {
  const p = S.player;
  for (let i = 0; i < LANTERNS.length; i++) {
    const L = LANTERNS[i];
    if (!S.lit.has(i) && Math.hypot(p.x - L.x, p.y - L.y) < 70)
      return { kind: 'lantern', i, label: `E — Light the ${L.name}` };
  }
  for (const n of NPCS)
    if (Math.hypot(p.x - n.x, p.y - n.y) < 64) return { kind: 'npc', npc: n, label: `E — Talk to ${n.name}` };
  if (S.cart.mounted) return { kind: 'dismount', label: 'E — Step off the cart' };
  if (Math.hypot(p.x - S.cart.x, p.y - S.cart.y) < 70)
    return { kind: 'mount', label: 'E — Ride the lantern cart' };
  return null;
}

function interact() {
  if (S.mode === 'talk') {
    S.talkLine++;
    if (S.talkLine >= S.talk.lines.length) { S.mode = 'play'; S.talk = null; }
    else sfx.talk();
    return;
  }
  if (S.mode !== 'play') return;
  const it = nearestInteract();
  if (!it) return;
  if (it.kind === 'lantern') {
    S.lit.add(it.i); sfx.bell();
    const left = LANTERNS.length - S.lit.size;
    toast(left ? `${LANTERNS[it.i].name} lit! ${left} lantern${left > 1 ? 's' : ''} still dark.`
               : 'Every lantern burns again!');
    if (!left) { S.mode = 'win'; S.finishedAt = performance.now(); sfx.win(); }
  } else if (it.kind === 'npc') {
    S.mode = 'talk'; S.talk = it.npc; S.talkLine = 0; sfx.talk();
  } else if (it.kind === 'mount') {
    S.cart.mounted = true; sfx.cart(); toast('Cart hitched. WASD drives, Shift gallops.');
  } else if (it.kind === 'dismount') {
    S.cart.mounted = false; S.player.x = S.cart.x + 34; S.player.y = S.cart.y + 10;
  }
}

// ---------- simulation ----------
function step(dt) {
  S.t += dt;
  S.dayT = (S.dayT + dt / 240) % 1; // a full day in four minutes
  if (S.toastT > 0) S.toastT -= dt;

  // weather rolls between clear, breeze and rain
  S.weatherT -= dt;
  if (S.weatherT <= 0) {
    S.weatherT = 35 + Math.random() * 40;
    S.weather = ['clear', 'clear', 'breeze', 'rain'][Math.floor(Math.random() * 4)];
    if (S.weather === 'rain') toast('Rain sweeps over Sundara…');
  }

  const p = S.player, k = S.keys;
  let mx = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0);
  let my = (k.s || k.arrowdown ? 1 : 0) - (k.w || k.arrowup ? 1 : 0);
  const len = Math.hypot(mx, my) || 1; mx /= len; my /= len;
  const sprint = (k.shift) && p.stamina > 0.02;

  if (S.cart.mounted) {
    // cart: steer toward input, faster on roads, slow in marsh and shallows
    const target = (mx || my) ? (sprint ? 430 : 300) : 0;
    const onRoad = distToRoads(S.cart.x, S.cart.y) < 40;
    S.cart.speed += ((target * (onRoad ? 1 : 0.62)) - S.cart.speed) * Math.min(1, dt * 2.2);
    if (mx || my) {
      const want = Math.atan2(my, mx);
      let d = want - S.cart.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      S.cart.angle += d * Math.min(1, dt * 3.2);
    }
    const nx = S.cart.x + Math.cos(S.cart.angle) * S.cart.speed * dt;
    const ny = S.cart.y + Math.sin(S.cart.angle) * S.cart.speed * dt;
    if (landness(nx, ny) > -0.02 && distToRiver(nx, ny) > 26 || distToRoads(nx, ny) < 44) {
      S.cart.x = nx; S.cart.y = ny;
    } else S.cart.speed *= 0.4;
    p.x = S.cart.x; p.y = S.cart.y - 6; p.walk += S.cart.speed * dt * 0.02;
    if (Math.abs(S.cart.speed) > 60 && Math.random() < dt * 6) sfx.step();
  } else {
    const inWater = !isLand(p.x, p.y) || distToRiver(p.x, p.y) < 30;
    const onRoad = distToRoads(p.x, p.y) < 40;
    let speed = sprint ? 265 : 175;
    if (inWater && distToRoads(p.x, p.y) >= 44) speed *= 0.45; // wading
    else if (onRoad) speed *= 1.18;
    if (sprint && (mx || my)) p.stamina = Math.max(0, p.stamina - dt * 0.28);
    else p.stamina = Math.min(1, p.stamina + dt * 0.16);
    const nx = p.x + mx * speed * dt, ny = p.y + my * speed * dt;
    // deep sea is a wall; shallows and the river can be waded
    if (landness(nx, p.y) > -0.09) p.x = nx;
    if (landness(p.x, ny) > -0.09) p.y = ny;
    if (mx) p.dir = Math.sign(mx);
    if (mx || my) { p.walk += dt * (sprint ? 13 : 9); if (Math.random() < dt * 5) sfx.step(); }
  }
  if (p.hop > 0) p.hop -= dt;

  // motes
  for (const m of motes) {
    if (!m.taken && Math.hypot(p.x - m.x, p.y - m.y) < 34) {
      m.taken = true; S.moteCount++; sfx.mote();
      if (S.moteCount % 10 === 0) toast(`${S.moteCount} shrine motes gathered.`);
    }
  }

  // discovery + region banner
  for (const pl of PLACES) {
    if (!S.discovered.has(pl.id) && Math.hypot(p.x - pl.x, p.y - pl.y) < pl.r + 60) {
      S.discovered.add(pl.id); toast(`Discovered: ${pl.name}`);
    }
  }
  const reg = regionAt(p.x, p.y).name;
  if (reg !== S.regionName) S.regionName = reg;

  // camera follows with a soft lag, clamped to the island
  S.cam.x += (p.x - S.cam.x) * Math.min(1, dt * 4);
  S.cam.y += (p.y - S.cam.y) * Math.min(1, dt * 4);
  S.cam.x = Math.max(W / 2 - 200, Math.min(WORLD.w - W / 2 + 200, S.cam.x));
  S.cam.y = Math.max(H / 2 - 160, Math.min(WORLD.h - H / 2 + 160, S.cam.y));
}

// ---------- drawing helpers ----------
const sx = (x) => x - S.cam.x + W / 2;
const sy = (y) => y - S.cam.y + H / 2;
function daylight() { // 0 night .. 1 noon
  const a = (S.dayT - 0.25) * Math.PI * 2;
  return Math.max(0.12, Math.min(1, 0.55 + Math.sin(a) * 0.75));
}
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color, align = 'center', bold = false) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px Georgia, serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10,20,16,0.55)';
  ctx.fillText(str, x + 1.5, y + 1.5);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}

// Ground is painted from a coarse grid of landness so coasts curve smoothly.
function drawGround() {
  const cell = 46;
  const x0 = Math.floor((S.cam.x - W / 2) / cell) * cell;
  const y0 = Math.floor((S.cam.y - H / 2) / cell) * cell;
  for (let gy = y0; gy < S.cam.y + H / 2 + cell; gy += cell) {
    for (let gx = x0; gx < S.cam.x + W / 2 + cell; gx += cell) {
      const l = landness(gx + cell / 2, gy + cell / 2);
      let c;
      if (l < -0.16) c = '#14405c';
      else if (l < -0.05) c = '#1b5878';
      else if (l < 0.005) c = '#2b7a96';
      else if (l < 0.045) c = '#e3cf9e'; // beach
      else {
        const reg = regionAt(gx, gy);
        const checker = ((gx / cell + gy / cell) % 2 + 2) % 2;
        c = checker ? reg.grass : reg.tint;
      }
      ctx.fillStyle = c;
      ctx.fillRect(sx(gx) - 1, sy(gy) - 1, cell + 2, cell + 2);
    }
  }
  // animated shore foam
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3;
  ctx.setLineDash([14, 18]); ctx.lineDashOffset = -S.t * 22;
  for (const [cx, cy, rx, ry] of [[2100,1500,1760,1190]]) {
    ctx.beginPath(); ctx.ellipse(sx(cx), sy(cy), rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setLineDash([]);
  // river
  ctx.strokeStyle = '#2b7a96'; ctx.lineWidth = 44; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  RIVER.forEach(([x, y], i) => i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y)));
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 5;
  ctx.setLineDash([10, 26]); ctx.lineDashOffset = -S.t * 40; ctx.stroke(); ctx.setLineDash([]);
  // roads
  for (const road of ROADS) {
    ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 30;
    ctx.beginPath();
    road.forEach(([x, y], i) => i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y)));
    ctx.stroke();
    ctx.strokeStyle = '#b8935a'; ctx.lineWidth = 3;
    ctx.setLineDash([4, 22]); ctx.stroke(); ctx.setLineDash([]);
  }
}

function drawTree(x, y, s, pine, hue) {
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath(); ctx.ellipse(x + 6, y + 8, 20 * s, 8 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5d4028'; ctx.fillRect(x - 3 * s, y - 6 * s, 6 * s, 14 * s);
  if (pine) {
    ctx.fillStyle = hue > 0.5 ? '#1f4d33' : '#27603f';
    for (let i = 0; i < 3; i++) {
      const wdt = (30 - i * 7) * s, top = y - (52 - i * 15) * s;
      ctx.beginPath(); ctx.moveTo(x - wdt / 2, top + 26 * s);
      ctx.lineTo(x + wdt / 2, top + 26 * s); ctx.lineTo(x, top); ctx.closePath(); ctx.fill();
    }
  } else {
    const sway = Math.sin(S.t * 1.3 + x * 0.01) * 2;
    ctx.fillStyle = hue > 0.66 ? '#4d8a3d' : hue > 0.33 ? '#3f7a4c' : '#5da04a';
    for (const [ox, oy, r] of [[0,-34,24],[-16,-22,17],[16,-22,17],[0,-16,19]]) {
      ctx.beginPath(); ctx.arc(x + ox * s + sway, y + oy * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,220,0.25)';
    ctx.beginPath(); ctx.arc(x - 7 * s + sway, y - 42 * s, 9 * s, 0, Math.PI * 2); ctx.fill();
  }
}

function drawHouse(h) {
  const x = sx(h.x), y = sy(h.y);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fillRect(x - h.w / 2 + 5, y - h.h / 2 + 7, h.w, h.h);
  ctx.fillStyle = h.wall; ctx.fillRect(x - h.w / 2, y - h.h / 2, h.w, h.h);
  ctx.fillStyle = h.roof;
  ctx.beginPath();
  ctx.moveTo(x - h.w / 2 - 6, y - h.h / 2); ctx.lineTo(x, y - h.h / 2 - 24);
  ctx.lineTo(x + h.w / 2 + 6, y - h.h / 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#4a3421'; ctx.fillRect(x - 6, y + h.h / 2 - 18, 12, 18);
  const glow = daylight() < 0.55;
  ctx.fillStyle = glow ? '#ffd97a' : '#7a94a3';
  ctx.fillRect(x - h.w / 2 + 7, y - 4, 10, 10);
  ctx.fillRect(x + h.w / 2 - 17, y - 4, 10, 10);
}

function drawLandmark(pl) {
  const x = sx(pl.x), y = sy(pl.y);
  if (x < -260 || x > W + 260 || y < -260 || y > H + 260) return;
  if (pl.kind === 'beacon' || pl.kind === 'lighthouse') {
    const lit = [...S.lit].some((i) => Math.hypot(LANTERNS[i].x - pl.x, LANTERNS[i].y - pl.y) < 200);
    ctx.fillStyle = '#d8d2c4';
    ctx.beginPath(); ctx.moveTo(x - 20, y + 40); ctx.lineTo(x - 12, y - 90);
    ctx.lineTo(x + 12, y - 90); ctx.lineTo(x + 20, y + 40); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a34a32'; ctx.fillRect(x - 16, y - 58, 32, 16); ctx.fillRect(x - 14, y - 22, 28, 14);
    ctx.fillStyle = lit ? '#ffe9a3' : '#5d6a72';
    ctx.beginPath(); ctx.arc(x, y - 104, 15, 0, Math.PI * 2); ctx.fill();
    if (lit) {
      const grad = ctx.createRadialGradient(x, y - 104, 4, x, y - 104, 190);
      grad.addColorStop(0, 'rgba(255,220,130,0.5)'); grad.addColorStop(1, 'rgba(255,220,130,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y - 104, 190, 0, Math.PI * 2); ctx.fill();
      const a = S.t * 0.5;
      ctx.fillStyle = 'rgba(255,233,163,0.20)';
      ctx.beginPath(); ctx.moveTo(x, y - 104);
      ctx.lineTo(x + Math.cos(a) * 340, y - 104 + Math.sin(a) * 90);
      ctx.lineTo(x + Math.cos(a + 0.16) * 340, y - 104 + Math.sin(a + 0.16) * 90);
      ctx.closePath(); ctx.fill();
    }
  } else if (pl.kind === 'falls') {
    ctx.fillStyle = '#8b93a0';
    ctx.beginPath(); ctx.moveTo(x - 90, y + 30); ctx.lineTo(x - 40, y - 110);
    ctx.lineTo(x + 50, y - 110); ctx.lineTo(x + 95, y + 30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(190,230,245,0.9)';
    const wob = Math.sin(S.t * 6) * 3;
    ctx.fillRect(x - 16 + wob * 0.2, y - 108, 32, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 5; i++) {
      const fy = y - 100 + ((S.t * 260 + i * 30) % 120);
      ctx.fillRect(x - 12 + (i % 3) * 9, fy, 5, 18);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(x, y + 26, 52, 14, 0, 0, Math.PI * 2); ctx.fill();
  } else if (pl.kind === 'stones') {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, gx = x + Math.cos(a) * 74, gy = y + Math.sin(a) * 46;
      ctx.fillStyle = '#7d8794';
      ctx.fillRect(gx - 11, gy - 52 - (i % 3) * 9, 22, 56 + (i % 3) * 9);
      ctx.fillStyle = '#98a2ae'; ctx.fillRect(gx - 11, gy - 52 - (i % 3) * 9, 7, 56);
    }
  } else if (pl.kind === 'ruin') {
    ctx.fillStyle = '#9aa39b';
    for (const [ox, hh] of [[-70, 90], [-24, 130], [24, 130], [70, 74]]) {
      ctx.fillRect(x + ox - 13, y - hh, 26, hh);
      ctx.fillStyle = '#7e8a80'; ctx.fillRect(x + ox - 17, y - hh - 10, 34, 12);
      ctx.fillStyle = '#9aa39b';
    }
    ctx.fillRect(x - 88, y - 148, 176, 16);
  } else if (pl.kind === 'forge') {
    ctx.fillStyle = '#6e6a63'; ctx.fillRect(x - 46, y - 70, 92, 76);
    ctx.fillStyle = '#3d3a35'; ctx.fillRect(x - 14, y - 118, 28, 52);
    const flick = 0.7 + Math.sin(S.t * 11) * 0.3;
    ctx.fillStyle = `rgba(255,${140 + flick * 60},40,${0.75 * flick})`;
    ctx.beginPath(); ctx.arc(x, y - 26, 20 * flick + 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(200,200,200,0.35)';
    for (let i = 0; i < 4; i++) {
      const sy2 = y - 130 - ((S.t * 34 + i * 26) % 104);
      ctx.beginPath(); ctx.arc(x + Math.sin(S.t + i) * 10, sy2, 9 + i * 3, 0, Math.PI * 2); ctx.fill();
    }
  } else if (pl.kind === 'port') {
    ctx.fillStyle = '#8a6a45';
    ctx.fillRect(x - 130, y + 44, 260, 18);
    for (let i = 0; i < 6; i++) ctx.fillRect(x - 120 + i * 48, y + 44, 8, 34);
    // two bobbing boats
    for (const [bx, by, sail] of [[-70, 108, '#e8dcc0'], [66, 122, '#a34a32']]) {
      const bob = Math.sin(S.t * 1.6 + bx) * 4;
      ctx.fillStyle = '#6b4a2c';
      ctx.beginPath(); ctx.moveTo(x + bx - 36, y + by + bob); ctx.lineTo(x + bx + 36, y + by + bob);
      ctx.lineTo(x + bx + 24, y + by + 18 + bob); ctx.lineTo(x + bx - 24, y + by + 18 + bob);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x + bx, y + by + bob); ctx.lineTo(x + bx, y + by - 62 + bob); ctx.stroke();
      ctx.fillStyle = sail;
      ctx.beginPath(); ctx.moveTo(x + bx, y + by - 60 + bob);
      ctx.lineTo(x + bx + 30, y + by - 8 + bob); ctx.lineTo(x + bx, y + by - 8 + bob);
      ctx.closePath(); ctx.fill();
    }
  } else if (pl.kind === 'market') {
    for (let i = 0; i < 4; i++) {
      const gx = x - 90 + i * 60, gy = y + (i % 2) * 44 - 10;
      ctx.fillStyle = ['#a34a32', '#2b6a8c', '#b06a35', '#4d8a3d'][i];
      ctx.beginPath(); ctx.moveTo(gx - 30, gy); ctx.lineTo(gx, gy - 34); ctx.lineTo(gx + 30, gy);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8dcc0'; ctx.fillRect(gx - 26, gy, 52, 26);
    }
  }
  // name plate when close or discovered
  if (S.discovered.has(pl.id))
    text(pl.name, x, y - pl.r * 0.62, 17, '#fff6dd', 'center', true);
}

function drawFigure(x, y, color, dir, walk, scale = 1, hat = '#3d5a45') {
  const bob = Math.abs(Math.sin(walk)) * 3 * scale;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(x, y + 4, 15 * scale, 6 * scale, 0, 0, Math.PI * 2); ctx.fill();
  const legSwing = Math.sin(walk) * 8 * scale;
  ctx.strokeStyle = '#3a3a44'; ctx.lineWidth = 6 * scale; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y - 16 * scale);
  ctx.lineTo(x + legSwing, y + 2); ctx.moveTo(x, y - 16 * scale);
  ctx.lineTo(x - legSwing, y + 2); ctx.stroke();
  ctx.fillStyle = color;
  rr(x - 11 * scale, y - 42 * scale - bob, 22 * scale, 30 * scale, 8 * scale); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 6 * scale;
  ctx.beginPath(); ctx.moveTo(x - 10 * scale, y - 36 * scale - bob);
  ctx.lineTo(x - 16 * scale - legSwing * 0.6, y - 16 * scale - bob);
  ctx.moveTo(x + 10 * scale, y - 36 * scale - bob);
  ctx.lineTo(x + 16 * scale + legSwing * 0.6, y - 16 * scale - bob); ctx.stroke();
  ctx.fillStyle = '#eec39a';
  ctx.beginPath(); ctx.arc(x, y - 52 * scale - bob, 11 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = hat;
  ctx.beginPath(); ctx.ellipse(x, y - 60 * scale - bob, 17 * scale, 6 * scale, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(x - 9 * scale, y - 74 * scale - bob, 18 * scale, 13 * scale);
  // the traveller carries a small lantern
  if (scale === 1.15) {
    const lx = x + 20 * dir, ly = y - 24 - bob;
    const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, 66);
    grad.addColorStop(0, 'rgba(255,220,130,0.55)'); grad.addColorStop(1, 'rgba(255,220,130,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(lx, ly, 66, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a3'; ctx.fillRect(lx - 5, ly - 7, 10, 14);
    ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 2; ctx.strokeRect(lx - 5, ly - 7, 10, 14);
  }
}

function drawCart() {
  const x = sx(S.cart.x), y = sy(S.cart.y), a = S.cart.angle;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(4, 10, 46, 18, 0, 0, Math.PI * 2); ctx.fill();
  // horse
  const trot = Math.sin(S.t * 10) * (Math.abs(S.cart.speed) > 20 ? 5 : 0.6);
  ctx.fillStyle = '#7a5230';
  ctx.beginPath(); ctx.ellipse(52, 0, 26, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(78, -6, 12, 8, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a3421';
  ctx.beginPath(); ctx.ellipse(66, -12, 14, 6, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const [lx, ph] of [[38, 0], [66, Math.PI]]) {
    ctx.beginPath(); ctx.moveTo(lx, 6); ctx.lineTo(lx + Math.sin(S.t * 10 + ph) * trot, 24); ctx.stroke();
  }
  // shafts + cart bed with lanterns aboard
  ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(30, -8); ctx.lineTo(-6, -12); ctx.moveTo(30, 8); ctx.lineTo(-6, 12); ctx.stroke();
  ctx.fillStyle = '#8a6a45'; rr(-52, -24, 58, 48, 6); ctx.fill();
  ctx.fillStyle = '#a34a32'; rr(-52, -24, 58, 12, 6); ctx.fill();
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = '#ffe9a3'; ctx.fillRect(-42 + i * 18, -4, 9, 13);
    ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 1.6; ctx.strokeRect(-42 + i * 18, -4, 9, 13);
  }
  ctx.fillStyle = '#4a3421';
  for (const wy of [-28, 28]) {
    ctx.beginPath(); ctx.arc(-24, wy, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9a86a'; ctx.beginPath(); ctx.arc(-24, wy, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a3421';
  }
  ctx.restore();
}

function drawWorld() {
  drawGround();
  // scatter + houses + landmarks sorted by y for a hint of depth
  const drawables = [];
  for (const it of scatter) {
    const x = sx(it.x), y = sy(it.y);
    if (x < -80 || x > W + 80 || y < -120 || y > H + 80) continue;
    drawables.push({ y: it.y, fn: () => {
      if (it.kind === 'tree') drawTree(x, y, it.s, false, it.hue);
      else if (it.kind === 'pine') drawTree(x, y, it.s, true, it.hue);
      else if (it.kind === 'rock') {
        ctx.fillStyle = '#8b93a0';
        ctx.beginPath(); ctx.ellipse(x, y, 18 * it.s, 12 * it.s, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#a7b0ba';
        ctx.beginPath(); ctx.ellipse(x - 5, y - 5, 10 * it.s, 6 * it.s, 0, 0, Math.PI * 2); ctx.fill();
      } else if (it.kind === 'reed') {
        ctx.strokeStyle = '#5f8a5a'; ctx.lineWidth = 3;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath(); ctx.moveTo(x + i * 6, y);
          ctx.quadraticCurveTo(x + i * 8, y - 22, x + i * 10 + Math.sin(S.t * 2 + x) * 3, y - 36); ctx.stroke();
        }
      } else {
        ctx.fillStyle = ['#e88bb0', '#f2d06b', '#ffffff', '#b48ce0'][Math.floor(it.hue * 4)];
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(x + Math.cos(i * 2.4) * 12, y + Math.sin(i * 2.4) * 8, 4, 0, Math.PI * 2); ctx.fill();
        }
      }
    }});
  }
  for (const h of houses) {
    const x = sx(h.x), y = sy(h.y);
    if (x < -120 || x > W + 120 || y < -160 || y > H + 120) continue;
    drawables.push({ y: h.y + 20, fn: () => drawHouse(h) });
  }
  for (const pl of PLACES) drawables.push({ y: pl.y + 30, fn: () => drawLandmark(pl) });

  // lanterns (the quest)
  LANTERNS.forEach((L, i) => {
    const x = sx(L.x), y = sy(L.y);
    if (x < -160 || x > W + 160 || y < -200 || y > H + 160) return;
    drawables.push({ y: L.y + 10, fn: () => {
      const lit = S.lit.has(i);
      ctx.fillStyle = '#5d4028'; ctx.fillRect(x - 4, y - 64, 8, 68);
      ctx.fillStyle = '#4a3421'; ctx.fillRect(x - 20, y - 70, 40, 8);
      if (lit) {
        const grad = ctx.createRadialGradient(x, y - 46, 4, x, y - 46, 150);
        grad.addColorStop(0, 'rgba(255,220,130,0.6)'); grad.addColorStop(1, 'rgba(255,220,130,0)');
        ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y - 46, 150, 0, Math.PI * 2); ctx.fill();
      } else {
        // a soft beacon of light so the next goal reads from afar
        const pulse = 0.16 + Math.sin(S.t * 2.4) * 0.08;
        ctx.fillStyle = `rgba(255,233,163,${pulse})`;
        ctx.beginPath(); ctx.moveTo(x - 13, y - 62); ctx.lineTo(x + 13, y - 62);
        ctx.lineTo(x + 42, y - 300); ctx.lineTo(x - 42, y - 300); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = lit ? '#ffe9a3' : '#8a94a0';
      rr(x - 13, y - 62, 26, 34, 5); ctx.fill();
      ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 3; rr(x - 13, y - 62, 26, 34, 5); ctx.stroke();
      if (lit) { ctx.fillStyle = '#ff9d3c'; ctx.beginPath(); ctx.arc(x, y - 45, 7 + Math.sin(S.t * 9) * 1.6, 0, Math.PI * 2); ctx.fill(); }
    }});
  });

  // motes
  for (const m of motes) {
    if (m.taken) continue;
    const x = sx(m.x), y = sy(m.y) + Math.sin(S.t * 2.6 + m.x) * 6;
    if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue;
    const grad = ctx.createRadialGradient(x, y, 1, x, y, 22);
    grad.addColorStop(0, 'rgba(190,255,190,0.9)'); grad.addColorStop(1, 'rgba(190,255,190,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#eaffea'; ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill();
  }

  for (const n of NPCS) {
    const x = sx(n.x), y = sy(n.y);
    if (x < -80 || x > W + 80 || y < -120 || y > H + 80) continue;
    drawables.push({ y: n.y, fn: () => {
      drawFigure(x, y, n.color, 1, S.t * 2 + n.x, 1, '#5d4028');
      text(n.name, x, y - 92, 15, '#fff6dd', 'center', true);
      // quest marker
      ctx.fillStyle = '#ffd97a';
      ctx.beginPath(); ctx.arc(x, y - 118 + Math.sin(S.t * 3) * 3, 10, 0, Math.PI * 2); ctx.fill();
      text('!', x, y - 117 + Math.sin(S.t * 3) * 3, 15, '#4a3421', 'center', true);
    }});
  }

  drawables.push({ y: S.cart.y + 6, fn: drawCart });
  const hopY = S.player.hop > 0 ? Math.sin((0.38 - S.player.hop) / 0.38 * Math.PI) * 26 : 0;
  drawables.push({ y: S.player.y + 8, fn: () =>
    drawFigure(sx(S.player.x), sy(S.player.y) - hopY, '#2b6a8c', S.player.dir, S.player.walk, 1.15) });

  drawables.sort((a, b) => a.y - b.y).forEach((d) => d.fn());

  // day/night wash + weather
  const dl = daylight();
  if (dl < 0.98) {
    ctx.fillStyle = `rgba(16,24,64,${(0.98 - dl) * 0.62})`;
    ctx.fillRect(0, 0, W, H);
    if (dl < 0.45) { // stars
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      const sr = mulberry(31);
      for (let i = 0; i < 90; i++) {
        const x = sr() * W, y = sr() * H * 0.7;
        if (Math.sin(S.t * 2 + i) > -0.2) ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  if (S.weather === 'rain') {
    ctx.strokeStyle = 'rgba(190,220,245,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (const r of S.rain) {
      r.y += r.s * 0.016; r.x += 130 * 0.016;
      if (r.y > H) { r.y = -20; r.x = Math.random() * W; }
      ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - 4, r.y + 16);
    }
    ctx.stroke();
  }
}

// ---------- HUD ----------
function objective() {
  if (S.lit.size >= LANTERNS.length) return null;
  let best = null, bd = 1e18;
  LANTERNS.forEach((L, i) => {
    if (S.lit.has(i)) return;
    const d = Math.hypot(S.player.x - L.x, S.player.y - L.y);
    if (d < bd) { bd = d; best = { ...L, d }; }
  });
  return best;
}

function drawMinimap() {
  const mw = 196, mh = 140, mx = W - mw - 18, my = 18;
  ctx.fillStyle = 'rgba(12,28,36,0.78)'; rr(mx - 6, my - 6, mw + 12, mh + 12, 12); ctx.fill();
  ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 2; rr(mx - 6, my - 6, mw + 12, mh + 12, 12); ctx.stroke();
  const px = (x) => mx + (x / WORLD.w) * mw, py = (y) => my + (y / WORLD.h) * mh;
  for (let gy = 0; gy < 28; gy++) for (let gx = 0; gx < 40; gx++) {
    const wx = (gx / 40) * WORLD.w, wy = (gy / 28) * WORLD.h;
    ctx.fillStyle = landness(wx, wy) > 0.005 ? regionAt(wx, wy).grass : '#1b5878';
    ctx.fillRect(mx + gx * (mw / 40), my + gy * (mh / 28), mw / 40 + 1, mh / 28 + 1);
  }
  ctx.strokeStyle = '#e8d9ae'; ctx.lineWidth = 1.6;
  for (const road of ROADS) {
    ctx.beginPath();
    road.forEach(([x, y], i) => i ? ctx.lineTo(px(x), py(y)) : ctx.moveTo(px(x), py(y)));
    ctx.stroke();
  }
  LANTERNS.forEach((L, i) => {
    ctx.fillStyle = S.lit.has(i) ? '#ffd97a' : '#ffffff';
    ctx.beginPath(); ctx.arc(px(L.x), py(L.y), S.lit.has(i) ? 3.4 : 2.6, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = '#ff5a4e';
  ctx.beginPath(); ctx.arc(px(S.player.x), py(S.player.y), 4.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke();
  text('M — map', mx + mw / 2, my + mh + 24, 14, '#e8d9ae');
}

function drawHUD() {
  // quest panel
  ctx.fillStyle = 'rgba(12,28,36,0.78)'; rr(18, 18, 348, 104, 12); ctx.fill();
  ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 2; rr(18, 18, 348, 104, 12); ctx.stroke();
  text('🏮 The Lantern Road', 36, 42, 20, '#ffd97a', 'left', true);
  const obj = objective();
  text(obj ? `Next: ${obj.name} · ${Math.round(obj.d / 10)} paces`
           : 'All lanterns lit!', 36, 70, 16, '#fff6dd', 'left');
  // lantern pips
  LANTERNS.forEach((L, i) => {
    ctx.fillStyle = S.lit.has(i) ? '#ffd97a' : 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(48 + i * 30, 100, 9, 0, Math.PI * 2); ctx.fill();
    if (S.lit.has(i)) { ctx.fillStyle = '#ff9d3c'; ctx.beginPath(); ctx.arc(48 + i * 30, 100, 4, 0, Math.PI * 2); ctx.fill(); }
  });
  text(`✦ ${S.moteCount}/40 motes`, 300, 100, 15, '#bfffc8', 'left');

  // objective arrow at screen edge / above player
  if (obj && S.mode === 'play') {
    const a = Math.atan2(obj.y - S.player.y, obj.x - S.player.x);
    const ax = W / 2 + Math.cos(a) * 120, ay = H / 2 - 130 + Math.sin(a) * 46;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
    ctx.fillStyle = 'rgba(255,217,122,0.92)';
    ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-10, -9); ctx.lineTo(-4, 0); ctx.lineTo(-10, 9);
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  // region + clock + stamina
  text(S.regionName, W / 2, 34, 22, '#fff6dd', 'center', true);
  const hh = Math.floor(S.dayT * 24), mm = Math.floor((S.dayT * 24 - hh) * 60);
  text(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${S.weather}`,
       W / 2, 60, 15, '#e8d9ae');
  ctx.fillStyle = 'rgba(12,28,36,0.7)'; rr(18, H - 44, 190, 16, 8); ctx.fill();
  ctx.fillStyle = '#8fd07a'; rr(20, H - 42, 186 * S.player.stamina, 12, 6); ctx.fill();
  text('stamina', 116, H - 56, 13, '#e8d9ae');

  const it = S.mode === 'play' ? nearestInteract() : null;
  if (it) {
    ctx.fillStyle = 'rgba(12,28,36,0.85)';
    const wdt = 30 + it.label.length * 9.4;
    rr(W / 2 - wdt / 2, H - 108, wdt, 38, 10); ctx.fill();
    ctx.strokeStyle = '#ffd97a'; ctx.lineWidth = 2; rr(W / 2 - wdt / 2, H - 108, wdt, 38, 10); ctx.stroke();
    text(it.label, W / 2, H - 88, 18, '#fff6dd', 'center', true);
  }
  if (S.toastT > 0) {
    ctx.globalAlpha = Math.min(1, S.toastT);
    ctx.fillStyle = 'rgba(12,28,36,0.82)';
    const wdt = 40 + S.toast.length * 8.6;
    rr(W / 2 - wdt / 2, 86, wdt, 40, 10); ctx.fill();
    text(S.toast, W / 2, 106, 17, '#fff6dd');
    ctx.globalAlpha = 1;
  }
  text('WASD move · Shift sprint · E interact · M map · Space hop',
       W - 18, H - 24, 14, 'rgba(255,246,221,0.85)', 'right');
  drawMinimap();
}

function drawMap() {
  ctx.fillStyle = 'rgba(8,20,28,0.92)'; ctx.fillRect(0, 0, W, H);
  const mw = 980, mh = 620, mx = (W - mw) / 2, my = 56;
  const px = (x) => mx + (x / WORLD.w) * mw, py = (y) => my + (y / WORLD.h) * mh;
  for (let gy = 0; gy < 62; gy++) for (let gx = 0; gx < 98; gx++) {
    const wx = (gx / 98) * WORLD.w, wy = (gy / 62) * WORLD.h;
    const l = landness(wx, wy);
    ctx.fillStyle = l > 0.045 ? regionAt(wx, wy).grass : l > 0.005 ? '#e3cf9e' : '#14405c';
    ctx.fillRect(mx + gx * (mw / 98), my + gy * (mh / 62), mw / 98 + 1, mh / 62 + 1);
  }
  ctx.strokeStyle = '#2b7a96'; ctx.lineWidth = 5; ctx.beginPath();
  RIVER.forEach(([x, y], i) => i ? ctx.lineTo(px(x), py(y)) : ctx.moveTo(px(x), py(y))); ctx.stroke();
  ctx.strokeStyle = '#f0dfae'; ctx.lineWidth = 3.4;
  for (const road of ROADS) {
    ctx.beginPath();
    road.forEach(([x, y], i) => i ? ctx.lineTo(px(x), py(y)) : ctx.moveTo(px(x), py(y)));
    ctx.stroke();
  }
  // route to the next lantern, dashed
  const obj = objective();
  if (obj) {
    ctx.strokeStyle = '#ffd97a'; ctx.lineWidth = 3; ctx.setLineDash([9, 8]);
    ctx.lineDashOffset = -S.t * 30;
    ctx.beginPath(); ctx.moveTo(px(S.player.x), py(S.player.y));
    ctx.quadraticCurveTo(px((S.player.x + obj.x) / 2), py(Math.min(S.player.y, obj.y) - 260),
                         px(obj.x), py(obj.y));
    ctx.stroke(); ctx.setLineDash([]);
  }
  for (const pl of PLACES) {
    const known = S.discovered.has(pl.id);
    ctx.fillStyle = known ? '#fff6dd' : 'rgba(255,246,221,0.4)';
    ctx.beginPath(); ctx.arc(px(pl.x), py(pl.y), known ? 6 : 4, 0, Math.PI * 2); ctx.fill();
    text(known ? pl.name : '?', px(pl.x), py(pl.y) - 18, 16,
         known ? '#fff6dd' : 'rgba(255,246,221,0.55)', 'center', known);
  }
  LANTERNS.forEach((L, i) => {
    ctx.fillStyle = S.lit.has(i) ? '#ffd97a' : '#ffffff';
    ctx.beginPath(); ctx.arc(px(L.x), py(L.y), 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 2; ctx.stroke();
  });
  ctx.fillStyle = '#ff5a4e';
  ctx.beginPath(); ctx.arc(px(S.player.x), py(S.player.y), 8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4; ctx.stroke();
  text('You are here', px(S.player.x), py(S.player.y) + 24, 15, '#ffb3ab', 'center', true);
  text('SUNDARA ISLES', W / 2, 30, 30, '#ffd97a', 'center', true);
  text('White dots: dark lanterns · Gold: lit · Dashed: your route · M to close',
       W / 2, H - 26, 16, '#e8d9ae');
}

function drawTalk() {
  drawWorld(); drawHUD();
  const n = S.talk;
  ctx.fillStyle = 'rgba(10,24,20,0.92)'; rr(140, H - 196, W - 280, 150, 16); ctx.fill();
  ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 2.4; rr(140, H - 196, W - 280, 150, 16); ctx.stroke();
  drawFigure(216, H - 96, n.color, 1, 0, 1.25, '#5d4028');
  text(`${n.name} — ${n.role}`, 286, H - 162, 21, '#ffd97a', 'left', true);
  text(`“${n.lines[S.talkLine]}”`, 286, H - 116, 20, '#fff6dd', 'left');
  text('E / click ▸', W - 190, H - 66, 15, '#e8d9ae', 'right');
}

function drawTitle() {
  S.cam.x = 2050 + Math.sin(S.t * 0.07) * 420;
  S.cam.y = 1600 + Math.cos(S.t * 0.05) * 260;
  S.dayT = 0.36;
  drawWorld();
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(8,24,34,0.55)'); grad.addColorStop(0.55, 'rgba(8,24,34,0.12)');
  grad.addColorStop(1, 'rgba(8,24,34,0.72)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  text('🏮', W / 2, 128, 54, '#ffd97a');
  text('SUNDARA ISLES', W / 2, 196, 76, '#fff6dd', 'center', true);
  text('— The Lantern Road —', W / 2, 248, 30, '#ffd97a');
  text('Cross a whole island on foot or by cart. Five towns, one river,',
       W / 2, 316, 20, '#fff6dd');
  text('eight lanterns gone dark in the storm. Light them all.',
       W / 2, 346, 20, '#fff6dd');
  const pulse = 0.75 + Math.sin(S.t * 3.4) * 0.25;
  ctx.globalAlpha = pulse;
  text('Press Enter or click to begin', W / 2, 446, 26, '#ffd97a', 'center', true);
  ctx.globalAlpha = 1;
  text('WASD move · Shift sprint · E talk / light / ride · M map · Space hop · P pause',
       W / 2, 520, 17, '#e8d9ae');
  text('A complete open world in your browser — no downloads, works offline.',
       W / 2, 556, 15, 'rgba(232,217,174,0.8)');
}

function drawWin() {
  drawWorld(); drawHUD();
  ctx.fillStyle = 'rgba(8,24,34,0.66)'; ctx.fillRect(0, 0, W, H);
  const secs = Math.round((S.finishedAt - S.startedAt) / 1000);
  const mm = Math.floor(secs / 60), ss = String(secs % 60).padStart(2, '0');
  text('🏮✨🏮', W / 2, 190, 52, '#ffd97a');
  text('THE LANTERN ROAD BURNS BRIGHT', W / 2, 262, 48, '#fff6dd', 'center', true);
  text(`All 8 lanterns lit in ${mm}:${ss} · ${S.moteCount}/40 shrine motes · ${S.discovered.size}/10 places discovered`,
       W / 2, 330, 21, '#ffd97a');
  text('Sailors steer by Gullspire again, and every road home is lit.',
       W / 2, 378, 19, '#fff6dd');
  text('Press R to walk the island again', W / 2, 470, 23, '#ffd97a', 'center', true);
}

// ---------- screenshot staging (?shot=cover|map|cart|night) ----------
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  S.mode = 'play'; S.startedAt = performance.now();
  if (shot === 'cover') {
    S.player.x = 2280; S.player.y = 1620; S.cam.x = 2280; S.cam.y = 1550;
    S.lit = new Set([7, 5]); S.moteCount = 12; S.dayT = 0.42;
    S.discovered = new Set(PLACES.map((p) => p.id));
    S.toast = 'Relight the 8 lanterns of Sundara.'; S.toastT = 99;
  } else if (shot === 'map') {
    S.player.x = 2450; S.player.y = 1950; S.lit = new Set([7, 5, 6]);
    S.discovered = new Set(['lanternwick', 'market', 'stones', 'falls', 'portmistral']);
    S.mode = 'map';
  } else if (shot === 'cart') {
    S.cart.x = 2620; S.cart.y = 1430; S.cart.angle = -0.5; S.cart.mounted = true;
    S.player.x = S.cart.x; S.player.y = S.cart.y;
    S.cam.x = 2620; S.cam.y = 1400; S.lit = new Set([7, 5, 6, 1]); S.moteCount = 21;
    S.dayT = 0.55; S.discovered = new Set(PLACES.map((p) => p.id));
    S.toast = 'Riding the lantern cart to Emberfall Forge.'; S.toastT = 99;
  } else if (shot === 'night') {
    S.player.x = 700; S.player.y = 2560; S.cam.x = 760; S.cam.y = 2500;
    S.lit = new Set([7, 5, 6, 1, 3]); S.moteCount = 30; S.dayT = 0.02;
    S.discovered = new Set(PLACES.map((p) => p.id));
    S.toast = 'Gullspire Light burns again.'; S.toastT = 99;
  }
  S.regionName = regionAt(S.player.x, S.player.y).name;
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (S.mode === 'play') step(dt);
  else S.t += dt;
  if (S.mode === 'title') drawTitle();
  else if (S.mode === 'map') { drawWorld(); drawMap(); }
  else if (S.mode === 'talk') drawTalk();
  else if (S.mode === 'win') drawWin();
  else {
    drawWorld(); drawHUD();
    if (S.mode === 'pause') {
      ctx.fillStyle = 'rgba(8,24,34,0.6)'; ctx.fillRect(0, 0, W, H);
      text('Paused — P to resume', W / 2, H / 2, 34, '#fff6dd', 'center', true);
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
