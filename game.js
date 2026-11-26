(() => {
"use strict";

const T = 28, W = 19, H = 21;
const SOURCE = [
  "###################",
  "#........#........#",
  "#.##.###.#.###.##.#",
  "#o##.###.#.###.##o#",
  "#.................#",
  "#.##.#.#####.#.##.#",
  "#....#...#...#....#",
  "####.### # ###.####",
  "####.#       #.####",
  "####.# ## ## #.####",
  "     . #GGG# .     ",
  "####.# ##### #.####",
  "####.#       #.####",
  "####.# ##### #.####",
  "#........#........#",
  "#.##.###.#.###.##.#",
  "#o.#.....P.....#.o#",
  "##.#.#.#####.#.#.##",
  "#....#...#...#....#",
  "#.................#",
  "###################"
];

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPP = { up: "down", down: "up", left: "right", right: "left" };
const ORDER = ["up", "left", "down", "right"];
const FACE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };
const DOOR = { c: 9, r: 9 }, EXIT = { c: 9, r: 8 }, HOME = { c: 9, r: 10 };
const GHOSTS = [
  { name: "red",    color: "#e5484d", start: { c: 9, r: 8 },  wait: 0, corner: { c: 17, r: 0 } },
  { name: "pink",   color: "#ee8ac0", start: { c: 9, r: 10 }, wait: 2, corner: { c: 1, r: 0 } },
  { name: "cyan",   color: "#2fb4d4", start: { c: 8, r: 10 }, wait: 5, corner: { c: 17, r: 20 } },
  { name: "orange", color: "#f59a3a", start: { c: 10, r: 10 }, wait: 8, corner: { c: 1, r: 20 } }
];
const COLOR = {
  wallEdge: "#5c7ce2", wallFill: "#e4eafd", door: "#ee8ac0",
  dot: "#e3b341", pellet: "#f08c00", pac: "#f7c600", pacEdge: "#cf9d00", scared: "#4a6cf7"
};
const COPY = {
  menu:  ["Maze Muncher", "Makan semua titik, ambil pellet besar, dan hindari hantu.", "Mulai main"],
  pause: ["Dijeda", "Permainan berhenti sampai kamu melanjutkan.", "Lanjutkan"],
  won:   ["Labirin bersih", "Semua titik habis dimakan.", "Main lagi"],
  lost:  ["Permainan selesai", "Hantu berhasil menangkapmu.", "Coba lagi"]
};

const $ = id => document.getElementById(id);
const canvas = $("game"), ctx = canvas.getContext("2d");
const store = {
  get() { try { return Number(localStorage.getItem("mazeMuncherBest")) || 0; } catch { return 0; } },
  set(v) { try { localStorage.setItem("mazeMuncherBest", v); } catch { /* storage tidak tersedia */ } }
};
const pad = n => String(n).padStart(6, "0");

let map, house, startPlayer, player, ghosts;
let score, lives, total, eaten, combo, power, invUntil, gt;
let state = "menu", best = store.get(), raf = 0, last = 0, scale = 1;

/*  Setup (awal kakgem  */
function newGame() {
  map = SOURCE.map(row => [...row]);
  house = new Set([`${DOOR.c},${DOOR.r}`]);
  total = eaten = 0;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = map[r][c];
    if (ch === "P") { startPlayer = { c, r }; map[r][c] = " "; }
    else if (ch === "G") { house.add(`${c},${r}`); map[r][c] = " "; }
    else if (ch === "." || ch === "o") total++;
  }
  score = 0; lives = 3; gt = 0;
  player = { dir: null, face: "left", next: "left", speed: 5, canHouse: false, pick: pickPlayer, arrive: p => eat(p.c, p.r) };
  resetActors();
  hud();
}

function resetActors() {
  Object.assign(player, { c: startPlayer.c, r: startPlayer.r, dir: null, face: "left", next: "left", t: 0 });
  ghosts = GHOSTS.map(d => ({
    d, c: d.start.c, r: d.start.r, t: 0, dir: d.name === "red" ? "left" : null,
    mode: d.name === "red" ? "active" : "house", canHouse: d.name !== "red",
    release: gt + d.wait, frightened: false, pick: pickGhost
  }));
  power = 0; combo = 0; invUntil = 0;
}

/* Grid helpers (oke noted) */
// Kolom -1 dan W adalah petak virtual untuk terowongan di baris yang tepinya terbuka.
function solid(c, r) {
  if (r < 0 || r >= H || c < -1 || c > W) return true;
  if (c < 0 || c >= W) return map[r][c < 0 ? 0 : W - 1] === "#";
  return map[r][c] === "#";
}
const isHouse = (c, r) => house.has(`${c},${r}`);
function canGo(e, d) {
  const c = e.c + DIRS[d][0], r = e.r + DIRS[d][1];
  return !solid(c, r) && (e.canHouse || !isHouse(c, r));
}
function pos(e) {
  const d = e.dir ? DIRS[e.dir] : [0, 0];
  return { x: (e.c + d[0] * e.t + .5) * T, y: (e.r + d[1] * e.t + .5) * T };
}

/* ---------- Movement ---------- */
// Gerak berbasis petak: entitas selalu berpindah dari pusat petak ke pusat petak berikutnya,
// jadi tidak ada lagi snap/teleport kecil yang membuat karakter macet OKE YA NOTED HARUS PELAJARIN!.
function advance(e, dist) {
  while (dist > 0) {
    if (e.t === 0) {
      e.dir = e.pick(e);
      if (!e.dir) return;
      if (e.face !== undefined) e.face = e.dir;
    }
    const need = 1 - e.t;
    if (dist < need) { e.t += dist; return; }
    dist -= need;
    e.c += DIRS[e.dir][0]; e.r += DIRS[e.dir][1]; e.t = 0;
    if (e.c === -1) e.c = W; else if (e.c === W) e.c = -1;
    if (e.arrive) e.arrive(e);
  }
}
function flip(e) {
  e.c += DIRS[e.dir][0]; e.r += DIRS[e.dir][1];
  e.t = 1 - e.t; e.dir = OPP[e.dir];
  if (e.face !== undefined) e.face = e.dir;
}
function pickPlayer(p) {
  if (canGo(p, p.next)) return p.next;
  return canGo(p, p.face) ? p.face : null;
}
function pathDir(g, to) {
  const key = (c, r) => `${c},${r}`, q = [[g.c, g.r]], prev = new Map([[key(g.c, g.r), null]]);
  while (q.length) {
    const [c, r] = q.shift();
    if (c === to.c && r === to.r) {
      let k = key(c, r), first = null;
      while (prev.get(k)) { first = prev.get(k).d; k = prev.get(k).from; }
      return first;
    }
    for (const d of ORDER) {
      const nc = c + DIRS[d][0], nr = r + DIRS[d][1], k = key(nc, nr);
      if (nc < 0 || nc >= W || prev.has(k) || !canGo({ c, r, canHouse: g.canHouse }, d)) continue;
      prev.set(k, { d, from: key(c, r) });
      q.push([nc, nr]);
    }
  }
  return null;
}
function target(g) {
  const [dx, dy] = DIRS[player.face];
  if (gt % 27 < 6) return g.d.corner;
  if (g.d.name === "red") return player;
  if (g.d.name === "pink") return { c: player.c + dx * 3, r: player.r + dy * 3 };
  if (g.d.name === "cyan") {
    const a = { c: player.c + dx * 2, r: player.r + dy * 2 }, red = ghosts[0];
    return { c: 2 * a.c - red.c, r: 2 * a.r - red.r };
  }
  return Math.hypot(g.c - player.c, g.r - player.r) > 6 ? player : g.d.corner;
}
function pickGhost(g) {
  if (g.mode === "eyes") {
    if (g.c === HOME.c && g.r === HOME.r) { g.mode = "leaving"; g.frightened = false; }
    else return pathDir(g, HOME) || ORDER.find(d => canGo(g, d)) || null;
  }
  if (g.mode === "leaving") {
    if (g.c === EXIT.c && g.r === EXIT.r) { g.mode = "active"; g.canHouse = false; }
    else return pathDir(g, EXIT) || ORDER.find(d => canGo(g, d)) || null;
  }
  let opts = ORDER.filter(d => d !== OPP[g.dir] && canGo(g, d));
  if (!opts.length) opts = ORDER.filter(d => canGo(g, d));
  if (!opts.length) return null;
  if (g.frightened) return opts[Math.floor(Math.random() * opts.length)];
  const tg = target(g), dist = d => (g.c + DIRS[d][0] - tg.c) ** 2 + (g.r + DIRS[d][1] - tg.r) ** 2;
  return opts.reduce((a, b) => (dist(b) < dist(a) ? b : a));
}

/*  Rules  (peraturan gamenya)*/
function eat(c, r) {
  const ch = map[r] && map[r][c];
  if (ch === ".") { score += 10; }
  else if (ch === "o") {
    score += 50; power = gt + 7; combo = 0;
    for (const g of ghosts) {
      if (g.mode === "eyes" || g.mode === "house") continue;
      g.frightened = true;
      if (g.t > 0) flip(g); else if (g.dir) g.dir = OPP[g.dir];
    }
  } else return;
  map[r][c] = " "; eaten++; hud();
  if (eaten >= total) end(true);
}
function collide() {
  const p = pos(player);
  for (const g of ghosts) {
    if (g.mode === "eyes" || g.mode === "house") continue;
    const q = pos(g);
    if (Math.hypot(p.x - q.x, p.y - q.y) > T * .6) continue;
    if (g.frightened) {
      g.frightened = false; g.mode = "eyes"; g.canHouse = true;
      score += 100 * 2 ** ++combo; hud();
    } else if (gt >= invUntil) {
      lives--; hud();
      if (lives <= 0) end(false); else { resetActors(); invUntil = gt + 2; }
      return;
    }
  }
}
function update(dt) {
  gt += dt;
  advance(player, player.speed * dt);
  if (state !== "playing") return;
  if (power && gt >= power) { power = 0; ghosts.forEach(g => { g.frightened = false; }); }
  for (const g of ghosts) {
    if (g.mode === "house") { if (gt < g.release) continue; g.mode = "leaving"; }
    const speed = g.mode === "eyes" ? 9 : g.frightened ? 2.6 : g.mode === "leaving" ? 3.5 : 4.4;
    advance(g, speed * dt);
  }
  collide();
}

/*Rendering (oks noted)*/
function drawWalls() {
  const path = new Path2D();
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (map[r][c] !== "#") continue;
    const x = (c + .5) * T, y = (r + .5) * T;
    path.moveTo(x, y); path.lineTo(x, y);
    if (map[r][c + 1] === "#") { path.moveTo(x, y); path.lineTo(x + T, y); }
    if (map[r + 1] && map[r + 1][c] === "#") { path.moveTo(x, y); path.lineTo(x, y + T); }
  }
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.strokeStyle = COLOR.wallEdge; ctx.lineWidth = 24; ctx.stroke(path);
  ctx.strokeStyle = COLOR.wallFill; ctx.lineWidth = 20; ctx.stroke(path);
  ctx.lineCap = "butt"; ctx.strokeStyle = COLOR.door; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(DOOR.c * T + 3, (DOOR.r + .5) * T); ctx.lineTo((DOOR.c + 1) * T - 3, (DOOR.r + .5) * T); ctx.stroke();
}
function drawDots() {
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = map[r][c];
    if (ch !== "." && ch !== "o") continue;
    ctx.beginPath();
    ctx.arc((c + .5) * T, (r + .5) * T, ch === "o" ? 6 + Math.sin(gt * 6) : 2.6, 0, Math.PI * 2);
    ctx.fillStyle = ch === "o" ? COLOR.pellet : COLOR.dot; ctx.fill();
  }
}
function drawPlayer() {
  if (gt < invUntil && Math.floor(gt * 8) % 2) return;
  const { x, y } = pos(player), a = FACE[player.face];
  const m = (player.dir ? .08 + .22 * Math.abs(Math.sin(gt * 16)) : .1) * Math.PI;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 12, a + m, a - m + Math.PI * 2); ctx.closePath();
  ctx.fillStyle = COLOR.pac; ctx.fill();
  ctx.lineWidth = 1.5; ctx.lineJoin = "round"; ctx.strokeStyle = COLOR.pacEdge; ctx.stroke();
}
function drawGhost(g) {
  const { x, y } = pos(g), f = DIRS[g.dir || "left"], scared = g.frightened && g.mode !== "eyes";
  const flash = scared && power - gt < 2 && Math.floor(gt * 6) % 2 === 0;
  if (g.mode !== "eyes") {
    const r = 12, w = 2 * r / 3;
    ctx.beginPath(); ctx.arc(x, y - 1, r, Math.PI, 0); ctx.lineTo(x + r, y + r);
    for (let i = 0; i < 3; i++) { ctx.lineTo(x + r - w * (i + .5), y + r - 4); ctx.lineTo(x + r - w * (i + 1), y + r); }
    ctx.closePath();
    ctx.fillStyle = scared ? (flash ? "#fff" : COLOR.scared) : g.d.color; ctx.fill();
    if (flash) { ctx.lineWidth = 1.5; ctx.strokeStyle = COLOR.scared; ctx.stroke(); }
  }
  if (scared) {
    ctx.fillStyle = ctx.strokeStyle = flash ? COLOR.scared : "#fff";
    for (const s of [-4, 4]) { ctx.beginPath(); ctx.arc(x + s, y - 3, 2, 0, Math.PI * 2); ctx.fill(); }
    ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 6, y + 6);
    for (let i = 1; i <= 4; i++) ctx.lineTo(x - 6 + i * 3, y + (i % 2 ? 3 : 6));
    ctx.stroke();
    return;
  }
  for (const s of [-4.5, 4.5]) {
    ctx.beginPath(); ctx.ellipse(x + s, y - 3, 3.8, 4.6, 0, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
    ctx.beginPath(); ctx.arc(x + s + f[0] * 1.8, y - 3 + f[1] * 2, 2, 0, Math.PI * 2); ctx.fillStyle = "#1c2a4a"; ctx.fill();
  }
}
function draw() {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, W * T, H * T);
  drawWalls(); drawDots(); drawPlayer(); ghosts.forEach(drawGhost);
}
function fit() {
  scale = canvas.clientWidth * (window.devicePixelRatio || 1) / (W * T);
  canvas.width = Math.round(W * T * scale);
  canvas.height = Math.round(H * T * scale);
  draw();
}

/*HUD & overlay (script UI oks noted) */
const livesEl = $("lives");
livesEl.innerHTML = "<i></i><i></i><i></i>";
function hud() {
  $("score").textContent = pad(score);
  $("best").textContent = pad(Math.max(best, score));
  $("left").textContent = total - eaten;
  $("progress").style.width = `${eaten / total * 100}%`;
  [...livesEl.children].forEach((el, i) => el.classList.toggle("lost", i >= lives));
  livesEl.setAttribute("aria-label", `${lives} nyawa tersisa`);
}
function showOverlay(kind, record) {
  const [title, message, button] = COPY[kind];
  $("title").textContent = title;
  $("message").textContent = kind === "won" || kind === "lost"
    ? `${message} Skor kamu ${score}${record ? ", rekor baru!" : "."}` : message;
  $("start").textContent = button;
  $("overlay").hidden = false;
  $("start").focus({ preventScroll: true });
}
function setState(s) {
  state = s;
  const btn = $("pause");
  btn.disabled = s !== "playing" && s !== "paused";
  btn.textContent = s === "paused" ? "Lanjutkan" : "Jeda";
}

/* Flow (PHAMAI BELAJAR LGI OKS, MANGAP */
function loop(now) {
  raf = 0;
  if (state !== "playing") return;
  const dt = Math.min((now - last) / 1000, .05);
  last = now;
  update(dt);
  draw();
  if (state === "playing") raf = requestAnimationFrame(loop);
}
function start() {
  if (state === "playing") return;
  if (state !== "paused") newGame();
  setState("playing");
  $("overlay").hidden = true;
  last = performance.now();
  if (raf) cancelAnimationFrame(raf);
  raf = requestAnimationFrame(loop);
}
function togglePause() {
  if (state === "playing") {
    setState("paused");
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    showOverlay("pause");
  } else if (state === "paused") start();
}
function end(win) {
  if (state !== "playing") return;
  const record = score > best;
  if (record) { best = score; store.set(best); }
  setState(win ? "won" : "lost");
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
  hud(); draw();
  showOverlay(win ? "won" : "lost", record);
}
function setDir(d) {
  player.next = d;
  if (state === "playing" && player.dir && player.t > 0 && d === OPP[player.dir]) flip(player);
}

/*  Input Keys (tuk kontrol oke)  */
const KEYS = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };
window.addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (KEYS[e.code]) { e.preventDefault(); setDir(KEYS[e.code]); return; }
  if (e.code === "Enter" && state === "playing") return;
  if (!["Space", "Enter", "Escape", "KeyP"].includes(e.code)) return;
  e.preventDefault();
  if (e.repeat) return;
  if (e.code === "Space" || e.code === "Enter") (state === "playing" && e.code === "Space") ? togglePause() : start();
  else togglePause();
});
window.addEventListener("keyup", e => { if (e.code === "Space") e.preventDefault(); });

document.querySelectorAll("[data-dir]").forEach(b =>
  b.addEventListener("pointerdown", e => { e.preventDefault(); setDir(b.dataset.dir); }));
let sx = 0, sy = 0;
canvas.addEventListener("pointerdown", e => { sx = e.clientX; sy = e.clientY; });
canvas.addEventListener("pointerup", e => {
  const dx = e.clientX - sx, dy = e.clientY - sy;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  setDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
});

$("start").addEventListener("click", start);
$("pause").addEventListener("click", e => { togglePause(); e.currentTarget.blur(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && state === "playing") togglePause(); });
new ResizeObserver(fit).observe(canvas);

newGame();
setState("menu");
fit();
showOverlay("menu");
})();
