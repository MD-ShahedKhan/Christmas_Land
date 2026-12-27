import { BadRequest, handle, json, limitRate, readJson } from "../lib/http.js";
import { SOUND_IDS } from "../lib/sounds.js";
import { store } from "../lib/store.js";

export const GET = handle(async () => json({ plays: await store().readPlays() }));

export const POST = handle(async (request) => {
  const { counts } = await readJson(request);
  const entries = Object.entries(counts ?? {});
  const valid = entries.length > 0 && entries.every(([id, n]) =>
    SOUND_IDS.includes(id) && Number.isInteger(n) && n > 0 && n <= 200);
  if (!valid) throw new BadRequest("Those play counts can't be read.");
  await limitRate(request, "plays", 40, 60, "Too many updates. Please slow down.");
  await store().addPlays(Object.fromEntries(entries));
  return json({ ok: true });
});
