import { randomUUID } from "node:crypto";
import { BadRequest, handle, json, limitRate, readJson } from "../lib/http.js";
import { mailReady, sendWish } from "../lib/mail.js";
import { SOUND_IDS } from "../lib/sounds.js";
import { store } from "../lib/store.js";

const MAX_NOTES = 60;
const MAX_TUNE_MS = 21_000;
const MAX_BODY = 2_000_000;
const MAX_SOUND = 1_300_000; // bytes, about 29 seconds
const EMAILS_PER_DAY = 200; // for the whole site, to protect its mailbox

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

function cleanEmail(value, label) {
  const email = typeof value === "string" ? value.trim() : "";
  if (email.length > 254 || !/^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]{2,}$/.test(email))
    throw new BadRequest(`Please check ${label}.`);
  return email;
}

/** Returns what the email needs, or null when the wish is only being hung. */
function cleanMail({ from, to, sound }, text) {
  if (!from && !to) return null;
  // The site emails people who never asked for it, so it must not carry links for strangers.
  if (/https?:|www\./i.test(text)) throw new BadRequest("Wishes sent by email can't include links.");
  const mail = { from: cleanEmail(from, "your email address"), to: cleanEmail(to, "the email address you're sending to") };
  const bytes = Buffer.from(typeof sound === "string" ? sound : "", "base64");
  const isWav = bytes.length <= MAX_SOUND && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WAVE";
  if (!isWav) throw new BadRequest("The sound file couldn't be read. Please try again.");
  return { ...mail, sound: bytes };
}

export const GET = handle(async () => json({ wishes: await store().listWishes(60), email: mailReady() }));

export const POST = handle(async (request) => {
  const body = await readJson(request, MAX_BODY);
  const wish = {
    id: randomUUID(),
    name: cleanText(body.name, "your name", 24),
    text: cleanText(body.text, "your wish", 140),
    tune: cleanTune(body.tune),
    at: new Date().toISOString(),
  };
  const mail = cleanMail(body, wish.text);
  await limitRate(request, "wish", 5, 600, "You've hung five wishes already. Please wait ten minutes.");
  if (mail) {
    if (mailReady() && (await store().hit("mail:all", 86_400)) > EMAILS_PER_DAY)
      throw new BadRequest("This site has sent all its emails for today. Please try again tomorrow.", 429);
    await sendWish({ ...mail, name: wish.name, text: wish.text });
  }
  await store().addWish(wish); // email addresses are never saved
  return json({ wish, sent: Boolean(mail) }, 201);
});
