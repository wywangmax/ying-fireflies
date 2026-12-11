// 灯 · lighthouse —— 夜 · 四章 VOL.03
// 深秋海边，黄昏刚入夜。礁石上的灯塔亮起，光束缓慢扫过天空与海面。
// 交互：左右移动鼠标拨转光束、让附近海浪涌起；点击海面放下一盏纸灯，随波漂向远方。

// ================= 参数 =================
const HZ = 880;                 // 地平线
const SEA_H = H - HZ;
const LAMP = { x: 772, y: 474 }; // 灯室中心
const BEAM_LEN = 1080;
const OMEGA = (Math.PI * 2) / 15; // 光束 15 秒转一圈
const PAL = {
  sky: [[0, [36, 31, 74]], [0.42, [52, 40, 90]], [0.7, [104, 62, 112]], [0.88, [184, 100, 114]], [1, [236, 146, 112]]],
  sea: [[0, [86, 66, 96]], [0.06, [40, 52, 78]], [0.3, [18, 42, 60]], [1, [7, 19, 30]]],
  sil: [20, 17, 38],
  cream: [255, 241, 201],
  coral: [232, 137, 107],
  warm: [255, 178, 104],
  ink: [250, 234, 212],
};
const ROW_N = 92, GROUPS = 6, GLINT_N = 700, MAX_LANTERNS = 18;

// 轻量 1D 值噪声（比 p5 noise 快很多，用于每帧上万次的波浪采样）
const NT = new Float32Array(1024);
function vn(x) {
  const i = Math.floor(x), f = x - i, a = NT[i & 1023], b = NT[(i + 1) & 1023];
  return a + (b - a) * f * f * (3 - 2 * f);
}

let bgG, fgG, beamC, glowCream, glowWarm, glowStar;
let rows = [], groupStyle = [], groupW = [], glints = [], stars = [], lanterns = [];
let rockBottom = [];
let t = 0, theta = 2.2, omegaKick = 0, swell = 0, mxS = -9999, myS = -9999;

const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const sstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const seaY = u => HZ + SEA_H * Math.pow(u, 1.8);
const seaU = y => Math.pow(Math.max(0, (y - HZ) / SEA_H), 1 / 1.8);

function setup() {
  Poster.setup({
    name: "deng", title: "灯", en: "LIGHTHOUSE", vol: "VOL.03",
    poem: [
      "the keeper lights the lamp at dusk,",
      "and every boat still far from shore",
      "is turned, a little, toward home.",
    ],
    ink: PAL.ink,
    audio: {
      root: 110,
      chords: [[0, 3, 7, 10, 14], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 7]],
      scale: [0, 3, 5, 7, 10],
      padType: "triangle", padCut: 650,
      voice: "bell", noteOct: 24, noteEvery: [3, 7],
      texture: { type: "waves", cut: 500, gain: 0.07, swell: 0.6 },
      critters: false,
    },
  });
  randomSeed(31); noiseSeed(31);
  noiseDetail(2, 0.5);
  for (let i = 0; i < NT.length; i++) NT[i] = random();

  glowCream = Poster.glow(PAL.cream, [255, 252, 240], 256);
  glowWarm = Poster.glow(PAL.warm, [255, 240, 205], 128);
  glowStar = Poster.glow([200, 210, 255], [255, 255, 255], 64);
  beamC = makeBeam();
  buildRows();
  buildGlints();
  buildBackground();
  buildForeground();
}

function draw() {
  const dt = Math.min(deltaTime, 50) / 1000;
  t += dt;

  // —— 鼠标：水平移动拨转光束；在海面上让附近的浪涌起 ——
  const inside = mouseX >= 0 && mouseX <= W && mouseY >= 0 && mouseY <= H;
  const mv = inside ? mouseX - pmouseX : 0;
  const sp = inside ? Math.hypot(mouseX - pmouseX, mouseY - pmouseY) : 0;
  omegaKick = constrain(omegaKick + mv * 0.0009, -2.2, 2.2) * 0.965;
  theta += (OMEGA + omegaKick) * dt;
  const onSea = inside && mouseY > HZ + 6;
  swell = lerp(swell, onSea ? 0.55 + Math.min(0.45, sp * 0.03) : 0, 0.04);
  if (onSea) { mxS = lerp(mxS < -999 ? mouseX : mxS, mouseX, 0.12); myS = lerp(myS < -999 ? mouseY : myS, mouseY, 0.12); }
  if (frameCount % 6 === 0) Ambient.setWind(swell * 0.5 + Math.min(1, Math.abs(omegaKick)) * 0.4);

  const c = Math.cos(theta), s = Math.sin(theta);
  const flare = Math.pow(Math.abs(s), 10);
  const beamA = (0.62 + 0.35 * Math.max(0, s)) * Math.min(1, Math.abs(c) * 2.4);
  const beamB = (0.62 + 0.35 * Math.max(0, -s)) * Math.min(1, Math.abs(c) * 2.4);

  image(bgG, 0, 0);
  drawStars();
  drawBeam(c, beamA, 1 + 0.35 * Math.max(0, s));
  drawBeam(-c, beamB, 1 + 0.35 * Math.max(0, -s));
  drawSea();
  drawGlints(c, beamA, beamB, flare);
  drawFoam();
  for (const l of lanterns) l.update(dt);
  lanterns = lanterns.filter(l => !l.dead);
  for (const l of lanterns) l.draw();

  image(fgG, 0, 0);

  // 灯室发光（叠加）
  const ctx = drawingContext;
  ctx.globalCompositeOperation = "lighter";
  Poster.drawGlow(glowCream, LAMP.x, LAMP.y, 300 + 14 * Math.sin(t * 2.1), 0.85);
  Poster.drawGlow(glowCream, LAMP.x, LAMP.y, 120, 0.9);
  if (flare > 0.01) Poster.drawGlow(glowCream, LAMP.x, LAMP.y, 520 + 700 * flare, 0.6 * flare);
  ctx.globalCompositeOperation = "source-over";

  Poster.type(t);
  Poster.grain();
}

// ================= 光束 =================
function makeBeam() {
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 320;
  const g = c.getContext("2d"), m = 160;
  const [r, gg, b] = [255, 222, 160];
  // 外层宽而淡的光雾
  g.filter = "blur(26px)";
  let grad = g.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, "rgba(255,226,176,0.45)");
  grad.addColorStop(0.3, "rgba(255,226,176,0.16)");
  grad.addColorStop(1, "rgba(255,226,176,0)");
  g.fillStyle = grad;
  g.beginPath(); g.moveTo(0, m - 16); g.lineTo(1010, m - 150); g.lineTo(1010, m + 150); g.lineTo(0, m + 16); g.fill();
  // 主光锥
  g.filter = "blur(12px)";
  grad = g.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, `rgba(${r},${gg},${b},0.9)`);
  grad.addColorStop(0.2, `rgba(${r},${gg},${b},0.5)`);
  grad.addColorStop(0.6, `rgba(${r},${gg},${b},0.18)`);
  grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grad;
  g.beginPath(); g.moveTo(0, m - 10); g.lineTo(1000, m - 104); g.lineTo(1000, m + 104); g.lineTo(0, m + 10); g.fill();
  g.filter = "blur(5px)";
  grad = g.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, "rgba(255,250,232,0.7)");
  grad.addColorStop(0.35, "rgba(255,246,220,0.18)");
  grad.addColorStop(0.8, "rgba(255,246,220,0)");
  g.fillStyle = grad;
  g.beginPath(); g.moveTo(0, m - 4); g.lineTo(900, m - 34); g.lineTo(900, m + 34); g.lineTo(0, m + 4); g.fill();
  return c;
}

// cx：光束在画面上的水平分量（-1~1），alpha 透明度，wide 宽度倍率
function drawBeam(cx, alpha, wide) {
  if (alpha < 0.01) return;
  const ctx = drawingContext, k = BEAM_LEN / 1024;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha;
  // 以灯室为原点：x 方向按 cos 缩放（3D 转动的投影），略微向下倾斜
  ctx.setTransform(cx * k, Math.abs(cx) * k * 0.1, 0, wide * (0.55 + 0.45 * Math.abs(cx)), LAMP.x, LAMP.y);
  ctx.drawImage(beamC, 0, -160);
  ctx.restore();
}

// ================= 海面：噪声驱动的横向波浪线 =================
function buildRows() {
  for (let i = 0; i < ROW_N; i++) {
    const u = 0.03 + 0.97 * (i / (ROW_N - 1));
    const y = seaY(u), s = (y - HZ) / SEA_H;
    rows.push({
      y, s, seed: i * 7.31,
      amp: 0.5 + 11 * s,
      kx: 0.006 / (s + 0.05),
      step: 9 + 14 * s,
      g: Math.min(GROUPS - 1, Math.floor(Math.sqrt(s) * GROUPS)),
    });
  }
  const far = [238, 160, 134], mid = [150, 150, 196], near = [112, 160, 184];
  for (let g = 0; g < GROUPS; g++) {
    const k = g / (GROUPS - 1);
    const col = k < 0.4 ? mix(far, mid, k / 0.4) : mix(mid, near, (k - 0.4) / 0.6);
    groupStyle.push(rgba(col, (0.34 + 0.26 * k).toFixed(3)));
    groupW.push(0.6 + 1.7 * k * k);
  }
}

function drawSea() {
  const ctx = drawingContext;
  const sw = swell > 0.01;
  for (let g = 0; g < GROUPS; g++) {
    ctx.beginPath();
    for (const r of rows) {
      if (r.g !== g) continue;
      const { kx, amp, step, seed } = r;
      const sx = 140 + 260 * r.s, sy = 30 + 110 * r.s;
      let prev = false;
      // 礁石后面的部分不用画
      const xEnd = r.y > 922 && r.y < 1006 ? 548 + (1006 - r.y) / 88 * 244 : W + 12;
      const p1 = seed - t * 0.16, p2 = seed * 1.3 + 300 + t * 0.11, p3 = seed * 2.1 + 600 - t * 0.05;
      for (let x = -12; x <= xEnd; x += step) {
        const xk = x * kx;
        const n = vn(xk + p1) * 0.62 + vn(xk * 1.9 + p2) * 0.38;
        let a = amp;
        if (sw) {
          const dx = (x - mxS) / sx, dy = (r.y - myS) / sy;
          const d2 = dx * dx + dy * dy;
          if (d2 < 6) a *= 1 + 2.6 * swell * Math.exp(-d2);
        }
        const y = r.y + (n - 0.5) * 2.6 * a + Math.sin(xk * 2.7 + t * 0.9 + seed) * a * 0.3;
        const on = vn(xk * 0.7 + p3) > 0.4;
        if (on) prev ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        prev = on;
      }
    }
    ctx.strokeStyle = groupStyle[g];
    ctx.lineWidth = groupW[g];
    ctx.stroke();
  }
}

// ================= 闪光：光束扫过处、灯塔正对时的光路、落日余晖 =================
function buildGlints() {
  for (let i = 0; i < GLINT_N; i++) {
    const u = 0.04 + 0.92 * Math.pow(random(), 1.35);
    const y = seaY(u), s = (y - HZ) / SEA_H;
    glints.push({ x: random(-20, W + 20), y: y + random(-2, 2), s, ph: random(TAU), sp: random(1.2, 3.4), len: 2 + 16 * s * random(0.6, 1.3) });
  }
}

function drawGlints(c, aA, aB, flare) {
  const ctx = drawingContext;
  const B = 4, cream = [[], [], [], []], coral = [[], [], [], []];
  const sunX = 250;
  for (const p of glints) {
    const far = (1 - p.s) * (1 - p.s);
    let I = 0;
    // 两道光束在海面上的投影带
    for (const [cx, a] of [[c, aA], [-c, aB]]) {
      if (a < 0.02) continue;
      const along = (p.x - LAMP.x) / (cx * BEAM_LEN);
      if (along > 0.05 && along < 1.1) I += a * 2.2 * sstep(0.05, 0.35, along) * (1 - sstep(0.75, 1.1, along)) * far;
    }
    // 光束正对观者时，灯塔下方出现一条闪烁的光路
    if (flare > 0.02) {
      const dx = (p.x - LAMP.x) / (20 + 130 * p.s);
      I += flare * 1.4 * Math.exp(-dx * dx);
    }
    const tw = Math.pow(0.5 + 0.5 * Math.sin(p.ph + t * p.sp), 6);
    const ic = Math.min(1, I) * tw;
    if (ic > 0.04) cream[Math.min(B - 1, (ic * B) | 0)].push(p);
    // 落日余晖的珊瑚色碎光（近地平线）
    const dsx = (p.x - sunX) / (26 + 110 * p.s);
    const Ic = 0.75 * Math.exp(-dsx * dsx) * (1 - sstep(0.05, 0.45, p.s)) * tw;
    if (Ic > 0.05) coral[Math.min(B - 1, (Ic * B) | 0)].push(p);
  }
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let b = 0; b < B; b++) {
    for (const [list, col, w] of [[cream[b], PAL.cream, 1.6], [coral[b], [255, 160, 120], 1.3]]) {
      if (!list.length) continue;
      ctx.beginPath();
      for (const p of list) { ctx.moveTo(p.x - p.len / 2, p.y); ctx.lineTo(p.x + p.len / 2, p.y); }
      ctx.strokeStyle = rgba(col, ((b + 1) / B * 0.9).toFixed(2));
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }
  ctx.lineCap = "butt";
  ctx.globalCompositeOperation = "source-over";
}

// 礁石脚下的白浪
function drawFoam() {
  const ctx = drawingContext;
  ctx.beginPath();
  for (let i = 0; i < rockBottom.length - 1; i++) {
    const [x0, y0] = rockBottom[i], [x1, y1] = rockBottom[i + 1];
    for (let k = 0; k < 3; k++) {
      const f = k / 3, x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
      const a = 0.5 + 0.5 * Math.sin(t * 1.1 + x * 0.031);
      const len = 6 + 18 * a, dy = 3 + 7 * (1 - a);
      ctx.moveTo(x - len / 2, y + dy);
      ctx.lineTo(x + len / 2, y + dy + Math.sin(x + t) * 0.8);
    }
  }
  ctx.strokeStyle = "rgba(220,226,236,0.32)";
  ctx.lineWidth = 1.3;
  ctx.stroke();
}

// ================= 远星 =================
function drawStars() {
  const ctx = drawingContext;
  ctx.globalCompositeOperation = "lighter";
  for (const st of stars) {
    const a = st.a * (0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(st.ph + t * st.sp), 2));
    Poster.drawGlow(glowStar, st.x, st.y, st.size, a);
  }
  ctx.globalCompositeOperation = "source-over";
}

// ================= 纸灯 =================
class Lantern {
  constructor(x, y) {
    this.x = x; this.u = Math.max(0.12, seaU(y));
    this.ph = random(TAU); this.born = t; this.dead = false;
    this.drift = random(-6, 6);
  }
  update(dt) {
    this.u -= dt * 0.034 * (this.u + 0.06); // 向远处漂去：越远越慢
    this.x += this.drift * dt * (0.3 + this.u);
    if (this.u < 0.035) this.dead = true;
  }
  draw() {
    const s = Math.pow(this.u, 1.8), age = t - this.born;
    const fade = Math.min(1, age / 0.8) * sstep(0.035, 0.22, this.u);
    if (fade < 0.01) return;
    const size = 5 + 40 * s;
    const bob = Math.sin(t * 1.4 + this.ph) * (0.6 + 4 * s);
    const x = this.x, y = seaY(this.u) + bob;
    const ctx = drawingContext;
    // 水中倒影：几段抖动的暖色短线
    ctx.globalCompositeOperation = "lighter";
    ctx.beginPath();
    for (let k = 1; k <= 6; k++) {
      const yy = y + size * 0.15 + k * size * 0.28;
      const hw = size * (0.55 - k * 0.07) * (0.7 + 0.3 * Math.sin(t * 2.3 + k * 1.7 + this.ph));
      const ox = Math.sin(t * 1.7 + k * 0.9 + this.ph) * size * 0.12;
      ctx.moveTo(x - hw + ox, yy); ctx.lineTo(x + hw + ox, yy);
    }
    ctx.strokeStyle = rgba(PAL.warm, (0.5 * fade).toFixed(3));
    ctx.lineWidth = Math.max(0.8, size * 0.08);
    ctx.stroke();
    Poster.drawGlow(glowWarm, x, y - size * 0.45, size * 7, 0.75 * fade);
    ctx.globalCompositeOperation = "source-over";
    // 纸灯：小木托 + 半透明发光的纸罩
    const tilt = Math.sin(t * 1.1 + this.ph) * 0.08;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(x, y);
    ctx.rotate(tilt);
    const w = size * 0.62, h = size * 0.72;
    ctx.fillStyle = "rgb(46,26,30)";
    ctx.beginPath(); ctx.moveTo(-w * 0.62, -size * 0.05); ctx.lineTo(w * 0.62, -size * 0.05); ctx.lineTo(w * 0.45, size * 0.1); ctx.lineTo(-w * 0.45, size * 0.1); ctx.fill();
    ctx.fillStyle = "rgb(255,186,112)";
    ctx.beginPath(); ctx.moveTo(-w / 2, -size * 0.05); ctx.lineTo(w / 2, -size * 0.05); ctx.lineTo(w * 0.42, -size * 0.05 - h); ctx.lineTo(-w * 0.42, -size * 0.05 - h); ctx.fill();
    ctx.fillStyle = "rgba(255,240,200,0.9)";
    ctx.fillRect(-w * 0.18, -size * 0.05 - h * 0.62, w * 0.36, h * 0.4);
    if (size > 12) {
      ctx.strokeStyle = "rgba(150,70,50,0.6)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -size * 0.05); ctx.lineTo(0, -size * 0.05 - h); ctx.stroke();
    }
    ctx.restore();
  }
}

function mousePressed(e) {
  if (!Poster.inCanvas(e)) return;
  let y = Math.max(mouseY, HZ + 40);
  if (mouseX > 520 && y < 1022) y = 1022; // 不要放进礁石后面
  lanterns.push(new Lantern(mouseX, y));
  if (lanterns.length > MAX_LANTERNS) lanterns.shift();
  try {
    Ambient.start();
    const xr = mouseX / W, base = Math.floor(random(0, 5));
    Ambient.drip(xr, 0.35);
    [0, 1, 2, 3].forEach(i => setTimeout(() => Ambient.note(base + Math.floor(random(0, 6)), 0.55 - i * 0.1, xr), 60 + i * 130 + random(60)));
  } catch (err) { console.warn(err); }
}

// ================= 背景预渲染 =================
function vgrad(ctx, y0, y1, stops) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [k, c] of stops) g.addColorStop(k, rgba(c, 1));
  return g;
}

function buildBackground() {
  bgG = createGraphics(W, H);
  bgG.pixelDensity(1);
  const ctx = bgG.drawingContext;
  ctx.fillStyle = vgrad(ctx, 0, HZ, PAL.sky);
  ctx.fillRect(0, 0, W, HZ);
  ctx.fillStyle = vgrad(ctx, HZ, H, PAL.sea);
  ctx.fillRect(0, HZ, W, SEA_H);

  // —— 天空（裁到地平线以上）——
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, HZ); ctx.clip();
  const sunX = 250, sunY = HZ + 26;
  let g = ctx.createRadialGradient(sunX, sunY, 20, sunX, sunY, 520);
  g.addColorStop(0, "rgba(255,190,140,0.55)");
  g.addColorStop(0.3, "rgba(240,140,110,0.18)");
  g.addColorStop(1, "rgba(240,140,110,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, HZ);
  // 薄云：暗紫的云带 + 被余晖照亮的下沿
  ctx.filter = "blur(10px)";
  for (let i = 0; i < 7; i++) {
    const y = random(700, 845), x = random(-100, W), w = random(260, 620), h = random(6, 16);
    ctx.fillStyle = `rgba(70,44,92,${random(0.35, 0.6).toFixed(2)})`;
    ctx.beginPath(); ctx.ellipse(x, y, w / 2, h, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgba(250,160,120,${random(0.12, 0.25).toFixed(2)})`;
    ctx.beginPath(); ctx.ellipse(x + 10, y + h * 0.9, w * 0.4, h * 0.45, 0, 0, TAU); ctx.fill();
  }
  ctx.filter = "none";
  // 套色错位的落日：先印一层玫红，再错开一点印珊瑚黄
  ctx.fillStyle = "rgba(236,92,112,0.75)";
  jitterCircle(ctx, sunX + 8, sunY + 4, 50, 1.2);
  ctx.fillStyle = "rgba(255,196,138,0.95)";
  jitterCircle(ctx, sunX, sunY, 50, 1.2);
  // 网点
  for (let i = 0; i < 260; i++) {
    const a = random(TAU), d = Math.sqrt(random()) * 48;
    ctx.fillStyle = `rgba(230,120,96,${random(0.15, 0.45).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(sunX + Math.cos(a) * d, sunY + Math.sin(a) * d, random(0.8, 2), 0, TAU); ctx.fill();
  }
  ctx.restore();

  // 静态小星（上方多、地平线附近少）
  for (let i = 0; i < 110; i++) {
    const y = Math.pow(random(), 1.6) * 640, x = random(W);
    ctx.fillStyle = `rgba(235,232,255,${(random(0.25, 0.75) * (1 - y / 700)).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(x, y, random(0.5, 1.4), 0, TAU); ctx.fill();
  }
  for (let i = 0; i < 16; i++) {
    stars.push({ x: random(W), y: Math.pow(random(), 1.3) * 560 + 20, size: random(14, 30), a: random(0.35, 0.8), ph: random(TAU), sp: random(0.6, 1.6) });
  }

  // —— 海面静态层 ——
  ctx.filter = "blur(24px)";
  // 落日倒影
  ctx.fillStyle = "rgba(240,140,110,0.2)";
  ctx.beginPath(); ctx.ellipse(250, HZ + 120, 34, 130, 0, 0, TAU); ctx.fill();
  // 礁石与灯塔的暗色倒影
  ctx.fillStyle = "rgba(10,10,26,0.55)";
  ctx.beginPath(); ctx.ellipse(820, 1060, 300, 70, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = "rgba(10,10,26,0.35)";
  ctx.fillRect(735, 1040, 74, 360);
  ctx.filter = "blur(3px)";
  ctx.fillStyle = "rgba(255,190,150,0.55)";
  ctx.fillRect(0, HZ - 1.5, W, 3); // 地平线亮边
  ctx.filter = "none";
}

function jitterCircle(ctx, cx, cy, r, j) {
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * TAU, rr = r + (noise(cx * 0.01 + Math.cos(a), Math.sin(a) + cy * 0.01) - 0.5) * j * 4;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.fill();
}

// 手绘感折线：把每条边细分并加噪声抖动
function jitterPath(ctx, pts, amp, seed, close = true) {
  ctx.beginPath();
  const n = pts.length, last = close ? n : n - 1;
  let first = true;
  for (let i = 0; i < last; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n];
    const len = Math.hypot(x1 - x0, y1 - y0), seg = Math.max(1, Math.ceil(len / 6));
    for (let k = 0; k < seg; k++) {
      const f = k / seg, x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
      const jx = (noise(seed + x * 0.05, y * 0.05) - 0.5) * amp * 2;
      const jy = (noise(seed + 50 + x * 0.05, y * 0.05) - 0.5) * amp * 2;
      if (first) { ctx.moveTo(x + jx, y + jy); first = false; } else ctx.lineTo(x + jx, y + jy);
    }
  }
  if (close) ctx.closePath();
}

function buildForeground() {
  fgG = createGraphics(W, H);
  fgG.pixelDensity(1);
  const ctx = fgG.drawingContext;
  const sil = rgba(PAL.sil, 1), lx = LAMP.x;

  // —— 礁石 ——
  const top = [[528, 1006], [560, 990], [596, 976], [628, 958], [660, 944], [694, 930], [728, 921], [772, 918],
    [812, 920], [846, 926], [884, 934], [920, 930], [958, 942], [1004, 950], [1046, 962], [1090, 968]];
  rockBottom = [[1090, 1014], [1040, 1010], [990, 1016], [940, 1008], [890, 1015], [840, 1009], [790, 1016],
    [740, 1010], [690, 1015], [640, 1008], [590, 1013], [528, 1006]];
  ctx.fillStyle = sil;
  jitterPath(ctx, top.concat(rockBottom), 3.2, 11);
  ctx.fill();
  rockBottom = rockBottom.slice().reverse();
  // 朝向落日一侧的珊瑚色描边
  ctx.strokeStyle = rgba(PAL.coral, 0.55);
  ctx.lineWidth = 1.6;
  jitterPath(ctx, top.slice(0, 7), 2.2, 11, false);
  ctx.stroke();
  // 礁石的刻线肌理
  ctx.strokeStyle = "rgba(74,58,104,0.55)";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < 70; i++) {
    const x = random(560, 1080), yTop = interpY(top, x) + 10, y = random(yTop, 1004);
    const l = random(6, 18);
    ctx.moveTo(x, y); ctx.lineTo(x + l, y - l * random(0.2, 0.6));
  }
  ctx.stroke();

  // —— 守灯人的小屋 ——
  ctx.fillStyle = sil;
  jitterPath(ctx, [[868, 936], [868, 898], [902, 872], [940, 898], [940, 932]], 1.2, 21);
  ctx.fill();
  ctx.fillRect(920, 872, 8, 18); // 烟囱
  let g = ctx.createRadialGradient(888, 912, 0, 888, 912, 40);
  g.addColorStop(0, "rgba(255,180,110,0.35)"); g.addColorStop(1, "rgba(255,180,110,0)");
  ctx.fillStyle = g; ctx.fillRect(840, 872, 96, 80);
  ctx.fillStyle = "rgb(255,196,128)";
  ctx.fillRect(882, 905, 11, 13);
  ctx.fillStyle = sil; ctx.fillRect(886.8, 905, 1.4, 13);

  // —— 灯塔塔身 ——
  const yB = 928, yT = 520, wB = 62, wT = 38;
  ctx.fillStyle = sil;
  jitterPath(ctx, [[lx - wB, yB], [lx - wT, yT], [lx + wT, yT], [lx + wB, yB]], 2.4, 31);
  ctx.fill();
  // 两道隐约的环纹
  ctx.save();
  jitterPath(ctx, [[lx - wB, yB], [lx - wT, yT], [lx + wT, yT], [lx + wB, yB]], 2.4, 31);
  ctx.clip();
  ctx.fillStyle = "rgba(52,40,80,0.8)";
  jitterPath(ctx, [[lx - 80, 642], [lx + 80, 638], [lx + 80, 684], [lx - 80, 686]], 1.6, 33); ctx.fill();
  jitterPath(ctx, [[lx - 80, 780], [lx + 80, 778], [lx + 80, 824], [lx - 80, 822]], 1.6, 34); ctx.fill();
  // 铅笔排线：右侧背光面的斜向细线
  ctx.strokeStyle = "rgba(8,6,20,0.55)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = yT + 6; y < yB; y += 5.5) {
    const half = wT + (wB - wT) * (y - yT) / (yB - yT);
    const x0 = lx + half * random(0.15, 0.4);
    ctx.moveTo(x0, y + random(-1, 1)); ctx.lineTo(lx + half + 2, y - random(6, 10));
  }
  ctx.stroke();
  ctx.strokeStyle = "rgba(120,90,140,0.22)";
  ctx.beginPath();
  for (let y = yT + 10; y < yB; y += 9) {
    const half = wT + (wB - wT) * (y - yT) / (yB - yT);
    ctx.moveTo(lx - half, y); ctx.lineTo(lx - half * random(0.45, 0.75), y + random(-2, 3));
  }
  ctx.stroke();
  // 塔身右侧的阴影
  g = ctx.createLinearGradient(lx - 60, 0, lx + 60, 0);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.55, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(6,4,16,0.6)");
  ctx.fillStyle = g; ctx.fillRect(lx - 80, yT, 160, yB - yT);
  ctx.restore();
  // 左侧余晖描边
  ctx.strokeStyle = rgba(PAL.coral, 0.6);
  ctx.lineWidth = 1.8;
  jitterPath(ctx, [[lx - wB + 1, yB - 6], [lx - wT + 1, yT + 4]], 1.2, 41, false);
  ctx.stroke();
  // 小窗与门
  ctx.fillStyle = "rgb(255,198,132)";
  ctx.fillRect(lx - 5, 600, 9, 15);
  ctx.fillStyle = "rgba(255,198,132,0.75)";
  ctx.fillRect(lx - 5, 742, 9, 15);
  ctx.fillStyle = "rgba(40,30,60,1)";
  ctx.beginPath(); ctx.moveTo(lx - 11, yB - 4); ctx.lineTo(lx - 11, yB - 32); ctx.arc(lx, yB - 32, 11, Math.PI, 0); ctx.lineTo(lx + 11, yB - 4); ctx.fill();

  // —— 回廊与栏杆 ——
  ctx.fillStyle = sil;
  jitterPath(ctx, [[lx - 58, 510], [lx + 58, 510], [lx + 52, 524], [lx - 52, 524]], 1, 51);
  ctx.fill();
  ctx.strokeStyle = sil; ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let x = lx - 52; x <= lx + 52; x += 9.5) { ctx.moveTo(x, 510); ctx.lineTo(x + (noise(x) - 0.5) * 1.5, 494); }
  ctx.moveTo(lx - 54, 494); ctx.lineTo(lx + 54, 493);
  ctx.stroke();

  // —— 灯室：套色错位（珊瑚底版 + 奶油主版）——
  const gx = lx - 30, gy = 448, gw = 60, gh = 46;
  ctx.fillStyle = rgba(PAL.coral, 0.9);
  jitterPath(ctx, [[gx + 6, gy + 4], [gx + gw + 6, gy + 4], [gx + gw + 6, gy + gh + 4], [gx + 6, gy + gh + 4]], 0.8, 61);
  ctx.fill();
  ctx.fillStyle = rgba(PAL.cream, 1);
  jitterPath(ctx, [[gx, gy], [gx + gw, gy], [gx + gw, gy + gh], [gx, gy + gh]], 0.8, 62);
  ctx.fill();
  ctx.strokeStyle = "rgba(20,17,38,0.7)"; ctx.lineWidth = 2;
  ctx.beginPath();
  for (const k of [0.25, 0.5, 0.75]) { ctx.moveTo(gx + gw * k, gy); ctx.lineTo(gx + gw * k + 0.8, gy + gh); }
  ctx.stroke();
  // 穹顶 + 尖顶
  ctx.fillStyle = sil;
  ctx.beginPath(); ctx.moveTo(lx - 38, 450); ctx.lineTo(lx + 38, 450); ctx.lineTo(lx + 34, 444);
  ctx.bezierCurveTo(lx + 28, 420, lx - 28, 420, lx - 34, 444); ctx.fill();
  ctx.strokeStyle = sil; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(lx, 428); ctx.lineTo(lx + 0.6, 404); ctx.stroke();
  ctx.beginPath(); ctx.arc(lx + 0.6, 404, 3.2, 0, TAU); ctx.fill();

  // —— 暗角 + 底部压暗（保证小诗可读）——
  g = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.28, W / 2, H * 0.5, H * 0.82);
  g.addColorStop(0, "rgba(4,4,14,0)"); g.addColorStop(1, "rgba(4,4,14,0.6)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  g = ctx.createLinearGradient(0, H - 300, 0, H);
  g.addColorStop(0, "rgba(4,8,16,0)"); g.addColorStop(1, "rgba(4,8,16,0.45)");
  ctx.fillStyle = g; ctx.fillRect(0, H - 300, W, 300);
  // 小诗背后的柔和压暗
  g = ctx.createRadialGradient(300, H - 140, 20, 300, H - 140, 420);
  g.addColorStop(0, "rgba(4,10,18,0.5)"); g.addColorStop(1, "rgba(4,10,18,0)");
  ctx.fillStyle = g; ctx.fillRect(0, H - 560, 760, 560);
}

function interpY(pts, x) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    if (x >= x0 && x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}
