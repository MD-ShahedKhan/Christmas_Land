/** Everything that moves on the first screen: lights, smoke, children, snow, fireworks and the sleigh. */
import { analyser, rnd } from "./audio.js";
import { drawChildren } from "./children.js";
import { LAYOUT } from "./layout.js";
import { FUSE, onRing, ring, SHELL_GAP } from "./sounds.js";

const $ = (selector) => document.querySelector(selector);
const still = matchMedia("(prefers-reduced-motion: reduce)");
const COLOURS = ["#e8394a", "#f2c14e", "#3fae7d", "#fff4dc"];
const DEEP = ["#6d0c18", "#8a5410", "#0e4a35", "#a98a55"];
const hero = $(".hero");

/* ---------- Garland ---------- */

let bulbs = [];
function hangGarland() {
  const width = innerWidth, count = Math.max(9, Math.round(width / 52)), gap = width / count;
  const y = (x) => 10 + 34 * Math.sin(Math.PI * ((x / gap / 6) % 1));
  let wire = "";
  for (let x = 0; x <= width; x += 6) wire += `${x ? "L" : "M"}${x} ${y(x).toFixed(1)}`;
  $("#garland").setAttribute("viewBox", `0 0 ${width} 84`);
  const glass = COLOURS.map((colour, i) => `
    <radialGradient id="glass-${i}" cx=".36" cy=".3" r=".8"><stop stop-color="#fffdf2"/><stop offset=".28" stop-color="${colour}"/><stop offset="1" stop-color="${DEEP[i]}"/></radialGradient>
    <radialGradient id="halo-${i}"><stop stop-color="${colour}" stop-opacity=".6"/><stop offset="1" stop-color="${colour}" stop-opacity="0"/></radialGradient>`).join("");
  $("#garland").innerHTML = `<defs>${glass}</defs><path d="${wire}" fill="none" stroke="#0b1d16" stroke-width="3.5"/><path d="${wire}" fill="none" stroke="#2f5a48" stroke-width="1" stroke-dasharray="5 4"/>` + Array.from({ length: count }, (_, i) => {
    const x = (i + 0.5) * gap, top = y(x), lean = Math.sin(i * 2.4) * 7;
    return `<g transform="rotate(${lean} ${x} ${top})"><rect x="${x - 3.5}" y="${top - 2}" width="7" height="9" rx="1.5" fill="#16241e"/><g class="bulb"><circle cx="${x}" cy="${top + 17}" r="26" fill="url(#halo-${i % 4})"/><path fill="url(#glass-${i % 4})" d="M${x} ${top + 28}c-10-8-9-21 0-21s10 13 0 21z"/></g></g>`;
  }).join("");
  bulbs = [...document.querySelectorAll(".bulb")];
}

/* ---------- Lights that follow the sound, low notes on the left ---------- */

const levels = new Uint8Array(512);
function light(time) {
  analyser?.getByteFrequencyData(levels);
  bulbs.forEach((bulb, i) => {
    const bin = Math.round(4 * 24 ** (i / bulbs.length)); // about 190 Hz to 4.5 kHz
    const loud = analyser ? (levels[bin] / 255) ** 1.5 * 1.3 : 0;
    const twinkle = still.matches ? 0.6 : 0.5 + 0.16 * Math.sin(time / 800 + i * 1.9);
    bulb.style.opacity = Math.min(1, twinkle + loud).toFixed(2);
  });
}

/* ---------- Tree lights, smoke and children, drawn over the picture ---------- */

const live = $("#live"), brush = live.getContext("2d"), stage = $(".stage");
const portrait = matchMedia("(max-aspect-ratio: 4/5)");
let layout = LAYOUT.wide;
let smoke = [];
let sparkle = 0; // jumps up when the tree is tapped

function blob(rgb) {
  const dot = document.createElement("canvas");
  dot.width = dot.height = 64;
  const ink = dot.getContext("2d"), fade = ink.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, `rgba(${rgb},1)`);
  fade.addColorStop(0.25, `rgba(${rgb},.42)`);
  fade.addColorStop(1, `rgba(${rgb},0)`);
  ink.fillStyle = fade;
  ink.fillRect(0, 0, 64, 64);
  return dot;
}
const GLOWS = ["255,190,96", "255,58,42", "255,190,96", "70,232,120", "255,160,64"].map(blob);
const PUFF = blob("196,204,216");

function setStage() {
  layout = portrait.matches ? LAYOUT.tall : LAYOUT.wide;
  const scale = Math.min(1.5, devicePixelRatio || 1);
  live.width = stage.clientWidth * scale;
  live.height = stage.clientHeight * scale;
  smoke = [];
  for (const prop of document.querySelectorAll(".prop")) {
    const box = layout.things[prop.dataset.sound];
    prop.hidden = !box;
    if (box) ["left", "top", "width", "height"].forEach((side, i) => { prop.style[side] = `${box[i] * 100}%`; });
  }
}

function drawLive(time, dt) {
  const { width: w, height: h } = live;
  brush.clearRect(0, 0, w, h);

  for (const [x, y, metre] of layout.smoke) if (Math.random() < dt * 5) smoke.push({ x, y, metre, age: 0, sway: rnd(0, 6), size: rnd(0.8, 1.3) });
  smoke = smoke.filter((s) => {
    s.age += dt / 5;
    if (s.age >= 1) return false;
    const wide = s.metre * h * (0.3 + 1.7 * s.age) * s.size;
    brush.globalAlpha = 0.34 * Math.min(1, s.age * 9) * (1 - s.age) ** 1.5;
    brush.drawImage(PUFF, s.x * w + s.metre * h * (1.5 * s.age ** 1.4 + 0.12 * Math.sin(s.sway + s.age * 7)) - wide / 2, (s.y - s.metre * 2.6 * s.age) * h - wide / 2, wide, wide);
    return true;
  });

  drawChildren(brush, dt, layout, { width: w, height: h });

  let loud = 0;
  if (analyser) for (let i = 4; i < 100; i++) loud += levels[i] / 255 / 96;
  sparkle *= 0.3 ** dt;
  brush.globalCompositeOperation = "lighter";
  layout.bulbs.forEach(([x, y, metre, colour], i) => {
    const wave = Math.max(0, Math.sin(time / 620 + i * 2.4)) ** 3;
    const size = metre * h * (0.3 + 0.28 * wave + 0.9 * loud + 0.5 * sparkle);
    brush.globalAlpha = Math.min(1, 0.28 + 0.5 * wave + 1.2 * loud + sparkle);
    brush.drawImage(GLOWS[colour], x * w - size / 2, y * h - size / 2, size, size);
  });
  const [sx, sy, sm] = layout.star, glow = sm * h * (2.1 + 0.25 * Math.sin(time / 900) + 1.6 * loud + sparkle);
  brush.globalAlpha = 0.5;
  brush.drawImage(GLOWS[0], sx * w - glow / 2, sy * h - glow / 2, glow, glow);
  brush.globalCompositeOperation = "source-over";
  brush.globalAlpha = 1;
}

/* ---------- Snow and fireworks ---------- */

const canvas = $("#sky"), pen = canvas.getContext("2d");
let width = 0, height = 0, flakes = [], rockets = [], sparks = [], gust = 0, gustUntil = 0;

function resize() {
  const scale = Math.min(1.5, devicePixelRatio || 1);
  [width, height] = [innerWidth, innerHeight];
  canvas.width = width * scale;
  canvas.height = height * scale;
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  flakes = Array.from({ length: Math.min(260, width / 5) }, () => ({ x: rnd(0, width), y: rnd(0, height), r: rnd(0.7, 2.7), sway: rnd(0, 6.3) }));
  hangGarland();
  setStage();
}

function burst(x, y, count, speed, colours = COLOURS) {
  if (still.matches) return;
  for (let i = 0; i < count; i++) {
    const angle = rnd(0, Math.PI * 2), v = speed * Math.sqrt(rnd(0.08, 1));
    sparks.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, life: 1, fade: rnd(0.009, 0.02), colour: colours[i % colours.length] });
  }
}

function launch(x, y, delay = 0) {
  if (!still.matches) rockets.push({ x, y, from: height, start: performance.now() + delay * 1000, colour: COLOURS[Math.floor(rnd(0, 4))] });
}

let last = 0;
function frame(time) {
  const seconds = (time - last) / 1000, step = Math.min(3, seconds * 60);
  last = time;
  if (scrollY < innerHeight) {
    light(time);
    drawLive(still.matches ? 0 : time, still.matches ? 0 : Math.min(0.4, seconds));
  }
  if (!still.matches) {
    pen.clearRect(0, 0, width, height);
    gust += ((time < gustUntil ? 1 : 0) - gust) * 0.03 * step;

    pen.fillStyle = "#fff";
    const shown = flakes.length * (0.4 + 0.6 * gust);
    for (let i = 0; i < shown; i++) {
      const f = flakes[i];
      f.y += f.r * (0.4 + gust * 1.1) * step;
      f.x += (Math.sin(time / 1500 + f.sway) * 0.3 + gust * f.r * 2.2) * step;
      if (f.y > height + 4) f.y = -4;
      if (f.x > width + 4) f.x = -4;
      pen.globalAlpha = 0.25 + f.r * 0.2;
      pen.beginPath();
      pen.arc(f.x, f.y, f.r, 0, 6.3);
      pen.fill();
    }

    pen.globalCompositeOperation = "lighter";
    rockets = rockets.filter((r) => {
      const p = (time - r.start) / 1000 / FUSE;
      if (p < 0) return true;
      if (p >= 1) {
        burst(r.x, r.y, 90, 5.4, [r.colour, "#f2c14e", r.colour]);
        const glow = pen.createRadialGradient(r.x, r.y, 0, r.x, r.y, 320);
        glow.addColorStop(0, "rgba(255,226,160,.45)");
        glow.addColorStop(1, "rgba(255,226,160,0)");
        pen.globalAlpha = 1;
        pen.fillStyle = glow;
        pen.fillRect(r.x - 320, r.y - 320, 640, 640);
        return false;
      }
      const y = r.from + (r.y - r.from) * (1 - (1 - p) ** 2);
      pen.globalAlpha = 0.9;
      pen.fillStyle = "#ffe3a3";
      pen.fillRect(r.x - 1.5, y, 3, 18 * (1 - p) + 4);
      return true;
    });

    pen.lineWidth = 2;
    sparks = sparks.filter((s) => {
      s.vx *= 0.975 ** step;
      s.vy = s.vy * 0.975 ** step + 0.045 * step;
      s.x += s.vx * step;
      s.y += s.vy * step;
      s.life -= s.fade * step;
      if (s.life <= 0) return false;
      pen.globalAlpha = s.life;
      pen.strokeStyle = s.colour;
      pen.beginPath();
      pen.moveTo(s.x, s.y);
      pen.lineTo(s.x - s.vx * 3, s.y - s.vy * 3);
      pen.stroke();
      return true;
    });
    pen.globalCompositeOperation = "source-over";
    pen.globalAlpha = 1;
  }
  requestAnimationFrame(frame);
}

/* ---------- The sleigh ---------- */

const flight = $(".flight");
function fly() {
  if (still.matches || flight.getAnimations().length) return;
  flight.animate([
    { transform: "translate(36vw, 80px) rotate(-9deg)", opacity: 0 },
    { transform: "translate(46vw, 38px) rotate(-6deg)", opacity: 1, offset: 0.14 },
    { transform: "translate(74vw, 0) rotate(0deg)", opacity: 1, offset: 0.5 },
    { transform: "translate(115vw, 60px) rotate(7deg)", opacity: 1 },
  ], { duration: 6500, easing: "linear" });
}

/* ---------- What each sound does to the scene ---------- */

function middle(from) {
  if (!from?.getBoundingClientRect) return from ?? { x: width / 2, y: height * 0.4 };
  const box = from.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

onRing((id, seconds, { from, shells = 3 }) => {
  if (id === "snowfall") gustUntil = performance.now() + 4500;
  if (id === "santa" || id === "sleigh") fly();
  if (id === "present" || id === "cracker" || id === "tree") {
    const { x, y } = middle(from);
    burst(x, y, 46, 4);
  }
  if (id === "fireworks") for (let i = 0; i < shells; i++) {
    const aimed = shells === 1 && from && !(from instanceof Element);
    launch(aimed ? from.x : rnd(width * 0.15, width * 0.85), aimed ? from.y : rnd(height * 0.14, height * 0.4), i * SHELL_GAP);
  }
  if (id === "tree") sparkle = 1;
  document.querySelector(`.prop[data-sound="${id}"]`)?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1100, easing: "ease-out" });
});

for (const prop of document.querySelectorAll(".prop")) prop.addEventListener("click", () => ring(prop.dataset.sound, { from: prop }));

hero.addEventListener("click", (event) => {
  if (!event.target.closest("a, button, h1, p")) ring("fireworks", { shells: 1, from: { x: event.clientX, y: event.clientY } });
});
addEventListener("resize", resize);
resize();
requestAnimationFrame(frame);
setTimeout(fly, 1200);
