// Stateless signed-cookie sessions + constant-time compare.
// No password hashing on purpose: the password lives in a Worker secret (never in
// the database), and the free plan only allows 10 ms of CPU per request.

const enc = new TextEncoder();
const dec = new TextDecoder();

export const SESSION_SECONDS = 24 * 60 * 60;

function b64uEncode(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64uDecode(str) {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function randomHex(bytes = 16) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(str) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(str)));
}

/** Constant-time string comparison (compares fixed-length digests). */
export async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([sha256(String(a)), sha256(String(b))]);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return b64uEncode(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data))));
}

export function newSession(admin = false) {
  return { c: randomHex(16), a: admin ? 1 : 0, e: Math.floor(Date.now() / 1000) + SESSION_SECONDS };
}

export async function signSession(obj, secret) {
  const body = b64uEncode(enc.encode(JSON.stringify(obj)));
  return `${body}.${await hmac(secret, body)}`;
}

/** Returns the session object, or null if missing, forged or expired. */
export async function readSession(request, secret) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)session=([^;]+)/);
  if (!m) return null;
  const [body, sig] = m[1].split(".");
  if (!body || !sig) return null;
  if (!(await safeEqual(sig, await hmac(secret, body)))) return null;
  let obj;
  try {
    obj = JSON.parse(dec.decode(b64uDecode(body)));
  } catch {
    return null;
  }
  if (!obj || typeof obj.e !== "number" || obj.e < Date.now() / 1000 || typeof obj.c !== "string") {
    return null;
  }
  return obj;
}

export function cookieHeader(value, path, secure) {
  return `session=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secure ? "; Secure" : ""}`;
}
