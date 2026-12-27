import { bell, hz, now, on, ready, shake, silence, tone } from "./audio.js";

/** Traditional carols, all public domain: "note beats" pairs, then one chord per bar. */
export const SONGS = {
  jingle: {
    title: "Jingle Bells",
    beat: 0.29, bar: 4, lead: 0, shake: true,
    tune: `E5 1 E5 1 E5 2 E5 1 E5 1 E5 2 E5 1 G5 1 C5 1.5 D5 .5 E5 4 F5 1 F5 1 F5 1.5 F5 .5 F5 1 E5 1 E5 1 E5 .5 E5 .5
      E5 1 D5 1 D5 1 E5 1 D5 2 G5 2 E5 1 E5 1 E5 2 E5 1 E5 1 E5 2 E5 1 G5 1 C5 1.5 D5 .5 E5 4
      F5 1 F5 1 F5 1.5 F5 .5 F5 1 E5 1 E5 1 E5 .5 E5 .5 G5 1 G5 1 F5 1 D5 1 C5 4`,
    chords: "C C C C F C D G C C C C F C G C",
  },
  silent: {
    title: "Silent Night",
    beat: 0.56, bar: 3, lead: 0,
    tune: `G5 1.5 A5 .5 G5 1 E5 3 G5 1.5 A5 .5 G5 1 E5 3 D6 2 D6 1 B5 3 C6 2 C6 1 G5 3
      A5 2 A5 1 C6 1.5 B5 .5 A5 1 G5 1.5 A5 .5 G5 1 E5 3 A5 2 A5 1 C6 1.5 B5 .5 A5 1 G5 1.5 A5 .5 G5 1 E5 3
      D6 2 D6 1 F6 1.5 D6 .5 B5 1 C6 3 E6 3 C6 1.5 G5 .5 E5 1 G5 1.5 F5 .5 D5 1 C5 6`,
    chords: "C C C C G G C C F F C C F F C C G G C C C G C C",
  },
  deck: {
    title: "Deck the Halls",
    beat: 0.33, bar: 4, lead: 0, shake: true,
    tune: `G5 1.5 F5 .5 E5 1 D5 1 C5 1 D5 1 E5 1 C5 1 D5 .5 E5 .5 F5 .5 D5 .5 E5 1.5 D5 .5 C5 1 B4 1 C5 2
      G5 1.5 F5 .5 E5 1 D5 1 C5 1 D5 1 E5 1 C5 1 D5 .5 E5 .5 F5 .5 D5 .5 E5 1.5 D5 .5 C5 1 B4 1 C5 2
      D5 1.5 E5 .5 F5 1 D5 1 E5 1.5 F5 .5 G5 1 D5 1 E5 .5 F#5 .5 G5 1 A5 .5 B5 .5 C6 1 B5 1 A5 1 G5 2
      G5 1.5 F5 .5 E5 1 D5 1 C5 1 D5 1 E5 1 C5 1 A5 .5 A5 .5 A5 .5 A5 .5 G5 1.5 F5 .5 E5 1 D5 1 C5 2`,
    chords: "C C G C C C G C G C G G C C F C",
  },
  wish: {
    title: "We Wish You a Merry Christmas",
    beat: 0.36, bar: 3, lead: 1, shake: true,
    tune: `D5 1 G5 1 G5 .5 A5 .5 G5 .5 F#5 .5 E5 1 E5 1 E5 1 A5 1 A5 .5 B5 .5 A5 .5 G5 .5 F#5 1 D5 1 D5 1
      B5 1 B5 .5 C6 .5 B5 .5 A5 .5 G5 1 E5 1 D5 .5 D5 .5 E5 1 A5 1 F#5 1 G5 2
      D5 1 G5 1 G5 1 G5 1 F#5 2 F#5 1 G5 1 F#5 1 E5 1 D5 2 A5 1 B5 1 A5 1 G5 1 D6 1 D5 1 D5 .5 D5 .5 E5 1 A5 1 F#5 1 G5 3`,
    chords: "G C A D B Em D G G D A D G G D G",
  },
};
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (name) => 12 * (+name.at(-1) + 1) + STEP[name[0]] + (name[1] === "#" ? 1 : 0);

/** Turns a carol into a list of moments in time, so it can be paused and picked up again. */
export function score({ beat, bar, lead, tune, chords, shake: bells }) {
  const events = [];
  const add = (at, run) => events.push({ at, run });

  chords.split(" ").forEach((chord, i) => {
    const step = STEP[chord[0]];
    const root = 48 + step - (step > 6 ? 12 : 0);
    const third = chord[1] === "m" ? 15 : 16;
    const start = (lead + i * bar) * beat;
    add(start, (t) => tone(t, hz(root), beat * 2.4, 0.2, { type: "triangle" }));
    for (let b = 0; b < bar; b++) add(start + b * beat, (t) => {
      if (b) [12, third, 19].forEach((n) => tone(t, hz(root + n), beat * 1.1, 0.045, { type: "triangle" }));
      if (bells) shake(t, b ? 0.035 : 0.06);
    });
  });

  let at = 0;
  const words = tune.trim().split(/\s+/);
  for (let i = 0; i < words.length; i += 2) {
    const note = midi(words[i]);
    const seconds = Number(words[i + 1]) * beat;
    add(at, (t) => bell(t, hz(note), 0.2, 0.7 + seconds));
    at += seconds;
  }
  return { events: events.sort((a, b) => a.at - b.at), length: at + 1.2 };
}

const AHEAD = 1.6; // seconds scheduled in advance, enough for a tab in the background
const keys = Object.keys(SONGS);
const listeners = [];
let index = 0;
let current = score(SONGS[keys[0]]);
let playing = false;
let position = 0; // seconds into the carol
let startedAt = 0; // audio time at which the carol's zero falls
let next = 0;
let timer;

const elapsed = () => (playing ? Math.min(current.length, Math.max(0, now() - startedAt)) : position);
const changed = () => listeners.forEach((fn) => fn());

function pump() {
  on("music", () => {
    while (next < current.events.length && startedAt + current.events[next].at < now() + AHEAD) {
      const event = current.events[next++];
      event.run(startedAt + event.at);
    }
  });
  if (now() - startedAt >= current.length) player.skip(1);
}

export const player = {
  get playing() { return playing; },
  get title() { return SONGS[keys[index]].title; },
  get progress() { return elapsed() / current.length; },
  onChange: (fn) => listeners.push(fn),

  play() {
    if (playing) return;
    startedAt = ready() + 0.1 - position;
    next = current.events.findIndex((event) => event.at >= position);
    if (next < 0) next = current.events.length;
    playing = true;
    timer = setInterval(pump, 250);
    pump();
    changed();
  },
  pause() {
    if (!playing) return;
    position = elapsed();
    playing = false;
    clearInterval(timer);
    silence("music");
    changed();
  },
  toggle: () => (playing ? player.pause() : player.play()),
  skip(step) {
    const resume = playing;
    player.pause();
    index = (index + step + keys.length) % keys.length;
    current = score(SONGS[keys[index]]);
    position = 0;
    if (resume) player.play();
    else changed();
  },
};
