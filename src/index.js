/* Imam Kits & Kicks on Cloudflare: Worker + D1 (database) + R2 (photos).
 * No npm dependencies. Settings are in wrangler.toml and Worker secrets (see README.md).
 */
import {
  cookieHeader, newSession, randomHex, readSession, safeEqual, signSession,
} from "./auth.js";
import {
  cartPage, dashboardPage, errorPage, formPage, imageKeys, indexPage, loginPage, productPage,
} from "./views.js";

const CATEGORIES = ["Jerseys", "Sneakers", "Slides", "Pams", "Sandals", "Other"];
const PER_PAGE = 24;
const NEW_FOR_DAYS = 7;
const LOGIN_MAX_FAILURES = 5;
const LOGIN_WINDOW_SECONDS = 600;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_BODY_BYTES = 30 * 1024 * 1024;
const MAX_IMAGES = 8;
const WEAK_PASSWORDS = new Set(["admin123", "change-this-password", "password", "12345678"]);
const RESERVED_PATHS = new Set(["static", "product", "admin", "img", "css", "js", "api", "cart", "assets"]);
const IMAGE_KEY = /^[a-f0-9]{32}\.(webp|jpg|png|gif)$/;

// -------------------------------------------------------------------- helpers
function settings(env, url) {
  const adminPath = String(env.ADMIN_PATH || "").trim().replace(/^\/+|\/+$/g, "");
  const validPath = /^[A-Za-z0-9_-]{1,40}$/.test(adminPath) && !RESERVED_PATHS.has(adminPath.toLowerCase());
  const store = env.STORE_NAME || "Our Store";
  const host = url.hostname;
  const local = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  const password = String(env.ADMIN_PASSWORD || "");
  return {
    store,
    initial: (store.slice(0, 1) || "S").toUpperCase(),
    whatsapp: String(env.WHATSAPP_NUMBER || "").replace(/\D/g, ""),
    currency: env.CURRENCY_SYMBOL || "₦",
    imageBase: String(env.IMAGE_BASE_URL || "").trim().replace(/\/+$/, ""),
    year: new Date().getFullYear(),
    prefix: validPath ? `/${adminPath}/admin` : null,
    adminUser: String(env.ADMIN_USERNAME || ""),
    password,
    weakPassword: WEAK_PASSWORDS.has(password) || password.length < 10,
    secret: String(env.SECRET_KEY || ""),
    secretOk: String(env.SECRET_KEY || "").length >= 32,
    local,
    secure: url.protocol === "https:",
  };
}

const nowIso = () => new Date().toISOString();
const cutoffIso = () => new Date(Date.now() - NEW_FOR_DAYS * 86400 * 1000).toISOString();

function respond(body, status = 200, headers = {}) {
  return new Response(body === null ? null : String(body), {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", ...headers },
  });
}

function redirect(location, headers = {}) {
  return new Response(null, { status: 303, headers: { Location: location, ...headers } });
}

function withSecurity(resp, isAdmin) {
  const r = new Response(resp.body, resp);
  r.headers.set("X-Content-Type-Options", "nosniff");
  r.headers.set("X-Frame-Options", "DENY");
  r.headers.set("Referrer-Policy", "same-origin");
  if (isAdmin) {
    r.headers.set("X-Robots-Tag", "noindex, nofollow");
    r.headers.set("Cache-Control", "no-store");
  }
  return r;
}

function sniffImage(bytes) {
  const b = bytes;
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: "image/png", ext: "png" };
  if (b.length > 12 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return { type: "image/gif", ext: "gif" };
  if (
    b.length > 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) return { type: "image/webp", ext: "webp" };
  return null;
}

async function prepareImage(file) {
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("A picture is too big after shrinking. Use smaller photos (under 8 MB each).");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) throw new Error("One of the files is not a readable image. Upload JPG, PNG, WEBP or GIF.");
  return { bytes, kind };
}

/** Uploads prepared images to R2 and returns their keys. Cleans up if one fails. */
async function putPrepared(env, list) {
  const keys = [];
  try {
    for (const { bytes, kind } of list) {
      const key = `${randomHex(16)}.${kind.ext}`;
      await env.IMAGES.put(key, bytes, { httpMetadata: { contentType: kind.type } });
      keys.push(key);
    }
  } catch (e) {
    await Promise.all(keys.map((k) => removeImage(env, k)));
    throw e;
  }
  return keys;
}

async function removeImage(env, key) {
  if (key && IMAGE_KEY.test(key)) {
    try {
      await env.IMAGES.delete(key);
    } catch (e) {
      console.error("image delete failed", key, e);
    }
  }
}

// --------------------------------------------------------------- public pages
async function pageIndex(request, env, url, S) {
  const db = env.DB;
  const p = url.searchParams;
  let active = p.get("category") || "";
  if (!CATEGORIES.includes(active)) active = "";
  const q = (p.get("q") || "").trim().slice(0, 80);
  let page = Math.max(parseInt(p.get("page") || "1", 10) || 1, 1);

  const where = ["available = 1"];
  const params = [];
  if (active) {
    where.push("category = ?");
    params.push(active);
  }
  if (q) {
    where.push("(name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')");
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    params.push(like, like);
  }
  const clause = where.join(" AND "); // built only from constants above

  const [counts, covers, totalRow] = await db.batch([
    db.prepare("SELECT category, COUNT(*) AS n FROM products WHERE available = 1 GROUP BY category"),
    db.prepare(
      "SELECT category, image FROM products WHERE available = 1 " +
        "AND id IN (SELECT MAX(id) FROM products WHERE available = 1 GROUP BY category)"
    ),
    db.prepare(`SELECT COUNT(*) AS n FROM products WHERE ${clause}`).bind(...params),
  ]);
  const countMap = Object.fromEntries(counts.results.map((r) => [r.category, r.n]));
  const coverMap = Object.fromEntries(covers.results.map((r) => [r.category, r.image]));
  const catRows = CATEGORIES.filter((c) => countMap[c]).map((c) => ({
    name: c, count: countMap[c], image: coverMap[c] || null,
  }));

  const total = totalRow.results[0].n;
  const pages = Math.max(Math.ceil(total / PER_PAGE), 1);
  page = Math.min(page, pages);
  const { results: products } = await db
    .prepare(`SELECT * FROM products WHERE ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .bind(...params, PER_PAGE, (page - 1) * PER_PAGE)
    .all();

  const home = !(active || q) && page === 1;
  return respond(
    indexPage({ ...S, q }, { products, total, page, pages, active, q, catRows, cutoff: cutoffIso(), home }),
    200,
    { "Cache-Control": "public, max-age=60" }
  );
}

async function pageProduct(request, env, url, S, id) {
  const db = env.DB;
  const item = await db.prepare("SELECT * FROM products WHERE id = ? AND available = 1").bind(id).first();
  if (!item) return notFound(S);
  const { results: related } = await db
    .prepare("SELECT * FROM products WHERE available = 1 AND category = ? AND id != ? ORDER BY id DESC LIMIT 4")
    .bind(item.category, id)
    .all();
  return respond(productPage(S, item, related, cutoffIso(), url.origin), 200, {
    "Cache-Control": "public, max-age=60",
  });
}

// Lets the cart page refresh names, prices, sizes and availability from the live catalogue.
async function apiProducts(env, url) {
  const ids = [...new Set((url.searchParams.get("ids") || "").split(",").map((x) => parseInt(x, 10)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 30);
  let products = [];
  if (ids.length) {
    const marks = ids.map(() => "?").join(",");
    const { results } = await env.DB.prepare(
      `SELECT id, name, price, image, sizes, colours, available FROM products WHERE id IN (${marks})`
    ).bind(...ids).all();
    products = results.map((r) => ({
      id: r.id, name: r.name, price: r.price, image: r.image,
      sizes: r.sizes ? String(r.sizes).split(",") : [],
      colours: r.colours ? String(r.colours).split(",") : [],
      available: !!r.available,
    }));
  }
  return new Response(JSON.stringify({ products }), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

async function serveImage(request, env, key) {
  if (!IMAGE_KEY.test(key)) return new Response("Not found", { status: 404 });
  const obj = await env.IMAGES.get(key);
  if (!obj) return new Response("Not found", { status: 404 });
  const etag = obj.httpEtag;
  const headers = {
    "Content-Type": (obj.httpMetadata && obj.httpMetadata.contentType) || "application/octet-stream",
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  if (etag) headers.ETag = etag;
  if (etag && request.headers.get("If-None-Match") === etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(request.method === "HEAD" ? null : obj.body, { headers });
}

const notFound = (S) => respond(errorPage(S, 404, "We couldn't find that page."), 404);

// ----------------------------------------------------------------- admin area
function consumeFlashes(A) {
  const stored = Array.isArray(A.sess.f) ? A.sess.f : [];
  if (stored.length) {
    delete A.sess.f;
    A.dirty = true;
  }
  return [...stored, ...A.flashes];
}

function flashNext(A, cat, msg) {
  A.sess.f = [...(Array.isArray(A.sess.f) ? A.sess.f : []), [cat, msg]];
  A.dirty = true;
}

function adminView(S, A) {
  return { ...S, csrf: A.sess.c, flashes: consumeFlashes(A) };
}

/** "S, M, L" -> "S,M,L" (deduped, validated). Returns { value } or { error }. */
function parseList(raw, { max, maxLen, pattern, label, fix }) {
  const parts = String(raw || "").split(/[,\n;]+/).map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (let part of parts) {
    part = fix(part);
    const k = part.toUpperCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(part);
    }
  }
  if (out.length > max) return { error: `Use at most ${max} ${label}s.` };
  for (const part of out) {
    if (part.length > maxLen || !pattern.test(part)) {
      return { error: `"${part}" is not a valid ${label}. Use letters and numbers, up to ${maxLen} characters.` };
    }
  }
  return { value: out.join(",") };
}

const parseSizes = (raw) => parseList(raw, {
  max: 20, maxLen: 12, pattern: /^[A-Za-z0-9 ./+-]+$/, label: "size",
  fix: (p) => (/^[A-Za-z]{1,4}$/.test(p) ? p.toUpperCase() : p), // s -> S, xl -> XL
});
const parseColours = (raw) => parseList(raw, {
  max: 12, maxLen: 20, pattern: /^[A-Za-z0-9 &/.-]+$/, label: "colour",
  fix: (p) => p.replace(/\b[a-z]/g, (c) => c.toUpperCase()), // navy blue -> Navy Blue
});

function readProductForm(form) {
  const name = String(form.get("name") || "").trim();
  const description = String(form.get("description") || "").trim();
  let category = String(form.get("category") || "Other");
  const rawPrice = String(form.get("price") || "").trim().replace(/,/g, "");
  const available = form.get("available") ? 1 : 0;
  const errors = [];
  if (!name) errors.push("Enter a product name.");
  if (name.length > 120) errors.push("Keep the name under 120 characters.");
  if (!CATEGORIES.includes(category)) category = "Other";
  let price = null;
  if (rawPrice) {
    if (/^\d{1,12}$/.test(rawPrice)) price = parseInt(rawPrice, 10);
    else errors.push("Enter the price as a whole number, like 25000.");
  }
  const sz = parseSizes(form.get("sizes"));
  if (sz.error) errors.push(sz.error);
  const sizes = sz.error ? String(form.get("sizes") || "") : sz.value;
  const co = parseColours(form.get("colours"));
  if (co.error) errors.push(co.error);
  const colours = co.error ? String(form.get("colours") || "") : co.value;
  return { form: { name, description, category, price, available, sizes, colours }, errors };
}

async function loginRoute(request, env, S, A, form) {
  const loginHeaders = {};
  const view = () => respond(loginPage(adminView(S, A)), 200, loginHeaders);

  if (request.method !== "POST") return view();

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const db = env.DB;
  const nowSec = Math.floor(Date.now() / 1000);
  await db.prepare("DELETE FROM login_failures WHERE ts < ?").bind(nowSec - LOGIN_WINDOW_SECONDS).run();
  const { n } = await db.prepare("SELECT COUNT(*) AS n FROM login_failures WHERE ip = ?").bind(ip).first();
  if (n >= LOGIN_MAX_FAILURES) {
    A.flashes.push(["error", "Too many failed attempts. Wait 10 minutes and try again."]);
    return respond(loginPage(adminView(S, A)), 429);
  }
  if (S.weakPassword && !S.local) {
    A.flashes.push(["error", "Login is disabled: the ADMIN_PASSWORD secret is too weak (use 10+ characters, not a common password). Set a strong one and redeploy."]);
    return respond(loginPage(adminView(S, A)), 403);
  }

  const user = String(form.get("username") || "");
  const pw = String(form.get("password") || "");
  // Evaluate both so timing does not reveal which one was wrong.
  const [userOk, pwOk] = await Promise.all([safeEqual(user, S.adminUser), safeEqual(pw, S.password)]);
  if (userOk && pwOk) {
    await db.prepare("DELETE FROM login_failures WHERE ip = ?").bind(ip).run();
    A.sess = newSession(true);
    A.dirty = true;
    const next = new URL(request.url).searchParams.get("next") || "";
    const safeNext = next.startsWith(S.prefix) && !next.startsWith("//") ? next : S.prefix;
    return redirect(safeNext);
  }
  await db.prepare("INSERT INTO login_failures (ip, ts) VALUES (?, ?)").bind(ip, nowSec).run();
  A.flashes.push(["error", "Wrong username or password."]);
  return view();
}

async function adminRoute(request, env, url, S, path) {
  const A = { sess: null, dirty: false, flashes: [] };
  const existing = await readSession(request, S.secret);
  if (existing) A.sess = existing;
  else {
    A.sess = newSession(false);
    A.dirty = true;
  }

  const isPost = request.method === "POST";
  let form = null;
  if (isPost) {
    const len = parseInt(request.headers.get("Content-Length") || "0", 10);
    if (len > MAX_BODY_BYTES) {
      return finish(respond(errorPage(S, 413, "That upload is too large. Keep images under 8 MB."), 413), A, S);
    }
    try {
      form = await request.formData();
    } catch {
      return finish(respond(errorPage(S, 400, "Something was wrong with that request."), 400), A, S);
    }
    const sent = String(form.get("csrf") || "");
    if (!existing || !sent || !(await safeEqual(sent, A.sess.c))) {
      return finish(
        respond(errorPage(S, 400, "Your session expired. Go back, refresh the page and try again."), 400),
        A, S
      );
    }
  }

  const rel = path.slice(S.prefix.length); // "", "/login", "/products/new", ...
  let resp;

  if (rel === "/login" && (request.method === "GET" || isPost)) {
    resp = await loginRoute(request, env, S, A, form);
    return finish(resp, A, S);
  }

  if (rel === "/logout" && isPost) {
    A.sess = newSession(false);
    A.dirty = true;
    return finish(redirect("/"), A, S);
  }

  // Everything below needs a signed-in admin.
  if (!A.sess.a) {
    return finish(redirect(`${S.prefix}/login?next=${encodeURIComponent(path)}`), A, S);
  }

  if (rel === "" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM products ORDER BY id DESC").all();
    resp = respond(dashboardPage(adminView(S, A), results, S.weakPassword));
    return finish(resp, A, S);
  }

  if (rel === "/products/new" && (request.method === "GET" || isPost)) {
    resp = await createRoute(request, env, S, A, form);
    return finish(resp, A, S);
  }

  let m = rel.match(/^\/products\/(\d{1,12})\/(edit|toggle|delete)$/);
  if (m) {
    const id = parseInt(m[1], 10);
    const action = m[2];
    if (action === "edit" && (request.method === "GET" || isPost)) {
      resp = await editRoute(request, env, S, A, form, id);
      return finish(resp, A, S);
    }
    if (action === "toggle" && isPost) return finish(await toggleRoute(env, S, A, id), A, S);
    if (action === "delete" && isPost) return finish(await deleteRoute(env, S, A, id), A, S);
  }

  return finish(notFound(S), A, S);
}

async function finish(resp, A, S) {
  const headers = new Headers(resp.headers);
  if (A.dirty) {
    headers.append("Set-Cookie", cookieHeader(await signSession(A.sess, S.secret), S.prefix, S.secure));
  }
  const r = new Response(resp.body, { status: resp.status, headers });
  return withSecurity(r, true);
}

function uploadedFiles(formData) {
  return formData.getAll("images").filter((f) => f && typeof f !== "string" && f.name && f.size);
}

async function createRoute(request, env, S, A, formData) {
  let form = { name: "", description: "", category: "Jerseys", price: null, available: 1, sizes: "", colours: "" };
  if (request.method === "POST") {
    const parsed = readProductForm(formData);
    form = parsed.form;
    const errors = parsed.errors;
    const files = uploadedFiles(formData);
    let keys = [];
    if (!files.length) errors.push("Add at least one product picture.");
    else if (files.length > MAX_IMAGES) errors.push(`Use at most ${MAX_IMAGES} pictures.`);
    else if (!errors.length) {
      try {
        keys = await putPrepared(env, await Promise.all(files.map(prepareImage)));
      } catch (e) {
        errors.push(e.message);
      }
    }
    if (errors.length) {
      for (const e of errors) A.flashes.push(["error", e]);
    } else {
      try {
        await env.DB.prepare(
          "INSERT INTO products (name, description, category, price, sizes, colours, image, images, available, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(
          form.name, form.description, form.category, form.price, form.sizes, form.colours,
          keys[0], keys.join(","), form.available, nowIso()
        ).run();
      } catch (e) {
        await Promise.all(keys.map((k) => removeImage(env, k)));
        throw e;
      }
      flashNext(A, "ok", `Added ${form.name}.`);
      return redirect(S.prefix);
    }
  }
  return respond(formPage(adminView(S, A), { form, product: null, categories: CATEGORIES }));
}

async function editRoute(request, env, S, A, formData, id) {
  const item = await env.DB.prepare("SELECT * FROM products WHERE id = ?").bind(id).first();
  if (!item) return notFound(S);
  const current = imageKeys(item);
  let form = { ...item };
  if (request.method === "POST") {
    const parsed = readProductForm(formData);
    form = parsed.form;
    const errors = parsed.errors;
    const removeSet = new Set(formData.getAll("remove").map(String));
    let kept = current.filter((k) => !removeSet.has(k));
    const cover = String(formData.get("cover") || "");
    if (kept.includes(cover)) kept = [cover, ...kept.filter((k) => k !== cover)];
    const files = uploadedFiles(formData);
    if (kept.length + files.length === 0) errors.push("A product needs at least one picture.");
    else if (kept.length + files.length > MAX_IMAGES) errors.push(`Use at most ${MAX_IMAGES} pictures in total.`);
    let newKeys = [];
    if (!errors.length && files.length) {
      try {
        newKeys = await putPrepared(env, await Promise.all(files.map(prepareImage)));
      } catch (e) {
        errors.push(e.message);
      }
    }
    if (errors.length) {
      for (const e of errors) A.flashes.push(["error", e]);
    } else {
      const finalKeys = [...kept, ...newKeys];
      try {
        await env.DB.prepare(
          "UPDATE products SET name=?, description=?, category=?, price=?, sizes=?, colours=?, available=?, image=?, images=? WHERE id=?"
        ).bind(
          form.name, form.description, form.category, form.price, form.sizes, form.colours,
          form.available, finalKeys[0], finalKeys.join(","), id
        ).run();
      } catch (e) {
        await Promise.all(newKeys.map((k) => removeImage(env, k)));
        throw e;
      }
      await Promise.all(current.filter((k) => !finalKeys.includes(k)).map((k) => removeImage(env, k)));
      flashNext(A, "ok", `Saved changes to ${form.name}.`);
      return redirect(S.prefix);
    }
  }
  return respond(formPage(adminView(S, A), { form, product: item, categories: CATEGORIES }));
}

async function toggleRoute(env, S, A, id) {
  const item = await env.DB.prepare("SELECT * FROM products WHERE id = ?").bind(id).first();
  if (!item) return notFound(S);
  await env.DB.prepare("UPDATE products SET available = ? WHERE id = ?").bind(item.available ? 0 : 1, id).run();
  flashNext(A, "ok", `${item.name} is now ${item.available ? "hidden from the store" : "back in the store"}.`);
  return redirect(S.prefix);
}

async function deleteRoute(env, S, A, id) {
  const item = await env.DB.prepare("SELECT * FROM products WHERE id = ?").bind(id).first();
  if (!item) return notFound(S);
  await env.DB.prepare("DELETE FROM products WHERE id = ?").bind(id).run();
  await Promise.all(imageKeys(item).map((k) => removeImage(env, k)));
  flashNext(A, "ok", `Deleted ${item.name}.`);
  return redirect(S.prefix);
}

// --------------------------------------------------------------------- router
async function handle(request, env) {
  const url = new URL(request.url);
  const S = settings(env, url);
  let path = url.pathname.replace(/\/{2,}/g, "/");
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);

  const adminOn = S.prefix && S.secretOk && S.password && S.adminUser;
  if (S.prefix && (path === S.prefix || path.startsWith(S.prefix + "/"))) {
    if (!adminOn) {
      console.error("Admin disabled: set ADMIN_USERNAME, and the ADMIN_PASSWORD and SECRET_KEY (32+ chars) secrets.");
      return withSecurity(notFound(S), true);
    }
    if (!["GET", "HEAD", "POST"].includes(request.method)) {
      return withSecurity(new Response("Method not allowed", { status: 405 }), true);
    }
    return adminRoute(request, env, url, S, path);
  }

  if (request.method === "POST") {
    return withSecurity(new Response("Method not allowed", { status: 405 }), false);
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return withSecurity(new Response("Method not allowed", { status: 405 }), false);
  }

  let resp;
  let m;
  if (path === "/") resp = await pageIndex(request, env, url, S);
  else if ((m = path.match(/^\/product\/(\d{1,12})$/))) resp = await pageProduct(request, env, url, S, parseInt(m[1], 10));
  else if ((m = path.match(/^\/img\/([^/]+)$/))) return serveImage(request, env, m[1]);
  else if (path === "/cart") resp = respond(cartPage(S, url.origin), 200, { "Cache-Control": "no-store" });
  else if (path === "/api/products") return withSecurity(await apiProducts(env, url), false);
  else resp = notFound(S);
  return withSecurity(resp, false);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (e) {
      console.error("Unhandled error", e);
      const S = settings(env, new URL(request.url));
      return withSecurity(respond(errorPage(S, 500, "Something went wrong on our side. Please try again."), 500), false);
    }
  },
};
