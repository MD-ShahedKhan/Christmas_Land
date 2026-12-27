import { createHash } from "node:crypto";
import { StoreUnavailable, store } from "./store.js";

const MAX_BODY = 16_000;

export class BadRequest extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** Turns thrown errors into JSON answers, without leaking details of unexpected ones. */
export const handle = (work) => async (request) => {
  try {
    return await work(request);
  } catch (error) {
    if (error instanceof BadRequest) return json({ error: error.message }, error.status);
    if (error instanceof StoreUnavailable) return json({ error: error.message }, 503);
    console.error(error);
    return json({ error: "Something went wrong on the server. Please try again." }, 500);
  }
};

export async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new BadRequest("That is too much data.", 413);
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {}
  throw new BadRequest("The request must be a JSON object.");
}

/** Allows `limit` requests per visitor in each window. Addresses are hashed, never stored as they are. */
export async function limitRate(request, name, limit, seconds, message) {
  const address = (request.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  const visitor = createHash("sha256").update(address).digest("hex").slice(0, 16);
  if ((await store().hit(`${name}:${visitor}`, seconds)) > limit) throw new BadRequest(message, 429);
}
