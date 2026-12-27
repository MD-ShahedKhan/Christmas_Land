import { bell, hz, later, noise, on, pick, ready, rnd, shake, tone } from "./audio.js";

/** The soundboard, row by row. Keys follow the left side of a keyboard. */
export const PADS = [
  { id: "church", label: "Church bell", key: "1" },
  { id: "bells", label: "Hand bells", key: "2" },
  { id: "sleigh", label: "Sleigh bells", key: "3" },
  { id: "box", label: "Music box", key: "4" },
  { id: "santa", label: "Santa", key: "q" },
  { id: "hooves", label: "Reindeer", key: "w" },
  { id: "choir", label: "Carolers", key: "e" },
  { id: "drum", label: "Nutcracker", key: "r" },
  { id: "snowfall", label: "Snowfall", key: "a" },
  { id: "crunch", label: "Snowman", key: "s" },
  { id: "fire", label: "Fireside", key: "d" },
  { id: "tree", label: "Glass tree", key: "f" },
  { id: "train", label: "Steam train", key: "z" },
  { id: "present", label: "Present", key: "x" },
  { id: "cracker", label: "Cracker", key: "c" },
  { id: "fireworks", label: "Fireworks", key: "v" },
];

export const FUSE = 0.85; // seconds a firework climbs before it bursts
export const SHELL_GAP = 0.55; // seconds between fireworks in a volley

const SPARKLE = [72, 74, 76, 79, 81, 84, 86, 88, 91];

/** One function per sound. Each takes a start time and returns how long it lasts, in seconds. */
export const SOUNDS = {
  church(t) {
    for (let i = 0; i < 3; i++) {
      const f = i === 2 ? 165 : 196;
      [[0.5, 0.5, 4], [1, 0.8, 3], [1.19, 0.5, 2.4], [1.5, 0.35, 2], [2, 0.5, 1.6], [2.66, 0.25, 1], [4.1, 0.15, 0.5]]
        .forEach(([ratio, loud, long]) => tone(t + i * 1.2, f * ratio, long, 0.2 * loud));
      noise(t + i * 1.2, 0.04, 0.12, [["bandpass", 1800]]);
    }
    return 3.6;
  },
  tree(t) {
    for (let i = 0; i < 12; i++) bell(t + i * 0.11 + rnd(0, 0.05), hz(pick(SPARKLE) + 12), rnd(0.05, 0.12), 1);
    return 1.5;
  },
  fire(t) {
    noise(t, 1.5, 0.35, [["lowpass", 260]], { attack: 0.6, hold: 3 });
    for (let i = 0; i < 70; i++) noise(t + rnd(0.2, 4.6), rnd(0.008, 0.03), rnd(0.1, 0.8), [["bandpass", rnd(900, 5200), 2]]);
    return 4.6;
  },
  train(t) {
    [[0, 0.22], [0.5, 0.9]].forEach(([at, hold]) => {
      [311, 370, 466, 554].forEach((f) =>
        tone(t + at, f * 0.97, 0.18, 0.06, { type: "sawtooth", to: f, attack: 0.05, hold, filters: [["lowpass", 1500]] }));
      noise(t + at, 0.2, 0.03, [["bandpass", 2400]], { attack: 0.05, hold });
    });
    for (let i = 0, at = 1.9; i < 12; i++, at += 0.34 - i * 0.016) noise(t + at, 0.13, i % 4 ? 0.18 : 0.32, [["bandpass", 620, 0.8]]);
    return 4.6;
  },
  choir(t) {
    [[60, 64, 67, 72], [65, 69, 72, 77], [60, 67, 72, 76]].forEach((chord, i) =>
      chord.forEach((note) => [-6, 7].forEach((cents) =>
        [[750, 6, 0.2], [1150, 8, 0.11], [2700, 9, 0.045]].forEach(([formant, q, volume]) =>
          tone(t + i * 1.05, hz(note + cents / 100), 0.7, volume, {
            type: "sawtooth", attack: 0.22, hold: 0.7, vibrato: 14, filters: [["bandpass", formant, q]],
          })))));
    return 3.6;
  },
  drum(t) {
    const hit = (at, volume) => {
      noise(t + at, 0.1, volume, [["highpass", 1500]]);
      tone(t + at, 210, 0.09, volume * 0.8, { type: "triangle", to: 140 });
    };
    [0, 0.3, 0.6, 0.75, 0.9, 1.2, 1.5, 1.8, 1.95, 2.1].forEach((at, i) => hit(at, i % 5 ? 0.17 : 0.3));
    for (let i = 0; i < 16; i++) hit(2.4 + i * 0.05, 0.06 + i * 0.012);
    hit(3.25, 0.42);
    return 3.4;
  },
  santa(t) {
    [[0, 142, 0.2], [0.42, 132, 0.2], [0.84, 120, 0.42]].forEach(([at, f, hold]) => {
      noise(t + at, 0.1, 0.09, [["bandpass", 900, 0.8]], { attack: 0.02 });
      [[430, 5, 0.5], [820, 7, 0.32], [2500, 8, 0.05]].forEach(([formant, q, volume]) =>
        tone(t + at + 0.06, f * 1.08, 0.16, volume, {
          type: "sawtooth", to: f * 0.82, attack: 0.04, hold, vibrato: 20, filters: [["bandpass", formant, q]],
        }));
    });
    return 1.7;
  },
  sleigh(t) {
    for (let i = 0; i < 14; i++) shake(t + i * 0.17, i % 2 ? 0.1 : 0.2);
    return 2.5;
  },
  hooves(t) {
    for (let i = 0; i < 5; i++) [0, 0.11, 0.24].forEach((step, k) => {
      const at = t + i * 0.44 + step, f = [820, 610, 700][k] * rnd(0.96, 1.04);
      tone(at, f, 0.06, 0.26, { to: f * 0.7 });
      noise(at, 0.03, 0.16, [["bandpass", f * 2, 3]]);
    });
    shake(t + 2.3, 0.12);
    return 2.5;
  },
  crunch(t) {
    for (let step = 0; step < 5; step++) for (let i = 0; i < 16; i++)
      noise(t + step * 0.48 + rnd(0, 0.2), rnd(0.01, 0.04), rnd(0.25, 0.8), [["bandpass", rnd(1100, 4200), 1.5]]);
    return 2.4;
  },
  present(t) {
    for (let i = 0; i < 40; i++) noise(t + rnd(0, 0.8), rnd(0.01, 0.05), rnd(0.05, 0.2), [["highpass", rnd(2200, 6000)]]);
    [72, 76, 79, 84, 88].forEach((note, i) => bell(t + 0.85 + i * 0.09, hz(note), 0.15));
    [72, 76, 79, 84].forEach((note) => bell(t + 1.45, hz(note), 0.12, 2));
    return 2.6;
  },
  cracker(t) {
    noise(t, 0.16, 0.7, [["lowpass", 3200]]);
    tone(t, 180, 0.16, 0.5, { to: 50 });
    for (let i = 0; i < 16; i++) bell(t + 0.12 + i * 0.07, hz(98 - i + pick([0, 2, 4])), 0.07, 0.6);
    return 1.8;
  },
  bells(t) {
    // The opening line of "Joy to the World".
    let at = t;
    [[84, 1], [83, 0.75], [81, 0.25], [79, 1.5], [77, 0.5], [76, 1], [74, 1], [72, 2]].forEach(([note, beats]) => {
      bell(at, hz(note), 0.2, 1.8);
      noise(at, 0.02, 0.05, [["bandpass", 4200]]);
      at += beats * 0.36;
    });
    return 3.4;
  },
  box(t) {
    // The opening line of "O Christmas Tree".
    let at = t;
    [[72, 1], [77, 0.75], [77, 0.25], [77, 1], [79, 1], [81, 0.75], [81, 0.25], [81, 1.5], [81, 0.5], [79, 0.5], [81, 0.5],
      [82, 1], [76, 1], [79, 1], [77, 2]].forEach(([note, beats]) => {
      [[1, 1.3, 0.2], [3, 0.4, 0.05], [5.4, 0.12, 0.04]].forEach(([ratio, long, loud]) => tone(at, hz(note + 12) * ratio, long, loud));
      at += beats * 0.36;
    });
    return 5;
  },
  snowfall(t) {
    noise(t, 2.4, 1.1, [["bandpass", 420, 1.6]], { attack: 1.5, hold: 1.8 });
    noise(t, 2.2, 0.03, [["highpass", 5000]], { attack: 1.2, hold: 2 });
    for (let i = 0; i < 34; i++) tone(t + rnd(0.3, 5), rnd(2800, 6400), 0.35, rnd(0.02, 0.06));
    return 5.6;
  },
  fireworks(t, { shells = 3 } = {}) {
    for (let i = 0; i < shells; i++) {
      const at = t + i * SHELL_GAP;
      const boom = at + FUSE;
      tone(at, 520, FUSE - 0.08, 0.05, { to: 1900, attack: 0.05 });
      noise(boom, 1.1, 0.8, [["lowpass", 420]]);
      tone(boom, 95, 0.7, 0.7, { to: 32 });
      for (let c = 0; c < 36; c++) noise(boom + rnd(0.15, 1.3), 0.018, rnd(0.05, 0.24), [["bandpass", rnd(2500, 7500), 2]]);
    }
    return FUSE + 1.5 + (shells - 1) * SHELL_GAP;
  },
};

const listeners = [];

/** Runs fn(id, seconds, detail) each time a sound starts. */
export const onRing = (fn) => listeners.push(fn);

/**
 * Plays one sound and tells the page, so the scene can react in time with it.
 * detail: from (element or {x, y} it came from), delay (seconds), shells (fireworks), replay (true for recorded tunes).
 */
export function ring(id, detail = {}) {
  const t = ready() + (detail.delay ?? 0);
  on("fx", () => {
    const seconds = SOUNDS[id](t, detail);
    later(t, () => listeners.forEach((fn) => fn(id, seconds, detail)));
  });
}

/** Plays a recorded tune: a list of [sound id, milliseconds from the start]. */
export const playTune = (tune) => tune.forEach(([id, ms]) => ring(id, { delay: ms / 1000, replay: true }));
