// Turns the drawn PNG files into small webp files, using Chrome. Run: node art/webp.mjs in.png out.webp [quality] ...
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const jobs = [];
for (let i = 2; i < process.argv.length; i += 3) jobs.push({ from: process.argv[i], to: process.argv[i + 1], quality: Number(process.argv[i + 2]) });

const page = `<script type="module">
for (const [i, quality] of ${JSON.stringify(jobs.map((job) => job.quality))}.entries()) {
  const image = new Image(); image.src = "/" + i; await image.decode();
  const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  canvas.getContext("2d").drawImage(image, 0, 0);
  await fetch("/" + i, { method: "POST", body: await new Promise((done) => canvas.toBlob(done, "image/webp", quality)) });
}
</script>`;

const profile = mkdtempSync(join(tmpdir(), "webp-"));
let chrome, left = jobs.length;
const server = createServer(async (req, res) => {
  const job = jobs[Number(req.url.slice(1))];
  if (req.url === "/") return res.setHeader("content-type", "text/html").end(page);
  if (!job || req.url === "/favicon.ico") return res.writeHead(404).end();
  if (req.method === "GET") return res.setHeader("content-type", "image/png").end(readFileSync(job.from));
  const parts = [];
  for await (const part of req) parts.push(part);
  const file = Buffer.concat(parts);
  writeFileSync(job.to, file);
  console.log(job.to, `${Math.round(file.length / 1024)} KB`);
  res.end();
  if (--left === 0) { chrome.kill(); server.close(); }
}).listen(0, "127.0.0.1", () => {
  chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`], { stdio: "ignore" });
  chrome.on("exit", () => { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); if (left) { console.error("Chrome stopped early"); process.exit(1); } });
});
