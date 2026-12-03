export function normalize(s = '') {
  return String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ,. ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'en', 'y', 'a', 'al', 'para', 'por', 'o', 'u', 'tipo', 'formato', 'pack', 'bandeja', 'paquete', 'bote', 'botella', 'brik', 'lata', 'tarro', 'garrafa', 'bolsa', 'caja', 'malla', 'aprox', 'pieza', 'granel', 'unidad', 'unidades', 'ud', 'uds']);
const UNIT_RE = /^\d+([.,]\d+)?(kg|g|gr|grs|l|ml|cl|ud|uds|x)?$|^(kg|g|gr|l|ml|cl|x)$/;

export const stem = (t) => (t.length > 4 && t.endsWith('es') && /[rnld]es$/.test(t) ? t.slice(0, -2) : t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t);

export function tokens(s, brands) {
  return normalize(s)
    .replace(/[,.]/g, ' ')
    .split(' ')
    .filter((t) => t && !STOP.has(t) && !UNIT_RE.test(t) && !(brands && brands.has(t)))
    .map(stem);
}

const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
export const euro = (n) => (n == null || Number.isNaN(n) ? '—' : eur.format(n));

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function randomCode(len = 8) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const a = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(a, (x) => abc[x % abc.length]).join('');
}

export function timeAgo(ts) {
  if (!ts) return '';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'ahora';
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  if (d < 7) return `hace ${d} día${d > 1 ? 's' : ''}`;
  return new Date(ts).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

export const fmtDate = (ts, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Date(ts).toLocaleDateString('es-ES', opts);

export function vibrate(ms = 10) {
  try {
    navigator.vibrate?.(ms);
  } catch {}
}

export const cls = (...a) => a.filter(Boolean).join(' ');

// Cantidad en unidades base (g o ml) a partir de "1 kg", "6 x 200 ml", etc.
export function parseQty(text = '') {
  const t = normalize(text).replace(',', '.');
  const m = t.match(/(?:(\d+)\s?x\s?)?(\d+(?:\.\d+)?)\s?(kg|g|gr|l|ml|cl)\b/);
  if (!m) return null;
  const mult = m[1] ? +m[1] : 1;
  const v = +m[2];
  const f = { kg: 1000, g: 1, gr: 1, l: 1000, ml: 1, cl: 10 }[m[3]];
  return mult * v * f;
}
