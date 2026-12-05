// All sound is made with Web Audio, no files. The context starts on the
// first click because browsers block audio before a user gesture.
let ctx: AudioContext | null = null;
let master: GainNode, flowGain: GainNode, sprayGain: GainNode;
let muted = false;

function noiseLoop(ac: AudioContext, type: BiquadFilterType, freq: number, q: number) {
  const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = buf;
  src.loop = true;
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.value = 0;
  src.connect(f).connect(g).connect(master);
  src.start();
  return g;
}

export function init() {
  if (ctx) {
    if (ctx.state === "suspended") void ctx.resume();
    return;
  }
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.6;
  master.connect(ctx.destination);
  flowGain = noiseLoop(ctx, "bandpass", 520, 0.8);
  sprayGain = noiseLoop(ctx, "highpass", 2600, 0.5);
}

function tone(ac: AudioContext, type: OscillatorType, f0: number, f1: number, at: number, len: number, vol: number) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(f1, at + len);
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + len);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + len);
}

export function clank() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(ctx, "square", 180, 70, t, 0.07, 0.08);
  tone(ctx, "triangle", 900, 600, t, 0.05, 0.05);
}

let lastFlow = false, lastLeaks = 0;

// Called every frame while the board animates.
export function water(flowing: boolean, leaks: number) {
  if (!ctx || (flowing === lastFlow && leaks === lastLeaks)) return;
  lastFlow = flowing;
  lastLeaks = leaks;
  const t = ctx.currentTime;
  flowGain.gain.setTargetAtTime(flowing ? 0.22 : 0, t, 0.08);
  sprayGain.gain.setTargetAtTime(Math.min(0.06, leaks * 0.015), t, 0.12);
}

export function win() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [523, 659, 784, 1047].forEach((f, i) => tone(ctx!, "sine", f, f, t + i * 0.11, 0.5, 0.18));
}

export function setMuted(m: boolean) {
  muted = m;
  if (ctx) master.gain.value = m ? 0 : 0.6;
}
