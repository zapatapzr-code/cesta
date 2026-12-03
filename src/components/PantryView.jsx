import { useMemo, useState, useEffect } from 'preact/hooks';
import { useCol, useSettings, put, del, patch, getCol } from '../lib/db.js';
import { useCatalog, search, productFor, findMatches, makeProbe, inferCategory } from '../lib/catalog.js';
import { setPantryStatus, itemKey, priceFor } from '../lib/actions.js';
import { STORES } from '../lib/stores.js';
import { Thumb, Empty, CatEmoji, toast, Sheet, StoreBadge } from './ui.jsx';
import { ProductPicker } from './ProductSheet.jsx';
import { IconTrash, IconPlus, IconSwap, IconSearch } from './icons.jsx';
import { cls, timeAgo, vibrate, euro, tokens } from '../lib/util.js';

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
  const [editId, setEditId] = useState(null);
  const [adding, setAdding] = useState(false);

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
          <p class="hint">Cuando algo se acabe, márcalo en 🔴 o 🟡 y se añade solo a la lista. Al terminar la compra vuelve a 🟢. Toca un producto para editarlo.</p>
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
          <button class="btn soft mt" disabled={cat.status !== 'ready'} onClick={() => setAdding(true)}>
            <IconPlus size={18} /> Añadir un producto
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
                  <div class="grow item-text tappable" onClick={() => setEditId(h.id)}>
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
          <button class="btn primary" disabled={cat.status !== 'ready'} onClick={() => setAdding(true)}>
            <IconPlus size={18} /> Añadir producto
          </button>
          <button class="btn soft" onClick={() => setKit(true)}>
            ✨ Básicos
          </button>
        </div>
      )}
      <KitSheet open={kit} onClose={() => setKit(false)} />
      <AddHabitualSheet open={adding} onClose={() => setAdding(false)} onCreated={(id) => setEditId(id)} />
      <HabitualSheet id={editId} onClose={() => setEditId(null)} />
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

// --------------------------------------------------- añadir un habitual nuevo
// Se escribe el nombre y se elige un producto del catálogo (queda enlazado en
// ese súper) o se guarda tal cual, como nombre genérico ("Fruta de temporada").
function AddHabitualSheet({ open, onClose, onCreated }) {
  const settings = useSettings();
  const [q, setQ] = useState('');
  useEffect(() => {
    if (open) setQ('');
  }, [open]);
  const results = useMemo(() => {
    if (!open || q.trim().length < 2) return [];
    const home = search({ q, stores: [settings.homeStore], limit: 12 }).items;
    const rest = search({ q, limit: 12 }).items.filter((p) => p.s !== settings.homeStore);
    return [...home, ...rest].slice(0, 20);
  }, [q, open]);

  const create = (doc) => {
    const key = itemKey(doc.name);
    const dup = getCol('pantry').find((h) => itemKey(h.name) === key);
    if (dup) {
      toast(`«${dup.name}» ya está en casa`);
      onClose();
      onCreated(dup.id);
      return;
    }
    const d = put('pantry', { status: 'ok', created: Date.now(), ...doc });
    toast(`${doc.name} → En casa`);
    onClose();
    onCreated(d.id);
  };
  const name = q.trim().charAt(0).toUpperCase() + q.trim().slice(1);

  return (
    <Sheet open={open} onClose={onClose} title="Nuevo producto de casa" full>
      <div class="search-input">
        <IconSearch size={20} />
        <input value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder="Ej: leche sin lactosa, kiwis, suavizante…" autoFocus />
      </div>
      {name.length >= 2 && (
        <button
          class="btn soft full mt"
          onClick={() => {
            const t = tokens(name);
            create({ name, cat: inferCategory(t[0]) || results[0]?.c || 'otros', links: {} });
          }}
        >
          <IconPlus size={18} /> Añadir «{name}» sin elegir producto
        </button>
      )}
      <div class="pick-list">
        {results.map((p) => (
          <button class="cmp-row" key={p.id} onClick={() => create({ name: p.n, cat: p.c, links: { [p.s]: p.id } })}>
            <Thumb p={p} size={52} />
            <div class="grow left">
              <div class="clamp2">{p.n}</div>
              <div class="muted small">
                <StoreBadge id={p.s} /> {p.f}
              </div>
            </div>
            {p.p != null && <div class="strong">{euro(p.p)}</div>}
          </button>
        ))}
        {q.trim().length < 2 && <p class="muted center pad">Escribe el producto que queréis tener siempre en casa.</p>}
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------ editar un habitual
function HabitualSheet({ id, onClose }) {
  const pantry = useCol('pantry');
  useCol('prices');
  const cat = useCatalog();
  const settings = useSettings();
  const h = pantry.find((x) => x.id === id);
  const [last, setLast] = useState(null);
  const [pickStore, setPickStore] = useState(null);
  useEffect(() => {
    if (h) setLast(h);
  }, [h]);
  const it = h || last;
  if (!it) return <Sheet open={false} onClose={onClose} />;

  const update = (changes) => {
    patch('pantry', it.id, changes);
    // El elemento pendiente en la lista que viene de este habitual se actualiza igual.
    const inList = getCol('items').find((i) => !i.done && i.pantryId === it.id);
    if (inList && (changes.name || changes.cat || changes.links)) patch('items', inList.id, changes);
  };
  const stores = STORES.filter((s) => s.catalog && (settings.compareStores.includes(s.id) || s.id === settings.homeStore));

  return (
    <>
      <Sheet open={!!h} onClose={onClose} title="Producto de casa">
        <div class="form">
          <label class="field">
            <span>Nombre</span>
            <input class="input" value={it.name} onChange={(e) => e.currentTarget.value.trim() && update({ name: e.currentTarget.value.trim() })} />
          </label>
          <label class="field">
            <span>Categoría</span>
            <select class="input select" value={it.cat || 'otros'} onChange={(e) => update({ cat: e.currentTarget.value })}>
              {(cat.categories || []).map((c) => (
                <option value={c.id} key={c.id}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </select>
          </label>
          <div class="field">
            <span>¿Hay en casa?</span>
            <div class="status-toggle wide">
              {STATUS.map(([sid, label, emoji]) => (
                <button key={sid} class={cls('st', sid, it.status === sid && 'on')} onClick={() => setPantryStatus(it, sid)}>
                  {emoji} {label}
                </button>
              ))}
            </div>
          </div>
          <h4 class="section-title">Producto en cada súper</h4>
          {stores.map((s) => {
            const r = priceFor(it, s.id);
            return (
              <button class="store-line" key={s.id} onClick={() => setPickStore(s.id)}>
                <StoreBadge id={s.id} />
                <Thumb p={r.product} cat={it.cat} size={40} />
                <span class="grow left">
                  <span class="clamp1 block">{r.product ? r.product.n : it.links?.[s.id] === 'none' ? 'No lo compramos aquí' : 'Sin equivalente · toca para elegir'}</span>
                  {r.product && <span class={cls('small', r.auto ? 'warn' : 'muted')}>{r.auto ? 'Sugerido · toca para elegir' : r.product.f}</span>}
                </span>
                {r.price != null && <b>{euro(r.price)}</b>}
                <IconSwap size={18} class="muted" />
              </button>
            );
          })}
          <button
            class="btn danger full mt"
            onClick={() => {
              if (!confirm(`¿Quitar «${it.name}» de los productos de casa?`)) return;
              del('pantry', it.id);
              toast('Quitado de casa');
              onClose();
            }}
          >
            <IconTrash size={18} /> Ya no lo tenemos siempre
          </button>
          {it.lastBought && <p class="muted small center">Comprado por última vez {timeAgo(it.lastBought)}</p>}
        </div>
      </Sheet>
      <ProductPicker
        open={!!pickStore}
        store={pickStore}
        item={it}
        onClose={() => setPickStore(null)}
        onPick={(p) => {
          update({ links: { ...(it.links || {}), [pickStore]: p ? p.id : 'none' } });
          setPickStore(null);
        }}
      />
    </>
  );
}
