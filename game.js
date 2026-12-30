"use strict";
/* Booth Boss Rush — a 60-second booth mini-game.
   Pure HTML5 Canvas + WebAudio. No external assets, fonts, or libraries.
   All bosses, names and artwork are original and drawn in code. */

const W = 960, H = 540;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// ---------- Tunables ----------
const GAME_TIME = 60;
const BASE_DMG = 12;
const CRIT_MULT = 3;
const COMBO_WINDOW = 2.0;          // seconds to keep combo alive
const STUN_TIME = 0.9;
const RESULTS_IDLE = 14;           // seconds on results before attract mode
const BOSSES = [
  { name: "GLITCH GREMLIN", title: "The Frame-Drop Imp", hp: 800,
    quote: "\"If the frame drops, I win.\"", downLine: "Glitch Gremlin unplugged!",
    dodgeEvery: [4.6, 6.0], lanes: 1, weakSpeed: 1.0 },
  { name: "QUEUE CRASHER", title: "The Line-Cutting Colossus", hp: 1150,
    quote: "\"I was here first. Always.\"", downLine: "Queue Crasher cut down to size!",
    dodgeEvery: [4.0, 5.2], lanes: 1, weakSpeed: 1.35 },
  { name: "FINAL FRAME", title: "The Showstopper", hp: 1500,
    quote: "\"Save the best frame for last.\"", downLine: "Final Frame — cleared!",
    dodgeEvery: [3.4, 4.6], lanes: 2, weakSpeed: 1.7 },
];
const CRIT_WORDS = ["CRIT!", "WEAK POINT!", "3×!", "SHATTER!", "BULLSEYE!"];
const RANK_LINES = {
  S: "Booth Legend — the line is talking.",
  A: "Crowd Favorite — clean run.",
  B: "Solid run — one more go?",
  C: "Queue Survivor — shake it off.",
};

// ---------- State ----------
let mode = "attract"; // attract | play | results
let tGlobal = 0;
let muted = false;
let shake = 0;
let run = null;
let resultsAt = 0;
let finalStats = null;

function newRun() {
  return {
    timeLeft: GAME_TIME,
    bossIdx: 0,
    bossHp: BOSSES[0].hp,
    bossFlash: 0,
    introT: 1.4,              // boss intro banner timer
    heroX: W / 2, heroTargetX: W / 2, heroStun: 0, heroHurt: 0,
    combo: 0, maxCombo: 0, comboT: 0,
    crits: 0, hits: 0, damage: 0, bossesDown: 0,
    weakT: Math.random() * 10,
    dodge: null,              // {lanes:[{x,w}], phase:'warn'|'strike', t}
    nextDodge: 3.2,
    particles: [], floaters: [], bolts: [],
    lastBeepSec: -1,
    banner: "", bannerT: 0,
  };
}

// ---------- Audio (synthesized, no samples) ----------
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}
function tone(freq, dur, type, vol, slideTo, delay) {
  if (muted || !audioCtx) return;
  const t0 = audioCtx.currentTime + (delay || 0);
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = type || "square";
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol || 0.12, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(audioCtx.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
const sfx = {
  hit()   { tone(220 + Math.random() * 80, 0.07, "square", 0.07, 120); },
  crit()  { tone(880, 0.12, "square", 0.13, 1760); tone(1320, 0.16, "triangle", 0.12, 1980, 0.05); },
  hurt()  { tone(160, 0.28, "sawtooth", 0.16, 60); },
  warn()  { tone(520, 0.1, "square", 0.08); tone(520, 0.1, "square", 0.08, null, 0.14); },
  dodgeOk(){ tone(660, 0.1, "triangle", 0.1, 990); },
  bossDown(){ [392, 523, 659, 784].forEach((f, i) => tone(f, 0.16, "triangle", 0.14, null, i * 0.09)); },
  beep()  { tone(1046, 0.09, "square", 0.09); },
  start() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.13, "square", 0.1, null, i * 0.07)); },
  win()   { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, 0.2, "triangle", 0.14, null, i * 0.12)); },
  lose()  { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.24, "triangle", 0.13, null, i * 0.15)); },
};

// ---------- Helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
function comboMult(combo) {
  if (combo >= 20) return 2.0;
  if (combo >= 10) return 1.5;
  if (combo >= 5) return 1.25;
  return 1.0;
}
function bossCenter() {
  const bob = Math.sin(tGlobal * 2.2) * 8;
  return { x: W / 2 + Math.sin(tGlobal * 0.9) * 26, y: 234 + bob };
}
function bossRadius(idx) { return [118, 138, 128][idx]; }
function weakPoint() {
  // Lissajous wander inside the boss body.
  const c = bossCenter(), r = bossRadius(run.bossIdx);
  const sp = BOSSES[run.bossIdx].weakSpeed, t = run.weakT;
  return {
    x: c.x + Math.sin(t * 1.7 * sp) * r * 0.52,
    y: c.y + Math.sin(t * 2.6 * sp + 1.3) * r * 0.42,
    r: 30,
  };
}
function addFloater(x, y, text, color, size) {
  run.floaters.push({ x, y, text, color, size: size || 26, t: 0, life: 0.85 });
}
function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = rand(40, speed || 260);
    run.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60,
      t: 0, life: rand(0.3, 0.7), color, r: rand(2, 5) });
  }
}

// ---------- Leaderboard (localStorage) ----------
const LB_KEY = "boothBossRush.leaderboard.v1";
function loadBoard() {
  try { return JSON.parse(localStorage.getItem(LB_KEY)) || []; } catch (e) { return []; }
}
function saveScore(entry) {
  const board = loadBoard();
  board.push(entry);
  board.sort((a, b) => b.score - a.score);
  const top = board.slice(0, 5);
  try { localStorage.setItem(LB_KEY, JSON.stringify(top)); } catch (e) { /* private mode */ }
  return top;
}

// ---------- Game flow ----------
function startRun() {
  ensureAudio();
  run = newRun();
  mode = "play";
  sfx.start();
}
function endRun(cleared) {
  const timeBonus = cleared ? Math.round(run.timeLeft) * 100 : 0;
  const score = Math.round(run.damage) + run.bossesDown * 500 +
    run.crits * 50 + run.maxCombo * 20 + timeBonus;
  const rank = score >= 8000 ? "S" : score >= 6500 ? "A" : score >= 4500 ? "B" : "C";
  finalStats = {
    cleared, score, rank,
    bossesDown: run.bossesDown, maxCombo: run.maxCombo, crits: run.crits,
    hits: run.hits, timeLeft: Math.max(0, run.timeLeft),
    board: saveScore({ score, rank, bosses: run.bossesDown,
      date: new Date().toISOString().slice(0, 10) }),
  };
  mode = "results";
  resultsAt = tGlobal;
  if (cleared) sfx.win(); else sfx.lose();
}
function bossDefeated() {
  const b = BOSSES[run.bossIdx];
  run.bossesDown++;
  const c = bossCenter();
  burst(c.x, c.y, "#ffd23f", 70, 420);
  burst(c.x, c.y, "#ffffff", 40, 300);
  shake = Math.max(shake, 10);
  sfx.bossDown();
  if (run.bossIdx >= BOSSES.length - 1) { endRun(true); return; }
  run.banner = b.downLine;
  run.bannerT = 1.5;
  run.bossIdx++;
  run.bossHp = BOSSES[run.bossIdx].hp;
  run.introT = 1.4;
  run.dodge = null;
  run.nextDodge = Math.max(run.nextDodge, 2.6);
}

// ---------- Combat ----------
function attackAt(x, y, viaKeyboard) {
  if (mode !== "play" || !run || run.heroStun > 0) return;
  const c = bossCenter(), r = bossRadius(run.bossIdx), wp = weakPoint();
  let crit = false, hit = false, hx = x, hy = y;
  if (viaKeyboard) {
    hit = true;
    // Keyboard crit window: weak point near the boss centre line.
    crit = Math.abs(wp.x - c.x) < 34;
    hx = crit ? wp.x : c.x + rand(-40, 40);
    hy = crit ? wp.y : c.y + rand(-40, 40);
  } else {
    const dWeak = Math.hypot(x - wp.x, y - wp.y);
    const dBoss = Math.hypot(x - c.x, (y - c.y) * 1.12);
    if (dWeak <= wp.r + 8) { hit = true; crit = true; }
    else if (dBoss <= r) { hit = true; }
  }
  // Hero dashes toward the tap so one input both moves and attacks.
  run.heroTargetX = clamp(x, 60, W - 60);
  if (!hit) return; // ground click = pure dodge move

  run.combo++;
  run.maxCombo = Math.max(run.maxCombo, run.combo);
  run.comboT = COMBO_WINDOW;
  run.hits++;
  const dmg = Math.round(BASE_DMG * (crit ? CRIT_MULT : 1) * comboMult(run.combo));
  run.damage += Math.min(dmg, Math.max(0, run.bossHp));
  run.bossHp -= dmg;
  run.bossFlash = 0.12;
  run.bolts.push({ x1: run.heroX, y1: H - 92, x2: hx, y2: hy, t: 0, crit });
  if (crit) {
    run.crits++;
    shake = Math.max(shake, 6);
    burst(hx, hy, "#ffd23f", 22, 340);
    addFloater(hx, hy - 34, CRIT_WORDS[(Math.random() * CRIT_WORDS.length) | 0] + " " + dmg, "#ffd23f", 34);
    sfx.crit();
  } else {
    burst(hx, hy, "#9be7ff", 8, 220);
    addFloater(hx, hy - 22, String(dmg), "#ffffff", 24);
    sfx.hit();
  }
  if (run.bossHp <= 0) bossDefeated();
}

function spawnDodge() {
  const b = BOSSES[run.bossIdx];
  const lanes = [];
  const laneW = 190;
  // First lane targets near the hero so standing still is punished.
  lanes.push({ x: clamp(run.heroX + rand(-70, 70) - laneW / 2, 10, W - laneW - 10), w: laneW });
  if (b.lanes > 1) {
    // Second lane leaves a clear safe gap on the opposite side.
    const gapSide = lanes[0].x + laneW / 2 < W / 2 ? 1 : -1;
    const x2 = gapSide > 0 ? rand(W * 0.58, W - laneW - 10) : rand(10, W * 0.42 - laneW);
    if (Math.abs(x2 - lanes[0].x) > laneW * 0.7) lanes.push({ x: x2, w: laneW });
  }
  run.dodge = { lanes, phase: "warn", t: 0.95 };
  sfx.warn();
}
function resolveDodgeStrike() {
  const hit = run.dodge.lanes.some(l => run.heroX > l.x + 14 && run.heroX < l.x + l.w - 14);
  if (hit) {
    run.heroStun = STUN_TIME;
    run.heroHurt = 0.5;
    run.combo = 0; run.comboT = 0;
    shake = Math.max(shake, 12);
    addFloater(run.heroX, H - 170, "STUNNED!", "#ff4d6d", 36);
    burst(run.heroX, H - 90, "#ff4d6d", 26, 320);
    sfx.hurt();
  } else {
    addFloater(run.heroX, H - 170, "DODGED!", "#52ffa8", 28);
    sfx.dodgeOk();
  }
}

// ---------- Update ----------
function update(dt) {
  tGlobal += dt;
  shake = Math.max(0, shake - dt * 42);
  if (mode === "results" && tGlobal - resultsAt > RESULTS_IDLE) mode = "attract";
  if (mode !== "play" || !run) return;

  run.timeLeft -= dt;
  const sec = Math.ceil(run.timeLeft);
  if (run.timeLeft <= 5.05 && sec !== run.lastBeepSec && run.timeLeft > 0) {
    run.lastBeepSec = sec; sfx.beep();
  }
  if (run.timeLeft <= 0) { run.timeLeft = 0; endRun(false); return; }

  run.weakT += dt;
  run.bossFlash = Math.max(0, run.bossFlash - dt);
  run.introT = Math.max(0, run.introT - dt);
  run.bannerT = Math.max(0, run.bannerT - dt);
  run.heroStun = Math.max(0, run.heroStun - dt);
  run.heroHurt = Math.max(0, run.heroHurt - dt);

  // Hero movement: keyboard held keys steer, otherwise dash to tap target.
  const speed = run.heroStun > 0 ? 0 : 720;
  if (keys.left || keys.right) {
    run.heroX = clamp(run.heroX + (keys.right - keys.left) * speed * dt, 50, W - 50);
    run.heroTargetX = run.heroX;
  } else {
    const dx = run.heroTargetX - run.heroX;
    const step = clamp(dx, -speed * dt, speed * dt);
    run.heroX += step;
  }

  // Combo decay
  if (run.combo > 0) {
    run.comboT -= dt;
    if (run.comboT <= 0) run.combo = 0;
  }

  // Dodge telegraphs
  if (!run.dodge) {
    run.nextDodge -= dt;
    if (run.nextDodge <= 0 && run.introT <= 0) spawnDodge();
  } else {
    run.dodge.t -= dt;
    if (run.dodge.phase === "warn" && run.dodge.t <= 0) {
      run.dodge.phase = "strike"; run.dodge.t = 0.28;
      resolveDodgeStrike();
    } else if (run.dodge.phase === "strike" && run.dodge.t <= 0) {
      run.dodge = null;
      const [a, b] = BOSSES[run.bossIdx].dodgeEvery;
      run.nextDodge = rand(a, b);
    }
  }

  // FX
  for (const p of run.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; }
  run.particles = run.particles.filter(p => p.t < p.life);
  for (const f of run.floaters) { f.t += dt; f.y -= 56 * dt; }
  run.floaters = run.floaters.filter(f => f.t < f.life);
  for (const b of run.bolts) b.t += dt;
  run.bolts = run.bolts.filter(b => b.t < 0.14);
}

// ---------- Drawing ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color, align, weight) {
  ctx.font = (weight || 800) + " " + size + "px 'Segoe UI', system-ui, Arial, sans-serif";
  ctx.textAlign = align || "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function outlinedText(str, x, y, size, fill, align) {
  ctx.font = "900 " + size + "px 'Segoe UI', system-ui, Arial, sans-serif";
  ctx.textAlign = align || "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(4, size / 9);
  ctx.strokeStyle = "rgba(5,6,20,0.9)";
  ctx.strokeText(str, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(str, x, y);
}

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#141740"); g.addColorStop(0.62, "#0b0d2a"); g.addColorStop(1, "#07081c");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Arena ring + crowd dots (spectator feel)
  ctx.strokeStyle = "rgba(120,130,255,0.35)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(W / 2, 452, 400, 62, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = "rgba(255,210,63,0.5)";
  ctx.beginPath(); ctx.ellipse(W / 2, 452, 300, 44, 0, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 90; i++) {
    const x = (i * 107) % W, y = 18 + ((i * 53) % 64);
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(tGlobal * 2 + i));
    ctx.fillStyle = "rgba(170,180,255," + (0.25 * tw).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  }
  // Floor
  ctx.fillStyle = "#101233"; ctx.fillRect(0, 452, W, H - 452);
  ctx.fillStyle = "rgba(255,255,255,0.06)"; ctx.fillRect(0, 452, W, 3);
}

function drawBoss(idx, cx, cy, scale, flash) {
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(scale, scale);
  const wob = Math.sin(tGlobal * 3.1) * 0.03;
  ctx.rotate(wob);
  if (idx === 0) {           // Glitch Gremlin: split trapezoid, square eyes, antenna
    ctx.fillStyle = flash ? "#fff" : "#e0218a";
    ctx.beginPath(); ctx.moveTo(-95, 95); ctx.lineTo(-62, -78); ctx.lineTo(0, -78); ctx.lineTo(0, 95); ctx.closePath(); ctx.fill();
    ctx.fillStyle = flash ? "#fff" : "#16c8d8";
    ctx.beginPath(); ctx.moveTo(0, 95); ctx.lineTo(0, -78); ctx.lineTo(62, -78); ctx.lineTo(95, 95); ctx.closePath(); ctx.fill();
    // glitch slices
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    const gy = Math.sin(tGlobal * 17) * 40;
    ctx.fillRect(-100, gy, 200, 7); ctx.fillRect(-100, -gy - 30, 200, 5);
    // antenna
    ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(0, -78); ctx.lineTo(16, -128); ctx.stroke();
    ctx.fillStyle = Math.sin(tGlobal * 8) > 0 ? "#ffd23f" : "#ff4d6d";
    ctx.beginPath(); ctx.arc(18, -136, 13, 0, Math.PI * 2); ctx.fill();
    // mismatched square eyes
    ctx.fillStyle = "#0b0d24"; ctx.fillRect(-58, -46, 34, 34); ctx.fillRect(26, -38, 24, 24);
    ctx.fillStyle = "#fff"; ctx.fillRect(-48, -36, 13, 13); ctx.fillRect(33, -31, 9, 9);
    // jagged mouth
    ctx.fillStyle = "#0b0d24";
    ctx.beginPath(); ctx.moveTo(-44, 44);
    for (let i = 0; i < 6; i++) ctx.lineTo(-44 + (i + 0.5) * 15, 44 + (i % 2 ? 16 : -2));
    ctx.lineTo(46, 44); ctx.lineTo(46, 62); ctx.lineTo(-44, 62); ctx.closePath(); ctx.fill();
  } else if (idx === 1) {    // Queue Crasher: wide body, visor, ticket belt, big arms
    ctx.fillStyle = flash ? "#fff" : "#7b2ff7";
    rr(-168, -30, 62, 130, 28); ctx.fill();           // left arm
    rr(106, -30, 62, 130, 28); ctx.fill();            // right arm
    ctx.fillStyle = flash ? "#fff" : "#ff7a1a";
    rr(-112, -104, 224, 212, 46); ctx.fill();         // torso
    ctx.fillStyle = flash ? "#fff" : "#ffb347";
    rr(-112, -104, 224, 54, 46); ctx.fill();
    // visor eyes
    ctx.fillStyle = "#14142e"; rr(-74, -66, 148, 36, 18); ctx.fill();
    ctx.fillStyle = "#52ffa8";
    const look = Math.sin(tGlobal * 1.8) * 16;
    ctx.beginPath(); ctx.arc(-34 + look, -48, 10, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(34 + look, -48, 10, 0, Math.PI * 2); ctx.fill();
    // grin
    ctx.strokeStyle = "#14142e"; ctx.lineWidth = 8; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(0, 6, 44, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    // ticket-stub belt
    ctx.fillStyle = "#fff3d6"; rr(-112, 58, 224, 40, 8); ctx.fill();
    ctx.fillStyle = "#e0218a";
    for (let i = 0; i < 5; i++) { if (i === 2) continue; ctx.fillRect(-96 + i * 44, 66, 26, 24); }
    ctx.fillStyle = "#14142e"; text("VIP?", 0, 79, 19, "#14142e");
  } else {                   // Final Frame: black/gold hexagon, cyclops, play-button crown
    ctx.fillStyle = flash ? "#fff" : "#191926";
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + i * Math.PI / 3;
      const px = Math.cos(a) * 122, py = Math.sin(a) * 122;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 7; ctx.stroke();
    // crown of play triangles
    ctx.fillStyle = "#ffd23f";
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 52 - 17, -118); ctx.lineTo(i * 52 + 20, -138 - (i === 0 ? 16 : 0)); ctx.lineTo(i * 52 - 17, -158 - (i === 0 ? 16 : 0));
      ctx.closePath(); ctx.fill();
    }
    // cyclops eye
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, -26, 46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e0218a"; ctx.beginPath(); ctx.arc(Math.sin(tGlobal * 2) * 10, -26, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#14142e"; ctx.beginPath(); ctx.arc(Math.sin(tGlobal * 2) * 10, -26, 11, 0, Math.PI * 2); ctx.fill();
    // gold grin
    ctx.fillStyle = "#ffd23f";
    for (let i = 0; i < 5; i++) ctx.fillRect(-52 + i * 22, 44, 16, 26);
  }
  ctx.restore();
}

function drawHero() {
  const x = run.heroX, y = 452;
  const stun = run.heroStun > 0;
  const lean = clamp((run.heroTargetX - run.heroX) * 0.0012, -0.28, 0.28);
  ctx.save(); ctx.translate(x, y); ctx.rotate(stun ? Math.sin(tGlobal * 22) * 0.14 : lean);
  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath(); ctx.ellipse(0, 4, 34, 9, 0, 0, Math.PI * 2); ctx.fill();
  // body (little challenger with foam finger)
  ctx.fillStyle = run.heroHurt > 0 ? "#ff4d6d" : "#2f7bff";
  rr(-21, -64, 42, 58, 14); ctx.fill();
  ctx.fillStyle = "#ffd9b3"; ctx.beginPath(); ctx.arc(0, -82, 19, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#14142e";
  ctx.beginPath(); ctx.arc(-7, -84, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(7, -84, 3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#14142e"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, -76, 8, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
  // cap
  ctx.fillStyle = "#ffd23f"; ctx.beginPath(); ctx.arc(0, -90, 20, Math.PI, 0); ctx.fill();
  ctx.fillRect(8, -94, 26, 7);
  // foam finger arm
  ctx.strokeStyle = "#ffd9b3"; ctx.lineWidth = 11; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(18, -52); ctx.lineTo(42, -86); ctx.stroke();
  ctx.fillStyle = "#ff4d6d";
  rr(34, -128, 20, 48, 9); ctx.fill();
  text("#1", 44, -104, 15, "#fff");
  if (stun) text("✦ ✦", 0, -122, 20, "#ffd23f");
  ctx.restore();
}

function drawDodge() {
  if (!run.dodge) return;
  const warn = run.dodge.phase === "warn";
  for (const l of run.dodge.lanes) {
    ctx.fillStyle = warn ? "rgba(255,45,85," + (0.22 + 0.16 * Math.sin(tGlobal * 18)).toFixed(3) + ")" : "rgba(255,45,85,0.75)";
    ctx.fillRect(l.x, 84, l.w, 368);
    ctx.strokeStyle = "#ff2d55"; ctx.lineWidth = 4;
    ctx.setLineDash([14, 10]); ctx.strokeRect(l.x, 84, l.w, 368); ctx.setLineDash([]);
    if (warn) {
      outlinedText("⚠ DODGE! ⚠", l.x + l.w / 2, 128, 34, "#ffdf3f");
      text("▼ ▼ ▼", l.x + l.w / 2, 168, 26, "#ffffff");
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillRect(l.x + l.w / 2 - 5, 84, 10, 368);
    }
  }
}

function drawHUD() {
  const b = BOSSES[run.bossIdx];
  // Timer
  const urgent = run.timeLeft <= 10;
  outlinedText(run.timeLeft.toFixed(1), W / 2, 44, 52, urgent ? "#ff4d6d" : "#ffffff");
  text("SECONDS LEFT", W / 2, 78, 14, "#b9c0ff");
  // Boss name + HP
  text("BOSS " + (run.bossIdx + 1) + "/3 — " + b.name, 28, 36, 24, "#ffffff", "left");
  text(b.title, 28, 62, 16, "#b9c0ff", "left", 600);
  const bw = 340, pct = clamp(run.bossHp / b.hp, 0, 1);
  ctx.fillStyle = "rgba(255,255,255,0.14)"; rr(28, 78, bw, 20, 10); ctx.fill();
  ctx.fillStyle = pct > 0.35 ? "#52ffa8" : "#ff4d6d";
  if (pct > 0) { rr(28, 78, bw * pct, 20, 10); ctx.fill(); }
  outlinedText(Math.max(0, Math.ceil(run.bossHp)) + " HP", 28 + bw / 2, 89, 16, "#ffffff");
  // Score + combo (right)
  const score = Math.round(run.damage) + run.bossesDown * 500 + run.crits * 50 + run.maxCombo * 20;
  text("SCORE " + score, W - 28, 36, 26, "#ffd23f", "right");
  if (run.combo >= 2) {
    const mult = comboMult(run.combo);
    outlinedText(run.combo + " COMBO ×" + mult.toFixed(2).replace(/0$/, ""), W - 28, 74, 30,
      mult >= 2 ? "#ff9f1c" : "#ffffff", "right");
    ctx.fillStyle = "rgba(255,255,255,0.18)"; rr(W - 228, 94, 200, 8, 4); ctx.fill();
    ctx.fillStyle = "#ffd23f";
    rr(W - 228, 94, 200 * clamp(run.comboT / COMBO_WINDOW, 0, 1), 8, 4); ctx.fill();
  } else {
    text("Hit the glowing weak point = 3× CRIT", W - 28, 70, 16, "#b9c0ff", "right", 600);
  }
  // Boss pips
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < run.bossesDown ? "#52ffa8" : (i === run.bossIdx ? "#ffd23f" : "rgba(255,255,255,0.25)");
    ctx.beginPath(); ctx.arc(42 + i * 34, 120, 11, 0, Math.PI * 2); ctx.fill();
    text(i < run.bossesDown ? "✓" : String(i + 1), 42 + i * 34, 121, 14, "#0b0d24");
  }
}

function drawPlay() {
  drawBackground();
  drawDodge();
  const c = bossCenter();
  drawBoss(run.bossIdx, c.x, c.y, 1, run.bossFlash > 0);
  // Weak point
  const wp = weakPoint();
  const pulse = 1 + Math.sin(tGlobal * 9) * 0.16;
  ctx.save();
  ctx.shadowColor = "#ffd23f"; ctx.shadowBlur = 26;
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath(); ctx.arc(wp.x, wp.y, wp.r * pulse * 0.62, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(wp.x, wp.y, wp.r * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = "#ff2d55"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(wp.x, wp.y, wp.r * pulse * 0.78, 0, Math.PI * 2); ctx.stroke();
  text("!", wp.x, wp.y + 1, 30, "#7a4a00");
  // Bolts
  for (const b of run.bolts) {
    ctx.strokeStyle = b.crit ? "#ffd23f" : "#9be7ff";
    ctx.lineWidth = b.crit ? 6 : 4; ctx.globalAlpha = 1 - b.t / 0.14;
    ctx.beginPath(); ctx.moveTo(b.x1 + 40, b.y1 - 40); ctx.lineTo(b.x2, b.y2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  drawHero();
  // Particles + floaters
  for (const p of run.particles) {
    ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of run.floaters) {
    ctx.globalAlpha = 1 - (f.t / f.life) * 0.7;
    outlinedText(f.text, f.x, f.y, f.size, f.color);
  }
  ctx.globalAlpha = 1;
  drawHUD();
  // Intro / banner
  if (run.introT > 0) {
    const b = BOSSES[run.bossIdx];
    ctx.fillStyle = "rgba(5,6,20,0.55)"; ctx.fillRect(0, 150, W, 128);
    outlinedText("BOSS " + (run.bossIdx + 1) + ": " + b.name, W / 2, 192, 46, "#ffd23f");
    text(b.quote, W / 2, 238, 24, "#ffffff", "center", 700);
  } else if (run.bannerT > 0) {
    outlinedText(run.banner, W / 2, 150, 40, "#52ffa8");
  }
}

function drawAttract() {
  drawBackground();
  // Idle boss parade
  const bob = Math.sin(tGlobal * 2.4) * 10;
  drawBoss(0, 196, 268 + bob, 0.72, false);
  drawBoss(1, W / 2, 252 - bob, 0.82, false);
  drawBoss(2, W - 196, 268 + bob, 0.72, false);
  outlinedText("BOOTH BOSS RUSH", W / 2, 86, 74, "#ffd23f");
  text("60 seconds. Three bosses. One queue. Tap to win.", W / 2, 136, 26, "#ffffff", "center", 700);
  ctx.globalAlpha = 0.72 + 0.28 * Math.sin(tGlobal * 5);
  outlinedText("▶  PRESS START  ◀", W / 2, 428, 44, "#52ffa8");
  ctx.globalAlpha = 1;
  text("Tap the boss  •  Weak point = 3× CRIT  •  Dodge the red lanes", W / 2, 478, 22, "#b9c0ff", "center", 700);
  const board = loadBoard();
  if (board.length) {
    text("🏆 BEST: " + board.map(e => e.score + " (" + e.rank + ")").join("   "), W / 2, 512, 19, "#ffd23f", "center", 700);
  }
}

function drawResults() {
  drawBackground();
  const s = finalStats;
  outlinedText(s.cleared ? "🎉 ALL BOSSES DOWN!" : "⏰ TIME UP!", W / 2, 74, 56,
    s.cleared ? "#52ffa8" : "#ff9f1c");
  // Rank badge
  const rankColor = { S: "#ffd23f", A: "#52ffa8", B: "#9be7ff", C: "#ffb3c2" }[s.rank];
  ctx.fillStyle = rankColor;
  ctx.beginPath(); ctx.arc(252, 238, 86, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 6; ctx.stroke();
  text(s.rank, 252, 232, 104, "#14142e");
  text("RANK", 252, 298, 20, "#14142e");
  text(RANK_LINES[s.rank], 252, 352, 20, "#ffffff", "center", 700);
  // Stats
  const rows = [
    ["SCORE", String(s.score)],
    ["Bosses defeated", s.bossesDown + " / 3"],
    ["Max combo", String(s.maxCombo)],
    ["Crits", String(s.crits)],
    ["Time left", s.timeLeft.toFixed(1) + "s"],
  ];
  rows.forEach((r, i) => {
    const y = 158 + i * 46;
    text(r[0], 470, y, 24, "#b9c0ff", "left", 600);
    text(r[1], 760, y, 30, i === 0 ? "#ffd23f" : "#ffffff", "right");
  });
  // Leaderboard
  text("🏆 LOCAL TOP 5", 470, 398, 20, "#ffd23f", "left");
  text(s.board.map((e, i) => (i + 1) + ". " + e.score + " " + e.rank).join("    ") || "—",
    470, 428, 19, "#ffffff", "left", 600);
  ctx.globalAlpha = 0.72 + 0.28 * Math.sin(tGlobal * 5);
  outlinedText("▶ TAP / SPACE — PLAY AGAIN", W / 2, 492, 34, "#52ffa8");
  ctx.globalAlpha = 1;
}

function draw() {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  if (mode === "attract") drawAttract();
  else if (mode === "play" && run) drawPlay();
  else if (mode === "results" && finalStats) drawResults();
  ctx.restore();
}

// ---------- Input ----------
const keys = { left: 0, right: 0 };
function canvasPos(evt) {
  const rect = canvas.getBoundingClientRect();
  const src = evt.touches && evt.touches[0] ? evt.touches[0] : evt;
  return {
    x: (src.clientX - rect.left) / rect.width * W,
    y: (src.clientY - rect.top) / rect.height * H,
  };
}
function press(x, y) {
  ensureAudio();
  if (mode === "attract") { startRun(); return; }
  if (mode === "results") {
    if (tGlobal - resultsAt > 0.6) startRun();
    return;
  }
  attackAt(x, y, false);
}
canvas.addEventListener("pointerdown", e => { e.preventDefault(); const p = canvasPos(e); press(p.x, p.y); });
canvas.addEventListener("touchstart", e => e.preventDefault(), { passive: false });

const muteBtn = document.getElementById("muteBtn");
function setMuted(m) {
  muted = m;
  muteBtn.textContent = muted ? "🔇 Sound: Off (M)" : "🔊 Sound: On (M)";
}
muteBtn.addEventListener("click", () => { ensureAudio(); setMuted(!muted); });
document.getElementById("fsBtn").addEventListener("click", toggleFullscreen);
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
}
window.addEventListener("keydown", e => {
  if (e.repeat && e.code !== "Space") return;
  switch (e.code) {
    case "ArrowLeft": case "KeyA": keys.left = 1; e.preventDefault(); break;
    case "ArrowRight": case "KeyD": keys.right = 1; e.preventDefault(); break;
    case "Space": case "Enter":
      e.preventDefault(); ensureAudio();
      if (mode === "attract") startRun();
      else if (mode === "results") { if (tGlobal - resultsAt > 0.6) startRun(); }
      else if (!e.repeat) attackAt(run.heroX, 200, true);
      break;
    case "KeyM": setMuted(!muted); break;
    case "KeyF": toggleFullscreen(); break;
  }
});
window.addEventListener("keyup", e => {
  if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = 0;
  if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = 0;
});

// ---------- Main loop (fixed logical size, CSS scales) ----------
let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Screenshot / demo states: ?state=play|boss2|boss3|dodge|results
(function demoState() {
  const s = new URLSearchParams(location.search).get("state");
  if (!s) return;
  if (s === "play" || s === "boss2" || s === "boss3" || s === "dodge") {
    run = newRun(); mode = "play"; run.introT = 0;
    if (s === "boss2") { run.bossIdx = 1; run.bossHp = 760; run.bossesDown = 1; run.combo = 14; run.maxCombo = 14; run.comboT = 1.6; run.damage = 1250; run.crits = 6; run.timeLeft = 41.2; }
    if (s === "boss3") { run.bossIdx = 2; run.bossHp = 620; run.bossesDown = 2; run.combo = 23; run.maxCombo = 23; run.comboT = 1.6; run.damage = 2900; run.crits = 13; run.timeLeft = 18.6; }
    if (s === "dodge") { run.bossHp = 520; run.combo = 9; run.maxCombo = 9; run.comboT = 1.6; run.damage = 430; run.crits = 3; run.timeLeft = 52.4;
      run.dodge = { lanes: [{ x: 385, w: 190 }], phase: "warn", t: 0.9 }; }
  } else if (s === "results") {
    run = newRun();
    run.bossesDown = 3; run.maxCombo = 31; run.crits = 17; run.hits = 88;
    run.damage = 3450; run.timeLeft = 14.3;
    endRun(true); resultsAt = tGlobal - 2;
  }
})();
