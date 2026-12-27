// Works out where everything in the pictures is, so the page can put buttons, lights and children in the right places.
// Uses the same formulas as scene.metal. Run: node art/layout.mjs
import { readFileSync, writeFileSync } from "node:fs";

const fract = (x) => x - Math.floor(x);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash([x, y]) {
  let q = [fract(x * 0.1031), fract(y * 0.1031), fract(x * 0.1031)];
  const d = q[0] * (q[1] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[0] + 33.33);
  q = q.map((v) => v + d);
  return fract((q[0] + q[1]) * q[2]);
}
function noise(x, y) {
  const i = [Math.floor(x), Math.floor(y)], u = smooth(0, 1, fract(x)), v = smooth(0, 1, fract(y));
  return mix(mix(hash(i), hash([i[0] + 1, i[1]]), u), mix(hash([i[0], i[1] + 1]), hash([i[0] + 1, i[1] + 1]), u), v);
}
const path = (z) => { const t = Math.max(z - 6, 0); return 0.3 - 1.5 * Math.sin(t * 0.07) * smooth(0, 14, t) + 0.00045 * t * t; };
function ground(x, z) {
  const off = Math.abs(x - path(z)), wide = z < 9 ? 3.2 : 1.3, open = smooth(wide, wide + 5, off);
  return open * (0.75 * noise(x * 0.16 + 3, z * 0.16 + 3) + 0.16 * noise(x * 0.6, z * 0.6)) + 0.035 * noise(x * 1.7, z * 1.7);
}

// Each thing's outline, measured from its feet: left, right, top
const THINGS = [["tree", null], ["fire", [-2.4, 2.4, 4.2]], ["church", [-1, 4.1, 7]], ["crunch", [-0.8, 0.8, 2.15]],
  ["hooves", [-1.2, 1.35, 2.75]], ["santa", [-1.15, 0.7, 2]], ["present", [-0.9, 0.95, 1.05]], ["train", [-3.9, 2.7, 2.4]]];
const PLAY = { wide: { x: -0.25, size: 1.1, spots: [[-1.35, 4.9], [0.8, 5.1], [-0.2, 7]] }, tall: { x: -0.55, size: 0.75, spots: [[-1.1, 5.4], [0.1, 5.2], [-0.5, 7]] } };

function measure(name) {
  const shot = JSON.parse(readFileSync(new URL(`${name}.json`, import.meta.url)));
  const [, eye, back, lens] = shot.cam, aspect = shot.width / shot.height, horizon = shot.view[0];
  const project = (x, y, z) => { const d = z - back; return [0.5 + (x * lens) / d / aspect, horizon - ((y - eye) * lens) / d, lens / d]; };
  const round = (list) => list.map((n) => Number(n.toFixed(4)));
  const turned = ([x, z, turn, size], [a, b, c]) => [x + (Math.cos(turn) * a + Math.sin(turn) * c) * size, ground(x, z) + b * size, z + (Math.cos(turn) * c - Math.sin(turn) * a) * size];

  const [tx, tz, , H] = shot.at[0];
  const things = {};
  THINGS.forEach(([id, box], i) => {
    const at = shot.at[i], [x, z, , size] = at, foot = ground(x, z);
    if (x < -50) return;
    const [l, r, t] = i ? box.map((n) => n * size) : [-0.33 * H, 0.33 * H, H + 0.4];
    const a = project(x + l, foot + t, z), b = project(x + r, foot, z);
    things[id] = round([a[0], a[1], b[0] - a[0], b[1] - a[1]]);
  });
  const bulbs = [];
  for (let j = 0; j < 96; j++) {
    const s = (j + 0.5) / 96, y = H * mix(0.1, 0.92, 1 - (1 - s) ** 1.35), r = H * 0.36 * (1 - y / H) ** 0.84 * 0.93 + 0.03, a = 2 * Math.PI * 8 * s;
    const spot = project(tx + Math.cos(a) * r, ground(tx, tz) - 0.1 + y - 0.3 * r, tz + Math.sin(a) * r);
    const hidden = [things.santa, things.present].some(([left, top, wide, high]) => spot[0] > left && spot[0] < left + wide && spot[1] > top && spot[1] < top + high);
    if (Math.sin(a) < 0.25 && !hidden) bulbs.push(round([...spot, j % 5]));
  }
  const smoke = [round(project(...turned(shot.at[1], [1.15, 4.2, 0.4])))];
  if (things.train) smoke.push(round(project(...turned(shot.at[7], [1.95, 2.25, 0]))));
  const lamps = shot.lamps.map(([x, z]) => round(project(x, ground(x, z) + 2.52, z)));
  const star = round(project(tx, ground(tx, tz) + H, tz));
  return { aspect: Number(aspect.toFixed(5)), eye, back, lens, horizon, things, bulbs, star, lamps, smoke, play: PLAY[name] };
}
writeFileSync(new URL("../public/js/layout.js", import.meta.url),
  `// Made by art/layout.mjs from art/wide.json and art/tall.json. Positions are fractions of the picture.\nexport const LAYOUT = ${JSON.stringify({ wide: measure("wide"), tall: measure("tall") })};\n`);
