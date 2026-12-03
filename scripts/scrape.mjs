#!/usr/bin/env node
// Descarga el catálogo de los supermercados con datos públicos online y lo
// guarda en public/data/catalog.json. Pensado para ejecutarse una vez por
// semana (GitHub Actions) o a mano: `npm run scrape`.
//
//  - Mercadona: API pública de tienda.mercadona.es (almacén de Madrid "mad1").
//  - Dia: API pública de www.dia.es (catálogo online, con ofertas Club Dia).
//  - ALDI: páginas de categoría de aldi.es (precios nacionales).
//  - Alcampo: su web no deja leer precios a programas automáticos. Se usa el
//    catálogo con precios que importáis vosotros (data/alcampo.json, ver
//    scripts/import-alcampo.mjs). Si no existe, solo nombre y foto (sitemap).
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES, mapCategory } from './categories.mjs';
import { scrapeAldi, scrapeAlcampo } from './aldi-alcampo.mjs';
import { loadAlcampoImport } from './import-alcampo.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public/data/catalog.json');
const MERCADONA_WH = process.env.MERCADONA_WH || 'mad1';
const UA = 'CestaApp/1.0 (lista de la compra personal; actualizacion semanal)';
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round2 = (n) => (n == null || Number.isNaN(n) ? null : Math.round(n * 100) / 100);
const num = (v) => (v == null || v === '' ? null : parseFloat(String(v).trim()));

async function getJSON(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (i >= tries) throw new Error(`${url}: ${e.message}`);
      await sleep(800 * i * i);
    }
  }
}

// Ejecuta tareas con concurrencia limitada (para no saturar a nadie).
async function pool(items, size, fn) {
  const out = [];
  let idx = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (idx < items.length) {
        const i = idx++;
        out[i] = await fn(items[i], i);
        await sleep(150);
      }
    }),
  );
  return out;
}

const UNIT_LABEL = { kg: 'kg', KILO: 'kg', l: 'L', L: 'L', LITRO: 'L', ud: 'ud', UNIDAD: 'ud', m: 'm', dc: 'dosis', LAVADO: 'lavado' };

// ---------------------------------------------------------------- Mercadona
async function scrapeMercadona() {
  const base = 'https://tienda.mercadona.es/api';
  const root = await getJSON(`${base}/categories/?lang=es&wh=${MERCADONA_WH}`);
  const subs = [];
  for (const top of root.results) for (const c of top.categories) subs.push({ top, c });
  console.log(`Mercadona: ${subs.length} subcategorías`);

  const products = new Map();
  let order = 0;
  await pool(subs, 3, async ({ top, c }, i) => {
    const data = await getJSON(`${base}/categories/${c.id}/?lang=es&wh=${MERCADONA_WH}`);
    const groups = data.categories || [];
    groups.forEach((g, gi) => {
      for (const p of g.products || []) {
        if (products.has(p.id) || p.published === false) continue;
        const pi = p.price_instructions || {};
        const size = pi.unit_size ? `${String(pi.unit_size).replace('.', ',')} ${pi.size_format || ''}`.trim() : '';
        const format = [p.packaging, pi.is_pack && pi.total_units ? `${pi.total_units} x ${pi.unit_name || ''}` : '', size]
          .filter(Boolean)
          .join(' · ');
        const price = num(pi.unit_price);
        const prev = num(pi.previous_unit_price);
        products.set(p.id, {
          id: `m${p.id}`,
          s: 'mercadona',
          n: p.display_name,
          f: format,
          p: round2(price),
          pu: round2(num(pi.reference_price) ?? num(pi.bulk_price)),
          uf: UNIT_LABEL[pi.reference_format] || (pi.reference_format || '').toLowerCase(),
          pp: prev && price && prev > price ? round2(prev) : undefined,
          c: mapCategory(c.name, top.name),
          sc: c.name,
          o: i * 100 + gi,
          img: (p.thumbnail || '').replace('h=300&w=300', 'h=400&w=400'),
          url: p.share_url,
          approx: pi.approx_size || undefined,
        });
      }
    });
    order++;
    if (order % 20 === 0) console.log(`  · ${order}/${subs.length}`);
  });
  return [...products.values()];
}

// ---------------------------------------------------------------------- Dia
async function scrapeDia() {
  const base = 'https://www.dia.es/api/v1';
  const menu = await getJSON(
    `${base}/plp-insight/initial_analytics/charcuteria-y-quesos/jamon-cocido-lacon-fiambres-y-mortadela/c/L2001?navigation=L2001`,
  );
  const subs = [];
  for (const [l1id, l1] of Object.entries(menu.menu_analytics)) {
    const parent = (l1.parameter || '').replace(/^L1_/, '');
    for (const [l2id, l2] of Object.entries(l1.children || {})) {
      if (l2id === l1id) continue; // "todo X" duplica a los hijos
      subs.push({ id: l2id, path: l2.path, name: (l2.parameter || '').replace(/^L2_/, ''), parent });
    }
  }
  // Listas "transversales" (novedades, mejor valorados…) al final, para que
  // cada producto se quede con su categoría real.
  const generic = /novedad|valorad|seleccion|especialidad|oferta|destacad/;
  subs.sort((a, b) => generic.test(a.parent + a.name) - generic.test(b.parent + b.name));
  console.log(`Dia: ${subs.length} subcategorías`);

  const products = new Map();
  let done = 0;
  await pool(subs, 3, async (sub, i) => {
    for (let page = 1; page < 40; page++) {
      let data;
      try {
        data = await getJSON(`${base}/plp-back/reduced${sub.path}?navigation=${sub.id}&page=${page}`);
      } catch (e) {
        console.warn(`  ! ${sub.path}: ${e.message}`);
        break;
      }
      for (const [k, it] of (data.plp_items || []).entries()) {
        if (products.has(it.object_id)) continue;
        const pr = it.prices || {};
        const sizeMatch = it.display_name.match(/(\d+(?:[.,]\d+)?\s?(?:x\s?\d+(?:[.,]\d+)?\s?)?(?:kg|g|gr|l|ml|cl|uds?|unidades|lavados|rollos)\b.*)$/i);
        const promo = (it.promotions || [])[0];
        products.set(it.object_id, {
          id: `d${it.object_id}`,
          s: 'dia',
          n: it.display_name,
          b: it.brand || undefined,
          f: sizeMatch ? sizeMatch[1] : '',
          p: round2(pr.price),
          pu: round2(pr.price_per_unit),
          uf: UNIT_LABEL[pr.measure_unit] || (pr.measure_unit || '').toLowerCase(),
          pp: pr.strikethrough_price && pr.strikethrough_price > pr.price ? round2(pr.strikethrough_price) : undefined,
          promo: promo ? (promo.only_club_dia ? 'Club Dia · ' : '') + titleCase(promo.description) : undefined,
          c: mapCategory(sub.name, sub.parent),
          sc: capitalize(sub.name),
          o: i * 100 + Math.floor(k / 50),
          img: it.image ? `https://www.dia.es${it.image}?imwidth=300` : '', // versión ligera (~20 KB)
          url: `https://www.dia.es${it.url}`,
        });
      }
      const pg = data.pagination || {};
      if (!pg.total_pages || page >= pg.total_pages) break;
    }
    if (++done % 20 === 0) console.log(`  · ${done}/${subs.length}`);
  });
  return [...products.values()];
}

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const titleCase = (s = '') => capitalize(s.toLowerCase());

// ---------------------------------------------------------------------- main
// Alcampo va el último: usa los demás catálogos para clasificar sus productos.
const SCRAPERS = {
  mercadona: scrapeMercadona,
  dia: scrapeDia,
  aldi: scrapeAldi,
  alcampo: async () => {
    const imp = await loadAlcampoImport();
    if (imp?.products?.length) {
      alcampoInfo = { updatedAt: imp.importedAt, source: 'import' };
      return imp.products;
    }
    return scrapeAlcampo(result.products.filter((p) => p.s !== 'alcampo'));
  },
};
let alcampoInfo = null;
const NO_PRICE = new Set(['alcampo']);

let previous = null;
try {
  previous = JSON.parse(await readFile(OUT, 'utf8'));
} catch {}

const result = { updatedAt: new Date().toISOString(), stores: {}, categories: CATEGORIES, products: [] };
for (const [store, fn] of Object.entries(SCRAPERS)) {
  if (only && only !== store) {
    // Conserva lo anterior de los súpers no pedidos.
    const prev = previous?.products.filter((p) => p.s === store) || [];
    result.products.push(...prev);
    if (previous?.stores[store]) result.stores[store] = previous.stores[store];
    continue;
  }
  try {
    const t0 = Date.now();
    const list = (await fn()).filter((p) => p.n && (p.p != null || NO_PRICE.has(p.s)));
    result.products.push(...list);
    result.stores[store] = { count: list.length, updatedAt: result.updatedAt, ...(store === 'alcampo' && alcampoInfo) };
    console.log(`✔ ${store}: ${list.length} productos en ${Math.round((Date.now() - t0) / 1000)} s`);
  } catch (e) {
    // Si un súper falla, mantenemos sus datos de la semana anterior.
    console.error(`✘ ${store}: ${e.message}`);
    const prev = previous?.products.filter((p) => p.s === store) || [];
    result.products.push(...prev);
    if (previous?.stores[store]) result.stores[store] = { ...previous.stores[store], stale: true };
  }
}

// Histórico ligero de precios: guardamos el precio anterior si ha cambiado.
if (previous) {
  const old = new Map(previous.products.map((p) => [p.id, p.p]));
  for (const p of result.products) {
    const before = old.get(p.id);
    if (before != null && before !== p.p && !p.pp) p.was = before;
  }
}

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(result));
console.log(`Guardado ${result.products.length} productos en ${OUT}`);
