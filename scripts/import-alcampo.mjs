#!/usr/bin/env node
// Importa el catálogo de Alcampo (con precios) desde un CSV o JSON que
// hayáis sacado vosotros de compraonline.alcampo.es, y lo deja listo para la app.
//
//   npm run import-alcampo -- ~/Downloads/alcampo.csv
//
// Columnas que se usan (el resto se ignora):
//   id, nombre, marca, formato, precio, precio_unidad, unidad_precio,
//   oferta, imagen, categoria, subcategoria
//
// Escribe data/alcampo.json (lo que se guarda en el repo y reutiliza el
// workflow semanal) y actualiza public/data/catalog.json al momento.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapCategory } from './categories.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ALCAMPO_FILE = join(ROOT, 'data/alcampo.json');
const CATALOG = join(ROOT, 'public/data/catalog.json');
const IMG_RE = /\/images-v3\/[^/]+\/([0-9a-f-]{36})\//i;

// Subcategorías de Alcampo que las reglas generales no saben colocar.
const SUB_CAT = {
  'lavado de ropa': 'limpieza',
  antimosquitos: 'limpieza',
  'droguería ecológica y sostenible': 'limpieza',
  'conservación de alimentos y moldes': 'limpieza',
  'tortillas de patata': 'preparados',
  'ensaladas refrigeradas': 'preparados',
  'gazpachos, salmorejos y cremas': 'preparados',
  'arroces y pastas': 'preparados',
  'platos internacionales': 'preparados',
  'otras especialidades': 'preparados',
  'margarinas y otros untables': 'lacteos',
  'preparado lácteo': 'lacteos',
  'batidos, horchatas y bebidas frías de café': 'bebidas',
  'preparación postres': 'despensa',
  'semillas y otros cereales': 'despensa',
  'sin gluten apto celíacos': 'despensa',
  tortitas: 'desayuno',
};
// En estas secciones mezcladas manda el nombre del producto.
const BY_NAME = /ecol[oó]gic|vegan|stock fuera/i;

// Secciones de Alcampo que no son de la compra semanal.
const SKIP_SUB = /^(cunas|bebé a bordo|paseo del bebé|tronas|entretenimiento del bebé|equipamiento del bebé|puericultura|accesorios para bebé)/i;

const round2 = (n) => Math.round(n * 100) / 100;
const num = (v) => {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).replace(/\s|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

// --------------------------------------------------------------- lectura
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') field += '"', i++;
        else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === sep) row.push(field), (field = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field), rows.push(row), (row = []), (field = '');
    } else field += c;
  }
  if (field || row.length) row.push(field), rows.push(row);
  const head = rows.shift().map((h) => h.trim().toLowerCase());
  return rows.filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

export function parseInput(text) {
  const t = text.trimStart();
  if (t[0] === '[' || t[0] === '{') {
    const j = JSON.parse(t);
    if (Array.isArray(j)) {
      if (Array.isArray(j[0])) return j.slice(1).map((r) => Object.fromEntries(j[0].map((h, i) => [h, r[i]])));
      return j;
    }
    const head = j.head || j.values?.[0];
    const rows = j.rows || j.values?.slice(1);
    if (head && rows) return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
    if (Array.isArray(j.products)) return j.products;
    throw new Error('JSON con un formato que no reconozco');
  }
  return parseCSV(text);
}

// ----------------------------------------------------------- limpieza
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const SIZE_TAIL = /[\s,]*(?:(?:botella|bote|lata|brik|garrafa|paquete|bolsa|tarro|bandeja|pack|caja|tarrina|envase|frasco|tubo)\s+)?(?:de\s+)?(?:\d+\s*x\s*)?\d+(?:[.,]\d+)?\s*(?:kg|kilos?|g|gr|grs|gramos|l|lt|litros?|ml|cl|uds?|unidades|u)\.?\s*$/i;

const GENERIC_BRAND = /^(fruta|frutas|hortaliza|hortalizas|verdura|verduras|mis frutas seleccionadas|mis verduras seleccionadas|carne|pescado|marisco|sin marca|varios)$/i;
const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function cleanName(name, brand) {
  let n = String(name).replace(/\s+/g, ' ').trim();
  let b = String(brand || '').trim();
  if (GENERIC_BRAND.test(b)) b = '';
  // La marca propia aparece como "AUCHAN …" aunque la marca sea "Producto Alcampo".
  n = n.replace(/^AUCHAN\s+/, '');
  if (!b) {
    const m = n.match(/^((?:[A-ZÁÉÍÓÚÑÜ0-9&'.-]{2,}\s)+)(?=[A-ZÁÉÍÓÚÑ][a-záéíóúñü])/);
    if (m && !/^\d/.test(m[1])) (b = m[1].trim()), (n = n.slice(m[1].length));
  }
  const original = n;
  // "KOIPESOL Aceite de girasol 1 l." → "Aceite de girasol Koipesol" (la marca, al final, como en los demás súpers)
  if (b) n = n.replace(new RegExp(`(^|[\\s.])${escapeRe(b)}(?=[\\s.,-]|$)`, 'gi'), ' ');
  // Restos en mayúsculas al principio ("KOIPESOL ASUA Aceite…" → "Aceite…")
  n = n.replace(/^[\s.]*((?:[A-ZÁÉÍÓÚÑÜ0-9&'´.-]{2,}\s)+)(?=[A-ZÁÉÍÓÚÑ][a-záéíóúñü])/, ' ');
  n = n.replace(/\s+/g, ' ').replace(/[\s.,-]+$/, '').trim();
  for (let i = 0; i < 2; i++) n = n.replace(/\s*\+\s*\d+\s*(g|ml|%)?\s*(gratis)?$/i, '').replace(SIZE_TAIL, '').replace(/[\s.,-]+$/, '');
  if (n.length < 3) n = original.replace(SIZE_TAIL, '').replace(/[\s.,]+$/, '');
  n = n.charAt(0).toUpperCase() + n.slice(1);
  const bt = b ? titleCase(b) : '';
  return { n: bt ? `${n} ${bt}` : n, b: bt || undefined };
}

// "5000ml" → "5 l" · "500g" → "500 g" · "6x33cl" → "6 x 33 cl"
function cleanFormat(f) {
  const s = String(f || '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  const m = s.match(/^(\d+(?:[.,]\d+)?)\s*(ml|g|kg|l|cl|ud|uds)$/i);
  if (!m) return s.replace(/(\d)\s*x\s*(\d)/i, '$1 x $2').replace(/(\d)(?=[a-z])/gi, '$1 ');
  const v = num(m[1]);
  const u = m[2].toLowerCase();
  const fmt = (x) => String(round2(x)).replace('.', ',');
  if (u === 'ml' && v >= 1000) return `${fmt(v / 1000)} l`;
  if (u === 'g' && v >= 1000) return `${fmt(v / 1000)} kg`;
  return `${fmt(v)} ${u === 'uds' ? 'ud' : u}`;
}

// precio por unidad de referencia, en las unidades que usa la app (kg, L, ud…)
function unitPrice(pu, unit) {
  const v = num(pu);
  if (v == null) return {};
  const u = String(unit || '').toLowerCase().replace('€/', '').trim();
  const map = { kg: ['kg', 1], l: ['L', 1], '100 ml': ['L', 10], '100ml': ['L', 10], '100 g': ['kg', 10], '100g': ['kg', 10], g: ['kg', 1000], ml: ['L', 1000], ud: ['ud', 1], docena: ['docena', 1], m: ['m', 1] };
  const [uf, k] = map[u] || [u || 'ud', 1];
  return { pu: round2(v * k), uf };
}

// Solo promociones que cambian el precio (no "Novedad", "Envío gratis"…)
function cleanPromo(o) {
  const parts = String(o || '')
    .split('|')
    .map((s) => s.trim())
    // las de "solo online" no valen en la tienda física
    .filter((s) => /folleto|dto|descuento|%|unidad|2x1|3x2|oferta|ahorra|precio/i.test(s) && !/env[ií]o|stock|novedad|online/i.test(s))
    .map((s) =>
      s
        .replace(/Producto en Folleto \((\d\d\/\d\d)\/\d\d_(\d\d\/\d\d)\/\d\d\)/i, 'Folleto hasta el $2')
        .replace(/\s*\((\d\d\/\d\d)\/\d\d_(\d\d\/\d\d)\/\d\d\)/, ' (hasta el $2)'),
    );
  return [...new Set(parts)].join(' · ') || undefined;
}

function category(sub, parent, section, name) {
  const fixed = SUB_CAT[String(sub).toLowerCase()];
  if (fixed) return fixed;
  if (BY_NAME.test(sub) || BY_NAME.test(parent)) {
    const byName = mapCategory(name, '');
    if (byName !== 'otros') return byName;
  }
  let c = mapCategory(sub, parent);
  if (c === 'otros' && section) c = mapCategory(section, '');
  if (c === 'otros') c = mapCategory(name, ''); // ecológicos, veganos… por el nombre
  return c;
}

export function toProducts(records) {
  const get = (r, ...ks) => {
    for (const k of ks) if (r[k] != null && r[k] !== '') return r[k];
    return '';
  };
  const out = [];
  const seen = new Set();
  records.forEach((r, i) => {
    const id = String(get(r, 'id', 'sku', 'productId')).trim();
    const name = get(r, 'nombre', 'name');
    const p = num(get(r, 'precio', 'price'));
    const parent = get(r, 'categoria', 'category');
    const sub = get(r, 'subcategoria', 'subcategory');
    if (!id || !name || p == null || seen.has(id) || SKIP_SUB.test(sub)) return;
    seen.add(id);
    const { n, b } = cleanName(name, get(r, 'marca', 'brand'));
    const img = (String(get(r, 'imagen', 'image')).match(IMG_RE) || [])[1] || get(r, 'imagen', 'image');
    out.push({
      id: 'l' + id,
      s: 'alcampo',
      n,
      b,
      f: cleanFormat(get(r, 'formato', 'format')),
      p: round2(p),
      ...unitPrice(get(r, 'precio_unidad', 'unitPrice'), get(r, 'unidad_precio', 'unit')),
      promo: cleanPromo(get(r, 'oferta', 'promo')),
      c: category(sub, parent, r.seccion, n),
      sc: sub || parent,
      o: i,
      img,
    });
  });
  return out;
}

// Productos importados guardados en data/alcampo.json (los usa scrape.mjs).
export async function loadAlcampoImport() {
  try {
    return JSON.parse(await readFile(ALCAMPO_FILE, 'utf8'));
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ CLI
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const fecha = (process.argv.find((a) => a.startsWith('--fecha=')) || '').slice(8);
  if (!file) {
    console.error('Uso: npm run import-alcampo -- ruta/al/archivo.csv|json [--fecha=AAAA-MM-DD]');
    process.exit(1);
  }
  const products = toProducts(parseInput(await readFile(file, 'utf8')));
  if (products.length < 100) throw new Error(`Solo ${products.length} productos válidos: revisa el archivo`);
  const importedAt = fecha ? new Date(fecha + 'T12:00:00').toISOString() : new Date().toISOString();
  await mkdir(dirname(ALCAMPO_FILE), { recursive: true });
  await writeFile(ALCAMPO_FILE, JSON.stringify({ importedAt, products }));

  const cat = JSON.parse(await readFile(CATALOG, 'utf8'));
  cat.products = [...cat.products.filter((p) => p.s !== 'alcampo'), ...products];
  cat.stores.alcampo = { count: products.length, updatedAt: importedAt, source: 'import' };
  await writeFile(CATALOG, JSON.stringify(cat));

  const byCat = {};
  for (const p of products) byCat[p.c] = (byCat[p.c] || 0) + 1;
  console.log(`✔ Alcampo: ${products.length} productos con precio`, byCat);
  console.log(`Guardado en ${ALCAMPO_FILE} y ${CATALOG}`);
}
