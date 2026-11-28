// HTML templates. The `h` tag escapes every ${value} unless it is wrapped in raw()
// or is the result of another h`...`, so output is safe by default.

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

class Raw {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}
export const raw = (s) => new Raw(s);

function part(v) {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(part).join("");
  if (v === null || v === undefined || v === false) return "";
  return esc(v);
}

export function h(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += part(vals[i]) + strings[i + 1];
  return new Raw(out);
}

const FONTS =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,800&family=Figtree:wght@400;500;600;700&display=swap";

export const money = (c, v) =>
  v === null || v === undefined ? "" : `${c.currency}${Number(v).toLocaleString("en-US")}`;

const imgUrl = (c, key) => `${c.imageBase || "/img"}/${key}`;

/** All picture keys of a product, cover first. Works for old rows that only have `image`. */
export function imageKeys(p) {
  const list = p && p.images ? String(p.images).split(",").filter(Boolean) : [];
  return list.length ? list : p && p.image ? [p.image] : [];
}

// ------------------------------------------------------------------ storefront
function shell(c, { title, description, body }) {
  return h`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title || `${c.store}: jerseys and footwear`}</title>
  <meta name="description" content="${description || `Jerseys, sneakers, slides, pams and sandals from ${c.store}.`}">
  <meta name="theme-color" content="#f6f3ec">
  <link rel="icon" type="image/png" href="/favicon.png">
  <link rel="apple-touch-icon" href="/favicon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="${FONTS}" rel="stylesheet">
  <link rel="stylesheet" href="/css/style.css">
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>

  <div class="promo">Browse, tap, and order straight on WhatsApp.</div>

  <header class="site-head">
    <div class="site-head-in">
      <a class="brand" href="/">
        <span class="mark" aria-hidden="true"><img src="/logo.png" alt="" onerror="this.remove()">${c.initial}</span>${c.store}
      </a>
      <form class="head-search" role="search" method="get" action="/">
        <label class="sr" for="q">Search products</label>
        <input id="q" name="q" type="search" value="${c.q || ""}" placeholder="Search products" maxlength="80">
        <button type="submit">Search</button>
      </form>
      ${c.whatsapp ? h`<a class="cart-link" href="/cart" aria-label="Cart"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg><span id="cartCount" hidden></span></a>` : ""}
    </div>
  </header>

  <main id="main">${body}</main>

  <footer class="foot">
    <div class="foot-in">
      <p class="foot-name">${c.store}</p>
      <div class="foot-side">
        ${c.whatsapp ? h`<a href="https://wa.me/${c.whatsapp}">Chat with us on WhatsApp</a>` : ""}
        <p>&copy; ${c.year} ${c.store}</p>
      </div>
    </div>
  </footer>
  <script src="/js/shop.js" defer></script>
</body>
</html>`;
}

function tile(c, p, cutoff) {
  return h`<li>
  <a class="tile" href="/product/${p.id}">
    <span class="frame">
      <img src="${imgUrl(c, p.image)}" alt="${p.name}" loading="lazy">
      ${p.created_at > cutoff ? h`<span class="badge-new">New</span>` : ""}
    </span>
    <span class="t-name">${p.name}</span>
    <span class="t-meta">
      <span>${p.category}</span>
      ${p.price !== null ? h`<span class="t-price">${money(c, p.price)}</span>` : ""}
    </span>
  </a>
</li>`;
}

function listHref(active, q, page) {
  const u = new URLSearchParams();
  if (active) u.set("category", active);
  if (q) u.set("q", q);
  if (page) u.set("page", String(page));
  const s = u.toString();
  return s ? `/?${s}` : "/";
}

export function indexPage(c, d) {
  const { products, total, page, pages, active, q, catRows, cutoff, home } = d;
  const heading = active ? active : q ? `Results for “${q}”` : "All products";
  const title = active
    ? `${active} | ${c.store}`
    : q
      ? `Search: ${q} | ${c.store}`
      : `${c.store}: jerseys and footwear`;

  const top = home
    ? h`<section class="hero">
    <div>
      <span class="pill-tag">New in store</span>
      <h1>Fresh kits.<br>Clean <em>kicks.</em></h1>
      <p class="lead">Jerseys, sneakers, slides and more. Pick what you like and order in one tap.</p>
      <div class="hero-cta">
        <a class="btn hot" href="#new">Shop new arrivals</a>
        ${c.whatsapp ? h`<a class="btn ghost" href="https://wa.me/${c.whatsapp}">Chat with us</a>` : ""}
      </div>
    </div>
    ${
      products.length
        ? h`<a class="hero-card" href="/product/${products[0].id}">
        <img src="${imgUrl(c, products[0].image)}" alt="${products[0].name}">
        <span class="hero-tag"><strong>${products[0].name}</strong>${products[0].price !== null ? h`<span>${money(c, products[0].price)}</span>` : ""}</span>
      </a>`
        : ""
    }
  </section>
  ${
    catRows.length
      ? h`<section class="sec">
    <div class="sec-head"><h2>Shop by category</h2></div>
    <ul class="cat-grid">
      ${catRows.map(
        (r) => h`<li>
          <a class="cat-card" href="/?category=${encodeURIComponent(r.name)}">
            <span class="cat-img">${r.image ? h`<img src="${imgUrl(c, r.image)}" alt="" loading="lazy">` : ""}</span>
            <span class="cat-label">${r.name}<small>${r.count}</small></span>
          </a>
        </li>`
      )}
    </ul>
  </section>`
      : ""
  }`
    : h`<section class="band">
    <a class="crumb" href="/">&larr; All products</a>
    <h1>${heading}</h1>
    <p class="sub">${total} ${total === 1 ? "item" : "items"}</p>
  </section>`;

  const chips =
    !home && catRows.length
      ? h`<nav class="chips" aria-label="Categories">
      <a class="chip ${active ? "" : "on"}" href="/">All</a>
      ${catRows.map(
        (r) => h`<a class="chip ${active === r.name ? "on" : ""}" href="/?category=${encodeURIComponent(r.name)}">${r.name}</a>`
      )}
    </nav>`
      : "";

  let list;
  if (products.length) {
    list = h`<ul class="grid">${products.map((p) => tile(c, p, cutoff))}</ul>
    ${
      pages > 1
        ? h`<nav class="pager" aria-label="Pages">
        ${page > 1 ? h`<a class="btn ghost small" href="${listHref(active, q, page - 1)}">Previous</a>` : ""}
        <span>Page ${page} of ${pages}</span>
        ${page < pages ? h`<a class="btn ghost small" href="${listHref(active, q, page + 1)}">Next</a>` : ""}
      </nav>`
        : ""
    }`;
  } else if (q || active) {
    list = h`<div class="empty"><p>Nothing matches that yet.</p><a class="btn" href="/">See all products</a></div>`;
  } else {
    list = h`<div class="empty"><p>New stock is on the way. Check back soon.</p></div>`;
  }

  const body = h`${top}
<section class="shelf" id="new">
  ${chips}
  ${home && products.length ? h`<div class="sec-head"><h2>Just in</h2></div>` : ""}
  ${list}
</section>`;
  return shell(c, { title, body });
}

function chips(name, values) {
  return h`<div class="size-list">${values.map((v) => h`<label class="size"><input type="radio" name="${name}" value="${v}"><span>${v}</span></label>`)}</div>`;
}

function buyBox(c, p, msg, origin) {
  const sizes = p.sizes ? String(p.sizes).split(",").filter(Boolean) : [];
  const colours = p.colours ? String(p.colours).split(",").filter(Boolean) : [];
  return h`<div id="buy" data-id="${p.id}" data-name="${p.name}" data-price="${p.price ?? ""}" data-image="${p.image}" data-sizes="${sizes.length ? "1" : "0"}" data-colours="${colours.length ? "1" : "0"}" data-wa="${c.whatsapp}" data-origin="${origin}">
    ${colours.length ? h`<fieldset class="sizes"><legend>Select colour</legend>${chips("colour", colours)}</fieldset>` : ""}
    ${sizes.length ? h`<fieldset class="sizes"><legend>Select size</legend>${chips("size", sizes)}</fieldset>` : ""}
    ${sizes.length || colours.length ? h`<p class="size-error" id="choiceError" role="alert" hidden>Please choose first.</p>` : ""}
    <div class="buy-row">
      <button class="btn hot" id="addCart" type="button">Add to cart</button>
      <a class="btn wa" id="orderNow" href="https://wa.me/${c.whatsapp}?text=${encodeURIComponent(msg)}">Order this on WhatsApp</a>
    </div>
    <p class="added" id="added" role="status" hidden>Added to your cart. <a href="/cart">View your cart</a></p>
  </div>`;
}

export function cartPage(c, origin) {
  const body = h`<section class="sec cart" id="cart" data-wa="${c.whatsapp}" data-currency="${c.currency}" data-origin="${origin}" data-img="${c.imageBase || "/img"}">
  <a class="crumb" href="/">&larr; Keep shopping</a>
  <h1>Your cart</h1>
  ${c.whatsapp ? "" : h`<p class="note">Ordering is not set up yet. Please contact the store.</p>`}
  <div id="cartNotices"></div>
  <div id="cartList"></div>
  <div class="empty" id="cartEmpty" hidden><p>Your cart is empty.</p><a class="btn" href="/">Browse products</a></div>
  <div class="cart-foot" id="cartFoot" hidden>
    <div class="cart-total"><span>Total</span><span id="cartTotal"></span></div>
    <p class="cart-hint" id="cartHint">Prices are confirmed with you on WhatsApp.</p>
    <label>Note for the seller (optional)
      <textarea id="cartNote" rows="2" maxlength="300" placeholder="Delivery location, colour, anything else"></textarea>
    </label>
    <a class="btn wa" id="cartSend" href="#">Send order on WhatsApp</a>
    <button class="link" id="cartClear" type="button">Clear order</button>
  </div>
  <noscript><p class="note">Turn on JavaScript to use the order cart.</p></noscript>
</section>`;
  return shell(c, { title: `Your cart | ${c.store}`, body });
}

export function productPage(c, p, related, cutoff, origin) {
  const link = `${origin}/product/${p.id}`;
  const msg = `Hi, I want to order: ${p.name} ${link}`;
  const pics = imageKeys(p);
  const body = h`<section class="detail">
  <a class="back" href="/?category=${encodeURIComponent(p.category)}">Back to ${p.category}</a>
  <div class="detail-grid">
    <div class="gallery">
      <div class="detail-img">
        <img id="mainImg" src="${imgUrl(c, pics[0])}" alt="${p.name}">
      </div>
      ${
        pics.length > 1
          ? h`<div class="thumbs" role="group" aria-label="More pictures">${pics.map(
              (k, i) => h`<button type="button" class="thumb ${i === 0 ? "on" : ""}" data-src="${imgUrl(c, k)}" aria-label="Show picture ${i + 1}"><img src="${imgUrl(c, k)}" alt="" loading="lazy"></button>`
            )}</div>`
          : ""
      }
    </div>
    <div class="detail-info">
      <span class="detail-cat">${p.category}</span>
      <h1>${p.name}</h1>
      ${p.price !== null ? h`<p class="detail-price">${money(c, p.price)}</p>` : ""}
      ${p.description ? h`<p class="desc">${p.description}</p>` : ""}
      ${c.whatsapp ? buyBox(c, p, msg, origin) : h`<p class="note">To order this item, contact the store.</p>`}
    </div>
  </div>
</section>
${
  related.length
    ? h`<section class="shelf related">
  <div class="shelf-head"><h2>More ${p.category}</h2></div>
  <ul class="grid">${related.map((r) => tile(c, r, cutoff))}</ul>
</section>`
    : ""
}`;
  const desc = (p.description || p.name).replace(/\s+/g, " ");
  return shell(c, {
    title: `${p.name} | ${c.store}`,
    description: desc.length > 150 ? desc.slice(0, 147) + "..." : desc,
    body,
  });
}

export function errorPage(c, code, message) {
  return shell(c, {
    title: `${code} | ${c.store}`,
    body: h`<section class="shelf">
  <div class="empty">
    <h1 class="err-code">${code}</h1>
    <p>${message}</p>
    <a class="btn" href="/">Go to the store</a>
  </div>
</section>`,
  });
}

// ----------------------------------------------------------------------- admin
function adminShell(c, { title, body, bodyClass = "", header = true, scripts = "" }) {
  const flashes = c.flashes || [];
  return h`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <link rel="icon" type="image/png" href="/favicon.png">
  <title>${title}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="${FONTS}" rel="stylesheet">
  <link rel="stylesheet" href="/css/style.css">
  <link rel="stylesheet" href="/css/admin.css">
</head>
<body class="${bodyClass}">
  ${
    header
      ? h`<header class="bar">
    <div class="bar-in">
      <a class="bar-brand" href="${c.prefix}">${c.store}<span class="tag">Admin</span></a>
      <nav class="bar-nav">
        <a href="/" target="_blank" rel="noopener">View store</a>
        <form method="post" action="${c.prefix}/logout" class="inline">
          <input type="hidden" name="csrf" value="${c.csrf}">
          <button class="link" type="submit">Log out</button>
        </form>
      </nav>
    </div>
  </header>`
      : ""
  }
  ${
    flashes.length
      ? h`<div class="flashes" role="status">${flashes.map(([cat, msg]) => h`<p class="flash ${cat}">${msg}</p>`)}</div>`
      : ""
  }
  <main>${body}</main>
  ${scripts ? raw(scripts) : ""}
</body>
</html>`;
}

export function loginPage(c) {
  return adminShell(c, {
    title: `Sign in | ${c.store}`,
    bodyClass: "auth",
    header: false,
    body: h`<div class="auth-wrap">
  <p class="auth-brand">${c.store}</p>
  <form method="post" class="auth-card">
    <h1>Sign in</h1>
    <input type="hidden" name="csrf" value="${c.csrf}">
    <label>Username
      <input name="username" autocomplete="username" required autofocus>
    </label>
    <label>Password
      <input name="password" type="password" autocomplete="current-password" required>
    </label>
    <button class="btn" type="submit">Sign in</button>
  </form>
</div>`,
  });
}

const DASH_JS = String.raw`<script>
  document.querySelectorAll('form[data-confirm]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      if (!confirm(f.dataset.confirm)) e.preventDefault();
    });
  });
  var filter = document.getElementById('filter');
  if (filter) {
    filter.addEventListener('input', function () {
      var term = filter.value.trim().toLowerCase();
      var shown = 0;
      document.querySelectorAll('#rows .prow').forEach(function (row) {
        var match = row.dataset.text.indexOf(term) !== -1;
        row.hidden = !match;
        if (match) shown++;
      });
      document.getElementById('noMatch').hidden = shown !== 0;
    });
  }
</script>`;

export function dashboardPage(c, products, weakPw) {
  const live = products.filter((p) => p.available).length;
  const body = h`<section class="page">
  <div class="page-head">
    <div>
      <h1>Products</h1>
      <p class="summary">${products.length} total: ${live} in store, ${products.length - live} hidden.</p>
    </div>
    <a class="btn" href="${c.prefix}/products/new">Add product</a>
  </div>

  ${weakPw ? h`<p class="flash error">You are using a weak admin password. Set a long, private ADMIN_PASSWORD secret before putting the store online.</p>` : ""}

  ${
    products.length
      ? h`<div class="toolbar">
      <label class="sr" for="filter">Filter products</label>
      <input id="filter" type="search" placeholder="Filter by name or category" autocomplete="off">
    </div>
    <div class="rows" id="rows">
      ${products.map(
        (p) => h`<article class="prow ${p.available ? "" : "is-hidden"}" data-text="${`${p.name} ${p.category}`.toLowerCase()}">
          <img src="${imgUrl(c, p.image)}" alt="">
          <div class="p-main">
            <p class="p-name">${p.name}</p>
            <p class="p-sub">${p.category}${p.price !== null ? h` &middot; ${money(c, p.price)}` : ""}</p>
          </div>
          <span class="pill ${p.available ? "live" : "off"}">${p.available ? "In store" : "Hidden"}</span>
          <div class="p-actions">
            <a class="btn small ghost" href="${c.prefix}/products/${p.id}/edit">Edit</a>
            <form method="post" action="${c.prefix}/products/${p.id}/toggle" class="inline">
              <input type="hidden" name="csrf" value="${c.csrf}">
              <button class="btn small ghost" type="submit">${p.available ? "Hide" : "Show"}</button>
            </form>
            <form method="post" action="${c.prefix}/products/${p.id}/delete" class="inline"
                  data-confirm="Delete ${p.name}? This cannot be undone.">
              <input type="hidden" name="csrf" value="${c.csrf}">
              <button class="btn small danger" type="submit">Delete</button>
            </form>
          </div>
        </article>`
      )}
    </div>
    <p id="noMatch" class="no-match" hidden>No products match that filter.</p>`
      : h`<div class="empty">
      <p>No products yet. Add your first jersey or pair of shoes.</p>
      <a class="btn" href="${c.prefix}/products/new">Add product</a>
    </div>`
  }
</section>`;
  return adminShell(c, { title: `Products | ${c.store}`, body, scripts: DASH_JS });
}

// The browser shrinks every photo to max 1200px WebP before upload, because the
// Worker has no image library. The server still checks type and size.
const FORM_JS = String.raw`<script>
  (function () {
    var input = document.getElementById('image');
    var box = document.getElementById('newPreviews');
    var MAX_ORIGINAL = 25 * 1024 * 1024, MAX_SIDE = 1200, MAX_FILES = 8;
    var picked = [];

    function shrink(file) {
      return new Promise(function (resolve) {
        var url = URL.createObjectURL(file), im = new Image();
        im.onload = function () {
          var w = im.naturalWidth, h = im.naturalHeight;
          var s = Math.min(1, MAX_SIDE / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
          var cv = document.createElement('canvas');
          cv.width = cw; cv.height = ch;
          cv.getContext('2d').drawImage(im, 0, 0, cw, ch);
          cv.toBlob(function (b) { URL.revokeObjectURL(url); resolve(b); }, 'image/webp', 0.85);
        };
        im.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
        im.src = url;
      });
    }

    function sync() {
      try {
        var dt = new DataTransfer();
        picked.forEach(function (p) { dt.items.add(p.file); });
        input.files = dt.files;
      } catch (e) {}
      box.textContent = '';
      picked.forEach(function (p, i) {
        var wrap = document.createElement('div');
        wrap.className = 'np';
        var im = document.createElement('img');
        im.src = p.url; im.alt = 'New picture ' + (i + 1);
        var x = document.createElement('button');
        x.type = 'button'; x.className = 'np-x'; x.textContent = '\u00d7';
        x.setAttribute('aria-label', 'Remove this picture');
        x.addEventListener('click', function () { picked.splice(i, 1); sync(); });
        wrap.appendChild(im); wrap.appendChild(x); box.appendChild(wrap);
      });
    }

    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files);
      if (!files.length) return;
      Promise.all(files.map(function (f) {
        if (f.size > MAX_ORIGINAL) { alert(f.name + ' is larger than 25 MB and was skipped.'); return null; }
        return shrink(f).then(function (b) {
          var usable = b && (b.type === 'image/webp' || b.size < f.size);
          var out = f;
          if (usable) {
            var ext = b.type === 'image/webp' ? 'webp' : (b.type === 'image/png' ? 'png' : 'jpg');
            out = new File([b], 'photo.' + ext, { type: b.type });
          }
          return { file: out, url: URL.createObjectURL(out) };
        });
      })).then(function (res) {
        res.forEach(function (r) { if (r && picked.length < MAX_FILES) picked.push(r); });
        sync();
      });
    });
  })();
</script>`;

const SIZE_JS = String.raw`<script>
  document.querySelectorAll('button[data-sizes]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.getElementById('sizesField').value = b.dataset.sizes;
    });
  });
</script>`;

export function formPage(c, { form, product, categories }) {
  const existing = product ? imageKeys(product) : [];
  const body = h`<section class="page">
  <a class="back" href="${c.prefix}">Back to products</a>
  <h1 class="page-title">${product ? "Edit product" : "Add product"}</h1>

  <form method="post" enctype="multipart/form-data" class="form-card">
    <input type="hidden" name="csrf" value="${c.csrf}">

    <div class="form-grid">
      <div class="fields">
        <label>Product name
          <input name="name" value="${form.name}" maxlength="120" required>
        </label>

        <div class="two">
          <label>Category
            <select name="category">
              ${categories.map((cat) => h`<option value="${cat}" ${form.category === cat ? raw("selected") : ""}>${cat}</option>`)}
            </select>
          </label>
          <label>Price (${c.currency})
            <input name="price" inputmode="numeric" value="${form.price !== null && form.price !== undefined ? form.price : ""}" placeholder="25000">
          </label>
        </div>

        <label>Sizes (optional)
          <input id="sizesField" name="sizes" value="${form.sizes ? String(form.sizes).split(",").join(", ") : ""}" placeholder="S, M, L, XL   or   40, 41, 42, 43" maxlength="200">
          <span class="hint">Separate with commas. Customers must pick one of these. Leave empty if there is only one size.</span>
        </label>
        <div class="presets">
          <button class="btn small ghost" type="button" data-sizes="S, M, L, XL, XXL">Jersey sizes</button>
          <button class="btn small ghost" type="button" data-sizes="38, 39, 40, 41, 42, 43, 44, 45, 46">Shoe sizes 38-46</button>
          <button class="btn small ghost" type="button" data-sizes="">Clear sizes</button>
        </div>

        <label>Colours (optional)
          <input name="colours" value="${form.colours ? String(form.colours).split(",").join(", ") : ""}" placeholder="Black, White, Navy Blue" maxlength="200">
          <span class="hint">Customers must pick one. Add a picture of each colour below.</span>
        </label>

        <label>Description
          <textarea name="description" rows="6" placeholder="Sizes, colours, material, condition">${form.description}</textarea>
        </label>

        <label class="check">
          <input type="checkbox" name="available" value="1" ${form.available ? raw("checked") : ""}>
          Show this product in the store
        </label>
      </div>

      <div class="uploader">
        <p class="up-label">Pictures</p>
        ${
          existing.length
            ? h`<div class="existing">${existing.map(
                (k, i) => h`<div class="ex">
          <img src="${imgUrl(c, k)}" alt="Picture ${i + 1}">
          <label class="ex-cover"><input type="radio" name="cover" value="${k}" ${i === 0 ? raw("checked") : ""}> Cover</label>
          <label class="ex-rm"><input type="checkbox" name="remove" value="${k}"> Remove</label>
        </div>`
              )}</div>`
            : ""
        }
        <div class="new-previews" id="newPreviews"></div>
        <label for="image" class="up-label">${product ? "Add more pictures" : "Add pictures (required)"}</label>
        <input id="image" type="file" name="images" accept="image/png,image/jpeg,image/webp,image/gif" multiple ${product ? "" : raw("required")}>
        <p class="hint">Up to 8 pictures. The cover is shown first in the store. Add other colours and angles. Photos are shrunk automatically before upload.</p>
      </div>
    </div>

    <div class="form-actions">
      <button class="btn" type="submit">${product ? "Save changes" : "Add product"}</button>
      <a class="btn ghost" href="${c.prefix}">Cancel</a>
    </div>
  </form>
</section>`;
  return adminShell(c, {
    title: `${product ? "Edit product" : "Add product"} | ${c.store}`,
    body,
    scripts: FORM_JS + SIZE_JS,
  });
}
