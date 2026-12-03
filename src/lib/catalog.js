import { useEffect, useState } from 'preact/hooks';
import { normalize, tokens, parseQty } from './util.js';
import { BRAND_WORDS, ALCAMPO_IMG } from './stores.js';

const state = {
  status: 'idle',
  products: [],
  byId: new Map(),
  categories: [],
  catById: {},
  stores: {},
  updatedAt: null,
  error: null,
};
const subs = new Set();
const emit = () => subs.forEach((f) => f({ ...state }));

export function getCatalog() {
  return state;
}

export async function loadCatalog() {
  if (state.status === 'loading' || state.status === 'ready') return;
  state.status = 'loading';
  emit();
  try {
    const res = await fetch(`${(import.meta.env?.BASE_URL ?? './')}data/catalog.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const byStore = {};
    for (const p of data.products) {
      if (p.s === 'alcampo' && p.img && !p.img.startsWith('http')) p.img = `${ALCAMPO_IMG}${p.img}/300x300.jpg`;
      if (p.s === 'alcampo' && !p.url) p.url = `https://www.compraonline.alcampo.es/search?q=${encodeURIComponent(p.n)}`;
      const brandish = new Set([...BRAND_WORDS, ...normalize(p.b || '').split(' ').filter(Boolean)]);
      p._k = normalize(`${p.n} ${p.b || ''}`); // texto de búsqueda
      p._t = tokens(p.n, brandish); // tokens "de producto" sin marca ni tamaño
      p._q = parseQty(`${p.f} ${p.n}`);
      // Índice invertido por súper y palabra, para buscar equivalentes rápido.
      const idx = (byStore[p.s] ||= new Map());
      for (const t of new Set(p._t)) (idx.get(t) || idx.set(t, []).get(t)).push(p);
    }
    state.index = byStore;
    state.products = data.products;
    state.byId = new Map(data.products.map((p) => [p.id, p]));
    state.categories = data.categories;
    state.catById = Object.fromEntries(data.categories.map((c) => [c.id, c]));
    state.stores = data.stores;
    state.updatedAt = data.updatedAt;
    state.status = 'ready';
  } catch (e) {
    state.status = 'error';
    state.error = e.message;
  }
  emit();
}

export function useCatalog() {
  const [s, set] = useState({ ...state });
  useEffect(() => {
    subs.add(set);
    loadCatalog();
    return () => subs.delete(set);
  }, []);
  return s;
}

// ------------------------------------------------------------------ búsqueda
export function search({ q = '', cat = null, stores = null, sort = 'relevance', limit = 60, offers = false }) {
  const qn = normalize(q);
  const qt = qn.split(' ').filter(Boolean);
  const out = [];
  for (const p of state.products) {
    if (cat && p.c !== cat) continue;
    if (stores && stores.length && !stores.includes(p.s)) continue;
    if (offers && !p.pp && !p.promo) continue;
    let score = 0;
    if (qt.length) {
      let ok = true;
      for (const t of qt) {
        let i = p._k.indexOf(t);
        let pen = 0;
        if (i < 0) {
          // tolera plurales/singulares: "macarrones" ⇢ "macarron", "tomates" ⇢ "tomate"
          for (const v of [t.replace(/es$/, ''), t.replace(/s$/, '')]) {
            if (v.length > 2 && v !== t && (i = p._k.indexOf(v)) >= 0) break;
          }
          pen = 1;
        }
        if (i < 0) {
          ok = false;
          break;
        }
        score += (i === 0 ? 6 : p._k[i - 1] === ' ' ? 3 : 0.5) - pen;
      }
      if (!ok) continue;
      if (p._k.startsWith(qn)) score += 8;
      score -= p._k.length / 25; // a igualdad, el nombre más simple
    }
    out.push([score, p]);
  }
  const by = {
    relevance: (a, b) => b[0] - a[0] || a[1].o - b[1].o,
    price: (a, b) => (a[1].p ?? 1e9) - (b[1].p ?? 1e9),
    unit: (a, b) => (a[1].pu ?? 1e9) - (b[1].pu ?? 1e9),
    name: (a, b) => a[1].n.localeCompare(b[1].n, 'es'),
  }[sort];
  out.sort(qt.length || sort !== 'relevance' ? by : (a, b) => a[1].o - b[1].o);
  return { total: out.length, items: out.slice(0, limit).map((x) => x[1]) };
}

// ------------------------------------------------- equivalentes entre súpers
const QUALIFIERS = new Set(
  'codorniz chocolate sorpresa macho humedo humedas descafeinado descafeinada vegetales vegetal infantil kids bebe viaje frito fritas polvo molido granulado deshidratado sustituto vegano vegana ecologico ecologica'.split(' '),
);

function similarity(a, b) {
  // a, b: objetos con _t (tokens), c (categoría), _q (cantidad)
  if (!a._t.length || !b._t.length) return 0;
  const B = new Set(b._t);
  let common = 0;
  for (const t of a._t) if (B.has(t)) common++;
  if (!common) return 0;
  // Cobertura de lo buscado (pesa más) y de lo encontrado.
  // (Los nombres de Alcampo son largos y descriptivos: su longitud pesa menos.)
  const wb = b.s === 'alcampo' ? 0.35 : 0.4;
  let s = (common / a._t.length) * 0.6 + (common / b._t.length) * wb;
  // La primera palabra suele ser el tipo de producto ("Leche…", "Huevos…").
  if (a._t[0] === b._t[0]) s += 0.35;
  else if (B.has(a._t[0])) s += 0.05;
  else s -= 0.3;
  // Palabras que convierten el producto en otro distinto ("huevos de codorniz",
  // "papel higiénico húmedo", "café descafeinado"…): solo si se pidieron.
  for (const t of b._t) if (QUALIFIERS.has(t) && !a._t.includes(t)) s -= 0.4;
  if (a.c && a.c === b.c) s += 0.2;
  else if (a.c && b.c) s -= 0.5; // otra categoría: casi nunca es lo mismo
  if (a._q && b._q) {
    const r = a._q / b._q;
    if (r > 0.66 && r < 1.5) s += 0.15;
    else if (r < 0.3 || r > 3) s -= 0.1;
  }
  return s;
}

// Categoría más habitual de los productos cuyo tipo (primera palabra) es `head`.
const catGuess = new Map();
export function inferCategory(head) {
  if (!head) return null;
  if (catGuess.has(head)) return catGuess.get(head);
  const count = {};
  for (const store of ['mercadona', 'aldi', 'dia'])
    for (const p of state.index?.[store]?.get(head) || []) if (p._t[0] === head) count[p.c] = (count[p.c] || 0) + 1;
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  catGuess.set(head, best);
  return best;
}

export function makeProbe(name, cat) {
  const t = tokens(name, BRAND_WORDS);
  return { _t: t, c: cat && cat !== 'otros' ? cat : inferCategory(t[0]), _q: parseQty(name) };
}

const matchCache = new Map();
export function findMatches(probe, store, n = 6) {
  const key = `${probe.id || probe._t.join(' ') + '|' + probe.c + '|' + probe._q}>${store}`;
  const hit = matchCache.get(key);
  if (hit && hit.n >= n) return hit.out.slice(0, n);
  // Candidatos: productos del súper que comparten alguna palabra.
  const idx = state.index?.[store];
  const cand = new Set();
  if (idx) for (const t of probe._t) for (const p of idx.get(t) || []) cand.add(p);
  const res = [];
  for (const p of cand) {
    if (p.id === probe.id) continue;
    const s = similarity(probe, p);
    if (s >= 0.6) res.push([s, p]);
  }
  res.sort((a, b) => b[0] - a[0] || (a[1].p ?? 1e9) - (b[1].p ?? 1e9));
  // Entre los casi igual de parecidos y de tamaño similar, primero el más
  // barato por kilo/litro: así un súper con muchas marcas (Alcampo) no sale
  // caro en la comparativa solo porque se eligió una marca premium.
  if (res.length > 1) {
    const [top, ref] = res[0];
    // Tamaño parecido al del más parecido (o, sin tamaño, precio no mucho mayor).
    const near = (p) => (ref._q && p._q ? p._q / ref._q > 0.5 && p._q / ref._q < 2 : (p.p ?? 0) <= (ref.p ?? 0) * 1.5);
    const k = (p) => p.pu ?? p.p ?? 1e9;
    const tier = res.filter(([s, p]) => s >= top - 0.1 && near(p) && p.uf === ref.uf).sort((a, b) => k(a[1]) - k(b[1]));
    const inTier = new Set(tier);
    res.splice(0, res.length, ...tier, ...res.filter((r) => !inTier.has(r)));
  }
  const out = res.slice(0, Math.max(n, 6)).map(([score, p]) => ({ score, p }));
  matchCache.set(key, { n: Math.max(n, 6), out });
  return out.slice(0, n);
}

// Producto concreto de un súper para un elemento de la lista: el elegido por
// vosotros o, si no, el equivalente más parecido (marcado como sugerido).
export function productFor(item, store) {
  const id = item.links?.[store];
  if (id && state.byId.has(id)) return { p: state.byId.get(id), auto: false };
  if (id === 'none') return { p: null, auto: false };
  // Sondas en orden: producto elegido en un súper "tipo primero" (Mercadona,
  // Dia, ALDI), el nombre genérico de la lista y, por último, el de Alcampo
  // (sus nombres llevan marca y reclamos que confunden el emparejado).
  const linked = Object.values(item.links || {})
    .map((x) => state.byId.get(x))
    .filter(Boolean);
  const probes = [...linked.filter((p) => p.s !== 'alcampo'), makeProbe(item.name, item.cat), ...linked.filter((p) => p.s === 'alcampo')];
  for (const probe of probes) {
    const best = findMatches(probe, store, 1)[0];
    if (best) return { p: best.p, auto: true };
  }
  return { p: null, auto: true };
}

export function mainProduct(item) {
  for (const id of Object.values(item.links || {})) {
    const p = state.byId.get(id);
    if (p) return p;
  }
  return null;
}
