import { useMemo, useState } from 'preact/hooks';
import { useCol, useSettings, put, del } from '../lib/db.js';
import { useCatalog, search, productFor, findMatches, makeProbe } from '../lib/catalog.js';
import { setPantryStatus, itemKey } from '../lib/actions.js';
import { Thumb, Empty, CatEmoji, toast, Sheet } from './ui.jsx';
import { IconTrash } from './icons.jsx';
import { cls, timeAgo, vibrate } from '../lib/util.js';

const STATUS = [
  ['ok', 'Hay', '🟢'],
  ['low', 'Poco', '🟡'],
  ['out', 'Nada', '🔴'],
];

// Básicos para una pareja que estrena piso: [nombre en la lista, búsqueda]
const STARTER = [
  ['Leche', 'leche semidesnatada'],
  ['Huevos', 'huevos'],
  ['Pan de molde', 'pan de molde'],
  ['Aceite de oliva', 'aceite de oliva virgen extra'],
  ['Sal', 'sal fina'],
  ['Arroz', 'arroz redondo'],
  ['Pasta', 'macarron'],
  ['Tomate frito', 'tomate frito'],
  ['Atún en lata', 'atun claro aceite oliva'],
  ['Legumbres cocidas', 'garbanzos cocidos'],
  ['Café', 'cafe molido'],
  ['Yogures', 'yogur natural'],
  ['Queso en lonchas', 'queso lonchas tierno|queso lonchas|queso en lonchas'],
  ['Jamón cocido', 'jamon cocido'],
  ['Pechuga de pollo', 'pechuga pollo'],
  ['Plátanos', 'platano canarias|platano', 'fruta'],
  ['Tomates', 'tomate ensalada|tomate pera', 'fruta'],
  ['Cebollas', 'cebolla', 'fruta'],
  ['Patatas', 'patatas|patata', 'fruta'],
  ['Ajos', 'ajos|ajo', 'fruta'],
  ['Papel higiénico', 'papel higienico'],
  ['Papel de cocina', 'papel cocina'],
  ['Detergente ropa', 'detergente liquido'],
  ['Lavavajillas a mano', 'lavavajillas mano'],
  ['Bolsas de basura', 'bolsas basura'],
  ['Gel de ducha', 'gel de ducha|gel de baño|gel ducha', 'higiene'],
  ['Pasta de dientes', 'dentifrico|pasta de dientes'],
  ['Friegasuelos', 'friegasuelos|fregasuelos', 'limpieza'],
];

export function PantryView() {
  const pantry = useCol('pantry');
  const cat = useCatalog();
  const settings = useSettings();
  const [filter, setFilter] = useState('all');
  const [kit, setKit] = useState(false);

  const groups = useMemo(() => {
    const list = pantry.filter((h) => filter === 'all' || (filter === 'buy' ? h.status !== 'ok' : h.status === 'ok'));
    const g = {};
    for (const h of list) (g[h.cat || 'otros'] ||= []).push(h);
    const order = (cat.categories || []).map((c) => c.id);
    return Object.entries(g).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }, [pantry, filter, cat.status]);

  const needs = pantry.filter((h) => h.status !== 'ok').length;

  return (
    <div class="view">
      <header class="page-head">
        <div>
          <h1>En casa</h1>
          <p class="muted">
            {pantry.length ? `${pantry.length} habituales · ${needs} por reponer` : 'Vuestros productos de siempre'}
          </p>
        </div>
      </header>

      {pantry.length > 0 && (
        <>
          <p class="hint">Cuando algo se acabe, márcalo en 🔴 o 🟡 y se añade solo a la lista. Al terminar la compra vuelve a 🟢.</p>
          <div class="segmented">
            {[
              ['all', 'Todos'],
              ['buy', `Por reponer${needs ? ` (${needs})` : ''}`],
              ['ok', 'Hay'],
            ].map(([id, l]) => (
              <button key={id} class={cls(filter === id && 'active')} onClick={() => setFilter(id)}>
                {l}
              </button>
            ))}
          </div>
        </>
      )}

      {!pantry.length && (
        <Empty emoji="🏠" title="Aún no tenéis habituales" text="Marca con ★ los productos que compráis siempre, o empezad con un kit de básicos para el piso nuevo.">
          <button class="btn primary" disabled={cat.status !== 'ready'} onClick={() => setKit(true)}>
            ✨ Kit básico del primer piso
          </button>
        </Empty>
      )}

      {groups.map(([c, list]) => (
        <section class="group" key={c}>
          <h4 class="group-title">
            <CatEmoji cat={c} /> {cat.catById[c]?.name || 'Otros'}
          </h4>
          <div class="card list-card">
            {list
              .sort((a, b) => a.name.localeCompare(b.name, 'es'))
              .map((h) => (
                <div class={cls('pantry-row', `st-${h.status}`)} key={h.id}>
                  <Thumb p={productFor(h, settings.homeStore).p} cat={h.cat} size={44} />
                  <div class="grow item-text">
                    <div class="item-name">{h.name}</div>
                    <div class="item-sub muted">{h.lastBought ? `Comprado ${timeAgo(h.lastBought)}` : h.status === 'ok' ? 'En casa' : 'En la lista'}</div>
                  </div>
                  <div class="status-toggle">
                    {STATUS.map(([id, label]) => (
                      <button
                        key={id}
                        class={cls('st', id, h.status === id && 'on')}
                        onClick={() => {
                          vibrate(10);
                          setPantryStatus(h, id);
                          if (id !== 'ok' && h.status === 'ok') toast(`${h.name} → a la lista`);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </section>
      ))}

      {pantry.length > 0 && (
        <div class="row gap center-row mt">
          <button class="btn soft" onClick={() => setKit(true)}>
            ✨ Añadir básicos
          </button>
        </div>
      )}
      <KitSheet open={kit} onClose={() => setKit(false)} />
    </div>
  );
}

function KitSheet({ open, onClose }) {
  const pantry = useCol('pantry');
  const settings = useSettings();
  const have = new Set(pantry.map((h) => itemKey(h.name)));
  const [sel, setSel] = useState(() => new Set(STARTER.map((s) => s[0])));
  const options = useMemo(
    () =>
      open
        ? STARTER.filter(([n]) => !have.has(itemKey(n))).map(([name, q, c]) => {
            // Varias búsquedas alternativas separadas por "|"; primero en el súper habitual.
            const alts = q.split('|');
            // Mismo criterio que la comparativa: el equivalente más parecido y, entre iguales, el más barato.
            const home = alts.map((a) => findMatches(makeProbe(a, c), settings.homeStore, 1)[0]?.p).find(Boolean);
            const p = home || alts.map((a) => search({ q: a, stores: [settings.homeStore], limit: 1 }).items[0] || search({ q: a, limit: 1 }).items[0]).find(Boolean);
            return { name, p };
          })
        : [],
    [open],
  );
  return (
    <Sheet open={open} onClose={onClose} title="Kit básico del primer piso" full>
      <p class="muted small">Elegid lo que queráis tener siempre en casa. Podéis cambiar el producto concreto después.</p>
      <div class="kit-list">
        {options.map(({ name, p }) => (
          <label class="kit-row" key={name}>
            <input
              type="checkbox"
              checked={sel.has(name)}
              onChange={() => {
                const n = new Set(sel);
                n.has(name) ? n.delete(name) : n.add(name);
                setSel(n);
              }}
            />
            <Thumb p={p} size={40} />
            <span class="grow">
              <b>{name}</b>
              {p && <span class="muted small block clamp1">{p.n}</span>}
            </span>
          </label>
        ))}
        {!options.length && <p class="muted center">Ya tenéis todos los básicos 👌</p>}
      </div>
      <button
        class="btn primary full big"
        onClick={() => {
          let n = 0;
          for (const { name, p } of options)
            if (sel.has(name)) {
              put('pantry', { name, cat: p?.c || 'otros', links: p ? { [p.s]: p.id } : {}, status: 'ok', created: Date.now() });
              n++;
            }
          toast(`${n} habituales añadidos`);
          onClose();
        }}
      >
        Añadir seleccionados
      </button>
    </Sheet>
  );
}
