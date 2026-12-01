import { neon } from "@neondatabase/serverless";
import { timingSafeEqual, createHash } from "node:crypto";

export const sql = neon(process.env.DATABASE_URL);

export function send(res, status, body) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.status(status).send(JSON.stringify(body));
}

// Postgres "raise exception" messages are written for guests; pass them through.
export function dbError(res, err, fallback = "Iets het verkeerd geloop. Probeer asseblief weer.") {
  console.error(err);
  const msg = err && err.code === "P0001" && err.message ? err.message : fallback;
  send(res, err && err.code === "P0001" ? 409 : 500, { error: msg });
}

const hash = s => createHash("sha256").update(String(s)).digest();

export function isAdmin(req) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const given = req.headers["x-admin-password"] || "";
  return timingSafeEqual(hash(given), hash(expected));
}

export const isHttps = u => typeof u === "string" && /^https:\/\//i.test(u.trim());
