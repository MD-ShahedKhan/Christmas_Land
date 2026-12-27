/**
 * Where wishes and play counts live.
 * With MONGODB_URI set it uses MongoDB. Without it, on your own computer, it uses a JSON file.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { MongoClient, MongoError } from "mongodb";

const KEEP = 200; // wishes kept in the JSON file

export class StoreUnavailable extends Error {}

/* ---------- MongoDB ---------- */

let connection; // kept between requests, so each one doesn't have to connect again

function connect(uri) {
  if (connection?.uri === uri) return connection.db;
  const client = new MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 6000 });
  const db = client.connect().then(async () => {
    const found = client.db("christmas_land");
    await found.collection("wishes").createIndex({ at: -1 });
    await found.collection("hits").createIndex({ until: 1 }, { expireAfterSeconds: 0 });
    return found;
  });
  connection = { uri, client, db };
  db.catch(closeStore); // the next request tries again from the start
  return db;
}

export async function closeStore() {
  const old = connection;
  connection = undefined;
  await old?.client.close();
}

function mongoStore(uri) {
  /** Runs work(db). Problems are logged for the site's owner and reported to visitors in plain words. */
  const run = async (work) => {
    let db;
    try {
      db = await connect(uri);
      return await work(db);
    } catch (error) {
      if (db && !(error instanceof MongoError)) throw error;
      console.error("MongoDB:", error.name, error.code ?? "", error.message);
      throw new StoreUnavailable("The database can't be reached right now. Please try again in a minute.");
    }
  };

  return {
    addWish: (wish) => run((db) => db.collection("wishes").insertOne({ _id: wish.id, ...wish })),
    listWishes: (limit) => run((db) =>
      db.collection("wishes").find({}, { projection: { _id: 0 } }).sort({ at: -1 }).limit(limit).toArray()),
    addPlays: (counts) => run((db) => db.collection("plays").bulkWrite(Object.entries(counts).map(([id, n]) =>
      ({ updateOne: { filter: { _id: id }, update: { $inc: { n } }, upsert: true } })))),
    readPlays: () => run(async (db) =>
      Object.fromEntries((await db.collection("plays").find().toArray()).map(({ _id, n }) => [_id, n]))),
    hit: (key, seconds) => run(async (db) => {
      const now = new Date();
      const open = { $gt: ["$until", now] }; // still inside the time window
      const entry = await db.collection("hits").findOneAndUpdate({ _id: key }, [{ $set: {
        count: { $cond: [open, { $add: ["$count", 1] }, 1] },
        until: { $cond: [open, "$until", new Date(now.getTime() + seconds * 1000)] },
      } }], { upsert: true, returnDocument: "after" });
      return entry.count;
    }),
  };
}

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
  const uri = process.env.MONGODB_URI?.trim();
  if (uri) return mongoStore(uri);
  // Vercel's disk is wiped between requests, so saving to a file there would lose wishes silently.
  if (process.env.VERCEL) throw new StoreUnavailable("No database is connected to this site yet.");
  return fileStore;
}
