/**
 * Where wishes and play counts live.
 * With Redis settings present it uses Upstash Redis over HTTP; on your own computer it uses a JSON file.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const KEEP = 200; // wishes kept in storage

export class StoreUnavailable extends Error {}

/* ---------- Upstash Redis ---------- */

function redisSettings() {
  const { env } = process;
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

const redisStore = ({ url, token }) => {
  async function run(...commands) {
    const response = await fetch(`${url}/multi-exec`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(commands),
    });
    if (!response.ok) throw new Error(`Redis answered ${response.status}`);
    const replies = await response.json();
    const failed = replies.find((reply) => reply.error);
    if (failed) throw new Error(`Redis error: ${failed.error}`);
    return replies.map((reply) => reply.result);
  }

  return {
    async addWish(wish) {
      await run(["LPUSH", "wishes", JSON.stringify(wish)], ["LTRIM", "wishes", 0, KEEP - 1]);
    },
    async listWishes(limit) {
      const [rows] = await run(["LRANGE", "wishes", 0, limit - 1]);
      return rows.map((row) => JSON.parse(row));
    },
    async addPlays(counts) {
      await run(...Object.entries(counts).map(([id, n]) => ["HINCRBY", "plays", id, n]));
    },
    async readPlays() {
      const [flat] = await run(["HGETALL", "plays"]);
      const plays = {};
      for (let i = 0; i < flat.length; i += 2) plays[flat[i]] = Number(flat[i + 1]);
      return plays;
    },
    async hit(key, seconds) {
      const name = `hits:${key}`;
      const [, count] = await run(["SET", name, 0, "EX", seconds, "NX"], ["INCR", name]);
      return count;
    },
  };
};

/* ---------- Local JSON file ---------- */

const dbFile = () => resolve(process.env.WISH_DB_FILE || ".data/db.json");
let queue = Promise.resolve(); // one change at a time, so none is lost

async function load() {
  try {
    return JSON.parse(await readFile(dbFile(), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return { wishes: [], plays: {}, hits: {} };
    throw error;
  }
}

function change(edit) {
  const job = queue.then(async () => {
    const db = await load();
    const result = edit(db);
    const file = dbFile();
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(db, null, 2));
    await rename(`${file}.tmp`, file);
    return result;
  });
  queue = job.catch(() => {});
  return job;
}

const fileStore = {
  addWish: (wish) => change((db) => { db.wishes = [wish, ...db.wishes].slice(0, KEEP); }),
  listWishes: async (limit) => (await load()).wishes.slice(0, limit),
  addPlays: (counts) => change((db) => {
    for (const [id, n] of Object.entries(counts)) db.plays[id] = (db.plays[id] || 0) + n;
  }),
  readPlays: async () => (await load()).plays,
  hit: (key, seconds) => change((db) => {
    const now = Date.now();
    for (const [name, entry] of Object.entries(db.hits)) if (entry.until <= now) delete db.hits[name];
    const entry = (db.hits[key] ??= { count: 0, until: now + seconds * 1000 });
    return ++entry.count;
  }),
};

export function store() {
  const settings = redisSettings();
  if (settings) return redisStore(settings);
  // Vercel's disk is wiped between requests, so saving to a file there would lose wishes silently.
  if (process.env.VERCEL) throw new StoreUnavailable("No database is connected to this site yet.");
  return fileStore;
}
