/** The moving parts of the scene: stars, garland lights, snow, fireworks and the flying sleigh. */
import { analyser, rnd } from "./audio.js";
import { FUSE, onRing, ring, SHELL_GAP } from "./sounds.js";

const $ = (selector) => document.querySelector(selector);
const still = matchMedia("(prefers-reduced-motion: reduce)");
const COLOURS = ["#e8394a", "#f2c14e", "#3fae7d", "#fff4dc"];
const hero = $(".hero");

/* ---------- Drawn once ---------- */

$("#stars").innerHTML = Array.from({ length: 110 }, () =>
  `<circle cx="${rnd(0, 100).toFixed(1)}%" cy="${rnd(0, 62).toFixed(1)}%" r="${rnd(0.5, 1.7).toFixed(1)}" style="animation-delay:-${rnd(0, 6).toFixed(1)}s"/>`).join("");

$("#pines").setAttribute("d", Array.from({ length: 74 }, (_, i) => {
  const x = i * 20 + rnd(-6, 6), base = 96 - 34 * Math.sin((i / 73) * Math.PI * 1.7 + 0.4), h = rnd(26, 58);
  return `M${x - h * 0.4} ${base + 40}L${x} ${base - h}L${x + h * 0.4} ${base + 40}z`;
}).join(""));

let bulbs = [];
function hangGarland() {
  const width = innerWidth, count = Math.max(9, Math.round(width / 52)), gap = width / count;
  const y = (x) => 10 + 34 * Math.sin(Math.PI * ((x / gap / 6) % 1));
  let wire = "";
  for (let x = 0; x <= width; x += 6) wire += `${x ? "L" : "M"}${x} ${y(x).toFixed(1)}`;
  $("#garland").setAttribute("viewBox", `0 0 ${width} 84`);
  $("#garland").innerHTML = `<path d="${wire}" fill="none" stroke="#2a8465" stroke-width="3"/>` + Array.from({ length: count }, (_, i) => {
    const x = (i + 0.5) * gap, top = y(x);
    return `<path fill="#c9973f" d="M${x - 4} ${top - 1}h8v7h-8z"/><g class="bulb" fill="${COLOURS[i % 4]}"><circle cx="${x}" cy="${top + 16}" r="17" opacity=".16"/><circle cx="${x}" cy="${top + 16}" r="12" opacity=".2"/><path d="M${x} ${top + 26}c-11-7-9-20 0-20s11 13 0 20z"/></g>`;
  }).join("");
  bulbs = [...document.querySelectorAll(".bulb")];
}

/* ---------- Lights that follow the sound, low notes on the left ---------- */

const levels = new Uint8Array(512);
function light(time) {
  if (scrollY > innerHeight) return;
  analyser?.getByteFrequencyData(levels);
  bulbs.forEach((bulb, i) => {
    const bin = Math.round(4 * 24 ** (i / bulbs.length)); // about 190 Hz to 4.5 kHz
    const loud = analyser ? (levels[bin] / 255) ** 1.5 * 1.3 : 0;
    const twinkle = still.matches ? 0.6 : 0.5 + 0.16 * Math.sin(time / 800 + i * 1.9);
    bulb.style.opacity = Math.min(1, twinkle + loud).toFixed(2);
  });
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
  const step = Math.min(3, (time - last) / 16.7);
  last = time;
  light(time);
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
  const prop = document.querySelector(`.prop[data-sound="${id}"] svg`);
  if (prop && !still.matches) prop.animate([0, -6, 5, -3, 2, 0].map((deg) => ({ transform: `rotate(${deg}deg)` })), { duration: 700, easing: "ease-out" });
});

for (const prop of document.querySelectorAll(".prop")) prop.addEventListener("click", () => ring(prop.dataset.sound, { from: prop }));

hero.addEventListener("click", (event) => {
  if (!event.target.closest("a, button, h1, p")) ring("fireworks", { shells: 1, from: { x: event.clientX, y: event.clientY } });
});
hero.addEventListener("pointermove", (event) => {
  if (still.matches || event.pointerType === "touch") return;
  hero.style.setProperty("--lean", (event.clientX / innerWidth - 0.5).toFixed(3));
});

addEventListener("resize", resize);
resize();
requestAnimationFrame(frame);
setTimeout(fly, 1200);
