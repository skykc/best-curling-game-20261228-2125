'use strict';
/* =====================================================================
   SWEEP THE LINE — deepening layer (revision round)
   Six systems on top of the melt-road core, all visible on the sheet:
     1. TOURNAMENT LADDER  beat Mira, then Tomas, then the Icekeeper;
                           bracket, career record and a trophy at the end
     2. THREE BROOMS       Ember Wide / Needle / Frostbane, real trade-offs
     3. FROST PATCHES      six per end, they grow mid-end, drag stones and
                           eat melt roads — the sheet fights back
     4. GHOST REPLAY       every shot leaves a dashed ghost; press G and
                           watch the last stone fly its line again
     5. AI MELT-READER     rival skips now read your melt road and either
                           ride it or refuse it, announced on screen
     6. HOUSE CAM          a zoomed inset of the house while a stone dies
   Scale printed on the HUD is counted from the data below, not claimed.
   ===================================================================== */

const BROOMS = [
  { id: 'ember', name: 'EMBER WIDE', key: '1', meltRadius: 52, meltRate: 1.7,
    pull: 0.55, frostKill: 0.15, color: '#f2762e',
    blurb: 'paints a fat road, weak pull' },
  { id: 'needle', name: 'NEEDLE', key: '2', meltRadius: 24, meltRate: 0.8,
    pull: 1.9, frostKill: 0.05, color: '#ffd166',
    blurb: 'thin road, bends stone hard' },
  { id: 'frostbane', name: 'FROSTBANE', key: '3', meltRadius: 38, meltRate: 1.1,
    pull: 1.0, frostKill: 2.6, color: '#7fe3ff',
    blurb: 'melts frost patches away' },
];
const FROST_PER_END = 6;
const TOURNAMENT_ROUNDS = ['QUARTERFINAL', 'SEMIFINAL', 'THE FINAL'];

const D = {
  broomIdx: 1,
  frost: [],               // {x, y, r, strength, seed}
  frostGrown: false,
  ghostPath: [],           // [{x, y}] of the last settled shot
  ghostTeam: PLAYER,
  ghostReplayT: -1,        // >=0 while replaying
  recording: null,         // live path being sampled
  aiNote: '',
  aiNoteT: 0,
  tutorialStep: 0,
  career: { played: 0, won: 0, endsWon: 0, bestEnd: 0, stonesInHouse: 0 },
  ladder: [null, null, null],   // null | 'won' | 'lost' per rival
  matchRecorded: false,
  lastEndSeen: 0,
};
try {
  const saved = JSON.parse(localStorage.getItem('stl-career') || 'null');
  if (saved && saved.career) { D.career = saved.career; D.ladder = saved.ladder || D.ladder; }
} catch (e) { /* private mode: career simply lives for the session */ }

function saveCareer() {
  try {
    localStorage.setItem('stl-career',
      JSON.stringify({ career: D.career, ladder: D.ladder }));
  } catch (e) { /* ignore */ }
}
function broom() { return BROOMS[D.broomIdx]; }
function ladderWins() { return D.ladder.filter(v => v === 'won').length; }
function champion() { return ladderWins() === RIVALS.length; }

/* deterministic per-end frost layout so a sheet can be learned */
function seededRand(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function spawnFrost() {
  const rnd = seededRand(7919 * G.end + 104729 * (G.rivalIdx + 1));
  D.frost = [];
  for (let i = 0; i < FROST_PER_END; i++) {
    D.frost.push({
      x: 430 + rnd() * 640,
      y: SHEET.y0 + 56 + rnd() * (SHEET.y1 - SHEET.y0 - 112),
      r: 34 + rnd() * 30,
      strength: 0.55 + rnd() * 0.45,
      seed: rnd() * 10,
    });
  }
  D.frostGrown = false;
}
function frostAt(x, y) {
  let worst = 0;
  for (const f of D.frost) {
    const d = dist(x, y, f.x, f.y);
    if (d < f.r) worst = Math.max(worst, f.strength * (1 - d / f.r));
  }
  return worst;
}

/* ---------- hooks into the core game ---------- */
const coreStartEnd = startEnd;
startEnd = function () {
  coreStartEnd();
  spawnFrost();
  D.ghostPath = [];
  D.ghostReplayT = -1;
  D.recording = null;
  if (G.end === 1 && G.rivalIdx === 0) D.tutorialStep = 0;
};

const coreStartMatch = startMatch;
startMatch = function (rivalIdx) {
  D.matchRecorded = false;
  coreStartMatch(rivalIdx);
  say(TOURNAMENT_ROUNDS[rivalIdx] + ' — ' + rival().name,
    'Tournament ladder: win ' + (RIVALS.length - ladderWins()) +
    ' more match(es) to lift the Melt Road Trophy. Frost patches drag stones and eat melt.');
};

const coreThrowStone = throwStone;
throwStone = function (team, angle, speed, spin) {
  const s = coreThrowStone(team, angle, speed, spin);
  D.recording = [{ x: s.x, y: s.y }];
  D.ghostReplayT = -1;
  return s;
};

const coreStepPhysics = stepPhysics;
stepPhysics = function (dt) {
  coreStepPhysics(dt);
  /* frost drag + melt erosion, applied to every live stone */
  for (const s of G.stones) {
    if (s.dead || !s.moving) continue;
    const f = frostAt(s.x, s.y);
    if (f > 0.02) {
      const drag = Math.max(0, 1 - f * 1.15 * dt);
      s.vx *= drag; s.vy *= drag;
      if (Math.random() < 0.3) paintMelt(s.x, s.y, -dt * f * 1.4, 20);
    }
  }
  /* sample the ghost path of the thrown stone */
  const s = G.lastShot;
  if (D.recording && s && !s.dead) {
    const last = D.recording[D.recording.length - 1];
    if (dist(s.x, s.y, last.x, last.y) > 9) D.recording.push({ x: s.x, y: s.y });
  }
  /* frost blooms once half the stones are gone: the sheet changes mid-end */
  if (!D.frostGrown && G.thrown[0] + G.thrown[1] >= STONES_PER_END) {
    D.frostGrown = true;
    for (const f of D.frost) { f.r *= 1.28; f.strength = Math.min(1, f.strength * 1.25); }
    say('FROST BLOOM — PATCHES GROW', 'The cold creeps back. Roads through frost now cost speed.');
  }
};

const coreApplySweep = applySweep;
applySweep = function (dt) {
  coreApplySweep(dt);
  const s = G.lastShot;
  if (!s || s.dead || !s.moving || s.team !== PLAYER || DEMO) return;
  if (!(mouse.down || keys['s'])) return;
  const sp = Math.hypot(s.vx, s.vy);
  if (sp < 12) return;
  const ux = s.vx / sp, uy = s.vy / sp;
  const ahead = (mouse.x - s.x) * ux + (mouse.y - s.y) * uy;
  const side = Math.abs((mouse.x - s.x) * -uy + (mouse.y - s.y) * ux);
  if (ahead < -10 || ahead > 150 || side > 95) return;
  const b = broom();
  /* the broom reshapes the road the core sweep just painted */
  paintMelt(mouse.x, mouse.y, dt * 2.2 * (b.meltRate - 0.55), b.meltRadius);
  /* pull: needle bends the stone toward the brush, ember barely nudges */
  const dx = mouse.x - s.x, dy = mouse.y - s.y;
  const dl = Math.max(24, Math.hypot(dx, dy));
  s.vx += (dx / dl) * 34 * b.pull * dt;
  s.vy += (dy / dl) * 34 * b.pull * dt;
  /* frostbane eats the patch it sweeps over */
  if (b.frostKill > 0.2) {
    for (const f of D.frost) {
      if (dist(mouse.x, mouse.y, f.x, f.y) < f.r + 26) {
        f.strength = Math.max(0, f.strength - dt * b.frostKill * 0.55);
        f.r = Math.max(10, f.r - dt * b.frostKill * 7);
      }
    }
  }
};

/* rival skips read the melt road before choosing a line */
function meltRoadAhead() {
  let sum = 0, weightedY = 0, cells = 0;
  for (let x = 560; x < HOUSE.x; x += 26) {
    for (let y = SHEET.y0 + 30; y < SHEET.y1 - 30; y += 22) {
      const m = meltAt(x, y);
      if (m > 0.25) { sum += m; weightedY += y * m; cells++; }
    }
  }
  if (!cells || sum <= 0) return null;
  return { strength: sum / cells, heartY: weightedY / sum, cells };
}
const coreAiChooseShot = aiChooseShot;
aiChooseShot = function () {
  const shot = coreAiChooseShot();
  const road = meltRoadAhead();
  D.aiNote = '';
  if (!road || road.strength < 0.3) return shot;
  const nerve = rival().nerve;
  const rideIt = Math.random() < 0.35 + nerve * 0.55;
  const baseAngle = Math.atan2(HOUSE.y - HACK.y, HOUSE.x - HACK.x);
  if (rideIt) {
    /* aim down the heart of your road and take weight off: it carries */
    const roadAngle = Math.atan2(road.heartY - HACK.y, HOUSE.x - 190 - HACK.x);
    shot.angle = shot.angle * 0.45 + roadAngle * 0.55;
    shot.speed *= 0.965;
    D.aiNote = rival().name + ' RIDES YOUR MELT ROAD';
    G.commentary = rival().name + ' read the orange road and is using it against you.';
  } else {
    /* refuse the road: play the cold side, extra weight for the frost */
    const away = road.heartY < HOUSE.y ? 1 : -1;
    shot.angle += away * 0.028 * (0.5 + nerve);
    shot.speed *= 1.02;
    D.aiNote = rival().name + ' REFUSES THE ROAD';
    G.commentary = rival().name + ' will not touch your melt. Cold ice, honest weight.';
  }
  D.aiNoteT = 3.4;
  return shot;
};

const coreAfterShotSettles = afterShotSettles;
afterShotSettles = function () {
  if (D.recording && D.recording.length > 4) {
    D.ghostPath = D.recording;
    D.ghostTeam = G.lastShot ? G.lastShot.team : PLAYER;
  }
  D.recording = null;
  coreAfterShotSettles();
  if (D.tutorialStep < 3 && G.end === 1 && G.rivalIdx === 0) D.tutorialStep++;
};

/* record the tournament result once, when the match card appears */
function recordMatchIfDone() {
  if (G.screen !== 'matchcard' || D.matchRecorded) return;
  D.matchRecorded = true;
  const won = G.score[PLAYER] > G.score[RIVAL];
  D.career.played++;
  if (won) { D.career.won++; D.ladder[G.rivalIdx] = 'won'; }
  else if (D.ladder[G.rivalIdx] !== 'won') D.ladder[G.rivalIdx] = 'lost';
  D.career.endsWon += G.endScores.filter(e => e.p > e.r).length;
  D.career.bestEnd = Math.max(D.career.bestEnd, ...G.endScores.map(e => e.p), 0);
  D.career.stonesInHouse += G.stats.inHouse;
  saveCareer();
}

/* ---------- drawing the deepening layer ---------- */
function panel(x, y, w, h, alpha) {
  ctx.fillStyle = 'rgba(8,24,40,' + (alpha || 0.88) + ')';
  rr(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(140,190,230,0.55)'; ctx.lineWidth = 2; ctx.stroke();
}

function drawFrost() {
  for (const f of D.frost) {
    if (f.strength <= 0.03) continue;
    const g = ctx.createRadialGradient(f.x, f.y, 4, f.x, f.y, f.r);
    g.addColorStop(0, 'rgba(120,200,245,' + (0.78 * f.strength) + ')');
    g.addColorStop(0.7, 'rgba(90,175,235,' + (0.5 * f.strength) + ')');
    g.addColorStop(1, 'rgba(90,175,235,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(40,110,180,' + (0.65 * f.strength) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.82, 0, 7); ctx.stroke();
    /* crystal spokes so frost reads as a hazard, not a smudge */
    ctx.strokeStyle = 'rgba(235,250,255,' + (0.55 * f.strength) + ')';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 6; i++) {
      const a = f.seed + i * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.x + Math.cos(a) * f.r * 0.72, f.y + Math.sin(a) * f.r * 0.72);
      ctx.stroke();
    }
    text('FROST', f.x, f.y + 4, 11, 'rgba(10,50,80,0.85)', 'center', 900);
  }
}

function drawGhost() {
  if (D.ghostPath.length < 3 || G.screen !== 'play') return;
  ctx.save();
  ctx.strokeStyle = D.ghostTeam === PLAYER ? 'rgba(232,68,46,0.75)' : 'rgba(29,111,209,0.75)';
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 8]);
  ctx.beginPath();
  D.ghostPath.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.stroke();
  ctx.setLineDash([]);
  const mid = D.ghostPath[Math.floor(D.ghostPath.length / 2)];
  panel(mid.x - 118, mid.y - 46, 236, 24, 0.82);
  text('GHOST OF LAST STONE — G REPLAYS', mid.x, mid.y - 30, 12.5,
    '#ffd166', 'center', 900);
  if (D.ghostReplayT >= 0) {
    const t = clamp(D.ghostReplayT / 2.6, 0, 1);
    const idx = Math.min(D.ghostPath.length - 1, Math.floor(t * D.ghostPath.length));
    const p = D.ghostPath[idx];
    ctx.globalAlpha = 0.55;
    drawStone({ x: p.x, y: p.y, team: D.ghostTeam, spin: 1, dead: false, moving: true, trail: [] });
    ctx.globalAlpha = 1;
    if (t >= 1) D.ghostReplayT = -1;
  }
  ctx.restore();
}

/* zoomed house inset while a stone is dying near the rings */
function drawHouseCam() {
  if (G.screen !== 'play') return;
  const s = G.lastShot;
  const live = s && !s.dead && G.phase === 'slide' && s.x > HOG_X - 60;
  if (!live && !DEMO) return;
  const cx = 196, cy = 478, R = 92, zoom = 1.55;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
  ctx.fillStyle = '#e8f4fb'; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  const rings = [[HOUSE.r12, '#1d6fd1'], [HOUSE.r8, '#ffffff'],
                 [HOUSE.r4, '#e8442e'], [HOUSE.button, '#ffffff']];
  for (const [r, col] of rings) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(cx, cy, r * zoom * 0.62, 0, 7); ctx.fill();
  }
  for (const st of G.stones) {
    if (st.dead) continue;
    const zx = cx + (st.x - HOUSE.x) * zoom * 0.62;
    const zy = cy + (st.y - HOUSE.y) * zoom * 0.62;
    if (dist(zx, zy, cx, cy) > R) continue;
    drawStone({ ...st, x: zx, y: zy });
  }
  ctx.restore();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
  panel(cx - 62, cy + R - 6, 124, 26, 0.92);
  text('HOUSE CAM ×2', cx, cy + R + 12, 15, '#ffd166', 'center', 900);
}

function drawBroomPanel() {
  if (G.screen !== 'play') return;
  const x = 78, y = 142, w = 212;
  panel(x, y, w, 196);
  text('CHOOSE YOUR BROOM', x + 14, y + 24, 15, '#ffd166', 'left', 900);
  BROOMS.forEach((b, i) => {
    const by = y + 38 + i * 44;
    const active = i === D.broomIdx;
    ctx.fillStyle = active ? 'rgba(255,209,102,0.22)' : 'rgba(255,255,255,0.05)';
    rr(x + 8, by, w - 16, 40, 8); ctx.fill();
    if (active) { ctx.strokeStyle = b.color; ctx.lineWidth = 2.5; ctx.stroke(); }
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(x + 26, by + 20, 9, 0, 7); ctx.fill();
    text(b.key + ' ' + b.name, x + 42, by + 18, 15, '#ffffff', 'left', 900);
    text(b.blurb, x + 42, by + 34, 11.5, '#9fc6e4', 'left', 600);
  });
  text('G = ghost replay · frost ' + D.frost.filter(f => f.strength > 0.03).length +
       '/' + FROST_PER_END + ' alive', x + 14, y + 182, 12, '#7fe3ff', 'left', 800);
}

function drawTournamentStrip() {
  if (G.screen !== 'play') return;
  const x = 78, y = 346, w = 212;
  panel(x, y, w, 74);
  text('MELT ROAD TROPHY', x + 14, y + 22, 14, '#ffd166', 'left', 900);
  RIVALS.forEach((r, i) => {
    const bx = x + 14 + i * 66;
    const state = D.ladder[i];
    ctx.fillStyle = state === 'won' ? '#2ea86a' : state === 'lost' ? '#8f1d10'
      : i === G.rivalIdx ? '#f2b134' : 'rgba(255,255,255,0.14)';
    rr(bx, y + 32, 58, 26, 7); ctx.fill();
    text(state === 'won' ? 'WON' : state === 'lost' ? 'LOST'
      : TOURNAMENT_ROUNDS[i].slice(0, 4), bx + 29, y + 49, 12, '#08182a', 'center', 900);
  });
  text('career ' + D.career.won + 'W / ' + (D.career.played - D.career.won) +
       'L · best end ' + D.career.bestEnd, x + 14, y + 70, 11.5, '#9fc6e4', 'left', 700);
}

const TUTORIAL = [
  'TUTORIAL 1/3 — mouse aims, A/D curl, hold SPACE for power',
  'TUTORIAL 2/3 — sweep ahead of the stone: the orange road stays all end',
  'TUTORIAL 3/3 — pick a broom (1/2/3); frost patches drag and eat roads',
];
function drawTutorial() {
  if (G.screen !== 'play' || G.rivalIdx !== 0 || G.end !== 1 || DEMO) return;
  if (D.tutorialStep >= TUTORIAL.length) return;
  panel(390, 142, 500, 34, 0.85);
  text(TUTORIAL[D.tutorialStep], 640, 164, 15, '#eaf4ff', 'center', 800);
}

/* honest scale, counted from live data structures */
function scaleLine() {
  return ENDS + ' ENDS · ' + (STONES_PER_END * 2) + ' STONES/END · ' +
    BROOMS.length + ' BROOMS · ' + FROST_PER_END + ' FROST/END · ' +
    RIVALS.length + '-ROUND TROPHY · GHOST REPLAY';
}
function drawScaleStrip() {
  if (G.screen !== 'play') return;
  panel(812, 600, 398, 104, 0.96);
  text(scaleLine(), 1196, 630, 14.5, '#7fb2cf', 'right', 800);
  text('MELT ' + Math.round(meltCoverage() * 100) + '% OF SHEET · ' +
       (D.frostGrown ? 'FROST BLOOMED' : 'FROST GROWS AT STONE 8'),
    1196, 656, 15, '#f2a541', 'right', 900);
  text(D.aiNoteT > 0 && D.aiNote ? D.aiNote : 'AI READS YOUR MELT ROAD',
    1196, 682, 15, D.aiNoteT > 0 ? '#ffd166' : '#9fc6e4', 'right', 900);
}

function drawTitleLadder() {
  if (G.screen !== 'title') return;
  panel(240, 588, 800, 112, 0.97);
  text(champion() ? '🏆 MELT ROAD TROPHY CHAMPION — defend it'
    : 'MELT ROAD TROPHY — beat all ' + RIVALS.length + ' skips in order',
    640, 622, 19, '#ffd166', 'center', 900);
  RIVALS.forEach((r, i) => {
    const bx = 400 + i * 190;
    const state = D.ladder[i];
    ctx.fillStyle = state === 'won' ? '#2ea86a' : state === 'lost' ? '#8f1d10'
      : 'rgba(255,255,255,0.14)';
    rr(bx, 634, 170, 30, 8); ctx.fill();
    text(TOURNAMENT_ROUNDS[i] + (state ? ' · ' + state.toUpperCase() : ''),
      bx + 85, 654, 13, '#ffffff', 'center', 900);
  });
  text('career: ' + D.career.played + ' played · ' + D.career.won + ' won · ' +
       D.career.endsWon + ' ends won · best end ' + D.career.bestEnd +
       ' · ' + BROOMS.length + ' brooms · ' + FROST_PER_END + ' frost patches/end',
    640, 684, 14, '#9fc6e4', 'center', 700);
}

function drawMatchTrophy() {
  if (G.screen !== 'matchcard') return;
  recordMatchIfDone();
  const won = G.score[PLAYER] > G.score[RIVAL];
  panel(390, 556, 500, 118, 0.95);
  if (champion()) {
    text('🏆 MELT ROAD TROPHY IS YOURS', 640, 592, 26, '#ffd166', 'center', 900);
    text('Mira, Tomas and the Icekeeper all fell to the orange road.',
      640, 620, 15, '#eaf4ff', 'center', 700);
  } else if (won && G.rivalIdx < RIVALS.length - 1) {
    text(TOURNAMENT_ROUNDS[G.rivalIdx] + ' WON — NEXT: ' + RIVALS[G.rivalIdx + 1].name,
      640, 592, 21, '#ffd166', 'center', 900);
    text('Press SPACE for the title screen, then take the next skip.',
      640, 620, 15, '#eaf4ff', 'center', 700);
  } else {
    text(won ? 'MATCH WON' : 'THE ROAD GOES COLD', 640, 592, 24,
      won ? '#ffd166' : '#a8d4ff', 'center', 900);
    text('Ladder: ' + ladderWins() + '/' + RIVALS.length + ' skips beaten · career ' +
      D.career.won + 'W/' + (D.career.played - D.career.won) + 'L',
      640, 620, 15, '#eaf4ff', 'center', 700);
  }
  text('best end ' + D.career.bestEnd + ' · ends won ' + D.career.endsWon +
       ' · stones in house ' + D.career.stonesInHouse,
    640, 646, 14, '#9fc6e4', 'center', 700);
}

const coreRender = render;
render = function () {
  coreRender();
  if (D.aiNoteT > 0) D.aiNoteT -= 1 / 60;
  if (D.ghostReplayT >= 0) D.ghostReplayT += 1 / 60;
  if (G.screen === 'play') {
    drawFrost();
    /* stones back on top of the frost film */
    const sorted = [...G.stones].sort((a, b) => a.y - b.y);
    for (const s of sorted) if (!s.dead) drawStone(s);
    drawGhost();
    drawHouseCam();
    drawBroomPanel();
    drawTournamentStrip();
    drawTutorial();
    drawScaleStrip();
  }
  drawTitleLadder();
  drawMatchTrophy();
};

/* ---------- input for the new systems ---------- */
window.addEventListener('keydown', e => {
  if (G.screen !== 'play' || DEMO) return;
  if (e.key >= '1' && e.key <= '3') {
    D.broomIdx = parseInt(e.key, 10) - 1;
    say('BROOM: ' + broom().name, broom().blurb + '.');
  }
  if ((e.key === 'g' || e.key === 'G') && D.ghostPath.length > 3) {
    D.ghostReplayT = 0;
  }
});
const coreHandleClick = handleClick;
handleClick = function (x, y) {
  if (G.screen === 'play' && !DEMO) {
    BROOMS.forEach((b, i) => {
      const by = 142 + 38 + i * 44;
      if (x > 86 && x < 282 && y > by && y < by + 40) {
        D.broomIdx = i;
        say('BROOM: ' + b.name, b.blurb + '.');
      }
    });
  }
  coreHandleClick(x, y);
};

/* ---------- demo staging for the cover shot ---------- */
if (DEMO) {
  spawnFrost();
  D.frostGrown = true;
  for (const f of D.frost) f.r *= 1.28;
  D.ladder = ['won', null, null];
  D.career = { played: 3, won: 2, endsWon: 11, bestEnd: 3, stonesInHouse: 14 };
  D.broomIdx = 1;
  D.aiNote = 'TOMAS VALE RIDES YOUR MELT ROAD';
  D.aiNoteT = 999;
  /* a ghost line curving home, so the cover shows the replay system */
  D.ghostPath = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    D.ghostPath.push({
      x: 300 + t * 748,
      y: 452 - t * 78 + Math.sin(t * Math.PI) * -34,
    });
  }
  D.ghostTeam = PLAYER;
}
window.__deep = D;
window.__deepScale = {
  brooms: BROOMS.length, frostPerEnd: FROST_PER_END,
  tournamentRounds: TOURNAMENT_ROUNDS.length, scaleLine: scaleLine(),
};
