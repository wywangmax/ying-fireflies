// 荷 · lotus —— 仲夏雨后的夜晚荷塘
// 墨绿水面 + 玉绿荷叶 + 柔粉荷花 + 套色月影 + 水下锦鲤暗影
// 交互：移动鼠标在水面拖出细纹、引来鱼影；点击落下一滴大雨，涟漪推动荷叶、惊散鱼群

// ================= 可调参数 =================
const ASP = 0.45;                 // 斜俯视：地面圆 → 屏幕椭圆的压扁比例
const ps = y => 0.55 + 0.6 * Math.min(1, Math.max(0, (y - 180) / (H - 180))); // 近大远小
const MOON = { x: 318, y: 842, rx: 74, ry: 66 };
const POEM = [
  "the rain is gone, the leaves still keep it,",
  "small beads that tremble as the carp pass,",
  "and summer opens one petal at a time.",
];
// 荷叶：x, y, 半径(地面), 深浅 0~1, 类型 flat 平铺 / roll 翻卷 / stand 立起
const LEAF_DEF = [
  [705, 300, 60, 0.45, "flat"], [226, 540, 62, 0.55, "flat"], [884, 262, 50, 0.75, "flat"], [1018, 336, 72, 0.3, "flat"], [548, 372, 44, 0.6, "flat"],
  [940, 528, 118, 0.2, "roll"], [628, 560, 94, 0.62, "flat"], [796, 708, 136, 0.35, "flat"], [470, 714, 70, 0.5, "flat"],
  [640, 1012, 168, 0.25, "flat"], [950, 1078, 176, 0.58, "roll"], [76, 1082, 150, 0.4, "flat"],
  [1004, 836, 100, 0.3, "stand"], [498, 912, 78, 0.5, "stand"],
];
// 荷花：x, y(水面), 茎高, 花瓣长, 类型, 相位, 开合周期(秒)
const FLOWER_DEF = [
  [722, 876, 165, 96, "open", 0.4, 26],
  [892, 486, 110, 68, "open", 5.0, 21],
  [598, 456, 70, 46, "open", 0.2, 31],
  [414, 656, 118, 54, "bud", 0, 1],
];

// ================= 全局 =================
let t = 0, dt = 1;
let bgG, koiG, warmGlow, dropGlow;
let items = [], leaves = [], flowers = [], koi = [], ripples = [], rains = [], sparks = [];
let nextRain = 1.5, trail = { x: -999, y: -999 }, mouseT = -10, flee = null, windS = 0;

function setup() {
  Poster.setup({
    name: "he", title: "荷", en: "LOTUS", vol: "VOL.04",
    poem: POEM, ink: [236, 226, 208],
    audio: {
      root: 146.83, scale: [0, 2, 4, 7, 9],
      chords: [[0, 7, 14], [-3, 4, 9], [-5, 2, 9], [-7, 0, 7]],
      padType: "sine", padCut: 600, padGain: 0.03,
      voice: "pluck", noteOct: 12, noteEvery: [2.2, 5.5],
      texture: { type: "waves", cut: 300, gain: 0.03, swell: 0.3 },
      critters: true,
    },
  });
  randomSeed(23); noiseSeed(23);
  buildBackground();
  koiG = createGraphics(W / 4, H / 4);
  koiG.pixelDensity(1);
  warmGlow = Poster.glow([255, 186, 140], [255, 238, 214]);
  dropGlow = Poster.glow([180, 225, 230], [255, 255, 255], 64);
  for (const d of LEAF_DEF) leaves.push(makeLeafItem(...d));
  for (const d of FLOWER_DEF) flowers.push(makeFlower(...d));
  items = [...leaves, ...flowers].sort((a, b) => a.y - b.y);
  // 平铺荷叶的水面投影直接烘焙进背景
  const bc = bgG.drawingContext;
  for (const L of leaves) {
    if (L.stand) continue;
    bc.save(); bc.translate(L.x + 9 * L.s, L.y + 12 * L.s); bc.rotate(L.base); bc.drawImage(L.sh, -L.w / 2, -L.cy); bc.restore();
  }
  for (let i = 0; i < 4; i++) koi.push(new Koi(i));
}

function draw() {
  t += min(deltaTime, 50) / 1000;
  dt = min(deltaTime, 50) / 16.67;
  handleMouse();
  handleRain();

  const ctx = drawingContext;
  ctx.drawImage(bgG.elt, 0, 0);
  drawMoonShimmer();

  // 水下鱼影：低分辨率绘制再放大，天然柔焦
  koiG.clear();
  for (const k of koi) { k.update(); k.draw(koiG); }
  ctx.globalAlpha = 0.46;
  ctx.drawImage(koiG.elt, 0, 0, W, H);
  ctx.globalAlpha = 1;

  // 涟漪
  for (const r of ripples) { r.update(); r.draw(); }
  ripples = ripples.filter(r => !r.dead);

  // 荷叶与荷花（按远近排序）
  for (const it of items) {
    it.update();
    if (it.kind === "leaf") drawLeaf(it); else drawFlower(it);
  }

  drawRain();
  Poster.type(t);
  Poster.grain();
}

// ================= 工具 =================
const lerpA = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const smooth = x => x * x * (3 - 2 * x);

// ================= 背景：水面渐变 + 水纹 + 套色月影 + 暗角 =================
function buildBackground() {
  bgG = createGraphics(W, H);
  bgG.pixelDensity(1);
  const ctx = bgG.drawingContext;
  const lg = ctx.createLinearGradient(0, 0, 0, H);
  lg.addColorStop(0, "rgb(26,50,54)");
  lg.addColorStop(0.22, "rgb(16,36,41)");
  lg.addColorStop(0.6, "rgb(13,31,36)");
  lg.addColorStop(1, "rgb(6,16,20)");
  ctx.fillStyle = lg;
  ctx.fillRect(0, 0, W, H);

  // 远处水汽
  ctx.filter = "blur(60px)";
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = "rgba(120,160,160,0.06)";
    ctx.beginPath();
    ctx.ellipse(random(W), random(120, 320), random(300, 600), random(40, 90), 0, 0, TAU);
    ctx.fill();
  }
  // 月光在水面的大光晕 + 竖向碎光带
  ctx.fillStyle = "rgba(240,214,170,0.07)";
  ctx.beginPath(); ctx.ellipse(MOON.x, MOON.y + 40, 260, 200, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = "rgba(240,214,170,0.06)";
  ctx.beginPath(); ctx.ellipse(MOON.x, MOON.y + 200, 70, 300, 0, 0, TAU); ctx.fill();
  ctx.filter = "none";

  // 手绘水纹：横向短笔触，远处细密、近处舒朗
  ctx.lineCap = "round";
  for (let i = 0; i < 1100; i++) {
    const y = 140 + pow(random(), 0.85) * (H - 140), s = ps(y);
    const x = random(-50, W + 50), len = random(14, 110) * s;
    const light = random() < 0.55;
    ctx.strokeStyle = light ? `rgba(130,180,178,${random(0.03, 0.08)})` : `rgba(0,6,8,${random(0.08, 0.18)})`;
    ctx.lineWidth = random(0.8, 2.2) * s;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len / 2, y + random(-2, 2) * s, x + len, y + random(-1, 1));
    ctx.stroke();
  }

  // 月影：孔版套色——先印粉色版，再错位印米白版；横向断开成水中倒影
  const strips = (dx, dy, col, jit) => {
    ctx.fillStyle = col;
    for (let yy = -MOON.ry; yy < MOON.ry; yy += 6) {
      const k = (yy + 3) / MOON.ry;
      if (abs(k) >= 1) continue;
      const hw = MOON.rx * sqrt(1 - k * k);
      const j1 = (noise(yy * 0.09, jit) - 0.5) * 22, j2 = (noise(yy * 0.09, jit + 9) - 0.5) * 22;
      const x0 = MOON.x - hw + j1 + dx, x1 = MOON.x + hw + j2 + dx;
      ctx.beginPath();
      ctx.roundRect(x0, MOON.y + yy + dy, max(4, x1 - x0), 3.8, 1.9);
      ctx.fill();
    }
  };
  strips(10, 5, "rgba(233,150,160,0.55)", 3);
  strips(0, 0, "rgba(242,228,194,0.9)", 5);
  // 月面网点
  for (let i = 0; i < 260; i++) {
    const a = random(TAU), d = sqrt(random());
    ctx.fillStyle = `rgba(190,150,110,${random(0.15, 0.35)})`;
    ctx.beginPath();
    ctx.arc(MOON.x + cos(a) * d * MOON.rx * 0.9, MOON.y + sin(a) * d * MOON.ry * 0.9, random(0.8, 2), 0, TAU);
    ctx.fill();
  }

  // 暗角
  const g = ctx.createRadialGradient(W / 2, H * 0.5, H * 0.22, W / 2, H * 0.5, H * 0.82);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.6)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

// 月影上的流动碎光
function drawMoonShimmer() {
  stroke(245, 226, 186, 70);
  strokeWeight(2);
  beginShape(LINES);
  for (let i = 0; i < 26; i++) {
    const y = MOON.y + MOON.ry + 10 + pow(i / 26, 1.3) * 330;
    const s = ps(y), w = (30 + 40 * noise(i * 0.7, t * 0.25)) * s * (1 - i / 34);
    const x = MOON.x + sin(t * 0.8 + i * 1.9) * 14 * s + (noise(i, 5) - 0.5) * 40;
    const vis = noise(i * 0.4, t * 0.6);
    if (vis < 0.42) continue;
    vertex(x - w / 2, y); vertex(x + w / 2, y);
  }
  endShape();
  noStroke();
}

// ================= 荷叶 =================
function leafPoly(R, asp, notchA, seed, cx, cy) {
  const pts = [], N = 160, nw = 0.1;
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU;
    let r = R * (0.92 + 0.14 * noise(seed + cos(a) * 1.2, seed + sin(a) * 1.2));
    r += R * 0.012 * sin(a * 21 + seed);
    const da = abs(atan2(sin(a - notchA), cos(a - notchA)));
    if (da < nw) r *= 0.05 + 0.95 * pow(da / nw, 0.8);
    pts.push([cx + cos(a) * r, cy + sin(a) * r * asp, a, r]);
  }
  return pts;
}

function makeLeaf(R, asp, notchA, shade, roll, seed) {
  const pad = 34, lift = roll ? R * 0.34 : 0;
  const w = ceil(2 * R * 1.08 + pad * 2), h = ceil(2 * R * asp * 1.08 + pad * 2 + lift);
  const cx = w / 2, cy = h / 2 + lift / 2;
  const g = createGraphics(w, h); g.pixelDensity(1);
  const ctx = g.drawingContext;
  const pts = leafPoly(R, asp, notchA, seed, cx, cy);
  const path = () => {
    ctx.beginPath();
    pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.closePath();
  };
  const c0 = lerpA([86, 140, 106], [60, 104, 84], shade);
  const c1 = lerpA([63, 122, 99], [47, 94, 80], shade);
  const c2 = lerpA([36, 76, 64], [24, 52, 46], shade);
  const gr = ctx.createRadialGradient(cx - R * 0.15, cy - R * asp * 0.3, 0, cx, cy, R * 1.05);
  gr.addColorStop(0, rgba(c0, 1));
  gr.addColorStop(0.45, rgba(c1, 1));
  gr.addColorStop(1, rgba(c2, 1));
  path(); ctx.fillStyle = gr; ctx.fill();

  ctx.save(); path(); ctx.clip();
  // 纸面斑驳
  for (let i = 0; i < R * 6; i++) {
    ctx.fillStyle = random() < 0.5 ? "rgba(200,230,200,0.05)" : "rgba(0,20,15,0.08)";
    ctx.beginPath();
    ctx.arc(random(w), random(h), random(1, 3.5), 0, TAU);
    ctx.fill();
  }
  // 放射状叶脉
  ctx.lineCap = "round";
  const NV = 15;
  for (let k = 0; k < NV; k++) {
    const a = notchA + 0.22 + k / (NV - 1) * (TAU - 0.44);
    ctx.strokeStyle = "rgba(160,205,165,0.2)";
    ctx.lineWidth = max(1, R * 0.014);
    ctx.beginPath(); ctx.moveTo(cx, cy);
    let fx = cx, fy = cy, fa = a;
    for (let s = 1; s <= 7; s++) {
      const f = s / 7, ang = a + (noise(seed + k, f * 2) - 0.5) * 0.16, rr = R * 0.97 * f;
      fx = cx + cos(ang) * rr; fy = cy + sin(ang) * rr * asp; fa = ang;
      ctx.lineTo(fx, fy);
      if (s === 4) {
        // 近叶缘处分叉
        for (const sg of [-1, 1]) {
          ctx.moveTo(fx, fy);
          ctx.lineTo(cx + cos(ang + sg * 0.1) * R * 0.98, cy + sin(ang + sg * 0.1) * R * 0.98 * asp);
          ctx.moveTo(fx, fy);
        }
      }
    }
    ctx.stroke();
  }
  // 叶缘内侧暗带 + 叶心
  ctx.lineWidth = R * 0.16; ctx.strokeStyle = "rgba(10,30,26,0.22)"; path(); ctx.stroke();
  ctx.fillStyle = "rgba(190,215,150,0.4)";
  ctx.beginPath(); ctx.ellipse(cx, cy, R * 0.05, R * 0.05 * asp, 0, 0, TAU); ctx.fill();
  ctx.restore();

  // 手绘叶缘
  ctx.strokeStyle = "rgba(14,34,30,0.75)"; ctx.lineWidth = 1.6; path(); ctx.stroke();
  ctx.strokeStyle = "rgba(196,230,200,0.38)"; ctx.lineWidth = 1.4;
  ctx.beginPath();
  let started = false;
  for (const p of pts) {
    const on = p[2] > PI * 1.08 && p[2] < PI * 1.9;
    if (on) {
      const x = p[0] - cos(p[2]) * 3, y = p[1] - sin(p[2]) * 3 * asp;
      started ? ctx.lineTo(x, y) : ctx.moveTo(x, y); started = true;
    }
  }
  ctx.stroke();

  // 翻卷的叶缘：擦掉叶缘一段，再画翻起来的叶背
  if (roll) {
    const rollA = HALF_PI + (noise(seed) - 0.5) * 1.2, span = 0.6;
    const arc = pts.filter(p => abs(atan2(sin(p[2] - rollA), cos(p[2] - rollA))) < span)
      .sort((p, q) => atan2(sin(p[2] - rollA), cos(p[2] - rollA)) - atan2(sin(q[2] - rollA), cos(q[2] - rollA)));
    const fold = arc.map(p => {
      const da = atan2(sin(p[2] - rollA), cos(p[2] - rollA)), wk = cos(da / span * HALF_PI);
      const rf = p[3] * (1 - 0.16 * wk);
      return [cx + cos(p[2]) * rf, cy + sin(p[2]) * rf * asp, wk, p];
    });
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    arc.forEach((p, i) => i ? ctx.lineTo(p[0] + cos(p[2]) * 3, p[1] + sin(p[2]) * 3) : ctx.moveTo(p[0], p[1]));
    for (let i = fold.length - 1; i >= 0; i--) ctx.lineTo(fold[i][0], fold[i][1]);
    ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    const flap = fold.map(([fx, fy, wk, p]) => [fx - (p[0] - fx) * 0.5, fy - (p[1] - fy) * 0.25 - R * 0.13 * sqrt(wk)]);
    const fm = fold[fold.length >> 1], fl = flap[flap.length >> 1];
    const fg = ctx.createLinearGradient(fm[0], fm[1], fl[0], fl[1]);
    fg.addColorStop(0, "rgb(70,108,84)");
    fg.addColorStop(1, "rgb(146,176,128)");
    ctx.beginPath();
    fold.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    for (let i = flap.length - 1; i >= 0; i--) ctx.lineTo(flap[i][0], flap[i][1]);
    ctx.closePath();
    ctx.fillStyle = fg; ctx.fill();
    ctx.strokeStyle = "rgba(14,34,30,0.7)"; ctx.lineWidth = 1.4; ctx.stroke();
    // 卷边高光
    ctx.strokeStyle = "rgba(210,232,190,0.55)"; ctx.lineWidth = 1.6;
    ctx.beginPath();
    flap.forEach((p, i) => i ? ctx.lineTo(p[0], p[1] + 1.5) : ctx.moveTo(p[0], p[1] + 1.5));
    ctx.stroke();
    // 叶背的细脉
    ctx.strokeStyle = "rgba(70,105,80,0.45)"; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 4; i < fold.length - 4; i += 6) { ctx.moveTo(fold[i][0], fold[i][1]); ctx.lineTo(flap[i][0], flap[i][1]); }
    ctx.stroke();
    // 折线的阴影
    ctx.strokeStyle = "rgba(5,20,16,0.5)"; ctx.lineWidth = 3;
    ctx.beginPath();
    fold.forEach((p, i) => i ? ctx.lineTo(p[0], p[1] + 2) : ctx.moveTo(p[0], p[1] + 2));
    ctx.stroke();
  }

  // 投在水面的影子
  const sg = createGraphics(w, h); sg.pixelDensity(1);
  const sc = sg.drawingContext;
  sc.filter = "blur(9px)";
  sc.fillStyle = "rgba(0,8,10,0.6)";
  sc.beginPath();
  pts.forEach((p, i) => i ? sc.lineTo(p[0], p[1]) : sc.moveTo(p[0], p[1]));
  sc.closePath(); sc.fill();
  return { img: g.elt, sh: sg.elt, w, h, cy };
}

function makeLeafItem(x, y, R, shade, type) {
  const s = ps(y), Rs = R * s, seed = random(100);
  const stand = type === "stand";
  const asp = stand ? 0.8 : ASP * random(0.95, 1.08);
  const L = makeLeaf(Rs, asp, random(TAU), shade, type !== "flat", seed);
  const drops = [];
  const nd = R > 90 ? floor(random(2, 5)) : R > 60 ? floor(random(1, 3)) : 0;
  for (let i = 0; i < nd; i++) {
    const a = random(TAU), d = random(0.15, 0.6) * Rs;
    drops.push([cos(a) * d, sin(a) * d * asp, random(2, 4.5) * s, random(TAU)]);
  }
  return {
    kind: "leaf", x, y, s, R, Rs, ...L, seed, drops, stand: stand ? R * 1.7 : 0,
    base: random(-0.12, 0.12), z: 0, vz: 0, rot: 0, vr: 0, sx: 0, vsx: 0,
    update() {
      this.vz += -0.035 * this.z * dt; this.vz *= pow(0.94, dt); this.z += this.vz * dt;
      this.vr += -0.03 * this.rot * dt; this.vr *= pow(0.95, dt); this.rot += this.vr * dt;
      this.vsx += -0.025 * this.sx * dt; this.vsx *= pow(0.95, dt); this.sx += this.vsx * dt;
    },
    hit(imp, dir) { this.vz += imp * 2.4; this.vr += imp * 0.012 * dir; this.vsx += imp * 2.2 * dir; },
  };
}

function drawLeaf(L) {
  const ctx = drawingContext;
  if (!L.stand) {
    const bob = sin(t * 0.7 + L.seed) * 1.3 + L.z;
    ctx.save();
    ctx.translate(L.x, L.y + bob);
    ctx.rotate(L.base + L.rot);
    ctx.drawImage(L.img, -L.w / 2, -L.cy);
    drawDrops(L, ctx);
    ctx.restore();
  } else {
    const s = L.s, hx = L.x + L.sx + sin(t * 0.6 + L.seed) * 3 * s, hy = L.y - L.stand * s;
    // 水面小圈 + 茎
    noFill();
    stroke(190, 220, 210, 40); strokeWeight(1.2);
    ellipse(L.x, L.y, 26 * s, 26 * s * ASP);
    stroke(40, 80, 60); strokeWeight(5 * s);
    bezier(L.x, L.y, L.x, L.y - L.stand * s * 0.5, hx, hy + L.stand * s * 0.4, hx, hy);
    noStroke();
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate((L.x > 700 ? -0.32 : 0.3) + L.base + L.rot * 2 + L.sx * 0.004);
    ctx.drawImage(L.img, -L.w / 2, -L.cy);
    drawDrops(L, ctx);
    ctx.restore();
  }
}

function drawDrops(L, ctx) {
  for (const [dx, dy, r, ph] of L.drops) {
    const tw = 0.55 + 0.45 * sin(t * 1.3 + ph);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.5 * tw;
    ctx.drawImage(dropGlow, dx - r * 5, dy - r * 5, r * 10, r * 10);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(5,20,18,0.45)";
    ctx.beginPath(); ctx.ellipse(dx + r * 0.3, dy + r * 0.45, r, r * 0.6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(200,232,226,0.55)";
    ctx.beginPath(); ctx.ellipse(dx, dy, r, r * 0.75, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(255,255,250,0.95)";
    ctx.beginPath(); ctx.arc(dx - r * 0.35, dy - r * 0.25, r * 0.3, 0, TAU); ctx.fill();
  }
}

// ================= 荷花 =================
function makeFlower(x, y, h, L, type, phase, T) {
  return {
    kind: "flower", x, y, h, L, bud: type === "bud", phase, T, s: ps(y), seed: random(100),
    sx: 0, vsx: 0,
    update() { this.vsx += -0.022 * this.sx * dt; this.vsx *= pow(0.955, dt); this.sx += this.vsx * dt; },
    hit(imp, dir) { this.vsx += imp * 2.6 * dir; },
  };
}

function drawFlower(F) {
  const s = F.s, L = F.L * s;
  const hx = F.x + F.sx + sin(t * 0.5 + F.seed) * (F.bud ? 5 : 3) * s, hy = F.y - F.h * s;
  noFill();
  stroke(190, 220, 210, 40); strokeWeight(1.2);
  ellipse(F.x, F.y, 30 * s, 30 * s * ASP);
  stroke(44, 84, 62); strokeWeight(4.5 * s);
  bezier(F.x, F.y, F.x, F.y - F.h * s * 0.5, hx, hy + F.h * s * 0.4, hx, hy);
  noStroke();

  let o = 0;
  if (!F.bud) o = smooth(0.5 - 0.5 * cos(TAU * t / F.T + F.phase));
  const layers = F.bud
    ? [[5, 0.16, 1.0, 0, 0.5]]
    : [[9, 0.45 + 0.95 * o, 1.0, 0, 0.62], [7, 0.28 + 0.62 * o, 0.88, 0.4, 0.6], [5, 0.14 + 0.36 * o, 0.72, 0.2, 0.55]];
  const petals = [];
  layers.forEach(([n, th, len, off, wid], li) => {
    for (let i = 0; i < n; i++) {
      const ph = off + i / n * TAU + (noise(F.seed + li * 10 + i) - 0.5) * 0.5 + t * 0.01;
      const thh = th * (0.9 + 0.2 * noise(F.seed + i, li));
      petals.push({ ph, th: thh, len: L * len * (0.92 + 0.16 * noise(F.seed * 2 + i, li)), wid, z: sin(thh) * sin(ph) });
    }
  });
  petals.sort((a, b) => a.z - b.z);
  const ctx = drawingContext;
  // 温暖的花心微光（先画在花瓣后面，避免过曝）
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = F.bud ? 0.1 : 0.12 + 0.22 * o;
  const gs = L * (F.bud ? 2.6 : 4.2);
  ctx.drawImage(warmGlow, hx - gs / 2, hy - L * 0.3 - gs / 2, gs, gs);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  let podDone = F.bud;
  for (const p of petals) {
    if (!podDone && p.z > 0) { drawPod(ctx, hx, hy, L, o); podDone = true; }
    drawPetal(ctx, hx, hy, p, F.bud);
  }
  if (!podDone) drawPod(ctx, hx, hy, L, o);
}

function drawPetal(ctx, bx, by, p, bud) {
  const cp = cos(p.ph), sp = sin(p.ph), L = p.len, W = L * p.wid;
  const P = (th, len, wk) => {
    const st = sin(th), ct = cos(th);
    const X = st * cp * len - sp * wk, Y = ct * len, Z = st * sp * len + cp * wk;
    return [bx + X, by - Y * 0.89 + Z * 0.45];
  };
  const a1 = P(p.th, L * 0.12, W * 0.85), a2 = P(p.th - 0.08, L * 0.72, W * 0.95);
  const b1 = P(p.th, L * 0.12, -W * 0.85), b2 = P(p.th - 0.08, L * 0.72, -W * 0.95);
  const tp = P(p.th - 0.3, L, 0);
  const back = p.z < 0;
  const k = (back ? 0.8 : 1) * (0.92 + 0.08 * cp);
  const gr = ctx.createLinearGradient(bx, by, tp[0], tp[1]);
  gr.addColorStop(0, rgba([250 * k, 226 * k, 222 * k], 1));
  gr.addColorStop(bud ? 0.3 : 0.5, rgba([240 * k, 176 * k, 184 * k], 1));
  gr.addColorStop(1, rgba([214 * k, 112 * k, 136 * k], 1));
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.bezierCurveTo(a1[0], a1[1], a2[0], a2[1], tp[0], tp[1]);
  ctx.bezierCurveTo(b2[0], b2[1], b1[0], b1[1], bx, by);
  ctx.fillStyle = gr; ctx.fill();
  ctx.strokeStyle = "rgba(140,60,84,0.55)"; ctx.lineWidth = 1; ctx.stroke();
  // 花瓣中脉
  const m = P(p.th - 0.12, L * 0.8, 0);
  ctx.strokeStyle = "rgba(255,236,236,0.28)";
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(m[0], m[1]); ctx.stroke();
}

function drawPod(ctx, x, y, L, o) {
  if (o < 0.05) return;
  const r = L * (0.2 + 0.08 * o), cy = y - L * 0.18;
  // 花蕊
  ctx.strokeStyle = `rgba(246,206,120,${0.8 * o})`; ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 0; i < 22; i++) {
    const a = i / 22 * TAU, l = r * (1.25 + 0.3 * sin(i * 3.7));
    ctx.moveTo(x + cos(a) * r * 0.9, cy + sin(a) * r * 0.45 * 0.9);
    ctx.lineTo(x + cos(a) * l, cy + sin(a) * l * 0.45 - r * 0.5);
  }
  ctx.stroke();
  // 莲蓬
  ctx.fillStyle = "rgb(198,186,96)";
  ctx.beginPath(); ctx.ellipse(x, cy + r * 0.2, r, r * 0.5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = "rgb(226,212,118)";
  ctx.beginPath(); ctx.ellipse(x, cy, r, r * 0.45, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = "rgba(120,110,50,0.8)";
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * TAU, d = i ? 0.55 : 0;
    ctx.beginPath(); ctx.arc(x + cos(a) * r * d, cy + sin(a) * r * d * 0.45, r * 0.09, 0, TAU); ctx.fill();
  }
}

// ================= 锦鲤暗影 =================
class Koi {
  constructor(i) {
    this.x = random(160, 920); this.y = random(380, 1150);
    this.h = random(TAU); this.sp = random(0.55, 0.85);
    this.len = random(95, 135); this.ph = random(TAU); this.seed = random(100);
    this.col = [[196, 84, 54], [214, 116, 66], [178, 62, 54], [220, 208, 190]][i % 4];
    this.patch = i % 2 === 0;
    this.turn = 0;
  }
  update() {
    let turn = (noise(this.seed, t * 0.1) - 0.5) * 0.035;
    const steer = (tx, ty, k) => {
      const a = atan2(ty - this.y, tx - this.x);
      turn += atan2(sin(a - this.h), cos(a - this.h)) * k;
    };
    if (this.x < 120 || this.x > 960 || this.y < 330 || this.y > 1180) steer(560, 780, 0.025);
    let spd = this.sp;
    if (t - mouseT < 2.5) {
      const d = dist(mouseX, mouseY, this.x, this.y);
      if (d > 110 && d < 560) { steer(mouseX, mouseY, 0.012); spd *= 1.2; }
    }
    if (flee && t - flee.t < 4.5) {
      const d = dist(flee.x, flee.y, this.x, this.y);
      if (d < 440) {
        const k = (1 - d / 440) * (1 - (t - flee.t) / 4.5);
        steer(2 * this.x - flee.x, 2 * this.y - flee.y, 0.09 * k);
        spd *= 1 + 3 * k;
      }
    }
    this.turn = lerp(this.turn, constrain(turn, -0.05, 0.05), 0.2);
    this.h += this.turn * dt;
    this.ph += (0.05 + spd * 0.07) * dt;
    const s = ps(this.y);
    this.x += cos(this.h) * spd * s * dt;
    this.y += sin(this.h) * spd * s * 0.62 * dt;
  }
  draw(g) {
    const s = ps(this.y) / 4, N = 12, seg = this.len * s / N, sq = 0.62;
    let x = this.x / 4, y = this.y / 4;
    const pts = [[x, y, this.h]];
    for (let i = 1; i <= N; i++) {
      const f = i / N;
      const a = this.h + sin(this.ph - f * 2.4) * 0.55 * f * f - this.turn * f * 8;
      x -= cos(a) * seg; y -= sin(a) * seg * sq;
      pts.push([x, y, a]);
    }
    const wAt = f => this.len * s * 0.13 * (f < 0.25 ? 0.35 + 0.65 * sqrt(f / 0.25) : 0.08 + 0.92 * (1 - f) / 0.75);
    g.noStroke();
    g.fill(...this.col, 170);
    g.beginShape();
    for (let i = 0; i <= N; i++) {
      const [px, py, a] = pts[i], w = wAt(i / N);
      g.vertex(px + cos(a + HALF_PI) * w, py + sin(a + HALF_PI) * w * sq);
    }
    for (let i = N; i >= 0; i--) {
      const [px, py, a] = pts[i], w = wAt(i / N);
      g.vertex(px - cos(a + HALF_PI) * w, py - sin(a + HALF_PI) * w * sq);
    }
    g.endShape(CLOSE);
    // 尾鳍
    const [tx, ty, ta] = pts[N], tl = this.len * s * 0.26, sw = sin(this.ph - 2.6) * 0.4;
    g.beginShape();
    g.vertex(tx, ty);
    g.vertex(tx - cos(ta + 0.55 + sw) * tl, ty - sin(ta + 0.55 + sw) * tl * sq);
    g.vertex(tx - cos(ta + sw) * tl * 0.6, ty - sin(ta + sw) * tl * 0.6 * sq);
    g.vertex(tx - cos(ta - 0.55 + sw) * tl, ty - sin(ta - 0.55 + sw) * tl * sq);
    g.endShape(CLOSE);
    // 胸鳍
    const [fx, fy, fa] = pts[3], fl = this.len * s * 0.12, flap = sin(this.ph * 1.3) * 0.3;
    for (const sg of [-1, 1]) {
      const a = fa + PI + sg * (1.1 + flap);
      g.ellipse(fx + cos(a) * fl, fy + sin(a) * fl * sq, fl * 1.1, fl * 0.6);
    }
    // 背上的白斑
    if (this.patch) {
      g.fill(240, 230, 214, 120);
      const [px, py] = pts[3];
      g.ellipse(px, py, this.len * s * 0.16, this.len * s * 0.1);
    }
  }
}

// ================= 涟漪 =================
class Ripple {
  constructor(x, y, max, amp, speed, rings) {
    this.x = x; this.y = y; this.max = max; this.amp = amp; this.speed = speed;
    this.rings = rings; this.r = 0; this.pr = 0; this.s = ps(y); this.dead = false;
    // 预先算好每圈的手绘抖动与断口
    const seed = random(100);
    this.wob = []; this.on = [];
    for (let k = 0; k < rings; k++) {
      const w = [], o = [];
      for (let i = 0; i <= Ripple.NS; i++) {
        const ang = i / Ripple.NS * TAU;
        w.push([cos(ang) * (1 + (noise(seed + k, i * 0.3) - 0.5) * 0.07), sin(ang) * (1 + (noise(seed + k, i * 0.3) - 0.5) * 0.07)]);
        o.push(noise(seed + k * 3, i * 0.22) < 0.66);
      }
      this.wob.push(w); this.on.push(o);
    }
  }
  update() {
    this.pr = this.r;
    this.r += this.speed * dt / 60 * (1 - 0.5 * this.r / this.max);
    if (this.r > this.max) { this.dead = true; return; }
    if (this.amp < 0.5) return;
    const life = this.r / this.max;
    for (const it of items) {
      const sx = it.kind === "leaf" && !it.stand ? it.x : it.x, sy = it.y;
      const d = sqrt((sx - this.x) ** 2 + ((sy - this.y) / ASP) ** 2) / it.s;
      if (this.pr < d && d <= this.r) it.hit(this.amp * (1 - life), Math.sign(sx - this.x) || 1);
    }
  }
  draw() {
    const life = this.r / this.max;
    const a0 = 190 * this.amp * pow(1 - life, 1.3) * min(1, this.r / 18);
    for (let k = 0; k < this.rings; k++) {
      const rr = this.r - k * 16;
      if (rr < 3) continue;
      const a = a0 * (1 - k * 0.22);
      for (const pass of [0, 1]) {
        const off = pass ? -3 * this.s : 0;
        if (pass) stroke(0, 8, 10, a * 0.55); else stroke(205, 230, 222, a);
        strokeWeight((pass ? 2.2 : 1.5) * this.s * (1 - k * 0.15));
        beginShape(LINES);
        const wb = this.wob[k], on = this.on[k], R = rr * this.s + off;
        let px = 0, py = 0;
        for (let i = 0; i <= Ripple.NS; i++) {
          const x = this.x + wb[i][0] * R, y = this.y + wb[i][1] * R * ASP;
          if (i > 0 && on[i]) { vertex(px, py); vertex(x, y); }
          px = x; py = y;
        }
        endShape();
      }
    }
    noStroke();
  }
}

Ripple.NS = 44;

// ================= 雨滴 =================
function handleRain() {
  if (t > nextRain) {
    nextRain = t + random(0.6, 2.0);
    rains.push({ x: random(40, W - 40), y: random(300, 1220), t0: t });
  }
  for (const r of rains) {
    if (t - r.t0 >= 0.3 && !r.done) {
      r.done = true;
      landDrop(r.x, r.y, false);
    }
  }
  rains = rains.filter(r => !r.done);
}

function landDrop(x, y, big) {
  let onLeaf = null;
  if (!big) {
    for (const L of leaves) {
      if (L.stand) continue;
      if (((x - L.x) / L.Rs) ** 2 + ((y - L.y) / (L.Rs * ASP)) ** 2 < 0.8) onLeaf = L;
    }
  }
  if (onLeaf) {
    onLeaf.vz += 1.6; onLeaf.vr += random(-0.006, 0.006);
  } else {
    ripples.push(big ? new Ripple(x, y, 360, 1, 120, 4) : new Ripple(x, y, random(70, 120), 0.6, 55, 2));
  }
  const n = big ? 12 : 4, s = ps(y);
  for (let i = 0; i < n; i++) {
    sparks.push({ x, y, vx: random(-1.5, 1.5) * s, vy: -random(1.5, big ? 4.5 : 3) * s, g: y, life: 1 });
  }
  if (ripples.length > 70) ripples.splice(0, ripples.length - 70);
  if (!big && random() < 0.5) { try { Ambient.drip(x / W, 0.2); } catch (e) {} }
}

function drawRain() {
  stroke(210, 232, 228, 110);
  strokeWeight(1.3);
  beginShape(LINES);
  for (const r of rains) {
    const f = (t - r.t0) / 0.3, s = ps(r.y), len = 46 * s;
    const yy = r.y - (1 - f) * 260 * s, xx = r.x - (1 - f) * 18 * s;
    vertex(xx + 3 * s, yy - len); vertex(xx, yy);
  }
  endShape();
  stroke(220, 240, 235, 160);
  strokeWeight(2);
  beginShape(POINTS);
  for (const p of sparks) {
    p.vy += 0.18 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= 0.03 * dt;
    if (p.y > p.g) p.life = 0;
    if (p.life > 0) vertex(p.x, p.y);
  }
  endShape();
  sparks = sparks.filter(p => p.life > 0);
  noStroke();
}

// ================= 交互 =================
function handleMouse() {
  const inside = mouseX > 0 && mouseX < W && mouseY > 0 && mouseY < H;
  const mv = inside ? dist(mouseX, mouseY, pmouseX, pmouseY) : 0;
  windS = lerp(windS, min(1, mv / 40), 0.06);
  if (frameCount % 6 === 0) { try { Ambient.setWind(windS); } catch (e) {} }
  if (inside && mv > 0.5) {
    mouseT = t;
    if (mouseY > 270 && dist(mouseX, mouseY, trail.x, trail.y) > 60 * ps(mouseY)) {
      ripples.push(new Ripple(mouseX, mouseY, random(45, 70), 0.32, 45, 1));
      trail = { x: mouseX, y: mouseY };
    }
  }
}

function mousePressed(e) {
  if (!Poster.inCanvas(e)) return;
  landDrop(mouseX, mouseY, true);
  flee = { x: mouseX, y: mouseY, t };
  try {
    Ambient.start();
    Ambient.drip(mouseX / W, 1);
    Ambient.note(floor(map(mouseY, H, 200, 0, 9, true)), 0.6, mouseX / W);
  } catch (err) { console.warn(err); }
}
