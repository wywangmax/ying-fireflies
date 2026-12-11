// 「夜 · 四章」系列公共音频引擎 —— Web Audio 实时合成，无音频文件、无版权问题
// 每个作品在 Poster.setup({ audio: {...} }) 里传入自己的参数，得到不同的音色与氛围
//
// 可配置项（都可省略，使用默认值）：
//   root: 146.83          主音频率（Hz），D3=146.83, F3=174.61, A2=110, G3=196
//   chords: [[0,4,7,11,14], ...]   和弦（相对主音的半音数）
//   chordLen: 9           每个和弦秒数
//   scale: [0,2,4,7,9]    旋律音阶（半音数），用于随机旋律音与琶音
//   padType: "triangle"   铺底波形 sine | triangle | sawtooth
//   padCut: 820           铺底低通频率
//   padGain: 0.035        铺底每个音的音量
//   droneGain: 0.035      低音持续音音量（0 关闭）
//   voice: "bell"         旋律音色 bell 风铃 | musicbox 八音盒 | pluck 拨弦（类古筝）
//   noteOct: 24           旋律音相对主音的半音偏移（24 = 高两个八度）
//   noteEvery: [1.8, 5.2] 随机旋律音间隔秒数范围
//   noteVel: [0.35, 0.8]  随机旋律音力度范围
//   texture: { type: "wind" | "waves" | "none", cut: 420, gain: 0.05, swell: 0.0 }
//            wind = 随交互变化的风声；waves = 带缓慢起伏的海浪/水声（swell 为起伏深度）
//   critters: true        远处虫鸣
//   reverb: 4.5           混响秒数
//   master: 0.85          总音量

const Ambient = (() => {
  let ctx, master, padBus, revSend, recDest, texGain, C;
  let started = false, muted = false, nextChordTime = 0, chordIdx = 0;
  const DEF = {
    root: 146.83,
    chords: [[0, 4, 7, 11, 14], [-3, 0, 4, 7, 14], [-7, -3, 0, 4, 9], [-5, 0, 2, 4, 9]],
    chordLen: 9, scale: [0, 2, 4, 7, 9],
    padType: "triangle", padCut: 820, padGain: 0.035, droneGain: 0.035,
    voice: "bell", noteOct: 24, noteEvery: [1.8, 5.2], noteVel: [0.35, 0.8],
    texture: { type: "wind", cut: 420, gain: 0.05, swell: 0 },
    critters: true, reverb: 4.5, master: 0.85,
  };
  C = { ...DEF };
  const hz = s => C.root * Math.pow(2, s / 12);
  const rnd = (a, b) => a + Math.random() * (b - a);

  function makeImpulse(sec) {
    const len = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(2, len, ctx.sampleRate);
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
    master.connect(comp); comp.connect(ctx.destination);
    recDest = ctx.createMediaStreamDestination(); comp.connect(recDest);

    const reverb = ctx.createConvolver(); reverb.buffer = makeImpulse(C.reverb);
    revSend = ctx.createGain(); revSend.gain.value = 0.9;
    revSend.connect(reverb); reverb.connect(master);

    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = C.padCut; lp.Q.value = 0.4;
    padBus = ctx.createGain(); padBus.connect(lp); lp.connect(master); lp.connect(revSend);

    if (C.droneGain > 0) {
      const drone = ctx.createOscillator(), dg = ctx.createGain();
      drone.type = "sine"; drone.frequency.value = C.root / 2; dg.gain.value = C.droneGain;
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 0.07; lg.gain.value = C.droneGain * 0.4;
      lfo.connect(lg); lg.connect(dg.gain); drone.connect(dg); dg.connect(master);
      drone.start(); lfo.start();
    }

    const tx = { ...DEF.texture, ...(C.texture || {}) };
    if (tx.type !== "none") {
      const nb = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), nd = nb.getChannelData(0);
      let last = 0;
      for (let i = 0; i < nd.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; nd[i] = last * 6; }
      const noise = ctx.createBufferSource(); noise.buffer = nb; noise.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = tx.type === "waves" ? "lowpass" : "bandpass"; f.frequency.value = tx.cut; f.Q.value = 0.6;
      texGain = ctx.createGain(); texGain.gain.value = tx.gain;
      noise.connect(f); f.connect(texGain); texGain.connect(master); texGain.connect(revSend);
      if (tx.swell > 0) {
        const lfo = ctx.createOscillator(), lg = ctx.createGain();
        lfo.frequency.value = 0.09; lg.gain.value = tx.gain * tx.swell;
        lfo.connect(lg); lg.connect(texGain.gain); lfo.start();
      }
      noise.start();
      C._texBase = tx.gain;
    }

    nextChordTime = ctx.currentTime + 0.1;
    setInterval(scheduler, 500);
    noteLoop();
    if (C.critters) critterLoop();
  }

  function scheduler() {
    while (nextChordTime < ctx.currentTime + 2) {
      playChord(C.chords[chordIdx % C.chords.length], nextChordTime);
      chordIdx++;
      nextChordTime += C.chordLen;
    }
  }

  function playChord(notes, t0) {
    const atk = Math.min(3.5, C.chordLen * 0.4), rel = 5.5, end = t0 + C.chordLen;
    for (const s of notes) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(C.padGain, t0 + atk);
      g.gain.setValueAtTime(C.padGain, end);
      g.gain.linearRampToValueAtTime(0, end + rel);
      g.connect(padBus);
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = C.padType; o.frequency.value = hz(s); o.detune.value = det;
        o.connect(g); o.start(t0); o.stop(end + rel + 0.1);
      }
    }
  }

  // 旋律音：三种音色
  function note(semi, when, vel = 1, pan = 0) {
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    const g = ctx.createGain();
    g.connect(p); p.connect(master); p.connect(revSend);
    const f = hz(semi);
    let partials, decay, peak;
    if (C.voice === "pluck") {
      partials = [[1, 1, "triangle"], [2, 0.3, "sine"], [3, 0.12, "sine"]]; decay = 1.8; peak = 0.09;
    } else if (C.voice === "musicbox") {
      partials = [[1, 1, "sine"], [4, 0.18, "sine"], [6.8, 0.05, "sine"]]; decay = 1.4; peak = 0.07;
    } else {
      partials = [[1, 1, "sine"], [2.76, 0.25, "sine"], [5.4, 0.08, "sine"]]; decay = 3.2; peak = 0.06;
    }
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak * vel, when + (C.voice === "pluck" ? 0.003 : 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
    partials.forEach(([m, a, type]) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; og.gain.value = a;
      if (C.voice === "pluck") { // 拨弦起音时音高略高再回落
        o.frequency.setValueAtTime(f * m * 1.012, when);
        o.frequency.exponentialRampToValueAtTime(f * m, when + 0.06);
      } else o.frequency.value = f * m;
      o.connect(og); og.connect(g); o.start(when); o.stop(when + decay + 0.1);
    });
  }

  const pick = arr => arr[Math.floor(Math.random() * arr.length)];

  function noteLoop() {
    const semi = C.noteOct + pick(C.scale) + (Math.random() < 0.3 ? 12 : 0);
    if (!muted) note(semi, ctx.currentTime + 0.05, rnd(...C.noteVel), rnd(-0.7, 0.7));
    setTimeout(noteLoop, rnd(...C.noteEvery) * 1000);
  }

  function critter() {
    const t = ctx.currentTime + 0.05, f = rnd(4200, 5200);
    const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.type = "sine"; o.frequency.value = f; p.pan.value = rnd(-0.9, 0.9); g.gain.value = 0;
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

  function critterLoop() {
    if (!muted) critter();
    setTimeout(critterLoop, rnd(400, 2600));
  }

  function updateButton() {
    const b = document.getElementById("snd");
    if (b) b.textContent = started && !muted ? "♪ 声音开" : "♪ 点击开启声音";
  }

  const api = {
    config(c) { C = { ...DEF, ...c, texture: { ...DEF.texture, ...(c.texture || {}) } }; },
    start() {
      if (!started) { init(); started = true; }
      if (ctx.state === "suspended") ctx.resume();
      if (!muted) master.gain.setTargetAtTime(C.master, ctx.currentTime, 1.5);
      updateButton();
    },
    toggle() {
      if (!started) return api.start();
      muted = !muted;
      master.gain.setTargetAtTime(muted ? 0 : C.master, ctx.currentTime, muted ? 0.3 : 1.2);
      updateButton();
    },
    // 一串上行琶音（点击时用），xRatio 0~1 决定左右声像
    sparkle(xRatio = 0.5, count = 5) {
      if (!started || muted) return;
      const pan = Math.max(-0.9, Math.min(0.9, xRatio * 2 - 1));
      const sc = [];
      for (let o = 0; o < 3; o++) for (const s of C.scale) sc.push(s + o * 12);
      const startIdx = Math.floor(Math.random() * 3);
      for (let i = 0; i < count; i++) {
        note(C.noteOct + sc[startIdx + i * 2], ctx.currentTime + 0.03 + i * 0.11, 0.7 - i * 0.08, pan);
      }
    },
    // 单个旋律音：idx 为音阶序号（可超出一个八度），用于把画面事件映射成音符
    note(idx = 0, vel = 0.6, xRatio = 0.5) {
      if (!started || muted) return;
      const n = C.scale.length, oct = Math.floor(idx / n), s = C.scale[((idx % n) + n) % n] + oct * 12;
      note(C.noteOct + s, ctx.currentTime + 0.02, vel, Math.max(-0.9, Math.min(0.9, xRatio * 2 - 1)));
    },
    // 水滴声：快速上扫的短音
    drip(xRatio = 0.5, vel = 1) {
      if (!started || muted) return;
      const t = ctx.currentTime + 0.01, base = rnd(500, 900);
      const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.9, Math.min(0.9, xRatio * 2 - 1));
      o.type = "sine";
      o.frequency.setValueAtTime(base, t);
      o.frequency.exponentialRampToValueAtTime(base * 2.2, t + 0.07);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.08 * vel, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g); g.connect(p); p.connect(master); p.connect(revSend);
      o.start(t); o.stop(t + 0.2);
    },
    // 交互强度 0~1，影响风声/水声音量
    setWind(v) {
      if (!started || !texGain) return;
      texGain.gain.setTargetAtTime(C._texBase + Math.min(1, v) * 0.22, ctx.currentTime, 0.4);
    },
    stream() { return started ? recDest.stream : null; },
    get on() { return started && !muted; },
  };
  return api;
})();

// 移动端（尤其 iOS）需要在 touchend/click 里解锁音频
["click", "touchend"].forEach(ev =>
  document.addEventListener(ev, e => {
    if (e.target && e.target.id === "snd") return;
    Ambient.start();
  }, { once: true })
);
