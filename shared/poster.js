// 「夜 · 四章」系列公共模块：画布、纸张颗粒、发光贴图、统一排版、存图与录制
// 用法：在 sketch 的 setup() 里调用 Poster.setup({...})，draw() 最后调用 Poster.type(t) 和 Poster.grain()

const W = 1080, H = 1440;

const Poster = (() => {
  let grainG = null, cfg = {}, recorder = null, chunks = [];

  function makeGrain() {
    const g = createGraphics(W + 8, H + 8);
    g.pixelDensity(1);
    g.loadPixels();
    const p = g.pixels;
    for (let i = 0; i < p.length; i += 4) {
      const v = Math.random() < 0.5 ? 0 : 255;
      p[i] = p[i + 1] = p[i + 2] = v;
      p[i + 3] = 4 + Math.random() * (cfg.grain || 16);
    }
    g.updatePixels();
    return g;
  }

  return {
    /**
     * cfg: {
     *   name: "xue",              // 存图/录屏文件名
     *   title: "雪", en: "SNOW", vol: "VOL.02", date: "2026 / 12",
     *   poem: ["...", "..."], sig: "@your_name",
     *   ink: [r,g,b],             // 文字颜色
     *   grain: 16,                // 颗粒强度（可选）
     *   audio: {...}              // 传给 Ambient.config
     * }
     */
    setup(c) {
      cfg = c;
      createCanvas(W, H);
      pixelDensity(1);
      frameRate(60);
      grainG = makeGrain();
      if (window.Ambient) Ambient.config(c.audio || {});
    },

    grain() { image(grainG, -Math.random() * 6, -Math.random() * 6); },

    // 统一排版：左上大字标题 + 英文小标 + 左下打字机小诗 + 右下落款
    type(t) {
      const ink = cfg.ink || [232, 220, 192];
      push();
      noStroke();
      textAlign(LEFT, TOP);
      fill(...ink, 230);
      textFont("Songti SC");
      textSize(110);
      text(cfg.title, 72, 80);
      textFont("Courier New");
      textSize(18);
      fill(...ink, 160);
      text(`${cfg.en} · ${cfg.vol}`, 78, 210);
      text(cfg.date || "2026 / 12", 78, 236);
      textSize(21);
      fill(...ink, 190);
      let shown = Math.floor(Math.max(0, t - 2) * 16), y = H - 190;
      for (const line of cfg.poem || []) {
        text(line.slice(0, Math.max(0, shown)), 78, y);
        shown -= line.length + 6;
        y += 32;
      }
      textAlign(RIGHT, TOP);
      textSize(17);
      fill(...ink, 140);
      text(cfg.sig || "@your_name", W - 72, H - 86);
      pop();
    },

    // 点击是否落在画布上（排除按钮等 DOM 元素）
    inCanvas(e) {
      if (e && e.target && e.target.tagName !== "CANVAS") return false;
      return mouseX >= 0 && mouseX <= W && mouseY >= 0 && mouseY <= H;
    },

    // 生成发光贴图（径向渐变），配合 drawingContext.drawImage 使用，比每帧画圆快很多
    glow(rgb, core = [255, 250, 235], size = 128) {
      const c = document.createElement("canvas");
      c.width = c.height = size;
      const g = c.getContext("2d"), s = size / 2;
      const grad = g.createRadialGradient(s, s, 0, s, s, s);
      const [r, gg, b] = rgb;
      grad.addColorStop(0, `rgba(${core.join(",")},1)`);
      grad.addColorStop(0.06, `rgba(${core.join(",")},0.9)`);
      grad.addColorStop(0.15, `rgba(${r},${gg},${b},0.35)`);
      grad.addColorStop(0.4, `rgba(${r},${gg},${b},0.08)`);
      grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return c;
    },

    // 在主画布上画发光贴图；alpha 0~1
    drawGlow(img, x, y, s, alpha = 1) {
      const ctx = drawingContext;
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
      ctx.globalAlpha = 1;
    },

    toggleRecord() {
      const tag = document.getElementById("rec");
      if (recorder) { recorder.stop(); return; }
      const stream = document.querySelector("canvas").captureStream(60);
      const audio = window.Ambient && Ambient.stream();
      if (audio) audio.getAudioTracks().forEach(tr => stream.addTrack(tr));
      const types = audio
        ? ["video/mp4;codecs=avc1,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"]
        : ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm"];
      const mimeType = types.find(m => MediaRecorder.isTypeSupported(m)) || "";
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 25_000_000 });
      chunks = [];
      recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(chunks, { type: mimeType || "video/webm" }));
        a.download = `${cfg.name || "poster"}.${mimeType.includes("mp4") ? "mp4" : "webm"}`;
        a.click();
        recorder = null;
        if (tag) tag.style.display = "none";
      };
      recorder.start();
      if (tag) tag.style.display = "block";
    },

    get cfg() { return cfg; },
  };
})();

// 统一快捷键：S 存图，R 录制（sketch 里不要再定义 keyPressed）
function keyPressed() {
  if (key === "s" || key === "S") saveCanvas(Poster.cfg.name || "poster", "png");
  if (key === "r" || key === "R") Poster.toggleRecord();
}
