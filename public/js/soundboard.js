/** The sixteen windows: tapping, keyboard keys, recording a tune and the play counts. */
import { setVolume, silence } from "./audio.js";
import { onRing, PADS, playTune, ring } from "./sounds.js";

const $ = (selector) => document.querySelector(selector);
const MAX_SECONDS = 20;
const MAX_NOTES = 60;

/* ---------- Windows ---------- */

$("#windows").innerHTML = PADS.map(({ id, label, key }) => `
  <button class="window" data-sound="${id}" aria-keyshortcuts="${key}">
    <span class="pane"><svg viewBox="0 0 100 100" aria-hidden="true"><use href="#art-${id}"/></svg><kbd aria-hidden="true">${key.toUpperCase()}</kbd></span>
    ${label}
  </button>`).join("");
const windows = Object.fromEntries([...document.querySelectorAll(".window")].map((el) => [el.dataset.sound, el]));

for (const [id, el] of Object.entries(windows)) el.addEventListener("click", () => ring(id, { from: el }));

onRing((id, seconds) => {
  const el = windows[id];
  el.classList.add("lit");
  clearTimeout(el.timer);
  el.timer = setTimeout(() => el.classList.remove("lit"), seconds * 1000);
});

addEventListener("keydown", (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.closest("input, textarea")) return;
  const pad = PADS.find(({ key }) => key === event.key.toLowerCase());
  if (pad) ring(pad.id, { from: windows[pad.id] });
});

$("#ring-all").addEventListener("click", () => PADS.forEach(({ id }, i) => ring(id, { delay: i * 0.4, from: windows[id] })));
$("#stop-all").addEventListener("click", () => {
  silence("fx");
  for (const el of Object.values(windows)) el.classList.remove("lit");
});
$("#fx-volume").addEventListener("input", (event) => setVolume("fx", Number(event.target.value)));

/* ---------- Recording ---------- */

let tune = [];
let startedAt = 0; // 0 when not recording
let clock;

const seconds = (n) => `${n} ${n === 1 ? "second" : "seconds"}`;
export const describe = (notes) => `${notes.length} ${notes.length === 1 ? "sound" : "sounds"}, ${seconds(Math.max(1, Math.round(notes.at(-1)[1] / 1000)))}`;

function showTune(message) {
  $("#record").textContent = startedAt ? "Stop recording" : tune.length ? "Record again" : "Record a tune";
  $("#record").classList.toggle("recording", Boolean(startedAt));
  $("#tune-actions").hidden = Boolean(startedAt) || !tune.length;
  $("#tune-status").textContent = message;
  document.dispatchEvent(new CustomEvent("tune", { detail: startedAt ? [] : tune }));
}

function stopRecording() {
  startedAt = 0;
  clearInterval(clock);
  showTune(tune.length ? `Your tune: ${describe(tune)}.` : "Nothing recorded. Start again and tap a few windows.");
}

$("#record").addEventListener("click", () => {
  if (startedAt) return stopRecording();
  tune = [];
  startedAt = performance.now();
  showTune("Recording. Tap the windows.");
  clock = setInterval(() => {
    const left = Math.ceil(MAX_SECONDS - (performance.now() - startedAt) / 1000);
    if (left <= 0) stopRecording();
    else $("#tune-status").textContent = `Recording. ${seconds(left)} left.`;
  }, 250);
});
$("#replay").addEventListener("click", () => playTune(tune));

onRing((id, _, { replay }) => {
  if (!startedAt || replay) return;
  const first = tune.length === 0;
  if (first) startedAt = performance.now(); // the tune begins with its first sound
  tune.push([id, Math.round(performance.now() - startedAt)]);
  if (tune.length === MAX_NOTES) stopRecording();
});

/* ---------- Play counts, shared by every visitor ---------- */

let total = {};
let unsent = {};

function showFavourite() {
  const [top] = PADS.map(({ id, label }) => ({ label, n: (total[id] || 0) + (unsent[id] || 0) })).sort((a, b) => b.n - a.n);
  $("#favourite").textContent = top.n ? `Most played by visitors: ${top.label}, ${top.n.toLocaleString("en")} ${top.n === 1 ? "time" : "times"}.` : "";
}

function sendPlays() {
  if (!Object.keys(unsent).length) return;
  const counts = unsent;
  unsent = {};
  for (const [id, n] of Object.entries(counts)) total[id] = (total[id] || 0) + n;
  fetch("/api/plays", { method: "POST", body: JSON.stringify({ counts }), keepalive: true }).catch(() => {}); // a missed count is harmless
}

onRing((id, _, { replay }) => {
  if (replay) return;
  unsent[id] = (unsent[id] || 0) + 1;
  showFavourite();
});
setInterval(sendPlays, 4000);
document.addEventListener("visibilitychange", () => document.hidden && sendPlays());

fetch("/api/plays").then((response) => (response.ok ? response.json() : { plays: {} })).then(({ plays }) => {
  total = plays;
  showFavourite();
}).catch(() => {});
