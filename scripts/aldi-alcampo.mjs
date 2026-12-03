// Extractores de ALDI y Alcampo.
//
// Solo se leen páginas que cada cadena invita a rastrear (robots.txt +
// sitemap) y con un agente identificado. No se suplanta a ningún navegador:
// si una web bloquea una ruta, se respeta.
import { mapCategory, normalize } from './categories.mjs';

const UA = 'CestaApp/1.0 (lista de la compra personal; actualizacion semanal)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round2 = (n) => (n == null || Number.isNaN(n) ? null : Math.round(n * 100) / 100);

async function getText(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      if (i >= tries) throw new Error(`${url}: ${e.message}`);
      await sleep(1000 * i * i);
    }
  }
}

// Cantidad base (g o ml) y unidad de referencia a partir de "1 l unidad", "6 x 200 ml"…
function qtyFrom(text = '') {
  const t = normalize(text).replace(/(\d),(\d)/g, '$1.$2');
  const m = t.match(/(?:(\d+)\s?x\s?)?(\d+(?:\.\d+)?)\s?(kg|g|gr|l|ml|cl)\b/);
  if (!m) return null;
  const v = (m[1] ? +m[1] : 1) * +m[2];
  const unit = m[3];
  if (unit === 'kg') return { base: v * 1000, uf: 'kg' };
  if (unit === 'l') return { base: v * 1000, uf: 'L' };
  if (unit === 'cl') return { base: v * 10, uf: 'L' };
  return { base: v, uf: unit === 'ml' ? 'L' : 'kg' };
}
const unitPrice = (price, text) => {
  const q = qtyFrom(text);
  return q && price ? { pu: round2((price * 1000) / q.base), uf: q.uf } : {};
};

// ---------------------------------------------------------------------- ALDI
// Las páginas de categoría de aldi.es (listadas en su sitemap) traen el
// surtido completo con precio vigente, formato, marca, foto y categoría.
const ALDI_SKIP = /\/productos\/(juguetes|bazar|marcas)(\/|\.html)/;

export async function scrapeAldi() {
  const xml = await getText('https://www.aldi.es/sitemaps/.aldi-nord-sitemap-pages.xml');
  const pages = [...xml.matchAll(/<loc>(https:\/\/www\.aldi\.es\/productos\/[^<]+)<\/loc>/g)]
    .map((m) => m[1])
    .filter((u) => !ALDI_SKIP.test(u) && u.split('/').length > 5); // solo subcategorías
  console.log(`ALDI: ${pages.length} páginas de categoría`);

  const products = new Map();
  let i = 0;
  for (const url of pages) {
    i++;
    let html;
    try {
      html = await getText(url);
    } catch (e) {
      console.warn(`  ! ${e.message}`);
      continue;
    }
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) continue;
    const state = JSON.parse(m[1])?.props?.pageProps?.algoliaState?.initialResults || {};
    for (const idx of Object.values(state))
      for (const res of idx.results || [])
        for (const [k, h] of (res.hits || []).entries()) {
          if (products.has(h.objectID) || !h.currentPrice?.priceValue) continue;
          const cats = (h.hierarchicalCategories?.lvl1 || []).find((c) => !/^Marcas/.test(c)) || '';
          const [parent, sub] = cats.split(' > ');
          const price = h.currentPrice.priceValue;
          const prev = h.currentPrice.strikePriceValue || h.currentPrice.oldPriceValue;
          const brand = (h.brandName || '').replace(/®|™/g, '').trim();
          const img = (h.assets || []).find((a) => a.type === 'primary')?.url;
          const name = brand && !normalize(h.name).includes(normalize(brand)) ? `${h.name} ${titleCase(brand)}` : h.name;
          products.set(h.objectID, {
            id: `a${h.objectID}`,
            s: 'aldi',
            n: name,
            b: brand ? titleCase(brand) : undefined,
            f: (h.salesUnit || '').replace(/\s*unidad$/, ''),
            p: round2(price),
            ...unitPrice(price, `${h.salesUnit} ${h.name}`),
            pp: prev && prev > price ? round2(prev) : undefined,
            c: mapCategory(sub || '', parent || ''),
            sc: sub || parent || 'Aldi',
            o: i * 1000 + k,
            img: img ? `${img}?wid=300&hei=300&fit=fit,1&fmt=jpg&qlt=75` : '',
            url: `https://www.aldi.es/producto/${h.productSlug}.html`,
          });
        }
    if (i % 25 === 0) console.log(`  · ${i}/${pages.length}`);
    await sleep(400);
  }
  return [...products.values()].filter((p) => p.c !== 'otros');
}

const titleCase = (s) =>
  s
    .toLowerCase()
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase())
    .trim();

// ------------------------------------------------------------------- Alcampo
// Alcampo publica en su sitemap ~97.000 productos (nombre y foto), pero
// bloquea a los clientes automáticos en las páginas con precio. Así que:
//   · tomamos nombre + foto del sitemap,
//   · nos quedamos con lo que es de súper (alimentación, droguería, higiene…)
//     emparejándolo con el catálogo de las otras cadenas, que además da la
//     categoría y los equivalentes,
//   · y el precio lo apuntáis en la tienda desde la app.
// Textil, electrónica, juguetes, papelería, muebles…: no es compra de súper.
const NOT_GROCERY = new RegExp(
  '\\b(' +
    'talla|tallas|pijama|sujetador|braga|calcetin|calcetines|camiseta|pantalon|body|bodies|chaqueta|abrigo|zapatilla|zapato|bota|botas|vestido|falda|' +
    'leggins|bañador|bikini|ropa interior|calzoncillo|boxer|in extenso|juego|juguete|puzzle|muñeca|peluche|lego|playmobil|consola|nintendo|playstation|xbox|' +
    'movil|smartphone|tablet|portatil|ordenador|televisor|smart tv|auricular|altavoz|cable|cargador|usb|hdmi|bateria externa|ram|gb|tb|' +
    'impresora|cartucho|toner|boligrafo|rotulador|cuaderno|libreta|sobres|carpeta|archivador|papeleria|mochila|estuche|maleta|' +
    'sofa|silla|mesa|estanteria|colchon|almohada|sabana|edredon|toalla|cortina|alfombra|lampara|bombilla|' +
    'sarten|olla|cazo|cuchillo|vajilla|vaso|taza|plato llano|bicicleta|patinete|neumatico|aceite motor|anticongelante|herramienta|taladro|tornillo|' +
    'bandai|zuru|mattel|hasbro|famosa|clementoni|goliath|educa|cefa toys|imc toys|simba|spin master|vtech|fisher price|excavacion|figuras|coleccionables|sorpresas|disfraz|pegamento|tech deck|mario bros|disney|marvel|para el coche|libro|novela|dvd|blu ray|maceta|semillas para plantar|tierra universal|abono|barbacoa de|tienda de campaña|hinchable' +
  ')\\b',
);

function nameFromSlug(slug) {
  let n = decodeURIComponent(slug)
    .replace(/(\d)-(\d)/g, '$1,$2')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  n = n.replace(/\b(\d+(?:,\d+)?) (g|gr|kg|ml|cl|l|uds?|unidades)\b/gi, '$1 $2');
  return n.charAt(0).toUpperCase() + n.slice(1);
}

const STOP = new Set('de del la el los las con en y a al para por o sin tipo formato pack bandeja paquete bote botella brik lata tarro garrafa bolsa caja malla aprox pieza unidad unidades ud uds x'.split(' '));
const toks = (s) =>
  normalize(s)
    .split(' ')
    .filter((t) => t.length > 1 && !STOP.has(t) && !/^\d/.test(t))
    .map((t) => (t.length > 4 && /[rnld]es$/.test(t) ? t.slice(0, -2) : t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t));

export async function scrapeAlcampo(otherProducts) {
  const index = await getText('https://www.compraonline.alcampo.es/sitemaps/sitemap_index.xml');
  const maps = [...index.matchAll(/<loc>([^<]*sitemap-products[^<]*)<\/loc>/g)].map((m) => m[1]);
  const raw = [];
  for (const url of maps) {
    const xml = await getText(url);
    for (const m of xml.matchAll(/<url>\s*<loc>[^<]*\/products\/([^<]+)\/(\d+)<\/loc>(?:\s*<image:image>\s*<image:loc>([^<]+)<\/image:loc>)?/g)) {
      raw.push({ slug: m[1], id: m[2], img: m[3] });
    }
    await sleep(500);
  }
  console.log(`Alcampo: ${raw.length} productos en el sitemap`);

  // Referencias: Mercadona y ALDI nombran "tipo de producto primero"
  // ("Leche semidesnatada…"), así que su primera palabra es el tipo.
  const refs = otherProducts.filter((p) => p.s === 'mercadona' || p.s === 'aldi');
  const df = new Map();
  const ref = refs.map((p) => {
    const t = [...new Set(toks(p.n))];
    for (const x of t) df.set(x, (df.get(x) || 0) + 1);
    return { p, t, head: toks(p.n)[0] };
  });
  const N = ref.length;
  const idf = (t) => Math.log(1 + N / (df.get(t) || 0.5));
  const inv = new Map();
  ref.forEach((r, i) => r.t.forEach((t) => (inv.get(t) || inv.set(t, []).get(t)).push(i)));

  const out = [];
  for (const r of raw) {
    const name = nameFromSlug(r.slug);
    const nn = normalize(name);
    if (NOT_GROCERY.test(nn)) continue;
    const t = [...new Set(toks(name))];
    const T = new Set(t);
    const known = t.filter((x) => df.has(x));
    if (!known.length) continue;
    const cand = new Map();
    for (const x of known) for (const i of inv.get(x)) cand.set(i, (cand.get(i) || 0) + idf(x));
    const mine = known.reduce((a, x) => a + idf(x), 0);
    let best = null;
    let bestScore = 0;
    for (const [i, common] of cand) {
      if (!T.has(ref[i].head)) continue; // el tipo de producto debe coincidir
      const total = ref[i].t.reduce((a, x) => a + idf(x), 0);
      const sc = common / Math.max(total, mine);
      if (sc > bestScore) {
        bestScore = sc;
        best = ref[i].p;
      }
    }
    if (!best || bestScore < 0.3 || best.c === 'otros') continue;
    out.push({
      id: `l${r.id}`,
      s: 'alcampo',
      n: name,
      f: (name.match(/(\d+(?:,\d+)?\s?(?:x\s?\d+(?:,\d+)?\s?)?(?:kg|g|gr|l|ml|cl|uds?|unidades)\b.*)$/i) || [])[1] || '',
      p: null,
      c: best.c,
      sc: best.sc,
      // Foto compacta: la app reconstruye la URL completa.
      img: r.img ? r.img.replace(/^.*\/images-v3\/[^/]+\/([^/]+)\/.*$/, '$1') : '',
    });
  }
  // Orden aproximado de pasillos: por categoría y subcategoría de la referencia.
  out.sort((a, b) => a.c.localeCompare(b.c) || a.sc.localeCompare(b.sc) || a.n.localeCompare(b.n, 'es'));
  out.forEach((p, i) => (p.o = i));
  return out;
}
