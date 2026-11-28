/* Storefront cart. The cart lives in the customer's browser (localStorage) and is
 * turned into one WhatsApp message. Nothing is stored on the server. */
(function () {
  var KEY = 'cart', MAX_LINES = 15, MAX_QTY = 10;

  function fmt(cur, v) { return cur + Number(v).toLocaleString('en-US'); }

  function detail(it) {
    var d = [];
    if (it.size) d.push('Size ' + it.size);
    if (it.colour) d.push(it.colour);
    return d.length ? ' (' + d.join(', ') + ')' : '';
  }

  /** items: [{id,name,price,size,colour,qty}] -> the text sent to the seller. */
  function buildMessage(items, note, origin, cur) {
    var lines = ['Hi, I want to order:', ''];
    var total = 0, allPriced = true;
    items.forEach(function (it, i) {
      var line = (i + 1) + '. ' + it.name + detail(it) + ' x' + it.qty;
      if (typeof it.price === 'number') {
        total += it.price * it.qty;
        line += ' - ' + fmt(cur, it.price * it.qty);
      } else { allPriced = false; }
      lines.push(line);
      lines.push('   ' + origin + '/product/' + it.id);
    });
    lines.push('');
    if (allPriced) lines.push('Total: ' + fmt(cur, total) + ' (to be confirmed)');
    if (note) lines.push('Note: ' + note);
    return lines.join('\n');
  }

  /** Add one unit of (id,size) to the cart array. Returns an error string or ''. */
  function addLine(cart, item) {
    var size = item.size || '', colour = item.colour || '';
    for (var i = 0; i < cart.length; i++) {
      if (cart[i].id === item.id && (cart[i].size || '') === size && (cart[i].colour || '') === colour) {
        cart[i].qty = Math.min(MAX_QTY, cart[i].qty + 1);
        return '';
      }
    }
    if (cart.length >= MAX_LINES) return 'Your order is full (' + MAX_LINES + ' items). Send it first, then start a new one.';
    cart.push({ id: item.id, name: item.name, price: item.price, image: item.image, size: size, colour: colour, qty: 1 });
    return '';
  }

  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined') module.exports = { buildMessage: buildMessage, addLine: addLine };
    return;
  }

  function valid(i) {
    return i && typeof i.id === 'number' && typeof i.name === 'string' && typeof i.qty === 'number' && i.qty > 0;
  }
  function load() {
    try {
      var c = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(c) ? c.filter(valid) : [];
    } catch (e) { return []; }
  }
  function updateBadge() {
    var el = document.getElementById('cartCount');
    if (!el) return;
    var n = load().reduce(function (a, i) { return a + i.qty; }, 0);
    el.textContent = n;
    el.hidden = !n;
  }
  function save(c) {
    try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { return false; }
    updateBadge();
    return true;
  }
  updateBadge();

  // ---------------------------------------------------------------- gallery
  var thumbs = document.querySelectorAll('.thumb');
  if (thumbs.length) {
    var mainImg = document.getElementById('mainImg');
    thumbs.forEach(function (t) {
      t.addEventListener('click', function () {
        mainImg.src = t.dataset.src;
        thumbs.forEach(function (o) { o.classList.remove('on'); });
        t.classList.add('on');
      });
    });
  }

  // ------------------------------------------------------------ product page
  var buy = document.getElementById('buy');
  if (buy) {
    var d = buy.dataset;
    var hasSizes = d.sizes === '1', hasColours = d.colours === '1';
    var errEl = document.getElementById('choiceError');
    var added = document.getElementById('added');
    var pick = function (name) {
      var r = buy.querySelector('input[name=' + name + ']:checked');
      return r ? r.value : '';
    };
    var missing = function () {
      var m = [];
      if (hasColours && !pick('colour')) m.push('colour');
      if (hasSizes && !pick('size')) m.push('size');
      if (m.length) {
        errEl.textContent = 'Please choose a ' + m.join(' and a ') + ' first.';
        errEl.hidden = false;
        return true;
      }
      if (errEl) errEl.hidden = true;
      return false;
    };
    buy.querySelectorAll('input[type=radio]').forEach(function (r) {
      r.addEventListener('change', function () {
        if (errEl) errEl.hidden = true;
        added.hidden = true;
      });
    });
    document.getElementById('addCart').addEventListener('click', function () {
      if (missing()) return;
      var cart = load();
      var err = addLine(cart, {
        id: parseInt(d.id, 10), name: d.name, image: d.image,
        price: d.price === '' ? null : parseInt(d.price, 10), size: pick('size'), colour: pick('colour')
      });
      if (err) { alert(err); return; }
      if (!save(cart)) {
        alert('Your browser blocked saving the cart. Use "Order this on WhatsApp" instead.');
        return;
      }
      added.hidden = false;
    });
    document.getElementById('orderNow').addEventListener('click', function (e) {
      if (missing()) { e.preventDefault(); return; }
      var msg = 'Hi, I want to order: ' + d.name + detail({ size: pick('size'), colour: pick('colour') }) + ' ' + d.origin + '/product/' + d.id;
      e.currentTarget.href = 'https://wa.me/' + d.wa + '?text=' + encodeURIComponent(msg);
    });
  }

  // --------------------------------------------------------------- cart page
  var root = document.getElementById('cart');
  if (!root) return;
  var cfg = root.dataset;
  var listEl = document.getElementById('cartList');
  var emptyEl = document.getElementById('cartEmpty');
  var footEl = document.getElementById('cartFoot');
  var totalEl = document.getElementById('cartTotal');
  var hintEl = document.getElementById('cartHint');
  var noteEl = document.getElementById('cartNote');
  var sendEl = document.getElementById('cartSend');
  var noticeEl = document.getElementById('cartNotices');
  var cart = load();
  var offline = false;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function notice(msg) { noticeEl.appendChild(el('p', 'cart-notice', msg)); }

  function setSend() {
    var note = noteEl.value.trim();
    sendEl.href = cart.length && cfg.wa
      ? 'https://wa.me/' + cfg.wa + '?text=' + encodeURIComponent(buildMessage(cart, note, cfg.origin, cfg.currency))
      : '#';
  }

  function render() {
    listEl.textContent = '';
    emptyEl.hidden = cart.length > 0;
    footEl.hidden = cart.length === 0;
    if (!cart.length) return;
    var total = 0, allPriced = true;
    cart.forEach(function (it, idx) {
      var row = el('div', 'cart-row');
      var img = el('img');
      img.alt = '';
      if (it.image) img.src = cfg.img + '/' + it.image;
      row.appendChild(img);

      var mid = el('div');
      mid.appendChild(el('p', 'cart-name', it.name));
      var sub = [];
      if (it.size) sub.push('Size ' + it.size);
      if (it.colour) sub.push(it.colour);
      if (typeof it.price === 'number') sub.push(fmt(cfg.currency, it.price) + ' each');
      if (sub.length) mid.appendChild(el('p', 'cart-sub', sub.join(' · ')));

      var qty = el('div', 'qty');
      var minus = el('button', '', '−'); minus.type = 'button'; minus.setAttribute('aria-label', 'Fewer');
      var plus = el('button', '', '+'); plus.type = 'button'; plus.setAttribute('aria-label', 'More');
      minus.addEventListener('click', function () {
        if (cart[idx].qty > 1) cart[idx].qty--; else cart.splice(idx, 1);
        save(cart); render();
      });
      plus.addEventListener('click', function () {
        cart[idx].qty = Math.min(MAX_QTY, cart[idx].qty + 1);
        save(cart); render();
      });
      qty.appendChild(minus); qty.appendChild(el('span', '', String(it.qty))); qty.appendChild(plus);
      mid.appendChild(qty);
      var rm = el('button', 'link cart-remove', 'Remove'); rm.type = 'button';
      rm.addEventListener('click', function () { cart.splice(idx, 1); save(cart); render(); });
      mid.appendChild(rm);
      row.appendChild(mid);

      var line = '';
      if (typeof it.price === 'number') { total += it.price * it.qty; line = fmt(cfg.currency, it.price * it.qty); }
      else { allPriced = false; }
      row.appendChild(el('div', 'cart-line', line));
      listEl.appendChild(row);
    });
    totalEl.textContent = allPriced ? fmt(cfg.currency, total) : 'Ask on WhatsApp';
    hintEl.textContent = offline
      ? 'Could not refresh prices, so they may be out of date. Prices are confirmed with you on WhatsApp.'
      : 'Prices are confirmed with you on WhatsApp.';
    setSend();
  }

  // Refresh names, prices, sizes and availability from the live catalogue.
  function refresh() {
    if (!cart.length) return Promise.resolve();
    var ids = [];
    cart.forEach(function (i) { if (ids.indexOf(i.id) === -1) ids.push(i.id); });
    return fetch('/api/products?ids=' + ids.join(','))
      .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
      .then(function (data) {
        var by = {};
        data.products.forEach(function (p) { by[p.id] = p; });
        var next = [];
        cart.forEach(function (it) {
          var p = by[it.id];
          if (!p || !p.available) { notice(it.name + ' is no longer available and was removed from your order.'); return; }
          if (p.sizes.length && p.sizes.indexOf(it.size) === -1) {
            notice('Size ' + (it.size || '(none)') + ' of ' + p.name + ' is no longer offered, so it was removed. Please add it again.');
            return;
          }
          if (p.colours.length && p.colours.indexOf(it.colour || '') === -1) {
            notice((it.colour ? 'Colour ' + it.colour : 'A colour') + ' of ' + p.name + ' is no longer offered, so it was removed. Please add it again.');
            return;
          }
          it.name = p.name; it.price = p.price; it.image = p.image;
          next.push(it);
        });
        cart = next;
        save(cart);
      })
      .catch(function () { offline = true; });
  }

  noteEl.addEventListener('input', setSend);
  document.getElementById('cartClear').addEventListener('click', function () {
    if (confirm('Clear your whole order?')) { cart = []; save(cart); render(); }
  });
  sendEl.addEventListener('click', function (e) { if (sendEl.getAttribute('href') === '#') e.preventDefault(); });

  render();
  refresh().then(render);
})();
