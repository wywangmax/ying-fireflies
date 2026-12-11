// 萤 · 环境音乐 —— 全部用 Web Audio 实时生成，没有音频文件，也没有版权问题
// 组成：慢速和弦铺底 + 低音持续音 + 随机风铃 + 远处虫鸣 + 随鼠标变化的风声
// 浏览器规定必须有用户操作才能出声，所以首次点击或触摸时才开始播放

const Ambient = (() => {
  let ctx, master, padBus, revSend, recDest, windGain;
  let started = false, muted = false, nextChordTime = 0, chordIdx = 0;
  const ROOT = 146.83; // D3
  const PENTA = [0, 2, 4, 7, 9]; // D 大调五声音阶：D E F# A B
  // Dmaj9 → Bm7 → Gmaj9 → A6sus（相对 D3 的半音数）
  const CHORDS = [
    [0, 4, 7, 11, 14],
    [-3, 0, 4, 7, 14],
    [-7, -3, 0, 4, 9],
    [-5, 0, 2, 4, 9],
  ];
  const CHORD_LEN = 9; // 每个和弦持续秒数
  const hz = s => ROOT * Math.pow(2, s / 12);
  const rnd = (a, b) => a + Math.random() * (b - a);

  function makeImpulse(sec) {
    const len = ctx.sampleRate * sec, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    return buf;
  }

  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    master = ctx.createGain(); master.gain.value = 0;
    master.connect(comp);
    comp.connect(ctx.destination);
    recDest = ctx.createMediaStreamDestination();
    comp.connect(recDest);

    const reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse(4.5);
    revSend = ctx.createGain(); revSend.gain.value = 0.9;
    revSend.connect(reverb); reverb.connect(master);

    // 和弦铺底：低通让声音柔和
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 820; lp.Q.value = 0.4;
    padBus = ctx.createGain(); padBus.gain.value = 1;
    padBus.connect(lp); lp.connect(master); lp.connect(revSend);

    // 低音持续音 D2，带缓慢起伏
    const drone = ctx.createOscillator(), dg = ctx.createGain();
    drone.type = "sine"; drone.frequency.value = ROOT / 2;
    dg.gain.value = 0.035;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = 0.015;
    lfo.connect(lg); lg.connect(dg.gain);
    drone.connect(dg); dg.connect(master);
    drone.start(); lfo.start();

    // 风声：循环噪声 + 带通滤波
    const nb = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), nd = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < nd.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; nd[i] = last * 6; }
    const noise = ctx.createBufferSource(); noise.buffer = nb; noise.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 420; bp.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0.05;
    noise.connect(bp); bp.connect(windGain); windGain.connect(master); windGain.connect(revSend);
    noise.start();

    nextChordTime = ctx.currentTime + 0.1;
    setInterval(scheduler, 500);
    bellLoop();
    cricketLoop();
  }

  function scheduler() {
    while (nextChordTime < ctx.currentTime + 2) {
      playChord(CHORDS[chordIdx % CHORDS.length], nextChordTime);
      chordIdx++;
      nextChordTime += CHORD_LEN;
    }
  }

  function playChord(notes, t0) {
    const atk = 3.5, rel = 5.5, end = t0 + CHORD_LEN;
    for (const s of notes) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.035, t0 + atk);
      g.gain.setValueAtTime(0.035, end);
      g.gain.linearRampToValueAtTime(0, end + rel);
      g.connect(padBus);
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = "triangle"; o.frequency.value = hz(s); o.detune.value = det;
        o.connect(g); o.start(t0); o.stop(end + rel + 0.1);
      }
    }
  }

  // 风铃：正弦 + 非整数倍泛音，像玻璃或金属的轻响
  function bell(semi, when, vel = 1, pan = 0) {
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.06 * vel, when + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 3.2);
    g.connect(p); p.connect(master); p.connect(revSend);
    [[1, 1], [2.76, 0.25], [5.4, 0.08]].forEach(([m, a]) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = "sine"; o.frequency.value = hz(semi) * m; og.gain.value = a;
      o.connect(og); og.connect(g); o.start(when); o.stop(when + 3.3);
    });
  }

  function bellLoop() {
    const semi = 24 + PENTA[Math.floor(Math.random() * 5)] + (Math.random() < 0.3 ? 12 : 0);
    if (!muted) bell(semi, ctx.currentTime + 0.05, rnd(0.35, 0.8), rnd(-0.7, 0.7));
    setTimeout(bellLoop, rnd(1800, 5200));
  }

  // 虫鸣：高频短脉冲，音量很低，像远处草丛里的声音
  function cricket() {
    const t = ctx.currentTime + 0.05, f = rnd(4200, 5200);
    const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.type = "sine"; o.frequency.value = f; p.pan.value = rnd(-0.9, 0.9);
    g.gain.value = 0;
    const pulses = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < pulses; i++) {
      const s = t + i * 0.065;
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.006, s + 0.012);
      g.gain.linearRampToValueAtTime(0, s + 0.035);
    }
    o.connect(g); g.connect(p); p.connect(master); p.connect(revSend);
    o.start(t); o.stop(t + pulses * 0.065 + 0.05);
  }

  function cricketLoop() {
    if (!muted) cricket();
    setTimeout(cricketLoop, rnd(400, 2600));
  }

  return {
    start() {
      if (!started) { init(); started = true; }
      if (ctx.state === "suspended") ctx.resume();
      if (!muted) master.gain.setTargetAtTime(0.85, ctx.currentTime, 1.5);
      updateButton();
    },
    toggle() {
      if (!started) return this.start();
      muted = !muted;
      master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, muted ? 0.3 : 1.2);
      updateButton();
    },
    // 点击放飞萤火时的一串上行琶音
    sparkle(xRatio = 0.5) {
      if (!started || muted) return;
      const pan = Math.max(-0.9, Math.min(0.9, xRatio * 2 - 1));
      const base = 24 + [0, 2, 4][Math.floor(Math.random() * 3)];
      const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
      const steps = [0, 2, 4, 7, 10].map(i => base + SCALE[i]);
      steps.forEach((s, i) => bell(s, ctx.currentTime + 0.03 + i * 0.11, 0.7 - i * 0.08, pan));
    },
    setWind(v) {
      if (!started) return;
      windGain.gain.setTargetAtTime(0.04 + Math.min(1, v) * 0.22, ctx.currentTime, 0.4);
    },
    stream() { return started ? recDest.stream : null; },
    get on() { return started && !muted; },
  };

  function updateButton() {
    const b = document.getElementById("snd");
    if (b) b.textContent = started && !muted ? "♪ 声音开" : "♪ 点击开启声音";
  }
})();

// 移动端（尤其 iOS）需要在 touchend/click 里解锁音频
["click", "touchend"].forEach(ev =>
  document.addEventListener(ev, e => {
    if (e.target && e.target.id === "snd") return;
    Ambient.start();
  }, { once: true })
);
