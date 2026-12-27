import { randomUUID } from "node:crypto";
import { BadRequest, handle, json, limitRate, readJson } from "../lib/http.js";
import { SOUND_IDS } from "../lib/sounds.js";
import { store } from "../lib/store.js";

const MAX_NOTES = 60;
const MAX_TUNE_MS = 21_000;

function cleanText(value, label, max) {
  const text = typeof value === "string" ? value.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").trim() : "";
  if (!text) throw new BadRequest(`Please add ${label}.`);
  if ([...text].length > max) throw new BadRequest(`Please keep ${label} under ${max + 1} characters.`);
  return text;
}

/** A tune is a list of [sound id, milliseconds from the start]. */
function cleanTune(value) {
  if (value == null) return [];
  const valid = Array.isArray(value) && value.length <= MAX_NOTES && value.every((note) =>
    Array.isArray(note) && note.length === 2 && SOUND_IDS.includes(note[0]) &&
    Number.isFinite(note[1]) && note[1] >= 0 && note[1] <= MAX_TUNE_MS);
  if (!valid) throw new BadRequest("That tune can't be read. Please record it again.");
  return value.map(([id, ms]) => [id, Math.round(ms)]);
}

export const GET = handle(async () => json({ wishes: await store().listWishes(60) }));

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const wish = {
    id: randomUUID(),
    name: cleanText(body.name, "your name", 24),
    text: cleanText(body.text, "your wish", 140),
    tune: cleanTune(body.tune),
    at: new Date().toISOString(),
  };
  await limitRate(request, "wish", 5, 600, "You've hung five wishes already. Please wait ten minutes.");
  await store().addWish(wish);
  return json({ wish }, 201);
});
