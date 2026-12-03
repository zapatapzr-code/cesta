import { put, patch, del, getCol, getDoc } from './db.js';
import { productFor, mainProduct, getCatalog } from './catalog.js';
import { normalize } from './util.js';
import { STORES, storeById } from './stores.js';

export const itemKey = (name) => normalize(name).replace(/[,.]/g, '');

export const fromProduct = (p) => ({ name: p.n, cat: p.c, links: { [p.s]: p.id } });

// Añade a la lista; si ya está pendiente, suma cantidad.
export function addToList({ name, cat = 'otros', links = {}, qty = 1, pantryId, note }) {
  const key = itemKey(name);
  const linkIds = Object.values(links);
  const existing = getCol('items').find(
    (i) => !i.done && (itemKey(i.name) === key || (linkIds.length && Object.values(i.links || {}).some((x) => linkIds.includes(x)))),
  );
  if (existing) {
    return patch('items', existing.id, (cur) => ({ qty: (cur.qty || 1) + qty, links: { ...links, ...cur.links } }));
  }
  return put('items', { name, cat, links, qty, done: false, pantryId, note, created: Date.now() });
}

export function setQty(item, qty) {
  if (qty <= 0) return del('items', item.id);
  patch('items', item.id, { qty });
}

export const toggleDone = (item) => patch('items', item.id, { done: !item.done });

export function clearDone() {
  for (const i of getCol('items')) if (i.done) del('items', i.id);
}

export function linkProduct(item, store, productId) {
  patch('items', item.id, (cur) => ({ links: { ...(cur.links || {}), [store]: productId } }));
}

// ---------------------------------------------------------------- habituales
export function findHabitual({ name, links = {} }) {
  const key = itemKey(name);
  const ids = Object.values(links);
  return getCol('pantry').find((h) => itemKey(h.name) === key || Object.values(h.links || {}).some((x) => ids.includes(x)));
}

export function toggleHabitual(src) {
  const h = findHabitual(src);
  if (h) {
    del('pantry', h.id);
    return false;
  }
  put('pantry', { name: src.name, cat: src.cat, links: src.links || {}, status: 'ok', created: Date.now() });
  return true;
}

// ok = hay en casa · low = queda poco · out = se ha acabado
export function setPantryStatus(h, status) {
  patch('pantry', h.id, { status });
  const inList = getCol('items').find((i) => !i.done && (i.pantryId === h.id || itemKey(i.name) === itemKey(h.name)));
  if ((status === 'low' || status === 'out') && !inList) {
    addToList({ name: h.name, cat: h.cat, links: h.links, pantryId: h.id });
  }
  if (status === 'ok' && inList && inList.pantryId === h.id) del('items', inList.id);
}

// ------------------------------------------------------------------- precios
// Precios apuntados a mano (Alcampo, Carrefour… o el precio real visto en
// tienda). Se guardan por elemento de la lista y por producto concreto, y se
// comparten entre los dos.
const itemPriceId = (item, store) => `${store}__${itemKey(item.name)}`;
const productPriceId = (p) => `${p.s}__p${p.id}`;

export function manualPrice(item, store) {
  const a = getDoc('prices', itemPriceId(item, store));
  const { p } = storeById[store]?.catalog ? productFor(item, store) : { p: null };
  const b = p && getDoc('prices', productPriceId(p));
  if (a && b) return a.ts >= b.ts ? a : b;
  return a || b || null;
}

export function setManualPrice(item, store, price, product) {
  const p = product || (storeById[store]?.catalog ? productFor(item, store).p : null);
  if (price == null || Number.isNaN(price)) {
    del('prices', itemPriceId(item, store));
    if (p && p.s === store) del('prices', productPriceId(p));
    return;
  }
  put('prices', { id: itemPriceId(item, store), store, key: itemKey(item.name), name: item.name, price });
  if (p && p.s === store) put('prices', { id: productPriceId(p), store, pid: p.id, name: p.n, price });
}

// Precio de un producto del catálogo: el oficial o, si no lo hay, el apuntado.
// Un precio apuntado en la tienda manda sobre el del catálogo si es más
// reciente que la última actualización del catálogo de ese súper.
const catalogTs = (store) => Date.parse(getCatalog().stores?.[store]?.updatedAt || 0) || 0;
const fresher = (m, store) => m && m.ts > catalogTs(store);

export function productPrice(p) {
  if (!p) return null;
  const m = getDoc('prices', productPriceId(p));
  if (p.p != null && !fresher(m, p.s)) return { price: p.p, source: 'catalog' };
  return m ? { price: m.price, source: 'manual', ts: m.ts, by: m.by } : null;
}
export function setProductPrice(p, price) {
  if (price == null || Number.isNaN(price)) return del('prices', productPriceId(p));
  put('prices', { id: productPriceId(p), store: p.s, pid: p.id, name: p.n, price });
}

// Precio de un elemento de la lista en un súper concreto.
export function priceFor(item, store) {
  const st = storeById[store];
  const manual = manualPrice(item, store);
  if (st?.catalog) {
    const { p, auto } = productFor(item, store);
    if (manual && (p?.p == null || fresher(manual, store))) return { price: manual.price, product: p, auto, source: 'manual', ts: manual.ts };
    if (st.priced && p?.p != null) return { price: p.p, product: p, auto, source: 'catalog' };
    if (manual) return { price: manual.price, product: p, auto, source: 'manual', ts: manual.ts };
    return { price: null, product: p, auto, source: null };
  }
  return { price: manual?.price ?? null, product: mainProduct(item), auto: false, source: manual ? 'manual' : null, ts: manual?.ts };
}

export function listCost(items, store) {
  let total = 0,
    found = 0,
    auto = 0;
  for (const i of items) {
    const r = priceFor(i, store);
    if (r.price != null) {
      total += r.price * (i.qty || 1);
      found++;
      if (r.auto && r.source === 'catalog') auto++;
    }
  }
  return { store, total, found, missing: items.length - found, auto, count: items.length };
}

export function compareStores(items, storeIds) {
  if (getCatalog().status !== 'ready') return [];
  return STORES.filter((s) => storeIds.includes(s.id)).map((s) => listCost(items, s.id));
}

// Mejor combinación: cada producto en el súper donde sale más barato.
export function bestSplit(items, storeIds) {
  let total = 0;
  const per = {};
  for (const i of items) {
    let best = null;
    for (const s of storeIds) {
      const r = priceFor(i, s);
      if (r.price != null && (!best || r.price < best.price)) best = { ...r, store: s };
    }
    if (best) {
      total += best.price * (i.qty || 1);
      per[best.store] = (per[best.store] || 0) + 1;
    }
  }
  return { total, per };
}

// ------------------------------------------------------------ cerrar compra
export function finishTrip(store, items) {
  const bought = items.filter((i) => i.done);
  if (!bought.length) return null;
  const lines = bought.map((i) => {
    const r = priceFor(i, store);
    return {
      name: r.product && !r.auto ? r.product.n : i.name,
      generic: i.name,
      cat: i.cat,
      qty: i.qty || 1,
      price: r.price,
      pid: r.product?.id,
      img: r.product?.img,
      links: i.links,
    };
  });
  const total = lines.reduce((a, l) => a + (l.price || 0) * l.qty, 0);
  const trip = put('trips', { store, date: Date.now(), total, lines, created: Date.now() });
  for (const i of bought) {
    del('items', i.id);
    const h = i.pantryId ? getDoc('pantry', i.pantryId) : findHabitual(i);
    if (h) patch('pantry', h.id, { status: 'ok', lastBought: Date.now(), timesBought: (h.timesBought || 0) + 1 });
  }
  return trip;
}

export function repeatTrip(trip) {
  for (const l of trip.lines) addToList({ name: l.generic || l.name, cat: l.cat, links: l.links || {}, qty: l.qty });
}
