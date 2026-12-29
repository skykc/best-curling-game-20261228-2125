'use strict';
/* SWEEP THE LINE — a curling game where the broom bends the stone.
   Sweeping melts a shining trail into the sheet. The melt lasts the whole
   end: any later stone, yours or the rival's, slides farther on it and is
   pulled toward its warm heart. Sweep a road for yourself and you have
   also paved one for the other skip. */

const W = 1280, H = 720;
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');

/* ---------- sheet geometry (pixels, top-down) ---------- */
const SHEET = { x0: 70, x1: 1210, y0: 132, y1: 588 };
const HACK = { x: 150, y: 360 };
const HOUSE = { x: 1046, y: 360, r12: 116, r8: 78, r4: 40, button: 15 };
const HOG_X = 806;                 // far hog line
const TEE_X = HOUSE.x;
const BACK_X = HOUSE.x + HOUSE.r12 + 26;
const STONE_R = 13.5;
const STONES_PER_END = 8;          // per team
const ENDS = 8;

/* ---------- teams and rival skips ---------- */
const PLAYER = 0, RIVAL = 1;
const TEAM = [
  { name: 'SENJA', color: '#e8442e', dark: '#8f1d10', light: '#ffb3a3' },
  { name: 'RIVAL', color: '#1d6fd1', dark: '#0d3f7d', light: '#a8d4ff' },
];
const RIVALS = [
  { name: 'MIRA FROST', club: 'Harbour Curling Club', skill: 0.55, nerve: 0.35,
    line: 'Mira plays the percentages and smiles doing it.' },
  { name: 'TOMAS VALE', club: 'Northgate Ice Society', skill: 0.74, nerve: 0.62,
    line: 'Tomas hits what he aims at. Aim somewhere else.' },
  { name: 'THE ICEKEEPER', club: 'No club. No mercy.', skill: 0.9, nerve: 0.88,
    line: 'Nobody has seen the Icekeeper miss twice in an end.' },
];
const ICE_STATES = [
  { name: 'FRESH PEBBLE', friction: 1.0, curl: 1.0 },
  { name: 'KEEN ICE', friction: 0.9, curl: 1.12 },
  { name: 'WORN PATHS', friction: 1.08, curl: 0.9 },
  { name: 'FROST BLOOM', friction: 1.16, curl: 0.8 },
  { name: 'GLASS SHEET', friction: 0.84, curl: 1.22 },
];

/* ---------- melt-trail grid ---------- */
const CELL = 14;
const GX = Math.ceil((SHEET.x1 - SHEET.x0) / CELL);
const GY = Math.ceil((SHEET.y1 - SHEET.y0) / CELL);
let melt = new Float32Array(GX * GY);
function meltAt(x, y) {
  const gx = Math.floor((x - SHEET.x0) / CELL), gy = Math.floor((y - SHEET.y0) / CELL);
  if (gx < 0 || gy < 0 || gx >= GX || gy >= GY) return 0;
  return melt[gy * GX + gx];
}
function meltGradient(x, y) {
  const e = CELL;
  return {
    x: meltAt(x + e, y) - meltAt(x - e, y),
    y: meltAt(x, y + e) - meltAt(x, y - e),
  };
}
function paintMelt(x, y, amount, radius) {
  const gx = Math.floor((x - SHEET.x0) / CELL), gy = Math.floor((y - SHEET.y0) / CELL);
  const r = Math.ceil(radius / CELL);
  for (let j = gy - r; j <= gy + r; j++) {
    for (let i = gx - r; i <= gx + r; i++) {
      if (i < 0 || j < 0 || i >= GX || j >= GY) continue;
      const cx = SHEET.x0 + i * CELL + CELL / 2, cy = SHEET.y0 + j * CELL + CELL / 2;
      const d = Math.hypot(cx - x, cy - y);
      if (d > radius) continue;
      const k = j * GX + i;
      melt[k] = Math.min(1, melt[k] + amount * (1 - d / radius));
    }
  }
}
function meltCoverage() {
  let s = 0;
  for (let i = 0; i < melt.length; i++) if (melt[i] > 0.25) s++;
  return s / melt.length;
}

/* ---------- audio: small synthesized rink ---------- */
const AudioKit = {
  ac: null, master: null, slideGain: null, sweepGain: null,
  init() {
    if (this.ac) return;
    try {
      this.ac = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ac.createGain(); this.master.gain.value = 0.5;
      this.master.connect(this.ac.destination);
      const noise = this.noiseSource();
      const lp = this.ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      this.slideGain = this.ac.createGain(); this.slideGain.gain.value = 0;
      noise.connect(lp); lp.connect(this.slideGain); this.slideGain.connect(this.master);
      const noise2 = this.noiseSource();
      const bp = this.ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.8;
      this.sweepGain = this.ac.createGain(); this.sweepGain.gain.value = 0;
      noise2.connect(bp); bp.connect(this.sweepGain); this.sweepGain.connect(this.master);
    } catch (e) { /* silent rink is fine */ }
  },
  noiseSource() {
    const len = this.ac.sampleRate * 2;
    const buf = this.ac.createBuffer(1, len, this.ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ac.createBufferSource();
    src.buffer = buf; src.loop = true; src.start();
    return src;
  },
  clack(strength) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    const o = this.ac.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(1900, t);
    o.frequency.exponentialRampToValueAtTime(620, t + 0.07);
    const g = this.ac.createGain();
    g.gain.setValueAtTime(Math.min(0.5, 0.08 + strength * 0.4), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.12);
  },
  horn(win) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    [win ? 523 : 392, win ? 659 : 330, win ? 784 : 262].forEach((f, i) => {
      const o = this.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.0001, t + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.16 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.16 + 0.5);
      o.connect(g); g.connect(this.master); o.start(t + i * 0.16); o.stop(t + i * 0.16 + 0.55);
    });
  },
  setSlide(v) { if (this.slideGain) this.slideGain.gain.value = Math.min(0.16, v); },
  setSweep(v) { if (this.sweepGain) this.sweepGain.gain.value = Math.min(0.2, v); },
};

/* ---------- helpers ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; }
const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');

/* ---------- match state ---------- */
const G = {
  screen: 'title',          // title | play | endcard | matchcard
  rivalIdx: 0,
  unlocked: 1,
  end: 1,
  hammer: RIVAL,
  score: [0, 0],
  endScores: [],            // {p, r}
  stones: [],               // live stones {x,y,vx,vy,team,spin,moving,dead,hit}
  thrown: [0, 0],
  turn: PLAYER,
  phase: 'aim',             // aim | charge | slide | settle | ai-think
  aimY: HOUSE.y,
  curl: 1,                  // -1 left, +1 right (screen down)
  power: 0,
  chargeDir: 1,
  shotCall: 'DRAW',
  message: '',
  messageT: 0,
  commentary: '',
  stats: { thrown: 0, inHouse: 0, takeouts: 0, guards: 0, swept: 0 },
  aiTimer: 0,
  settleTimer: 0,
  lastShot: null,
  shake: 0,
  time: 0,
  demoShot: 0,
};
try { G.unlocked = clamp(parseInt(localStorage.getItem('stl-unlocked') || '1', 10), 1, 3); } catch (e) {}

function ice() { return ICE_STATES[(G.end - 1) % ICE_STATES.length]; }
function rival() { return RIVALS[G.rivalIdx]; }
function say(msg, commentary) {
  G.message = msg; G.messageT = 3.2;
  if (commentary) G.commentary = commentary;
}

function startMatch(rivalIdx) {
  G.rivalIdx = rivalIdx;
  TEAM[RIVAL].name = rival().name;
  G.end = 1; G.score = [0, 0]; G.endScores = [];
  G.hammer = RIVAL;
  G.stats = { thrown: 0, inHouse: 0, takeouts: 0, guards: 0, swept: 0 };
  startEnd();
  G.screen = 'play';
}
function startEnd() {
  G.stones = [];
  G.thrown = [0, 0];
  melt = new Float32Array(GX * GY);
  G.turn = G.hammer === PLAYER ? RIVAL : PLAYER;   // hammer throws last
  G.phase = 'aim';
  G.aimY = HOUSE.y; G.curl = 1; G.power = 0;
  updateShotCall();
  say('END ' + G.end + ' OF ' + ENDS + ' — ' + ice().name,
      (G.hammer === PLAYER ? 'You hold the hammer. ' : rival().name + ' holds the hammer. ') +
      'The sheet is clean. Every trail you sweep will still be there on the last stone.');
}
function stonesLeft(team) { return STONES_PER_END - G.thrown[team]; }
function endFinished() { return G.thrown[0] >= STONES_PER_END && G.thrown[1] >= STONES_PER_END; }

/* ---------- scoring ---------- */
function houseStones() {
  return G.stones.filter(s => !s.dead && dist(s.x, s.y, HOUSE.x, HOUSE.y) <= HOUSE.r12 + STONE_R * 0.4)
    .sort((a, b) => dist(a.x, a.y, HOUSE.x, HOUSE.y) - dist(b.x, b.y, HOUSE.x, HOUSE.y));
}
function currentCount() {
  const hs = houseStones();
  if (!hs.length) return { team: -1, points: 0 };
  const lead = hs[0].team;
  let pts = 0;
  for (const s of hs) { if (s.team === lead) pts++; else break; }
  return { team: lead, points: pts };
}
function finishEnd() {
  const c = currentCount();
  const rec = { p: c.team === PLAYER ? c.points : 0, r: c.team === RIVAL ? c.points : 0 };
  G.endScores.push(rec);
  G.score[0] += rec.p; G.score[1] += rec.r;
  if (c.team >= 0) G.hammer = c.team === PLAYER ? RIVAL : PLAYER;  // scored team loses hammer
  G.screen = 'endcard';
  AudioKit.horn(c.team === PLAYER);
  say(c.team < 0 ? 'BLANK END' : TEAM[c.team].name + ' SCORES ' + c.points,
      c.team < 0 ? 'Nobody home. The hammer stays where it is.'
        : 'The melt map resets next end. The scoreboard does not.');
}
function matchWinner() {
  if (G.end < ENDS) return -1;
  if (G.score[0] === G.score[1]) return -2;   // extra end
  return G.score[0] > G.score[1] ? PLAYER : RIVAL;
}
function nextAfterEndCard() {
  const w = matchWinner();
  if (w >= 0) {
    G.screen = 'matchcard';
    if (w === PLAYER && G.rivalIdx + 2 > G.unlocked && G.rivalIdx < 2) {
      G.unlocked = G.rivalIdx + 2;
      try { localStorage.setItem('stl-unlocked', String(G.unlocked)); } catch (e) {}
    }
    AudioKit.horn(w === PLAYER);
    return;
  }
  G.end++;
  if (w === -2) say('TIED — EXTRA END', 'One more end. Winner takes the sheet.');
  startEnd();
  G.screen = 'play';
}

/* ---------- shot calls ---------- */
function updateShotCall() {
  const c = currentCount();
  const mine = G.turn;
  const hs = houseStones();
  if (G.thrown[mine] === 0 && c.team < 0) G.shotCall = G.hammer === mine ? 'GUARD' : 'DRAW';
  else if (c.team === mine) G.shotCall = 'GUARD';
  else if (c.team >= 0 && hs.length && dist(hs[0].x, hs[0].y, HOUSE.x, HOUSE.y) < 46) G.shotCall = 'TAKEOUT';
  else if (c.team >= 0) G.shotCall = 'FREEZE';
  else G.shotCall = 'DRAW';
}

/* ---------- throwing ---------- */
function throwStone(team, angle, speed, spin) {
  const s = {
    x: HACK.x, y: HACK.y,
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    team, spin, moving: true, dead: false, hit: false, born: G.time,
    trail: [],
  };
  G.stones.push(s);
  G.thrown[team]++;
  G.phase = 'slide';
  G.lastShot = s;
  if (team === PLAYER) G.stats.thrown++;
  return s;
}
/* speed that carries a stone from the hack to a target x on clean ice */
function speedForDistance(d) {
  const a = 58 * ice().friction;              // friction decel px/s^2
  return Math.sqrt(2 * a * Math.max(60, d));
}
function playerThrow() {
  const targetX = HOUSE.x + (G.power - 0.62) * 420;
  const d = targetX - HACK.x;
  const speed = speedForDistance(d);
  const angle = Math.atan2(G.aimY - HACK.y, HOUSE.x - HACK.x);
  throwStone(PLAYER, angle, speed, G.curl);
}

/* ---------- AI skip ---------- */
function aiChooseShot() {
  const r = rival();
  const c = currentCount();
  const hs = houseStones();
  const guards = G.stones.filter(s => !s.dead && s.x > HOG_X - 190 && s.x < HOUSE.x - HOUSE.r12 &&
    Math.abs(s.y - HOUSE.y) < 90);
  let call = 'DRAW', tx = HOUSE.x - 18, ty = HOUSE.y + gauss() * 26;
  const lastStone = stonesLeft(RIVAL) === 1;
  if (c.team === PLAYER && hs.length) {
    const best = hs[0];
    const bd = dist(best.x, best.y, HOUSE.x, HOUSE.y);
    if (bd < 52 && Math.random() < 0.35 + r.nerve * 0.6) {
      call = 'TAKEOUT'; tx = best.x; ty = best.y;
    } else if (Math.random() < r.nerve * 0.7) {
      call = 'FREEZE'; tx = best.x - STONE_R * 2.1; ty = best.y;
    } else {
      call = 'DRAW'; tx = HOUSE.x + gauss() * 30; ty = HOUSE.y + gauss() * 40;
    }
  } else if (c.team === RIVAL) {
    if (guards.some(s => s.team === RIVAL) || Math.random() < 0.4) {
      call = 'DRAW'; tx = HOUSE.x + 26; ty = HOUSE.y + gauss() * 44;
    } else {
      call = 'GUARD'; tx = HOUSE.x - HOUSE.r12 - 58; ty = HOUSE.y + gauss() * 30;
    }
  } else if (G.thrown[RIVAL] === 0 && G.hammer === RIVAL) {
    call = 'GUARD'; tx = HOUSE.x - HOUSE.r12 - 62; ty = HOUSE.y + gauss() * 24;
  }
  if (lastStone && c.team === PLAYER && c.points >= 2) { call = 'TAKEOUT'; tx = hs[0].x; ty = hs[0].y; }
  /* aim off for curl: the stone bends toward its spin side */
  const spin = ty >= HOUSE.y ? -1 : 1;
  const curlBend = 34 * ice().curl;
  const aimY = ty - spin * curlBend;
  const err = (1 - r.skill) * 46;
  const angle = Math.atan2(aimY + gauss() * err - HACK.y, HOUSE.x - HACK.x);
  let speed = speedForDistance(tx - HACK.x);
  if (call === 'TAKEOUT') speed *= 1.34;
  if (call === 'FREEZE') speed *= 1.02;
  speed *= 1 + gauss() * (1 - r.skill) * 0.055;
  G.shotCall = call;
  return { angle, speed, spin, call };
}

/* ---------- input ---------- */
const mouse = { x: 700, y: 360, down: false, speed: 0, px: 700, py: 360 };
const keys = {};
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
cv.addEventListener('mousemove', e => {
  const p = canvasPos(e);
  mouse.speed = clamp(dist(p.x, p.y, mouse.px, mouse.py), 0, 90);
  mouse.px = mouse.x; mouse.py = mouse.y;
  mouse.x = p.x; mouse.y = p.y;
  if (G.screen === 'play' && G.phase === 'aim' && G.turn === PLAYER && !DEMO) {
    G.aimY = clamp(HACK.y + (mouse.y - HACK.y) * 1.15, SHEET.y0 + 30, SHEET.y1 - 30);
  }
});
cv.addEventListener('mousedown', e => {
  AudioKit.init();
  const p = canvasPos(e); mouse.x = p.x; mouse.y = p.y; mouse.down = true;
  handleClick(p.x, p.y);
});
window.addEventListener('mouseup', () => { mouse.down = false; });
window.addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true;
  AudioKit.init();
  if (G.screen === 'title') {
    if (e.key >= '1' && e.key <= '3') {
      const i = parseInt(e.key, 10) - 1;
      if (i < G.unlocked) startMatch(i);
    }
    return;
  }
  if (G.screen === 'endcard' && (e.key === ' ' || e.key === 'Enter')) { nextAfterEndCard(); return; }
  if (G.screen === 'matchcard' && (e.key === ' ' || e.key === 'Enter')) { G.screen = 'title'; return; }
  if (G.screen !== 'play' || DEMO) return;
  if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') G.curl = -1;
  if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') G.curl = 1;
  if (e.key === 'ArrowUp') G.aimY = clamp(G.aimY - 6, SHEET.y0 + 30, SHEET.y1 - 30);
  if (e.key === 'ArrowDown') G.aimY = clamp(G.aimY + 6, SHEET.y0 + 30, SHEET.y1 - 30);
  if (e.key === ' ' && G.phase === 'aim' && G.turn === PLAYER) {
    G.phase = 'charge'; G.power = 0; G.chargeDir = 1;
    e.preventDefault();
  }
  if (e.key === 'r' || e.key === 'R') { G.screen = 'title'; }
});
window.addEventListener('keyup', e => {
  keys[e.key.toLowerCase()] = false;
  if (e.key === ' ' && G.screen === 'play' && G.phase === 'charge' && G.turn === PLAYER && !DEMO) {
    playerThrow();
  }
});
function handleClick(x, y) {
  if (DEMO) return;
  if (G.screen === 'title') {
    RIVALS.forEach((r, i) => {
      const bx = 240 + i * 280, by = 430;
      if (x > bx && x < bx + 250 && y > by && y < by + 150 && i < G.unlocked) startMatch(i);
    });
    return;
  }
  if (G.screen === 'endcard') { nextAfterEndCard(); return; }
  if (G.screen === 'matchcard') { G.screen = 'title'; return; }
}

/* ---------- physics ---------- */
function stepPhysics(dt) {
  const sub = 4, h = dt / sub;
  for (let k = 0; k < sub; k++) {
    for (const s of G.stones) {
      if (s.dead || !s.moving) continue;
      const sp = Math.hypot(s.vx, s.vy);
      if (sp < 4) { s.vx = 0; s.vy = 0; s.moving = false; continue; }
      const m = meltAt(s.x, s.y);
      const fric = 58 * ice().friction * (1 - 0.58 * m);
      /* curl: lateral bend grows as the stone slows */
      const bend = s.spin * 9.5 * ice().curl * clamp(120 / (sp + 40), 0.35, 1.6);
      const px = -s.vy / sp, py = s.vx / sp;
      s.vx += px * bend * h; s.vy += py * bend * h;
      /* melt pull: warm ice drags the stone toward the trail heart */
      const g = meltGradient(s.x, s.y);
      s.vx += g.x * 130 * h; s.vy += g.y * 130 * h;
      const nsp = Math.max(0, sp - fric * h);
      const cur = Math.hypot(s.vx, s.vy) || 1;
      s.vx = s.vx / cur * nsp; s.vy = s.vy / cur * nsp;
      s.x += s.vx * h; s.y += s.vy * h;
      if (k === 0 && G.time - (s.lastTrail || 0) > 0.05) {
        s.trail.push({ x: s.x, y: s.y }); s.lastTrail = G.time;
        if (s.trail.length > 90) s.trail.shift();
      }
    }
    /* stone-stone collisions, near-elastic */
    for (let i = 0; i < G.stones.length; i++) {
      for (let j = i + 1; j < G.stones.length; j++) {
        const a = G.stones[i], b = G.stones[j];
        if (a.dead || b.dead) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy), min = STONE_R * 2;
        if (d > 0.01 && d < min) {
          const nx = dx / d, ny = dy / d;
          const overlap = (min - d) / 2;
          a.x -= nx * overlap; a.y -= ny * overlap;
          b.x += nx * overlap; b.y += ny * overlap;
          const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const rest = 0.92;
            const imp = -(1 + rest) * vn / 2;
            a.vx -= imp * nx; a.vy -= imp * ny;
            b.vx += imp * nx; b.vy += imp * ny;
            a.moving = b.moving = true;
            a.hit = b.hit = true;
            AudioKit.clack(clamp(-vn / 260, 0, 1));
            if (-vn > 150) G.shake = Math.min(6, -vn / 60);
            if (G.lastShot && G.lastShot.team === PLAYER && b.team === RIVAL && -vn > 90) {
              G.stats.takeouts++;
            }
          }
        }
      }
    }
  }
  /* out of play */
  for (const s of G.stones) {
    if (s.dead) continue;
    if (s.y < SHEET.y0 + 6 || s.y > SHEET.y1 - 6 || s.x > BACK_X + 30 || s.x < SHEET.x0 + 4) {
      if (!s.moving || s.x > BACK_X + 30 || s.y < SHEET.y0 + 6 || s.y > SHEET.y1 - 6) s.dead = true;
    }
  }
}
function anyMoving() { return G.stones.some(s => !s.dead && s.moving); }

/* sweeping: the brush paints melt ahead of the sliding stone */
function applySweep(dt) {
  const s = G.lastShot;
  if (!s || s.dead || !s.moving) { AudioKit.setSweep(0); return; }
  const sp = Math.hypot(s.vx, s.vy);
  if (sp < 12) { AudioKit.setSweep(0); return; }
  const ux = s.vx / sp, uy = s.vy / sp;
  let strength = 0;
  if (s.team === PLAYER && !DEMO) {
    if (mouse.down || keys['s']) {
      const brushX = mouse.x, brushY = mouse.y;
      const ahead = (brushX - s.x) * ux + (brushY - s.y) * uy;
      const side = Math.abs((brushX - s.x) * -uy + (brushY - s.y) * ux);
      if (ahead > -10 && ahead < 150 && side < 95) {
        strength = clamp(0.35 + mouse.speed / 55, 0.35, 1.5);
        paintMelt(brushX, brushY, dt * 2.6 * strength, 34);
        G.stats.swept += dt;
      }
    }
  } else {
    /* rival sweepers work the line they want, and only that line */
    const skill = DEMO ? 0.8 : rival().skill;
    if (Math.random() < skill) {
      const bx = s.x + ux * 46, by = s.y + uy * 46 - s.spin * 12;
      strength = 0.8;
      paintMelt(bx, by, dt * 2.1, 32);
    }
  }
  if (strength > 0) {
    /* swept ice: less friction right now, plus a nudge along the brush */
    const m = meltAt(s.x + ux * 30, s.y + uy * 30);
    s.vx += ux * 26 * strength * dt * (0.4 + m);
    s.vy += uy * 26 * strength * dt * (0.4 + m);
  }
  AudioKit.setSweep(strength * 0.12);
  mouse.speed *= 0.82;
}

/* ---------- turn flow ---------- */
function afterShotSettles() {
  const s = G.lastShot;
  if (s && !s.dead) {
    /* hog-line rule: a stone that stops short without touching is removed */
    if (s.x + STONE_R < HOG_X && !s.hit) {
      s.dead = true;
      say('HOGGED — STONE REMOVED', 'It never crossed the far hog line. The sheet keeps the change.');
    }
  }
  /* free-guard zone: first four stones, guards cannot be removed */
  const total = G.thrown[0] + G.thrown[1];
  if (total <= 4 && s) {
    const removedGuard = G.stones.some(o => o.dead && o.team !== s.team && o.wasGuard);
    if (removedGuard) {
      for (const o of G.stones) if (o.dead && o.wasGuard) { o.dead = false; o.x = o.guardX; o.y = o.guardY; o.vx = o.vy = 0; }
      s.dead = true;
      say('FREE GUARD ZONE', 'Early guards are protected. The guard returns; the thrown stone leaves.');
    }
  }
  for (const o of G.stones) {
    o.wasGuard = !o.dead && o.x > HOG_X - 190 && o.x < HOUSE.x - HOUSE.r12 && Math.abs(o.y - HOUSE.y) < 95;
    if (o.wasGuard) { o.guardX = o.x; o.guardY = o.y; }
  }
  if (s && s.team === PLAYER && !s.dead) {
    if (dist(s.x, s.y, HOUSE.x, HOUSE.y) <= HOUSE.r12) G.stats.inHouse++;
    if (s.wasGuard) G.stats.guards++;
  }
  if (endFinished()) { finishEnd(); return; }
  G.turn = G.turn === PLAYER ? RIVAL : PLAYER;
  if (stonesLeft(G.turn) === 0) G.turn = G.turn === PLAYER ? RIVAL : PLAYER;
  G.phase = 'aim';
  G.aimY = HOUSE.y; G.power = 0;
  updateShotCall();
  const c = currentCount();
  if (c.team >= 0 && !G.messageT) {
    G.commentary = TEAM[c.team].name + ' counts ' + c.points + ' right now. ' +
      (G.turn === PLAYER ? 'Your stone.' : rival().name + ' to throw.');
  }
}

/* ---------- rendering ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color, align, weight) {
  ctx.font = (weight || 700) + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function drawSheet() {
  /* boards and crowd hint */
  ctx.fillStyle = '#10283e'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 220; i++) {
    const x = (i * 173) % W, y = 8 + ((i * 97) % 108);
    ctx.fillStyle = ['#274b6b', '#31597c', '#1d3d5a', '#3d6a94'][i % 4];
    ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill();
  }
  /* ice */
  const grad = ctx.createLinearGradient(0, SHEET.y0, 0, SHEET.y1);
  grad.addColorStop(0, '#eef7fc'); grad.addColorStop(0.5, '#dceef7'); grad.addColorStop(1, '#cfe6f2');
  ctx.fillStyle = grad;
  rr(SHEET.x0, SHEET.y0, SHEET.x1 - SHEET.x0, SHEET.y1 - SHEET.y0, 14); ctx.fill();
  ctx.strokeStyle = '#7fb2cf'; ctx.lineWidth = 3; ctx.stroke();
  /* pebble sparkle */
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 260; i++) {
    const x = SHEET.x0 + ((i * 389) % (SHEET.x1 - SHEET.x0));
    const y = SHEET.y0 + ((i * 211) % (SHEET.y1 - SHEET.y0));
    ctx.fillRect(x, y, 2, 2);
  }
  /* melt trails: the warm roads */
  for (let gy = 0; gy < GY; gy++) {
    for (let gx = 0; gx < GX; gx++) {
      const m = melt[gy * GX + gx];
      if (m < 0.04) continue;
      ctx.fillStyle = 'rgba(255,' + Math.round(150 - m * 60) + ',40,' + (m * 0.5).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(SHEET.x0 + gx * CELL + CELL / 2, SHEET.y0 + gy * CELL + CELL / 2, CELL * (0.42 + m * 0.34), 0, 7);
      ctx.fill();
    }
  }
  /* lines */
  ctx.strokeStyle = 'rgba(40,90,140,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(SHEET.x0 + 16, HOUSE.y); ctx.lineTo(SHEET.x1 - 16, HOUSE.y); ctx.stroke();
  ctx.strokeStyle = '#d23b2a'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(HOG_X, SHEET.y0 + 8); ctx.lineTo(HOG_X, SHEET.y1 - 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(BACK_X, SHEET.y0 + 8); ctx.lineTo(BACK_X, SHEET.y1 - 8); ctx.stroke();
  ctx.strokeStyle = 'rgba(40,90,140,0.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(TEE_X, SHEET.y0 + 8); ctx.lineTo(TEE_X, SHEET.y1 - 8); ctx.stroke();
  text('HOG LINE', HOG_X - 8, SHEET.y0 + 24, 15, '#d23b2a', 'right', 800);
  text('FREE GUARD ZONE', (HOG_X + HOUSE.x - HOUSE.r12) / 2, SHEET.y1 - 22, 14, 'rgba(30,80,130,0.75)', 'center', 800);
  /* hack */
  ctx.fillStyle = '#33475c';
  rr(HACK.x - 26, HACK.y - 34, 16, 68, 5); ctx.fill();
  text('HACK', HACK.x - 18, HACK.y + 52, 13, 'rgba(30,80,130,0.8)', 'center', 800);
  /* house rings */
  const rings = [
    [HOUSE.r12, '#1d6fd1'], [HOUSE.r8, '#ffffff'], [HOUSE.r4, '#e8442e'], [HOUSE.button, '#ffffff'],
  ];
  for (const [r, col] of rings) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(20,60,100,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.fillStyle = '#173a57';
  ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 4, 0, 7); ctx.fill();
}
function drawStone(s) {
  if (s.dead) return;
  const t = TEAM[s.team];
  ctx.fillStyle = 'rgba(20,50,80,0.28)';
  ctx.beginPath(); ctx.ellipse(s.x + 3, s.y + 5, STONE_R, STONE_R * 0.82, 0, 0, 7); ctx.fill();
  const g = ctx.createRadialGradient(s.x - 5, s.y - 6, 3, s.x, s.y, STONE_R + 2);
  g.addColorStop(0, '#f4f8fb'); g.addColorStop(0.65, '#c3d2dd'); g.addColorStop(1, '#8fa6b6');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(s.x, s.y, STONE_R, 0, 7); ctx.fill();
  ctx.strokeStyle = '#5d7688'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = t.color;
  ctx.beginPath(); ctx.arc(s.x, s.y, STONE_R * 0.62, 0, 7); ctx.fill();
  ctx.fillStyle = t.dark;
  rr(s.x - 8, s.y - 3, 16, 6, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(s.x - 4, s.y - 5, 2.6, 0, 7); ctx.fill();
}
function drawTrailsAndBrush() {
  for (const s of G.stones) {
    if (s.dead || s.trail.length < 2) continue;
    ctx.strokeStyle = TEAM[s.team].color + '55'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(s.trail[0].x, s.trail[0].y);
    for (const p of s.trail) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  const s = G.lastShot;
  if (G.phase === 'slide' && s && !s.dead && s.moving) {
    const sp = Math.hypot(s.vx, s.vy) || 1;
    const ux = s.vx / sp, uy = s.vy / sp;
    const bx = s.team === PLAYER && !DEMO ? mouse.x : s.x + ux * 46;
    const by = s.team === PLAYER && !DEMO ? mouse.y : s.y + uy * 46 - s.spin * 12;
    /* two sweepers flanking the stone */
    for (const side of [-1, 1]) {
      const px = s.x + ux * 30 - uy * side * 30, py = s.y + uy * 30 + ux * side * 30;
      ctx.fillStyle = TEAM[s.team].dark;
      ctx.beginPath(); ctx.arc(px, py - 12, 7, 0, 7); ctx.fill();
      ctx.strokeStyle = TEAM[s.team].color; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(px, py - 6); ctx.lineTo(px + ux * 8, py + 12); ctx.stroke();
    }
    /* brush head */
    ctx.save();
    ctx.translate(bx, by); ctx.rotate(Math.atan2(uy, ux));
    ctx.fillStyle = '#f2b134';
    rr(-6, -22, 12, 44, 5); ctx.fill();
    ctx.strokeStyle = '#8a5a12'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = '#6b4a1f'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-34, -26); ctx.stroke();
    ctx.restore();
    text('SWEEP!', bx, by - 42, 19, '#b96a00', 'center', 900);
  }
}
function predictedPath() {
  /* ghost simulation of the aim, melt included */
  let x = HACK.x, y = HACK.y;
  const targetX = HOUSE.x + (0.62 - 0.62) * 420;
  let speed = speedForDistance(targetX - HACK.x);
  const angle = Math.atan2(G.aimY - HACK.y, HOUSE.x - HACK.x);
  let vx = Math.cos(angle) * speed, vy = Math.sin(angle) * speed;
  const pts = [];
  const h = 1 / 30;
  for (let i = 0; i < 260; i++) {
    const sp = Math.hypot(vx, vy);
    if (sp < 6) break;
    const m = meltAt(x, y);
    const bend = G.curl * 9.5 * ice().curl * clamp(120 / (sp + 40), 0.35, 1.6);
    vx += -vy / sp * bend * h; vy += vx / sp * bend * h;
    const g = meltGradient(x, y);
    vx += g.x * 130 * h; vy += g.y * 130 * h;
    const nsp = Math.max(0, sp - 58 * ice().friction * (1 - 0.58 * m) * h);
    const cur = Math.hypot(vx, vy) || 1;
    vx = vx / cur * nsp; vy = vy / cur * nsp;
    x += vx * h; y += vy * h;
    if (i % 4 === 0) pts.push({ x, y });
    if (x > BACK_X || y < SHEET.y0 || y > SHEET.y1) break;
  }
  return pts;
}
function drawAim() {
  if (G.screen !== 'play' || G.turn !== PLAYER || DEMO) return;
  if (G.phase !== 'aim' && G.phase !== 'charge') return;
  const pts = predictedPath();
  ctx.fillStyle = 'rgba(232,68,46,0.75)';
  for (const p of pts) { ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, 7); ctx.fill(); }
  /* stone on the hack */
  drawStone({ x: HACK.x, y: HACK.y, team: PLAYER, dead: false, trail: [] });
  text(G.curl > 0 ? 'CURL ↘' : 'CURL ↙', HACK.x + 6, HACK.y - 56, 17, '#8f1d10', 'left', 900);
  /* power meter */
  const bx = 92, by = 528, bw = 380, bh = 22;
  ctx.fillStyle = 'rgba(10,30,50,0.72)'; rr(bx - 8, by - 30, bw + 16, bh + 44, 10); ctx.fill();
  text(G.phase === 'charge' ? 'RELEASE SPACE TO THROW' : 'HOLD SPACE — POWER', bx, by - 14, 16, '#ffd9d2', 'left', 900);
  ctx.fillStyle = '#24455f'; rr(bx, by, bw, bh, 8); ctx.fill();
  const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  grad.addColorStop(0, '#39c26d'); grad.addColorStop(0.62, '#f2b134'); grad.addColorStop(1, '#e8442e');
  ctx.fillStyle = grad; rr(bx, by, bw * clamp(G.power, 0, 1), bh, 8); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillRect(bx + bw * 0.62 - 2, by - 4, 4, bh + 8);
  text('DRAW', bx + bw * 0.62, by + bh + 16, 13, '#cfe6f5', 'center', 800);
  text('TAKEOUT →', bx + bw - 6, by + bh + 16, 13, '#ffb3a3', 'right', 800);
}

function drawHUD() {
  /* scoreboard */
  ctx.fillStyle = 'rgba(8,24,40,0.88)';
  rr(70, 14, 1140, 104, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(140,190,230,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  text('SWEEP THE LINE', 92, 40, 30, '#ffffff', 'left', 900);
  text('the broom bends the stone — melt trails last the whole end', 92, 72, 16, '#9fc6e4', 'left', 600);
  /* team scores */
  for (let t = 0; t < 2; t++) {
    const x = 512 + t * 272;
    ctx.fillStyle = TEAM[t].color; rr(x, 26, 14, 62, 4); ctx.fill();
    text(TEAM[t].name, x + 24, 42, 21, '#fff', 'left', 900);
    text(String(G.score[t]), x + 218, 56, 52, '#fff', 'right', 900);
    /* stones remaining pips */
    for (let i = 0; i < STONES_PER_END; i++) {
      ctx.fillStyle = i < stonesLeft(t) ? TEAM[t].light : 'rgba(255,255,255,0.16)';
      ctx.beginPath(); ctx.arc(x + 30 + i * 22, 76, 7, 0, 7); ctx.fill();
    }
    if (G.hammer === t) text('🔨 HAMMER', x + 24, 100, 15, '#f2b134', 'left', 900);
  }
  text('END ' + G.end + '/' + ENDS, 1188, 40, 24, '#ffd166', 'right', 900);
  text(ice().name, 1188, 68, 15, '#9fc6e4', 'right', 700);
  const c = currentCount();
  text(c.team < 0 ? 'HOUSE EMPTY' : TEAM[c.team].name + ' COUNTS ' + c.points,
    1188, 96, 16, c.team < 0 ? '#9fc6e4' : TEAM[c.team].light, 'right', 900);
  /* bottom strip: call, commentary, scale */
  ctx.fillStyle = 'rgba(8,24,40,0.88)';
  rr(70, 600, 1140, 104, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(140,190,230,0.5)'; ctx.stroke();
  const turnName = G.turn === PLAYER ? 'YOUR STONE' : rival().name + ' THROWS';
  text(turnName + ' · CALL: ' + G.shotCall, 92, 624, 23, '#ffd166', 'left', 900);
  text(G.commentary || '', 92, 652, 16.5, '#dceef7', 'left', 600);
  text('MOUSE aim · A/D curl · HOLD SPACE power · HOLD MOUSE + WIGGLE to sweep',
    92, 680, 15, '#9fc6e4', 'left', 700);
  text('8 ENDS · 16 STONES/END · 4 CALLS · 3 SKIPS',
    1188, 640, 16, '#7fb2cf', 'right', 800);
  text('MELT ' + Math.round(meltCoverage() * 100) + '% OF SHEET',
    1188, 668, 16, '#f2a541', 'right', 900);
  if (G.messageT > 0 && G.message) {
    ctx.fillStyle = 'rgba(8,24,40,' + clamp(G.messageT, 0, 0.85) + ')';
    const w = Math.max(420, G.message.length * 21);
    rr(640 - w / 2, 146, w, 52, 14); ctx.fill();
    text(G.message, 640, 172, 26, '#ffd166', 'center', 900);
  }
}
function drawTitle() {
  drawSheet();
  /* showcase stones + melt road on the title sheet */
  for (let i = 0; i < 40; i++) paintMelt(300 + i * 17, 430 - i * 2.4, 0.5, 30);
  const demoStones = [
    { x: 1018, y: 338, team: 0 }, { x: 1078, y: 386, team: 1 },
    { x: 1044, y: 372, team: 0 }, { x: 960, y: 318, team: 1 },
    { x: 884, y: 352, team: 0 }, { x: 1104, y: 330, team: 1 },
  ];
  for (const s of demoStones) drawStone({ ...s, dead: false, trail: [] });
  ctx.fillStyle = 'rgba(8,24,40,0.82)';
  rr(190, 56, 900, 300, 20); ctx.fill();
  ctx.strokeStyle = '#f2b134'; ctx.lineWidth = 3; ctx.stroke();
  text('SWEEP THE LINE', 640, 118, 64, '#ffffff', 'center', 900);
  text('THE BROOM BENDS THE STONE', 640, 166, 26, '#f2b134', 'center', 900);
  text('Sweeping melts a shining road into the ice. It lasts the whole end —', 640, 212, 20, '#dceef7', 'center', 600);
  text('every later stone slides farther on it and is pulled to its warm heart.', 640, 240, 20, '#dceef7', 'center', 600);
  text('Pave a road for yourself, and you have paved one for the rival skip.', 640, 268, 20, '#ffd9d2', 'center', 700);
  text('8 ENDS · 16 STONES PER END · HAMMER · FREE-GUARD ZONE · 4 SHOT CALLS', 640, 312, 18, '#9fc6e4', 'center', 800);
  RIVALS.forEach((r, i) => {
    const bx = 240 + i * 280, by = 430;
    const locked = i >= G.unlocked;
    ctx.fillStyle = locked ? 'rgba(20,40,60,0.85)' : 'rgba(13,63,125,0.92)';
    rr(bx, by, 250, 150, 16); ctx.fill();
    ctx.strokeStyle = locked ? '#456' : '#f2b134'; ctx.lineWidth = 2.5; ctx.stroke();
    text((i + 1) + '. ' + r.name, bx + 125, by + 34, 22, locked ? '#8aa' : '#fff', 'center', 900);
    text(r.club, bx + 125, by + 64, 15, '#9fc6e4', 'center', 600);
    text(locked ? '🔒 BEAT THE PREVIOUS SKIP' : 'CLICK OR PRESS ' + (i + 1), bx + 125, by + 96, 16,
      locked ? '#8aa' : '#ffd166', 'center', 800);
    text('SKILL ' + '●'.repeat(Math.round(r.skill * 5)) + '○'.repeat(5 - Math.round(r.skill * 5)),
      bx + 125, by + 124, 16, '#dceef7', 'center', 700);
  });
  text('You are SENJA, the red stones. Mouse aims, A/D sets curl, hold SPACE for power,', 640, 626, 18, '#dceef7', 'center', 600);
  text('then hold the mouse and wiggle ahead of your stone to sweep its melt road.', 640, 654, 18, '#dceef7', 'center', 600);
}
function drawEndCard() {
  ctx.fillStyle = 'rgba(6,18,32,0.72)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(8,24,40,0.95)'; rr(290, 120, 700, 470, 20); ctx.fill();
  ctx.strokeStyle = '#f2b134'; ctx.lineWidth = 3; ctx.stroke();
  const rec = G.endScores[G.endScores.length - 1] || { p: 0, r: 0 };
  text('END ' + G.end + ' COMPLETE', 640, 176, 40, '#fff', 'center', 900);
  text(rec.p === rec.r ? 'BLANK END' : (rec.p > rec.r ? 'SENJA +' + rec.p : rival().name + ' +' + rec.r),
    640, 228, 30, '#ffd166', 'center', 900);
  /* end-by-end table */
  let x = 360;
  text('END', x, 292, 16, '#9fc6e4', 'center', 800);
  text('SENJA', x, 326, 16, TEAM[0].light, 'center', 800);
  text(rival().name.slice(0, 9), x, 356, 16, TEAM[1].light, 'center', 800);
  G.endScores.forEach((e, i) => {
    const cx = 440 + i * 52;
    text(String(i + 1), cx, 292, 18, '#fff', 'center', 800);
    text(String(e.p), cx, 326, 20, e.p > e.r ? '#ffd166' : '#dceef7', 'center', 900);
    text(String(e.r), cx, 356, 20, e.r > e.p ? '#ffd166' : '#dceef7', 'center', 900);
  });
  text('TOTAL  SENJA ' + G.score[0] + ' — ' + G.score[1] + ' ' + rival().name, 640, 424, 30, '#fff', 'center', 900);
  text('Hammer next end: ' + (G.hammer === PLAYER ? 'SENJA (you)' : rival().name), 640, 466, 19, '#f2b134', 'center', 800);
  text('Shot quality — in house ' + G.stats.inHouse + '/' + Math.max(1, G.stats.thrown) +
    ' · takeout hits ' + G.stats.takeouts + ' · guards ' + G.stats.guards +
    ' · swept ' + G.stats.swept.toFixed(0) + 's', 640, 502, 17, '#9fc6e4', 'center', 600);
  text('CLICK OR PRESS SPACE FOR ' + (matchWinner() >= 0 ? 'THE RESULT' : 'END ' + (G.end + 1)),
    640, 550, 20, '#ffd166', 'center', 900);
}
function drawMatchCard() {
  ctx.fillStyle = 'rgba(6,18,32,0.78)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(8,24,40,0.96)'; rr(260, 110, 760, 500, 22); ctx.fill();
  ctx.strokeStyle = '#f2b134'; ctx.lineWidth = 3; ctx.stroke();
  const won = G.score[0] > G.score[1];
  text(won ? '🏆 SENJA TAKES THE SHEET' : rival().name + ' TAKES THE SHEET', 640, 190, 42, '#fff', 'center', 900);
  text('FINAL  ' + G.score[0] + ' — ' + G.score[1] + '  AFTER ' + G.end + ' ENDS', 640, 248, 30, '#ffd166', 'center', 900);
  text(won ? 'Your melt roads led home. The next skip is already lacing up.'
           : 'The ice remembers every road you paved for them. Sweep smarter.',
    640, 306, 20, '#dceef7', 'center', 600);
  text('In house ' + G.stats.inHouse + '/' + Math.max(1, G.stats.thrown) +
    ' · takeout hits ' + G.stats.takeouts + ' · guards ' + G.stats.guards +
    ' · swept ' + G.stats.swept.toFixed(0) + ' seconds', 640, 362, 19, '#9fc6e4', 'center', 700);
  if (won && G.rivalIdx < 2) text('NEW SKIP UNLOCKED: ' + RIVALS[G.rivalIdx + 1].name, 640, 416, 24, '#39c26d', 'center', 900);
  text('CLICK OR PRESS SPACE — BACK TO THE RINK', 640, 520, 20, '#ffd166', 'center', 900);
}
function render() {
  ctx.save();
  if (G.shake > 0.2) ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  if (G.screen === 'title') { drawTitle(); ctx.restore(); return; }
  drawSheet();
  drawTrailsAndBrush();
  const sorted = [...G.stones].sort((a, b) => a.y - b.y);
  for (const s of sorted) drawStone(s);
  drawAim();
  drawHUD();
  if (G.screen === 'endcard') drawEndCard();
  if (G.screen === 'matchcard') drawMatchCard();
  ctx.restore();
}

/* ---------- main loop ---------- */
let lastT = performance.now();
function frame(now) {
  const dt = clamp((now - lastT) / 1000, 0, 0.05);
  lastT = now;
  G.time += dt;
  if (G.messageT > 0) G.messageT -= dt;
  G.shake *= 0.86;
  if (G.screen === 'play') {
    if (G.phase === 'charge') {
      G.power += G.chargeDir * dt * 0.85;
      if (G.power > 1) { G.power = 1; G.chargeDir = -1; }
      if (G.power < 0) { G.power = 0; G.chargeDir = 1; }
    }
    if (G.phase === 'aim' && (G.turn === RIVAL || DEMO)) {
      G.aiTimer += dt;
      const wait = DEMO ? 0.55 : 1.15;
      if (G.aiTimer > wait) {
        G.aiTimer = 0;
        if (DEMO && G.turn === PLAYER) {
          /* demo: SENJA also plays itself, a touch braver */
          const save = G.rivalIdx;
          const shot = aiChooseShot();
          throwStone(PLAYER, shot.angle + gauss() * 0.004, shot.speed, shot.spin);
          G.rivalIdx = save;
        } else {
          const shot = aiChooseShot();
          throwStone(RIVAL, shot.angle, shot.speed, shot.spin);
          say(rival().name + ' — ' + shot.call, rival().line);
        }
      }
    }
    if (G.phase === 'slide') {
      applySweep(dt);
      stepPhysics(dt);
      const s = G.lastShot;
      const sp = s && !s.dead ? Math.hypot(s.vx, s.vy) : 0;
      AudioKit.setSlide(sp / 2600);
      if (!anyMoving()) {
        AudioKit.setSlide(0); AudioKit.setSweep(0);
        G.phase = 'settle'; G.settleTimer = DEMO ? 0.35 : 0.8;
      }
    } else if (G.phase === 'settle') {
      G.settleTimer -= dt;
      if (G.settleTimer <= 0) {
        afterShotSettles();
        if (DEMO && G.screen === 'endcard') { nextAfterEndCard(); }
        if (DEMO && G.screen === 'matchcard') { startMatch(G.rivalIdx); }
      }
    }
  }
  render();
  requestAnimationFrame(frame);
}

/* demo / screenshot staging: a living mid-end sheet */
if (DEMO) {
  startMatch(1);
  G.end = 5; G.score = [4, 3];
  G.endScores = [{ p: 2, r: 0 }, { p: 0, r: 2 }, { p: 1, r: 0 }, { p: 1, r: 1 }];
  G.hammer = PLAYER;
  startEnd();
  G.screen = 'play';
  /* pre-throw six stones instantly so the cover shows a real end */
  const staged = [
    { x: 884, y: 330, team: RIVAL }, { x: 1014, y: 334, team: PLAYER },
    { x: 1082, y: 392, team: RIVAL }, { x: 1048, y: 374, team: PLAYER },
    { x: 958, y: 300, team: PLAYER }, { x: 1112, y: 322, team: RIVAL },
  ];
  for (const st of staged) {
    G.stones.push({ ...st, vx: 0, vy: 0, spin: 1, moving: false, dead: false, hit: true, trail: [] });
    G.thrown[st.team]++;
  }
  for (let i = 0; i < 46; i++) paintMelt(320 + i * 15, 452 - i * 2.6, 0.55, 32);
  for (let i = 0; i < 30; i++) paintMelt(560 + i * 13, 268 + i * 1.8, 0.4, 28);
  G.turn = PLAYER;
  updateShotCall();
  say('END 5 — SENJA TO THROW', 'The orange melt roads are still warm. Bend the stone home.');
}
window.__game = G;
window.__shotReady = true;
requestAnimationFrame(frame);
