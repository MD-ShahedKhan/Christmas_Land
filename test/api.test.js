import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { SOUND_IDS } from "../lib/sounds.js";
import { PADS, SOUNDS } from "../public/js/sounds.js";
import { SONGS, score } from "../public/js/music.js";
import { server } from "../server.js";

let base, folder, run = 0;
const listen = (s) => new Promise((done) => s.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${s.address().port}`)));
const post = (path, body) => fetch(base + path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const wish = (extra) => ({ name: "Mina", text: "Snow for everyone", ...extra });

before(async () => {
  for (const key of ["VERCEL", "KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) delete process.env[key];
  folder = await mkdtemp(join(tmpdir(), "christmas-land-"));
  base = await listen(server);
});
beforeEach(() => { process.env.WISH_DB_FILE = join(folder, `${run++}.json`); });
after(async () => { server.close(); await rm(folder, { recursive: true }); });

test("a wish is saved, cleaned and listed newest first", async () => {
  assert.deepEqual(await (await fetch(`${base}/api/wishes`)).json(), { wishes: [] });
  assert.equal((await post("/api/wishes", wish())).status, 201);
  const second = await post("/api/wishes", wish({ name: "  Omar\n ", text: "<b>Peace</b>", tune: [["church", 0], ["tree", 420.6]] }));
  assert.equal(second.status, 201);
  const { wishes } = await (await fetch(`${base}/api/wishes`)).json();
  assert.deepEqual(wishes.map((w) => w.name), ["Omar", "Mina"]);
  assert.equal(wishes[0].text, "<b>Peace</b>"); // stored as typed; the page shows it as plain text
  assert.deepEqual(wishes[0].tune, [["church", 0], ["tree", 421]]);
});

test("bad wishes are refused", async () => {
  const bad = ["not json", "[]", wish({ name: " " }), wish({ text: "" }), wish({ text: "x".repeat(141) }), wish({ name: 5 }),
    wish({ tune: [["trumpet", 0]] }), wish({ tune: [["church", -1]] }), wish({ tune: "church" }), wish({ tune: Array(61).fill(["church", 0]) })];
  for (const body of bad) assert.equal((await post("/api/wishes", body)).status, 400, JSON.stringify(body).slice(0, 60));
  assert.equal((await post("/api/wishes", wish({ text: "x".repeat(20_000) }))).status, 413);
});

test("a visitor can hang five wishes, then has to wait", async () => {
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await post("/api/wishes", wish())).status);
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
});

test("play counts add up, even when they arrive together", async () => {
  await Promise.all(Array.from({ length: 10 }, () => post("/api/plays", { counts: { church: 2, tree: 1 } })));
  assert.deepEqual((await (await fetch(`${base}/api/plays`)).json()).plays, { church: 20, tree: 10 });
  for (const counts of [{}, { trumpet: 1 }, { church: 0 }, { church: 1.5 }, { __proto__x: 1 }, null])
    assert.equal((await post("/api/plays", { counts })).status, 400);
});

test("only the public folder is served", async () => {
  assert.equal((await fetch(`${base}/`)).status, 200);
  for (const path of ["/%2e%2e/package.json", "/..%2fpackage.json", "/%2e%2e%2fserver.js", "/nope", "/api/nope"])
    assert.equal((await fetch(base + path)).status, 404, path);
  assert.equal((await fetch(`${base}/api/wishes`, { method: "DELETE" })).status, 405);
});

test("on Vercel without a database the API says so instead of losing wishes", async () => {
  process.env.VERCEL = "1";
  try {
    assert.equal((await fetch(`${base}/api/wishes`)).status, 503);
    assert.equal((await post("/api/wishes", wish())).status, 503);
  } finally {
    delete process.env.VERCEL;
  }
});

test("the Redis store works against a stand-in for Upstash", async () => {
  const lists = {}, hashes = {}, keys = {};
  const commands = {
    LPUSH: (k, v) => (lists[k] ??= []).unshift(v),
    LTRIM: (k, a, b) => { lists[k] = lists[k].slice(a, b + 1); return "OK"; },
    LRANGE: (k, a, b) => (lists[k] ?? []).slice(a, b + 1),
    HINCRBY: (k, f, n) => ((hashes[k] ??= {})[f] = (hashes[k][f] || 0) + n),
    HGETALL: (k) => Object.entries(hashes[k] ?? {}).flat().map(String),
    SET: (k, v) => (k in keys ? null : ((keys[k] = v), "OK")),
    INCR: (k) => ++keys[k],
  };
  const fake = createServer(async (req, res) => {
    assert.equal(req.url, "/multi-exec");
    assert.equal(req.headers.authorization, "Bearer test-token");
    let body = "";
    for await (const chunk of req) body += chunk;
    res.end(JSON.stringify(JSON.parse(body).map(([name, ...args]) => ({ result: commands[name](...args) }))));
  });
  process.env.KV_REST_API_URL = await listen(fake);
  process.env.KV_REST_API_TOKEN = "test-token";
  try {
    assert.equal((await post("/api/wishes", wish())).status, 201);
    assert.equal((await (await fetch(`${base}/api/wishes`)).json()).wishes[0].name, "Mina");
    await post("/api/plays", { counts: { drum: 3 } });
    assert.deepEqual((await (await fetch(`${base}/api/plays`)).json()).plays, { drum: 3 });
  } finally {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    fake.close();
  }
});

test("the page and the API agree on the sounds", () => {
  assert.deepEqual(PADS.map((pad) => pad.id), SOUND_IDS);
  assert.deepEqual(Object.keys(SOUNDS).sort(), [...SOUND_IDS].sort());
  assert.equal(new Set(PADS.map((pad) => pad.key)).size, PADS.length);
});

test("every carol's melody fills its bars exactly", () => {
  for (const [id, song] of Object.entries(SONGS)) {
    const beats = song.tune.trim().split(/\s+/).filter((_, i) => i % 2).reduce((sum, n) => sum + Number(n), 0);
    assert.equal(beats, song.lead + song.chords.split(" ").length * song.bar, id);
    assert.ok(score(song).events.every((event) => Number.isFinite(event.at)), id);
  }
});
