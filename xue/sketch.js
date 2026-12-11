// 雪 · snow —— 冬夜里一扇亮着暖灯的窗
// 墨蓝夜色 + 琥珀窗光 + 三层景深的雪 + 慢慢变厚的积雪
// 交互：左右移动鼠标起风；点击卷起一阵旋雪（八音盒琶音）；S 存图；R 录制（由 shared/poster.js 提供）

// ================= 可调参数 =================
const PAL = {
  skyTop: [24, 32, 58], skyBot: [11, 16, 34],
  wall: [20, 26, 46], wallLine: [11, 15, 29], roof: [12, 15, 29],
  wood: [34, 28, 40],
  amber: [242, 179, 107], amberHot: [255, 222, 168], coral: [212, 98, 80],
  snow: [238, 242, 248],
  cat: [30, 20, 26],
  ink: [236, 232, 222],
};
const POEM = [
  "all night the snow erases the road,",
  "but one window stays awake for it —",
  "a small warm room, waiting up for you.",
];
const COUNT = { far: 300, mid: 150, near: 12 };

// 窗（略歪的四边形）与光心
const WIN = { tl: [552, 792], tr: [850, 783], br: [857, 1128], bl: [546, 1133] };
const WC = { x: 702, y: 960 };
const PEAK = { x: 720, y: 470 }, SLOPE = 344 / 534;
const HOUSE_X = 252;              // 房子左墙
const GROUND = 1390;              // 地面基线
const LEDGE = { x0: 520, x1: 884, y: 1138 };  // 外窗台板顶面
const GSTEP = 8, LSTEP = 6;

// ================= 全局 =================
let t = 0, bgG, winG, spillImg, snowImg, warmImg, nearImgs = [];
let far = [], mid = [], near = [], vortices = [];
let wind = 0, windTarget = 0, gh = [], gn = [], gd = [], lh = [], ln = [], groundGrad, ledgeGrad, poolImg;

function setup() {
  Poster.setup({
    name: "xue", title: "雪", en: "SNOW", vol: "VOL.02", date: "2026 / 12",
    poem: POEM, ink: PAL.ink, grain: 16,
    audio: {
      root: 174.61,
      chords: [[0, 4, 7, 11], [-3, 0, 4, 7, 10], [-7, -3, 0, 4], [-5, 0, 2, 4, 9]],
      padType: "sine", padCut: 700, voice: "musicbox", noteOct: 24, noteEvery: [2.5, 6],
      texture: { type: "wind", cut: 700, gain: 0.04 }, critters: false,
    },
  });
  randomSeed(12); noiseSeed(12);
  buildBackground();
  buildWindowLayer();
  buildSprites();
  buildNearFlakes();
  for (let i = 0; i < COUNT.far; i++) far.push(new Flake(0, true));
  for (let i = 0; i < COUNT.mid; i++) mid.push(new Flake(1, true));
  for (let i = 0; i < COUNT.near; i++) near.push(new Flake(2, true));
  // 积雪高度图（初始薄薄一层，随时间变厚，有上限）
  for (let x = -GSTEP, i = 0; x <= W + GSTEP; x += GSTEP, i++) {
    // 雪面轮廓：左侧（小诗下方）低平，右侧被风堆起柔软的雪丘
    const side = constrain((x - 380) / 420, 0, 1), sm = side * side * (3 - 2 * side);
    gn.push(0.6 + noise(i * 0.06, 3) * 0.35 + noise(i * 0.22, 4) * 0.15 + sm * 0.25);
    gd.push(sm * (6 + pow(noise(i * 0.03, 8), 1.5) * 46) + (1 - sm) * noise(i * 0.05, 11) * 8);
    gh.push(30 + noise(i * 0.05, 9) * 10);
  }
  for (let x = LEDGE.x0, j = 0; x <= LEDGE.x1; x += LSTEP, j++) {
    ln.push(0.65 + noise(j * 0.12, 5) * 0.55 + noise(j * 0.4, 6) * 0.12);
    lh.push(14 + noise(j * 0.1, 7) * 4);
  }
  const ctx = drawingContext;
  groundGrad = ctx.createLinearGradient(0, 0, W, 0);
  [[0, "rgb(50,61,92)"], [0.4, "rgb(82,95,130)"], [WC.x / W, "rgb(104,112,142)"], [1, "rgb(62,73,106)"]].forEach(([o, c]) => groundGrad.addColorStop(o, c));
  ledgeGrad = ctx.createLinearGradient(LEDGE.x0, 0, LEDGE.x1, 0);
  [[0, "rgb(206,176,150)"], [0.5, "rgb(246,214,176)"], [1, "rgb(206,176,150)"]].forEach(([o, c]) => ledgeGrad.addColorStop(o, c));
}

function draw() {
  const dt = min(deltaTime, 50) / 1000, f = dt * 60;
  t += dt;

  // 风：鼠标左右移动的速度 → 阵风；松开后慢慢平息
  const inside = mouseX > 0 && mouseX < W && mouseY > 0 && mouseY < H;
  const mv = inside ? mouseX - pmouseX : 0;
  windTarget = constrain(windTarget * 0.96 + mv * 0.006, -1.2, 1.2);
  wind = lerp(wind, windTarget + sin(t * 0.13) * 0.12, 0.04);
  vortices = vortices.filter(v => t - v.t0 < 6);
  let swirl = 0;
  for (const v of vortices) swirl += exp(-(t - v.t0) / 1.6);
  if (frameCount % 6 === 0) Ambient.setWind(min(1, abs(wind) * 0.9 + swirl * 0.5));

  const ctx = drawingContext;
  image(bgG, 0, 0);

  // 窗内：猫尾巴轻轻摆
  drawTail(ctx);
  // 窗内灯光的呼吸
  const breathe = 0.85 + 0.15 * noise(t * 0.4);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.16 * breathe;
  ctx.drawImage(warmImg, WC.x - 230, WC.y - 230, 460, 460);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  // 雾气 + 窗棂 + 窗框
  ctx.drawImage(winG, winG.ox, winG.oy);
  // 窗光溢出到夜色里
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.9 * breathe;
  ctx.drawImage(spillImg, WC.x - 560, WC.y - 520, 1120, 1120);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  // 积雪
  growSnow(dt);
  drawLedgeSnow(ctx);
  drawGroundSnow(ctx);

  // 远、中景雪
  for (const s of far) s.update(f);
  for (const s of mid) s.update(f);
  drawFar(ctx);
  drawMid(ctx);

  drawVortices(ctx);

  // 近景：六瓣大雪花
  for (const s of near) { s.update(f); s.drawNear(ctx); }
  mid = mid.filter(s => !s.dead);

  Poster.type(t);
  Poster.grain();
}

// ================= 工具 =================
const yRoof = x => (x < PEAK.x ? PEAK.y + (PEAK.x - x) * SLOPE : PEAK.y + (x - PEAK.x) * SLOPE);
function lightAt(x, y) {
  const dx = (x - WC.x) / 430, dy = (y - WC.y) / 380, d = dx * dx + dy * dy;
  return d >= 1 ? 0 : (1 - d) * (1 - d);
}
// 手绘抖动的折线：沿每条边细分并在法线方向加 noise 偏移
function jpath(ctx, pts, amp, seed, closed = true, step = 10) {
  const n = pts.length, segs = closed ? n : n - 1;
  let first = true, k = 0;
  for (let i = 0; i < segs; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % n];
    const L = Math.hypot(x2 - x1, y2 - y1) || 1, m = Math.max(1, Math.ceil(L / step));
    const nx = -(y2 - y1) / L, ny = (x2 - x1) / L;
    for (let s = 0; s <= m; s++) {
      if (s === 0 && !first) continue;
      const fr = s / m, j = (noise(seed, k++ * 0.13) - 0.5) * 2 * amp;
      const x = x1 + (x2 - x1) * fr + nx * j, y = y1 + (y2 - y1) * fr + ny * j;
      if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y);
    }
  }
  if (closed) ctx.closePath();
}
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const lerpP = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
const winQuad = () => [WIN.tl, WIN.tr, WIN.br, WIN.bl];

// ================= 背景：夜空、远松、房子、窗内 =================
function buildBackground() {
  bgG = createGraphics(W, H);
  bgG.pixelDensity(1);
  const ctx = bgG.drawingContext;
  // 夜空渐变
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, rgb(PAL.skyTop)); sky.addColorStop(0.55, "rgb(18,25,47)"); sky.addColorStop(1, rgb(PAL.skyBot));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // 低空雪云的微光
  ctx.filter = "blur(80px)";
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = "rgba(70,86,128,0.10)";
    ctx.beginPath(); ctx.ellipse(random(0, W), random(120, 520), random(300, 600), random(60, 140), 0, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = "rgba(80,96,140,0.16)";
  ctx.beginPath(); ctx.ellipse(120, GROUND - 120, 380, 160, 0, 0, TAU); ctx.fill();
  ctx.filter = "none";

  // 远处松林（左侧，越远越淡）
  const pines = [[-10, 300, 0], [70, 230, 1], [140, 270, 0], [30, 380, 2], [190, 330, 2], [118, 190, 1], [228, 210, 1]];
  pines.sort((a, b) => a[2] - b[2]);
  for (const [x, h, d] of pines) {
    const col = [[34, 44, 72], [27, 35, 60], [18, 24, 43]][d];
    const sn = [[78, 90, 124], [70, 82, 116], [62, 74, 106]][d];
    pine(ctx, x, GROUND + 6, h, x * 0.7 + h, col, sn);
  }

  // 房子山墙（左墙之外是夜色与松林）
  ctx.fillStyle = rgb(PAL.wall);
  ctx.beginPath();
  jpath(ctx, [[HOUSE_X, H + 10], [HOUSE_X, yRoof(HOUSE_X)], [PEAK.x, PEAK.y + 22], [W + 30, yRoof(W + 30)], [W + 30, H + 10]], 1.6, 3, true, 14);
  ctx.fill();
  // 护墙板横线（同色一次 stroke）
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = rgb(PAL.wallLine, 0.85); ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let y = 548, r = 0; y < GROUND; y += 38, r++) jpath(ctx, [[HOUSE_X - 10, y + r % 2], [W + 20, y - 2]], 1.3, 40 + r, false, 24);
  ctx.stroke();
  // 板缝下方的一丝亮边（让木板有厚度）
  ctx.strokeStyle = "rgba(60,74,112,0.22)"; ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let y = 550, r = 0; y < GROUND; y += 38, r++) jpath(ctx, [[HOUSE_X - 10, y + 2.5], [W + 20, y + 0.5]], 1.3, 40 + r, false, 24);
  ctx.stroke();
  // 木纹小刻痕
  ctx.strokeStyle = "rgba(10,14,26,0.5)"; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 160; i++) {
    const x = random(HOUSE_X, W), y = 548 + floor(random(0, 22)) * 38 + random(8, 30);
    ctx.moveTo(x, y); ctx.lineTo(x + random(12, 40), y + random(-1, 1));
  }
  ctx.stroke();
  // 靠近窗的墙面被暖光洗亮一点
  const wash = ctx.createRadialGradient(WC.x, WC.y, 120, WC.x, WC.y, 520);
  wash.addColorStop(0, "rgba(242,170,100,0.16)"); wash.addColorStop(1, "rgba(242,170,100,0)");
  ctx.fillStyle = wash; ctx.fillRect(0, 0, W, H);
  // 墙脚阴影
  const foot = ctx.createLinearGradient(0, GROUND - 200, 0, GROUND);
  foot.addColorStop(0, "rgba(5,8,18,0)"); foot.addColorStop(1, "rgba(5,8,18,0.5)");
  ctx.fillStyle = foot; ctx.fillRect(0, GROUND - 200, W, 220);
  ctx.restore();
  // 墙角包边
  ctx.strokeStyle = "rgba(48,60,94,0.6)"; ctx.lineWidth = 3;
  ctx.beginPath(); jpath(ctx, [[HOUSE_X + 2, yRoof(HOUSE_X) + 4], [HOUSE_X + 2, GROUND]], 1.2, 77, false, 16); ctx.stroke();

  // 山墙上的圆形通风窗
  const vx = PEAK.x, vy = 640;
  ctx.fillStyle = "rgb(10,13,25)";
  ctx.beginPath(); ctx.ellipse(vx, vy, 30, 31, 0.05, 0, TAU); ctx.fill();
  ctx.strokeStyle = "rgba(52,64,98,0.9)"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(vx, vy, 33, 34, 0.05, 0, TAU); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = "rgba(40,50,80,0.9)";
  ctx.beginPath();
  for (let k = -2; k <= 2; k++) { ctx.moveTo(vx - 26, vy + k * 10); ctx.lineTo(vx + 26, vy + k * 10 + 1); }
  ctx.stroke();
  ctx.fillStyle = "rgba(196,208,230,0.85)";
  ctx.beginPath(); ctx.ellipse(vx + 2, vy - 33, 26, 6, 0, PI, TAU); ctx.fill();

  // 屋檐封檐板 + 屋顶积雪 + 冰棱
  ctx.fillStyle = rgb(PAL.roof);
  ctx.beginPath();
  const xs0 = PEAK.x - 560, xs1 = W + 40;
  const lower = [], upper = [];
  for (let x = xs0; x <= xs1; x += 10) lower.push([x, yRoof(x) + 4]);
  for (let x = xs1; x >= xs0; x -= 10) upper.push([x, yRoof(x) - 24]);
  jpath(ctx, [...lower, ...upper], 0.8, 5, true, 12);
  ctx.fill();
  // 冰棱
  ctx.fillStyle = "rgba(170,186,214,0.55)";
  ctx.beginPath();
  for (let x = xs0 + 14; x < xs1; x += random(14, 34)) {
    if (random() < 0.7) continue;
    const y = yRoof(x) + 3, L = random(6, 26) * (x < PEAK.x ? 1 : 0.7);
    ctx.moveTo(x - 3, y); ctx.lineTo(x + 0.5, y + L); ctx.lineTo(x + 3.5, y);
  }
  ctx.fill();
  // 屋顶积雪：柔软起伏的一条，屋脊处略薄，檐口探出圆头
  const top = [], bot = [];
  for (let x = xs0 - 18; x <= xs1; x += 8) {
    const th = (20 + noise(x * 0.012, 2) * 22) * (0.7 + 0.3 * min(1, abs(x - PEAK.x) / 120));
    top.push([x, yRoof(x) - 24 - th]);
  }
  for (let x = xs1; x >= xs0 - 18; x -= 8) bot.push([x, yRoof(x) - 20 + (x < xs0 + 6 ? -2 : 0)]);
  ctx.fillStyle = "rgb(170,184,212)";
  ctx.beginPath(); jpath(ctx, [...top, ...bot], 1.2, 6, true, 10); ctx.fill();
  // 雪的受光面（上沿更亮）
  ctx.strokeStyle = "rgba(226,234,246,0.9)"; ctx.lineWidth = 6; ctx.lineJoin = "round";
  ctx.beginPath(); jpath(ctx, top.map(([x, y]) => [x, y + 3]), 1.2, 6, false, 10); ctx.stroke();

  // 窗洞：深色窗套 → 套色错位的珊瑚色 → 琥珀玻璃
  const q = winQuad();
  ctx.fillStyle = "rgb(12,12,22)";
  ctx.beginPath(); jpath(ctx, [[WIN.tl[0] - 24, WIN.tl[1] - 24], [WIN.tr[0] + 24, WIN.tr[1] - 24], [WIN.br[0] + 24, WIN.br[1] + 18], [WIN.bl[0] - 24, WIN.bl[1] + 18]], 1.5, 21, true, 14); ctx.fill();
  ctx.fillStyle = rgb(PAL.coral, 0.9);
  ctx.beginPath(); jpath(ctx, q.map(([x, y]) => [x + 8, y + 6]), 1.8, 22); ctx.fill();
  const glass = ctx.createRadialGradient(WC.x + 50, WC.y - 110, 10, WC.x, WC.y, 330);
  glass.addColorStop(0, "rgb(255,234,190)"); glass.addColorStop(0.35, rgb(PAL.amber)); glass.addColorStop(1, "rgb(196,112,62)");
  ctx.fillStyle = glass;
  ctx.beginPath(); jpath(ctx, q, 1.8, 23); ctx.fill();
  // 窗内：两侧窗帘的柔影
  ctx.save();
  ctx.beginPath(); jpath(ctx, q, 1.8, 23); ctx.clip();
  ctx.filter = "blur(6px)";
  ctx.fillStyle = "rgba(150,74,40,0.42)";
  ctx.beginPath();
  ctx.moveTo(WIN.tl[0] - 10, WIN.tl[1] - 10); ctx.lineTo(WIN.tl[0] + 62, WIN.tl[1] - 10);
  ctx.bezierCurveTo(WIN.tl[0] + 40, 900, WIN.tl[0] + 10, 980, WIN.bl[0] + 24, WIN.bl[1] + 10);
  ctx.lineTo(WIN.bl[0] - 10, WIN.bl[1] + 10); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(WIN.tr[0] + 10, WIN.tr[1] - 10); ctx.lineTo(WIN.tr[0] - 52, WIN.tr[1] - 10);
  ctx.bezierCurveTo(WIN.tr[0] - 30, 880, WIN.tr[0] - 6, 960, WIN.br[0] - 14, WIN.br[1] + 10);
  ctx.lineTo(WIN.br[0] + 10, WIN.br[1] + 10); ctx.closePath(); ctx.fill();
  ctx.filter = "none";
  // 窗帘褶皱线
  ctx.strokeStyle = "rgba(140,64,34,0.3)"; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    jpath(ctx, [[WIN.tl[0] + 14 + k * 14, WIN.tl[1]], [WIN.tl[0] + 8 + k * 6, 960], [WIN.bl[0] + 6 + k * 5, WIN.bl[1]]], 1.5, 90 + k, false, 18);
    jpath(ctx, [[WIN.tr[0] - 12 - k * 12, WIN.tr[1]], [WIN.tr[0] - 6 - k * 5, 950], [WIN.br[0] - 4 - k * 4, WIN.br[1]]], 1.5, 95 + k, false, 18);
  }
  ctx.stroke();
  // 内窗台
  ctx.fillStyle = "rgba(120,60,36,0.55)";
  ctx.fillRect(WIN.bl[0], WIN.bl[1] - 14, WIN.br[0] - WIN.bl[0] + 4, 20);
  // 猫：背对我们坐着，看雪
  drawCatBody(ctx);
  // 小盆栽
  drawPlant(ctx, 802, WIN.br[1] - 12);
  ctx.restore();

  // 外窗台板
  ctx.fillStyle = rgb(PAL.wood);
  ctx.beginPath(); jpath(ctx, [[LEDGE.x0, LEDGE.y - 1], [LEDGE.x1, LEDGE.y - 3], [LEDGE.x1 + 2, LEDGE.y + 15], [LEDGE.x0 - 1, LEDGE.y + 17]], 1, 31, true, 12); ctx.fill();
  ctx.fillStyle = "rgba(5,6,14,0.45)";
  ctx.beginPath(); jpath(ctx, [[LEDGE.x0 + 6, LEDGE.y + 17], [LEDGE.x1 - 4, LEDGE.y + 15], [LEDGE.x1 - 18, LEDGE.y + 32], [LEDGE.x0 + 18, LEDGE.y + 34]], 2, 32, true, 12); ctx.fill();

  // 暗角
  const g = ctx.createRadialGradient(W * 0.56, H * 0.6, H * 0.22, W / 2, H * 0.5, H * 0.82);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(2,4,12,0.6)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

function pine(ctx, x, base, h, seed, col, sn) {
  ctx.fillStyle = rgb(col);
  ctx.fillRect(x - 3, base - h * 0.2, 6, h * 0.2);
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const fr = i / tiers, ty = base - h * 0.1 - h * fr * 0.74, w = h * 0.3 * (1 - fr * 0.72), tip = ty - h * 0.3;
    ctx.fillStyle = rgb(col);
    ctx.beginPath(); jpath(ctx, [[x - w, ty], [x, tip], [x + w, ty + 2]], 2.2, seed + i * 7, true, 8); ctx.fill();
    // 枝上一抹积雪
    ctx.fillStyle = rgb(sn, 0.85);
    ctx.beginPath(); jpath(ctx, [[x - w * 0.92, ty - 3], [x - w * 0.15, tip + h * 0.09], [x + w * 0.55, ty - h * 0.05], [x - w * 0.1, ty - h * 0.07]], 1.6, seed + i * 7 + 3, true, 8); ctx.fill();
  }
}

const CAT = { x: 628, y: WIN.bl[1] - 12 };
function drawCatBody(ctx) {
  const { x, y } = CAT;
  // 套色错位：先压一层深珊瑚，再盖墨色剪影
  for (const [dx, dy, c] of [[5, 3, "rgba(120,40,40,0.55)"], [0, 0, rgb(PAL.cat)]]) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x - 38 + dx, y + dy);
    ctx.bezierCurveTo(x - 46 + dx, y - 50 + dy, x - 30 + dx, y - 88 + dy, x - 14 + dx, y - 96 + dy);
    ctx.bezierCurveTo(x - 8 + dx, y - 100 + dy, x + 10 + dx, y - 100 + dy, x + 16 + dx, y - 94 + dy);
    ctx.bezierCurveTo(x + 34 + dx, y - 82 + dy, x + 48 + dx, y - 46 + dy, x + 40 + dx, y + dy);
    ctx.closePath(); ctx.fill();
    // 头
    ctx.beginPath(); ctx.ellipse(x + 2 + dx, y - 116 + dy, 25, 23, 0.06, 0, TAU); ctx.fill();
    // 耳朵
    ctx.beginPath();
    ctx.moveTo(x - 20 + dx, y - 122 + dy); ctx.lineTo(x - 16 + dx, y - 150 + dy); ctx.lineTo(x - 2 + dx, y - 134 + dy);
    ctx.moveTo(x + 6 + dx, y - 135 + dy); ctx.lineTo(x + 22 + dx, y - 148 + dy); ctx.lineTo(x + 25 + dx, y - 118 + dy);
    ctx.fill();
  }
}
function drawTail(ctx) {
  const { x, y } = CAT;
  const sw = sin(t * 0.9) * 0.5 + sin(t * 2.3) * 0.15, tw = sin(t * 3.1) * 4;
  ctx.strokeStyle = rgb(PAL.cat); ctx.lineWidth = 10; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + 30, y - 4);
  ctx.bezierCurveTo(x + 62, y + 2, x + 84 + sw * 10, y - 6, x + 88 + sw * 14, y - 30 - sw * 8);
  ctx.quadraticCurveTo(x + 90 + sw * 18, y - 44 + tw, x + 80 + sw * 22, y - 48 + tw);
  ctx.stroke();
  ctx.lineCap = "butt";
}
function drawPlant(ctx, x, y) {
  ctx.fillStyle = "rgba(60,30,26,0.9)";
  ctx.beginPath(); jpath(ctx, [[x - 19, y - 32], [x + 19, y - 33], [x + 14, y], [x - 14, y]], 1, 61, true, 6); ctx.fill();
  ctx.fillStyle = "rgba(48,30,28,0.88)";
  const leaves = [[-0.9, 50], [-0.45, 64], [0.05, 74], [0.5, 60], [0.95, 46], [-0.15, 52], [0.3, 40]];
  for (const [a, L] of leaves) {
    const ang = -HALF_PI + a, bx = x, by = y - 34;
    const ex = bx + cos(ang) * L, ey = by + sin(ang) * L, px = -sin(ang) * 8, py = cos(ang) * 8;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo((bx + ex) / 2 + px, (by + ey) / 2 + py, ex, ey);
    ctx.quadraticCurveTo((bx + ex) / 2 - px, (by + ey) / 2 - py, bx, by);
    ctx.fill();
  }
}

// 窗的上层：玻璃雾气、十字窗棂、窗框（盖在猫尾巴上面）
function buildWindowLayer() {
  const ox = WIN.bl[0] - 40, oy = WIN.tr[1] - 40, w = WIN.br[0] - ox + 40, h = WIN.bl[1] - oy + 40;
  const c = document.createElement("canvas");
  c.width = w; c.height = h; c.ox = ox; c.oy = oy;
  const ctx = c.getContext("2d");
  ctx.translate(-ox, -oy);
  const q = winQuad();
  const midTop = lerpP(WIN.tl, WIN.tr, 0.52), midBot = lerpP(WIN.bl, WIN.br, 0.5);
  const midL = lerpP(WIN.tl, WIN.bl, 0.47), midR = lerpP(WIN.tr, WIN.br, 0.48);
  // 雾气：玻璃边缘一圈模糊的白，下沿更浓
  ctx.save();
  ctx.beginPath(); jpath(ctx, q, 1.8, 23); ctx.clip();
  ctx.filter = "blur(16px)";
  ctx.strokeStyle = "rgba(255,238,218,0.55)"; ctx.lineWidth = 64;
  ctx.beginPath(); jpath(ctx, q, 6, 24, true, 20); ctx.stroke();
  ctx.fillStyle = "rgba(255,240,224,0.32)";
  ctx.beginPath(); jpath(ctx, [[WIN.bl[0] - 20, WIN.bl[1] - 70], [WIN.br[0] + 20, WIN.br[1] - 60], [WIN.br[0] + 20, WIN.br[1] + 20], [WIN.bl[0] - 20, WIN.bl[1] + 20]], 18, 25, true, 20); ctx.fill();
  ctx.strokeStyle = "rgba(255,238,218,0.22)"; ctx.lineWidth = 34;
  ctx.beginPath(); ctx.moveTo(...midTop); ctx.lineTo(...midBot); ctx.moveTo(...midL); ctx.lineTo(...midR); ctx.stroke();
  ctx.filter = "none";
  // 凝结水珠划下的细痕
  ctx.strokeStyle = "rgba(255,246,232,0.35)"; ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const u = random(), edge = random() < 0.5;
    const x = edge ? lerp(WIN.bl[0] + 8, WIN.br[0] - 8, u) : (random() < 0.5 ? WIN.bl[0] + random(6, 30) : WIN.br[0] - random(6, 30));
    const y = edge ? WIN.bl[1] - random(14, 60) : random(820, 1100);
    ctx.moveTo(x, y); ctx.lineTo(x + random(-1, 1), y + random(8, 26));
  }
  ctx.stroke();
  ctx.restore();
  // 孔版印刷套色错位：先用珊瑚色错开几像素印一遍窗棂和窗框
  ctx.save();
  ctx.translate(5, 4);
  ctx.strokeStyle = rgb(PAL.coral, 0.6); ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.lineWidth = 12;
  ctx.beginPath();
  jpath(ctx, [midTop, midBot], 1.4, 26, false, 14);
  jpath(ctx, [midL, midR], 1.4, 27, false, 14);
  ctx.stroke();
  ctx.lineWidth = 19;
  ctx.beginPath(); jpath(ctx, q, 1.6, 28, true, 14); ctx.stroke();
  ctx.restore();
  // 十字窗棂
  ctx.strokeStyle = rgb(PAL.wood); ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.lineWidth = 13;
  ctx.beginPath();
  jpath(ctx, [midTop, midBot], 1.4, 26, false, 14);
  jpath(ctx, [midL, midR], 1.4, 27, false, 14);
  ctx.stroke();
  // 窗框
  ctx.lineWidth = 20;
  ctx.beginPath(); jpath(ctx, q, 1.6, 28, true, 14); ctx.stroke();
  // 窗框内沿的暖色受光线
  ctx.strokeStyle = "rgba(255,196,130,0.35)"; ctx.lineWidth = 2;
  ctx.beginPath();
  jpath(ctx, [[midTop[0] + 7, midTop[1] + 10], [midBot[0] + 7, midBot[1] - 10]], 1.2, 29, false, 14);
  jpath(ctx, [[midL[0] + 10, midL[1] + 7], [midR[0] - 10, midR[1] + 7]], 1.2, 30, false, 14);
  ctx.stroke();
  winG = c;
}

// ================= 贴图 =================
function radial(size, stops) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d"), s = size / 2, grad = g.createRadialGradient(s, s, 0, s, s, s);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  return c;
}
function buildSprites() {
  // 窗光溢出：没有亮核，只是一团暖雾
  spillImg = radial(256, [[0, "rgba(242,170,100,0.30)"], [0.25, "rgba(242,165,95,0.17)"], [0.55, "rgba(230,150,90,0.06)"], [1, "rgba(220,140,80,0)"]]);
  snowImg = radial(64, [[0, "rgba(240,244,250,1)"], [0.3, "rgba(236,241,249,0.75)"], [0.6, "rgba(230,236,248,0.18)"], [1, "rgba(230,236,248,0)"]]);
  poolImg = radial(128, [[0, "rgba(250,206,150,0.85)"], [0.3, "rgba(240,176,110,0.5)"], [0.7, "rgba(230,160,100,0.1)"], [1, "rgba(230,160,100,0)"]]);
  warmImg = radial(64, [[0, "rgba(255,226,176,0.95)"], [0.3, "rgba(250,190,120,0.5)"], [0.65, "rgba(242,170,100,0.12)"], [1, "rgba(242,170,100,0)"]]);
}
// 近景六瓣雪花：手绘抖动的线条，预先模糊，冷/暖两套
function buildNearFlakes() {
  for (let v = 0; v < 5; v++) {
    const pair = [];
    for (const col of ["rgba(236,241,250,0.95)", "rgba(255,218,160,0.95)"]) {
      const S = 160, c = document.createElement("canvas");
      c.width = c.height = S;
      const g = c.getContext("2d");
      g.translate(S / 2, S / 2);
      g.filter = `blur(${2 + v * 0.6}px)`;
      g.strokeStyle = col; g.lineCap = "round"; g.lineJoin = "round";
      g.lineWidth = 4.6 - v * 0.3;
      const R = 58, seed = 300 + v * 17;
      const b1 = 0.38 + (v % 3) * 0.08, b2 = 0.68 + (v % 2) * 0.06;
      const l1 = 0.22 + (v % 2) * 0.08, l2 = 0.13 + (v % 3) * 0.03;
      g.beginPath();
      for (let a = 0; a < 6; a++) {
        const ang = a * TAU / 6 + (noise(seed, a) - 0.5) * 0.12;
        const ca = cos(ang), sa = sin(ang), L = R * (0.9 + noise(seed + 5, a) * 0.2);
        jpath(g, [[0, 0], [ca * L, sa * L]], 1.2, seed + a, false, 8);
        for (const [bp, bl] of [[b1, l1], [b2, l2]]) {
          const px = ca * L * bp, py = sa * L * bp;
          for (const s of [-1, 1]) {
            const ba = ang + s * 1.0, BL = R * bl * (0.85 + noise(seed + a, bp * 9 + s) * 0.3);
            g.moveTo(px, py); g.lineTo(px + cos(ba) * BL, py + sin(ba) * BL);
          }
        }
      }
      g.stroke();
      g.beginPath(); g.arc(0, 0, 5, 0, TAU); g.stroke();
      pair.push(c);
    }
    nearImgs.push(pair);
  }
}

// ================= 雪 =================
class Flake {
  constructor(layer, init) {
    this.layer = layer;
    this.seed = random(1000);
    this.reset(init);
  }
  reset(init) {
    const L = this.layer;
    this.x = random(-50, W + 50);
    this.y = init ? random(-60, H) : random(-140, -20);
    this.spd = [random(0.35, 0.7), random(0.8, 1.35), random(1.4, 2.2)][L];
    this.size = [random(1, 2.3), random(8, 18), random(56, 112)][L];
    this.windK = [0.7, 1.3, 2.1][L];
    this.sway = [0.25, 0.5, 0.8][L];
    this.vx = 0; this.vy = this.spd;
    this.alpha = [random(0.35, 0.7), random(0.5, 0.85), random(0.3, 0.55)][L];
    this.endY = GROUND - random(0, 110);
    this.rot = random(TAU); this.rs = random(-0.012, 0.012);
    this.img = floor(random(nearImgs.length || 1));
  }
  update(f) {
    const n = (noise(this.seed, t * 0.22) - 0.5) * 2;
    const tvx = wind * this.windK * 1.8 + n * this.sway;
    this.vx += (tvx - this.vx) * 0.035 * f;
    this.vy += (this.spd - this.vy) * 0.035 * f;
    for (const v of vortices) {
      const dx = this.x - v.x, dy = this.y - v.y, d2 = dx * dx + dy * dy;
      if (d2 > v.r * v.r || d2 < 1) continue;
      const d = Math.sqrt(d2), s = 0.17 * exp(-(t - v.t0) / 1.6) * (1 - d / v.r) * [0.7, 1, 1.3][this.layer] * f;
      this.vx += (-dy / d * v.dir - dx / d * 0.22) * s;
      this.vy += (dx / d * v.dir - dy / d * 0.22) * s - s * 0.35;
      this.rs += 0.002 * s * v.dir;
    }
    this.rs *= 0.995;
    this.rot += (this.rs + this.vx * 0.003) * f;
    const py = this.y;
    this.x += this.vx * f; this.y += this.vy * f;
    if (this.x < -70) this.x += W + 140;
    if (this.x > W + 70) this.x -= W + 140;
    if (this.layer === 0) { if (this.y > this.endY) this.reset(false); return; }
    if (this.layer === 2) { if (this.y > H + 80) this.reset(false); return; }
    // 中景雪会落在窗台和地面上，积起来
    if (this.x > LEDGE.x0 + 4 && this.x < LEDGE.x1 - 4) {
      const j = Math.round((this.x - LEDGE.x0) / LSTEP), top = LEDGE.y - lh[j] * ln[j];
      if (py < top && this.y >= top && this.vy > 0 && random() < 0.75) { deposit(lh, j, 0.9, 30); return this.land(); }
    }
    const i = constrain(Math.round((this.x + GSTEP) / GSTEP), 0, gh.length - 1);
    if (this.y > GROUND - gh[i] * gn[i] - gd[i] + 4) { deposit(gh, i, 0.7, 64); this.land(); }
  }
  land() { if (this.temp) this.dead = true; else this.reset(false); }
  drawNear(ctx) {
    const L = lightAt(this.x, this.y), s = this.size, pair = nearImgs[this.img];
    ctx.setTransform(1, 0, 0, 1, this.x, this.y);
    ctx.rotate(this.rot);
    ctx.globalAlpha = this.alpha * (1 - L * 0.5);
    ctx.drawImage(pair[0], -s / 2, -s / 2, s, s);
    if (L > 0.02) {
      ctx.globalAlpha = min(1, this.alpha * L * 1.6);
      ctx.drawImage(pair[1], -s / 2, -s / 2, s, s);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  }
}

function deposit(h, i, a, cap) {
  h[i] = min(cap, h[i] + a);
  if (i > 0) h[i - 1] = min(cap, h[i - 1] + a * 0.5);
  if (i < h.length - 1) h[i + 1] = min(cap, h[i + 1] + a * 0.5);
}

function growSnow(dt) {
  // 缓慢变厚（约两三分钟到上限），并做轻微平滑让轮廓柔和
  for (let i = 0; i < gh.length; i++) gh[i] = min(64, gh[i] + dt * 0.28 * (0.5 + noise(i * 0.2, t * 0.03)));
  for (let j = 0; j < lh.length; j++) lh[j] = min(30, lh[j] + dt * 0.11 * (0.5 + noise(j * 0.3, t * 0.03 + 9)));
  if (frameCount % 3 === 0) { smooth1(gh); smooth1(lh); }
}
function smooth1(h) {
  let prev = h[0];
  for (let i = 1; i < h.length - 1; i++) {
    const cur = h[i];
    h[i] = cur * 0.6 + (prev + h[i + 1]) * 0.2;
    prev = cur;
  }
}

function drawGroundSnow(ctx) {
  const path = new Path2D();
  path.moveTo(-GSTEP, H + 2);
  for (let i = 0; i < gh.length; i++) path.lineTo(i * GSTEP - GSTEP, GROUND - gh[i] * gn[i] - gd[i]);
  path.lineTo(W + GSTEP, H + 2);
  path.closePath();
  ctx.fillStyle = groundGrad;
  ctx.fill(path);
  // 窗光投在雪地上的一汪暖色
  ctx.save();
  ctx.clip(path);
  ctx.globalAlpha = 0.85 + 0.15 * noise(t * 0.4);
  ctx.drawImage(poolImg, WC.x - 420, GROUND - 150, 840, 260);
  ctx.restore();
  // 雪面上沿的亮线
  ctx.strokeStyle = "rgba(236,238,246,0.28)"; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < gh.length; i++) {
    const x = i * GSTEP - GSTEP, y = GROUND - gh[i] * gn[i] - gd[i] + 1.5;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.stroke();
}

function drawLedgeSnow(ctx) {
  const n = lh.length, span = LEDGE.x1 - LEDGE.x0;
  const tx = j => { const u = (j * LSTEP) / span, e = min(u, 1 - u) * span; return min(1, e / 22); };
  ctx.fillStyle = ledgeGrad;
  ctx.beginPath();
  ctx.moveTo(LEDGE.x0 - 6, LEDGE.y + 2);
  for (let j = 0; j < n; j++) {
    const tp = tx(j), k = tp * (2 - tp);
    ctx.lineTo(LEDGE.x0 + j * LSTEP, LEDGE.y - lh[j] * ln[j] * k);
  }
  ctx.lineTo(LEDGE.x1 + 6, LEDGE.y + 2);
  // 前沿微微探出、垂下的雪檐
  for (let j = n - 1; j >= 0; j -= 2) ctx.lineTo(LEDGE.x0 + j * LSTEP, LEDGE.y + 3 + min(lh[j], 30) * 0.12 * tx(j) * (0.6 + ln[j] * 0.5));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,244,228,0.55)"; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let j = 0; j < n; j++) {
    const tp = tx(j), k = tp * (2 - tp), x = LEDGE.x0 + j * LSTEP, y = LEDGE.y - lh[j] * ln[j] * k + 1.5;
    j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.stroke();
}

function drawFar(ctx) {
  // 一次 fill 画完所有远景雪点
  ctx.fillStyle = "rgba(196,208,232,0.55)";
  ctx.beginPath();
  for (const s of far) { ctx.moveTo(s.x + s.size, s.y); ctx.arc(s.x, s.y, s.size, 0, TAU); }
  ctx.fill();
  // 经过窗光的雪被照亮
  ctx.globalCompositeOperation = "lighter";
  for (const s of far) {
    const L = lightAt(s.x, s.y);
    if (L < 0.04) continue;
    ctx.globalAlpha = L * 0.9;
    ctx.drawImage(warmImg, s.x - 7, s.y - 7, 14, 14);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function drawMid(ctx) {
  for (const s of mid) {
    ctx.globalAlpha = s.alpha;
    const z = s.size;
    ctx.drawImage(snowImg, s.x - z / 2, s.y - z / 2, z, z);
  }
  ctx.globalCompositeOperation = "lighter";
  for (const s of mid) {
    const L = lightAt(s.x, s.y);
    if (L < 0.03) continue;
    ctx.globalAlpha = L;
    const z = s.size * 2.2;
    ctx.drawImage(warmImg, s.x - z / 2, s.y - z / 2, z, z);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

// 旋风留下的几道手绘风痕
function drawVortices(ctx) {
  if (!vortices.length) return;
  ctx.lineCap = "round";
  for (const v of vortices) {
    const age = t - v.t0, a = 0.32 * exp(-age / 1.2) * min(1, age * 6);
    if (a < 0.01) continue;
    ctx.strokeStyle = `rgba(236,240,248,${a})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const base = v.seed + k * TAU / 3 + age * 2.2 * v.dir, r0 = 30 + age * 70 + k * 18;
      for (let s = 0; s <= 16; s++) {
        const u = s / 16, ang = base + u * 2.2 * v.dir, r = r0 + u * 40 + (noise(v.seed + k, s * 0.3) - 0.5) * 10;
        const x = v.x + cos(ang) * r, y = v.y + sin(ang) * r * 0.8;
        s ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
    }
    ctx.stroke();
  }
  ctx.lineCap = "butt";
}

// ================= 交互 =================
function mousePressed(e) {
  if (!Poster.inCanvas(e)) return;
  const x = mouseX, y = mouseY;
  vortices.push({ x, y, t0: t, r: 290, dir: random() < 0.5 ? -1 : 1, seed: random(TAU) });
  if (vortices.length > 4) vortices.shift();
  // 旋风扫过窗台或地面，会卷起一些积雪
  const scoop = (h, x0, step, baseY, ln_) => {
    for (let i = 0; i < h.length; i++) {
      const sx = x0 + i * step, sy = baseY - h[i] * ln_[i], d = dist(x, y, sx, sy);
      if (d > 200) continue;
      const take = min(h[i] - 4, (1 - d / 200) * 6);
      if (take <= 0) continue;
      h[i] -= take;
      if (random() < take * 0.25 && mid.length < COUNT.mid + 90) {
        const s = new Flake(1, false);
        s.x = sx; s.y = sy - 4; s.vx = random(-1, 1); s.vy = -random(1, 3); s.temp = true;
        mid.push(s);
      }
    }
  };
  scoop(gh, -GSTEP, GSTEP, GROUND, gn);
  scoop(lh, LEDGE.x0, LSTEP, LEDGE.y, ln);
  try { Ambient.start(); Ambient.sparkle(x / W, 6); } catch (err) { console.warn(err); }
}
