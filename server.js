/** Local server: serves public/ and runs the same api/ functions that Vercel runs. */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as plays from "./api/plays.js";
import * as wishes from "./api/wishes.js";

const PUBLIC = fileURLToPath(new URL("./public", import.meta.url));
const API = { "/api/plays": plays, "/api/wishes": wishes };
const MAX_BODY = 2_500_000; // room for a wish with its sound file
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

const reply = (res, status, text) => res.writeHead(status, { "Content-Type": "text/plain" }).end(text);

async function runApi(req, res, url) {
  const work = API[url.pathname]?.[req.method];
  if (!work) return reply(res, API[url.pathname] ? 405 : 404, "Not found");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return reply(res, 413, "Too large");
    chunks.push(chunk);
  }
  const response = await work(new Request(url, {
    method: req.method,
    headers: { "content-type": req.headers["content-type"] || "", "x-forwarded-for": req.socket.remoteAddress },
    body: req.method === "GET" ? undefined : Buffer.concat(chunks),
  }));
  res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
}

async function serveFile(res, url) {
  let path;
  try {
    path = join(PUBLIC, decodeURIComponent(url.pathname));
  } catch {
    return reply(res, 400, "Bad address");
  }
  if (path !== PUBLIC + sep && !path.startsWith(PUBLIC + sep)) return reply(res, 404, "Not found");
  if (path.endsWith(sep)) path = join(path, "index.html");
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) return reply(res, 404, "Not found");
  res.writeHead(200, { "Content-Type": TYPES[extname(path)] || "application/octet-stream", "Cache-Control": "no-cache" });
  createReadStream(path).pipe(res);
}

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    await (url.pathname.startsWith("/api/") ? runApi(req, res, url) : serveFile(res, url));
  } catch (error) {
    console.error(error);
    if (!res.headersSent) reply(res, 500, "Server error");
  }
});

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    process.loadEnvFile(); // email settings, if there is a .env file
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const port = Number(process.env.PORT) || 5500;
  server.listen(port, "127.0.0.1", () => console.log(`Christmas Land is open at http://localhost:${port}`));
}
