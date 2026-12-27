import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { closeStore, store } from "../lib/store.js";
import { server } from "../server.js";

let base, folder;
const listen = (s) => new Promise((done) => s.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${s.address().port}`)));
const post = (path, body) => fetch(base + path, { method: "POST", body: JSON.stringify(body) });
const wish = (extra) => ({ name: "Mina", text: "Snow for everyone", ...extra });

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "christmas-land-db-"));
  base = await listen(server);
});
after(async () => { server.close(); await rm(folder, { recursive: true }); });

const hasMongo = spawnSync("mongod", ["--version"]).status === 0;

test("wishes, play counts and limits work in a real MongoDB", { skip: !hasMongo && "mongod is not installed here" }, async () => {
  const dbpath = join(folder, "mongo");
  await mkdir(dbpath);
  const probe = createServer();
  const port = new URL(await listen(probe)).port;
  await new Promise((done) => probe.close(done));
  const mongod = spawn("mongod", ["--dbpath", dbpath, "--port", port, "--bind_ip", "127.0.0.1"], { stdio: "ignore" });
  process.env.MONGODB_URI = `mongodb://127.0.0.1:${port}`;
  try {
    for (let i = 0; (await fetch(`${base}/api/wishes`)).status !== 200; i++) assert.ok(i < 5, "MongoDB did not start");
    assert.equal((await post("/api/wishes", wish({ tune: [["church", 0]] }))).status, 201);
    assert.equal((await post("/api/wishes", wish({ name: "Omar" }))).status, 201);
    const { wishes } = await (await fetch(`${base}/api/wishes`)).json();
    assert.deepEqual(wishes.map((w) => w.name), ["Omar", "Mina"]);
    assert.deepEqual(Object.keys(wishes[1]).sort(), ["at", "id", "name", "text", "tune"]);
    assert.deepEqual(wishes[1].tune, [["church", 0]]);

    await Promise.all(Array.from({ length: 6 }, () => post("/api/plays", { counts: { drum: 3, tree: 1 } })));
    assert.deepEqual((await (await fetch(`${base}/api/plays`)).json()).plays, { drum: 18, tree: 6 });

    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await post("/api/wishes", wish())).status);
    assert.deepEqual(statuses, [201, 201, 201, 429]);
    assert.equal(await store().hit("short", 0), 1);
    assert.equal(await store().hit("short", 60), 1, "a finished window starts again");
    assert.equal(await store().hit("short", 60), 2);
  } finally {
    delete process.env.MONGODB_URI;
    await closeStore();
    mongod.kill();
    await once(mongod, "exit");
  }
});

test("a database that can't be reached gives a clear answer", async () => {
  for (const uri of ["mongodb://127.0.0.1:1", "not a database address"]) {
    process.env.MONGODB_URI = uri;
    const response = await fetch(`${base}/api/wishes`);
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /can't be reached/);
  }
  delete process.env.MONGODB_URI;
  await closeStore();
});
