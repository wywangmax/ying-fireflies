// 萤 · fireflies —— 芦苇与萤火的动态海报
// 墨绿夜色 + 琥珀萤光 + 纸张颗粒 + 打字机小诗
// 交互：移动鼠标拨动芦苇；点击放飞一群萤火；S 存图；R 录制视频

// ================= 可调参数 =================
const W = 1080, H = 1440;
const PAL = {
  bgTop: [16, 44, 38],
  bgBottom: [5, 14, 13],
  moon: [236, 204, 142],
  moonShift: [92, 170, 150],   // 套色错位的第二色
  reed: [[34, 66, 57], [20, 45, 39], [7, 20, 20]], // 远 中 近
  plume: [217, 184, 120],
  fly: [255, 204, 104],
  ink: [232, 220, 192],
};
const REED_COUNT = [38, 28, 14];
const FLY_COUNT = 150;
const MAX_FLIES = 420;
const POEM = [
  "the reeds keep the wind's small secrets,",
  "and every light that wanders here",
  "is a word the night forgot to say.",
];
const SIGNATURE = "@your_name";

// ================= 全局 =================
let bgG, grainG, glowImg, reeds = [], flies = [], t = 0;
let windSmooth = 0, recorder = null, chunks = [];

function setup() {
  createCanvas(W, H);
  pixelDensity(1);
  frameRate(60);
  randomSeed(7); noiseSeed(7);
  buildBackground();
  buildGrain();
  buildGlow();
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < REED_COUNT[layer]; i++) reeds.push(new Reed(layer));
  }
  for (let i = 0; i < FLY_COUNT; i++) {
    flies.push(new Fly(random(W), random(H * 0.22, H * 0.9), random(0, 2.5)));
  }
}

function draw() {
  t += min(deltaTime, 50) / 1000;
  const mv = (mouseX - pmouseX);
  windSmooth = lerp(windSmooth, constrain(mv * 0.02, -1, 1), 0.05);
  if (frameCount % 6 === 0) Ambient.setWind(abs(windSmooth) * 3);

  image(bgG, 0, 0);

  // 远、中景芦苇
  for (const r of reeds) if (r.layer < 2) r.update(), r.draw();

  // 萤火（发光叠加）
  blendMode(ADD);
  for (const f of flies) { f.update(); f.draw(); }
  blendMode(BLEND);
  flies = flies.filter(f => !f.dead);

  // 近景剪影芦苇
  for (const r of reeds) if (r.layer === 2) r.update(), r.draw();

  drawType();

  // 胶片颗粒：每帧轻微抖动
  image(grainG, -random(6), -random(6));
}

// ================= 背景：渐变 + 套色月亮 + 暗角 =================
function buildBackground() {
  bgG = createGraphics(W, H);
  bgG.pixelDensity(1);
  bgG.noStroke();
  for (let y = 0; y < H; y += 2) {
    const k = pow(y / H, 1.3);
    bgG.fill(lerpColor(color(...PAL.bgTop), color(...PAL.bgBottom), k));
    bgG.rect(0, y, W, 2);
  }
  // 月亮光晕
  for (let r = 420; r > 160; r -= 6) {
    bgG.fill(...PAL.moon, map(r, 420, 160, 0, 5));
    bgG.circle(760, 360, r * 2);
  }
  // 套色错位：先画第二色，再画主色，形成孔版印刷的漏白边
  bgG.fill(...PAL.moonShift, 90);
  bgG.circle(770, 368, 250);
  bgG.fill(...PAL.moon, 235);
  bgG.circle(760, 360, 250);
  // 月面网点
  for (let i = 0; i < 1400; i++) {
    const a = random(TAU), d = sqrt(random()) * 122;
    bgG.fill(180, 140, 80, random(20, 60));
    bgG.circle(760 + cos(a) * d, 360 + sin(a) * d, random(1, 3));
  }
  // 地平线水汽：用模糊滤镜，避免低透明度叠加产生色带
  bgG.drawingContext.filter = "blur(70px)";
  for (let i = 0; i < 7; i++) {
    bgG.fill(110, 140, 128, 14);
    bgG.ellipse(W / 2 + random(-300, 300), H * 0.77 + random(-60, 60), random(900, 1500), random(90, 200));
  }
  bgG.drawingContext.filter = "none";
  // 暗角
  const ctx = bgG.drawingContext;
  const g = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.25, W / 2, H * 0.5, H * 0.8);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function buildGlow() {
  // 预渲染的萤光贴图，比每帧画圆快很多
  const S = 128, c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  const [r, gg, b] = PAL.fly;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, "rgba(255,246,215,1)");
  grad.addColorStop(0.06, "rgba(255,240,200,0.95)");
  grad.addColorStop(0.14, `rgba(${r},${gg},${b},0.35)`);
  grad.addColorStop(0.4, `rgba(${r},${gg},${b},0.08)`);
  grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  glowImg = c;
}

function buildGrain() {
  grainG = createGraphics(W + 8, H + 8);
  grainG.pixelDensity(1);
  grainG.loadPixels();
  const p = grainG.pixels;
  for (let i = 0; i < p.length; i += 4) {
    const v = random() < 0.5 ? 0 : 255;
    p[i] = p[i + 1] = p[i + 2] = v;
    p[i + 3] = random(4, 20);
  }
  grainG.updatePixels();
}

// ================= 芦苇 =================
class Reed {
  constructor(layer) {
    this.layer = layer;
    this.x = random(-60, W + 60);
    const hs = [[420, 760], [520, 900], [600, 1080]][layer];
    this.h = random(...hs);
    this.w = [5, 8, 13][layer] * random(0.7, 1.2);
    this.lean = random(-0.18, 0.18);
    this.seg = 24;
    this.seed = random(1000);
    this.hasPlume = random() < [0.55, 0.5, 0.35][layer];
    this.bend = 0; this.vel = 0;
    this.col = PAL.reed[layer];
    this.pts = [];
  }
  update() {
    // 弹簧：鼠标靠近中上段时把芦苇推开
    const topY = H - this.h * 0.6;
    let target = 0;
    const dx = this.tipX !== undefined ? this.tipX - mouseX : this.x - mouseX;
    if (mouseY > topY - 200 && mouseY < H && abs(dx) < 150 && mouseX > 0) {
      target = (1 - abs(dx) / 150) * Math.sign(dx || 1) * 0.9;
    }
    this.vel += (target - this.bend) * 0.025;
    this.vel *= 0.93;
    this.bend += this.vel;

    const depth = [0.6, 0.85, 1][this.layer];
    let x = this.x, y = H + 20, ang = -HALF_PI + this.lean;
    this.pts = [{ x, y, ang }];
    const len = this.h / this.seg;
    for (let i = 1; i <= this.seg; i++) {
      const f = i / this.seg;
      const n = noise(this.seed, this.x * 0.002 + t * 0.18) - 0.5;
      const gust = sin(t * 0.7 + this.x * 0.003) * 0.5;
      ang += (n * 0.05 + gust * 0.012 + windSmooth * 0.02 + this.bend * 0.03) * f * depth * 1.6;
      x += cos(ang) * len; y += sin(ang) * len;
      this.pts.push({ x, y, ang });
    }
    this.tipX = x;
  }
  draw() {
    const p = this.pts;
    noStroke();
    fill(...this.col);
    beginShape();
    for (let i = 0; i < p.length; i++) {
      const f = i / (p.length - 1), w = this.w * pow(1 - f, 0.8) + 0.6;
      // 轻微手绘抖动
      const j = (noise(this.seed + i * 0.3) - 0.5) * 1.2;
      vertex(p[i].x + cos(p[i].ang + HALF_PI) * (w / 2 + j), p[i].y + sin(p[i].ang + HALF_PI) * (w / 2 + j));
    }
    for (let i = p.length - 1; i >= 0; i--) {
      const f = i / (p.length - 1), w = this.w * pow(1 - f, 0.8) + 0.6;
      vertex(p[i].x - cos(p[i].ang + HALF_PI) * w / 2, p[i].y - sin(p[i].ang + HALF_PI) * w / 2);
    }
    endShape(CLOSE);
    if (this.hasPlume) this.drawPlume();
  }
  drawPlume() {
    // 下垂的芦花穗：一条弯曲脊线 + 两侧细毛
    const tip = this.pts[this.pts.length - 1];
    let x = tip.x, y = tip.y, ang = tip.ang;
    const a = [70, 120, 60][this.layer];
    const c = this.layer === 2 ? [40, 50, 40] : PAL.plume;
    const L = [60, 85, 110][this.layer] * (0.8 + noise(this.seed) * 0.5);
    const STEPS = 20;
    strokeWeight(this.layer === 2 ? 1.3 : 0.9);
    stroke(...c, a * 0.75);
    beginShape(LINES);
    for (let k = 0; k < STEPS; k++) {
      const f = k / STEPS;
      ang = lerp(ang, HALF_PI * 0.8 + this.bend * 0.3, 0.03 + f * 0.03);
      x += cos(ang) * L / STEPS; y += sin(ang) * L / STEPS;
      // 每个节点 3 根长短不一、朝下飘散的细绒毛
      for (let h = 0; h < 3; h++) {
        const r1 = noise(this.seed + k * 0.7, h * 3.1);
        const r2 = noise(this.seed * 2 + k * 0.5, h * 1.7);
        const wob = sin(t * 1.6 + this.seed + k * 0.3 + h) * 0.18;
        const fa = ang + (r1 - 0.5) * 2.2 + 0.35 + wob;
        const fl = (5 + 22 * r2 * sin(f * PI + 0.3)) * [0.7, 1, 1.2][this.layer];
        vertex(x, y);
        vertex(x + cos(fa) * fl, y + sin(fa) * fl);
      }
    }
    endShape();
    noStroke();
  }
}

// ================= 萤火 =================
class Fly {
  constructor(x, y, delay = 0, burst = false) {
    this.pos = createVector(x, y);
    this.vel = burst ? p5.Vector.random2D().mult(random(0.5, 2.6)).add(0, -1.2) : p5.Vector.random2D().mult(0.3);
    this.phase = random(TAU);
    this.speed = random(0.8, 2.2);
    this.size = random(2, 4.4);
    this.born = t + delay;
    this.life = burst ? random(14, 26) : Infinity;
    this.dead = false;
  }
  update() {
    const n = noise(this.pos.x * 0.0016, this.pos.y * 0.0016, t * 0.06) * TAU * 2;
    this.vel.add(cos(n) * 0.025, sin(n) * 0.025 - 0.003);
    // 鼠标附近绕圈
    if (mouseX > 0 && mouseX < W && mouseY > 0 && mouseY < H) {
      const dx = mouseX - this.pos.x, dy = mouseY - this.pos.y, d = sqrt(dx * dx + dy * dy);
      if (d < 240 && d > 1) {
        const k = (1 - d / 240) * 0.06;
        this.vel.add((-dy / d) * k + (dx / d) * k * 0.3, (dx / d) * k + (dy / d) * k * 0.3);
      }
    }
    this.vel.limit(1.5);
    this.vel.mult(0.985);
    this.pos.add(this.vel);
    if (this.pos.x < -20) this.pos.x = W + 20;
    if (this.pos.x > W + 20) this.pos.x = -20;
    if (this.pos.y < H * 0.12) this.vel.y += 0.02;
    if (this.pos.y > H + 20) this.pos.y = H * 0.5;
    if (t - this.born > this.life) this.dead = true;
  }
  draw() {
    const age = t - this.born;
    if (age < 0) return;
    let fade = min(1, age / 2.5);
    if (this.life !== Infinity) fade *= constrain((this.life - age) / 4, 0, 1);
    const b = pow(0.5 + 0.5 * sin(this.phase + t * this.speed), 3) * fade;
    if (b < 0.01) return;
    const ctx = drawingContext, s = this.size * 20;
    ctx.globalAlpha = b;
    ctx.drawImage(glowImg, this.pos.x - s / 2, this.pos.y - s / 2, s, s);
    ctx.globalAlpha = 1;
  }
}

// ================= 文字排版 =================
function drawType() {
  noStroke();
  fill(...PAL.ink, 230);
  textFont("Songti SC");
  textSize(110);
  textAlign(LEFT, TOP);
  text("萤", 72, 80);
  textFont("Courier New");
  textSize(18);
  fill(...PAL.ink, 160);
  text("FIREFLIES · VOL.01", 78, 210);
  text("2026 / 12", 78, 236);

  // 打字机逐字出现
  textSize(21);
  fill(...PAL.ink, 190);
  let shown = floor(max(0, t - 2) * 16), y = H - 190;
  for (const line of POEM) {
    const s = line.slice(0, max(0, shown));
    text(s, 78, y);
    shown -= line.length + 6;
    y += 32;
  }
  textAlign(RIGHT, TOP);
  textSize(17);
  fill(...PAL.ink, 140);
  text(SIGNATURE, W - 72, H - 86);
}

// ================= 交互 =================
function mousePressed(e) {
  if (e && e.target && e.target.tagName !== "CANVAS") return;
  if (mouseX < 0 || mouseX > W || mouseY < 0 || mouseY > H) return;
  for (let i = 0; i < 36; i++) flies.push(new Fly(mouseX, mouseY, random(0, 0.4), true));
  if (flies.length > MAX_FLIES) flies.splice(0, flies.length - MAX_FLIES);
  try { Ambient.start(); Ambient.sparkle(mouseX / W); } catch (err) { console.warn(err); }
}

function keyPressed() {
  if (key === "s" || key === "S") saveCanvas("ying", "png");
  if (key === "r" || key === "R") toggleRecord();
}

function toggleRecord() {
  const tag = document.getElementById("rec");
  if (recorder) { recorder.stop(); return; }
  const stream = document.querySelector("canvas").captureStream(60);
  const audio = Ambient.stream();
  if (audio) audio.getAudioTracks().forEach(tr => stream.addTrack(tr));
  const types = audio
    ? ["video/mp4;codecs=avc1,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"]
    : ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm"];
  const mimeType = types.find(m => MediaRecorder.isTypeSupported(m)) || "";
  recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 25_000_000 });
  chunks = [];
  recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
  recorder.onstop = () => {
    const ext = mimeType.includes("mp4") ? "mp4" : "webm";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(chunks, { type: mimeType || "video/webm" }));
    a.download = `ying.${ext}`;
    a.click();
    recorder = null; tag.style.display = "none";
  };
  recorder.start();
  tag.style.display = "block";
}
