/**
 * The sound engine. Everything you hear is built from oscillators and noise with the Web Audio API,
 * so there are no audio files. Nothing is created until ready() runs, which only happens after a tap.
 */
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

const volumes = { music: 0.6, fx: 0.8 };
const live = new Set(); // sources that are playing or waiting to play
const timers = new Set(); // things on the page that happen in time with a sound
let ctx, hiss;
let buses = {};
let bus = "fx";

/** Lets the lights follow the sound. Null until audio starts. */
export let analyser = null;

export const now = () => ctx?.currentTime ?? 0;

function noiseBuffer(context, seconds, fade = () => 1) {
  const buffer = context.createBuffer(2, seconds * context.sampleRate, context.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = rnd(-1, 1) * fade(i / data.length);
  }
  return buffer;
}

/** Builds the volumes, the echo and the limiter. Returns the last node, ready to connect to an output. */
function wire(context) {
  const limiter = new DynamicsCompressorNode(context, { threshold: -14, ratio: 12, attack: 0.002 });
  const echo = new ConvolverNode(context, { buffer: noiseBuffer(context, 2.2, (x) => (1 - x) ** 3) });
  const made = {};
  for (const [name, gain] of Object.entries(volumes)) {
    made[name] = new GainNode(context, { gain });
    made[name].connect(limiter);
    made[name].connect(echo);
  }
  echo.connect(new GainNode(context, { gain: 0.3 })).connect(limiter);
  return { made, limiter };
}

/** Wakes the audio and returns the time to start at. */
export function ready() {
  if (!ctx) {
    ctx = new AudioContext();
    hiss = noiseBuffer(ctx, 2);
    const { made, limiter } = wire(ctx);
    buses = made;
    analyser = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0.75 });
    limiter.connect(analyser).connect(ctx.destination);
  }
  ctx.resume();
  return ctx.currentTime + 0.03;
}

/**
 * Plays sounds into memory instead of the speakers and returns the samples, one channel at 44,100 a second.
 * `schedule` runs straight away with the engine pointed at the recording, so it must not wait for anything.
 */
export async function capture(seconds, schedule) {
  const offline = new OfflineAudioContext(1, Math.ceil(seconds * 44_100), 44_100);
  const speakers = [ctx, hiss, buses];
  try {
    ctx = offline;
    hiss = noiseBuffer(offline, 2);
    const { made, limiter } = wire(offline);
    buses = made;
    buses.fx.gain.value = 0.8; // whatever the visitor's own volume is set to
    limiter.connect(new BiquadFilterNode(offline, { type: "lowpass", frequency: 9500 })).connect(offline.destination);
    schedule();
  } finally {
    [ctx, hiss, buses] = speakers;
  }
  return (await offline.startRendering()).getChannelData(0);
}

export function setVolume(name, value) {
  volumes[name] = value;
  buses[name]?.gain.setTargetAtTime(value, ctx.currentTime, 0.02);
}

/** Runs fn with its sounds going to the "music" or "fx" volume. */
export function on(name, fn) {
  const before = bus;
  bus = name;
  try {
    return fn();
  } finally {
    bus = before;
  }
}

/** Calls fn when the audio clock reaches `time`. */
export function later(time, fn) {
  const timer = { bus };
  timer.id = setTimeout(() => {
    timers.delete(timer);
    fn();
  }, Math.max(0, (time - ctx.currentTime) * 1000));
  timers.add(timer);
}

/** Fades out and cancels everything on one volume. */
export function silence(name) {
  for (const item of live) {
    if (item.bus !== name) continue;
    item.gain.gain.cancelScheduledValues(ctx.currentTime);
    item.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    item.source.stop(ctx.currentTime + 0.12);
    live.delete(item);
  }
  for (const timer of timers) {
    if (timer.bus !== name) continue;
    clearTimeout(timer.id);
    timers.delete(timer);
  }
}

/** Runs a source through filters and a volume curve: attack, hold, fade. */
function play(source, t, fade, volume, { attack = 0.004, hold = 0, filters = [], offset = 0 } = {}) {
  const gain = new GainNode(ctx, { gain: 0 });
  const end = t + attack + hold + fade;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(volume, t + attack);
  gain.gain.setValueAtTime(volume, t + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  let node = source;
  for (const [type, frequency, q = 1] of filters) {
    node = node.connect(new BiquadFilterNode(ctx, { type, frequency, Q: q }));
  }
  node.connect(gain).connect(buses[bus]);
  source.start(t, offset);
  source.stop(end + 0.02);
  if (ctx instanceof OfflineAudioContext) return;
  const item = { source, gain, bus };
  live.add(item);
  source.onended = () => {
    live.delete(item);
    gain.disconnect();
  };
}

export function tone(t, f, fade, volume, { type = "sine", to, vibrato, ...rest } = {}) {
  const osc = new OscillatorNode(ctx, { type, frequency: f });
  if (to) {
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + (rest.attack || 0) + (rest.hold || 0) + fade);
  }
  if (vibrato) {
    const lfo = new OscillatorNode(ctx, { frequency: rnd(4.8, 5.6) });
    lfo.connect(new GainNode(ctx, { gain: vibrato })).connect(osc.detune);
    lfo.start(t);
    lfo.stop(t + 8);
  }
  play(osc, t, fade, volume, rest);
}

export function noise(t, fade, volume, filters, rest = {}) {
  const source = new AudioBufferSourceNode(ctx, { buffer: hiss, loop: true });
  play(source, t, fade, volume, { filters, offset: rnd(0, 1.9), ...rest });
}

export const bell = (t, f, volume = 0.16, ring = 1.4) =>
  [[1, 1, 1], [2.01, 0.45, 0.7], [2.76, 0.3, 0.45], [5.4, 0.16, 0.2]].forEach(([ratio, loud, long]) =>
    tone(t, f * ratio, ring * long, volume * loud));

export function shake(t, volume = 0.12) {
  noise(t, 0.09, volume, [["highpass", 6500]]);
  for (let i = 0; i < 4; i++) tone(t + rnd(0, 0.03), rnd(3200, 7200), 0.12, volume * 0.22);
}
