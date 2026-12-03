import { useMemo, useState, useEffect } from 'preact/hooks';
import { Sheet, Thumb, Price, StoreBadge, Stepper, toast } from './ui.jsx';
import { IconStar, IconExternal, IconCart, IconCheck } from './icons.jsx';
import { findMatches, getCatalog, search } from '../lib/catalog.js';
import { CATALOG_STORES, storeById } from '../lib/stores.js';
import { addToList, fromProduct, findHabitual, toggleHabitual, productPrice, setProductPrice } from '../lib/actions.js';
import { useCol } from '../lib/db.js';
import { euro, cls, vibrate } from '../lib/util.js';

// Ficha de producto + mismo producto en los otros súpers.
export function ProductSheet({ product, onClose }) {
  const [p, setP] = useState(product);
  const [qty, setQty] = useState(1);
  useCol('pantry');
  useCol('prices');
  useEffect(() => {
    if (product) {
      setP(product);
      setQty(1);
    }
  }, [product]);

  const others = useMemo(() => {
    if (!p) return [];
    return CATALOG_STORES.filter((s) => s.id !== p.s).map((s) => ({ store: s, matches: findMatches(p, s.id, 4) }));
  }, [p]);

  if (!p) return <Sheet open={false} onClose={onClose} />;
  const cat = getCatalog().catById[p.c];
  const habitual = !!findHabitual(fromProduct(p));
  const all = [p, ...others.flatMap((o) => o.matches.map((m) => m.p))];
  const bestUnit = Math.min(...all.filter((x) => x.pu != null && x.uf === p.uf).map((x) => x.pu));

  return (
    <Sheet open={!!product} onClose={onClose}>
      <div class="pd">
        <div class="pd-img">
          <Thumb p={p} size={220} />
          {(p.pp || p.promo) && <span class="ribbon">Oferta</span>}
        </div>
        <div class="pd-meta">
          <StoreBadge id={p.s} />
          <span class="muted small">
            {cat?.emoji} {cat?.name} · {p.sc}
          </span>
        </div>
        <h2 class="pd-name">{p.n}</h2>
        {p.f && <p class="muted">{p.f}</p>}
        <Price p={p} big />
        {p.promo && <p class="promo">🏷️ {p.promo}</p>}
        {p.p == null && <ShelfPrice p={p} />}
        {p.was && (
          <p class={cls('small', p.was > p.p ? 'good' : 'bad')}>
            {p.was > p.p ? '↓ Ha bajado' : '↑ Ha subido'} desde {euro(p.was)} la semana pasada
          </p>
        )}

        <div class="pd-actions">
          <Stepper value={qty} onChange={(v) => setQty(Math.max(1, v))} />
          <button
            class="btn primary grow"
            onClick={() => {
              addToList({ ...fromProduct(p), qty });
              vibrate(15);
              toast(`Añadido: ${p.n}`);
              onClose();
            }}
          >
            <IconCart size={20} /> Añadir a la lista
          </button>
          <button
            class={cls('btn icon', habitual && 'star-on')}
            aria-label="Habitual"
            onClick={() => {
              const on = toggleHabitual(fromProduct(p));
              toast(on ? 'Guardado como habitual en «En casa»' : 'Ya no es habitual');
            }}
          >
            <IconStar />
          </button>
        </div>

        <h4 class="section-title">Comparar en otros súpers</h4>
        {others.map(({ store, matches }) => (
          <div class="cmp-store" key={store.id}>
            <div class="cmp-head">
              <StoreBadge id={store.id} />
              {!matches.length && <span class="muted small">Sin equivalente claro</span>}
            </div>
            {matches.map(({ p: m }) => (
              <button class="cmp-row" key={m.id} onClick={() => setP(m)}>
                <Thumb p={m} size={48} />
                <div class="grow left">
                  <div class="clamp2">{m.n}</div>
                  <div class="muted small">{m.f}</div>
                </div>
                <div class="right">
                  <div class={cls('strong', m.p != null && p.p != null && m.p < p.p && 'good')}>
                    {productPrice(m) ? euro(productPrice(m).price) : <span class="muted small">en tienda</span>}
                  </div>
                  {m.pu != null && (
                    <div class={cls('small', m.pu === bestUnit ? 'good strong' : 'muted')}>
                      {euro(m.pu)}/{m.uf}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        ))}
        {p.pu != null && p.pu === bestUnit && <p class="small good center">★ Es el más barato por {p.uf} de los comparados</p>}
        {p.url && (
          <a class="btn ghost full" href={p.url} target="_blank" rel="noopener">
            Ver en la web de {storeById[p.s].name} <IconExternal size={16} />
          </a>
        )}
      </div>
    </Sheet>
  );
}

// Selector de producto concreto de un súper para un elemento de la lista.
export function ProductPicker({ open, store, item, onPick, onClose }) {
  const [q, setQ] = useState('');
  useEffect(() => {
    if (open) setQ(item?.name || '');
  }, [open]);
  const results = useMemo(() => {
    if (!open || !store) return [];
    const r = search({ q, stores: [store], limit: 40 }).items;
    if (r.length || !item) return r;
    // Si el nombre literal no encuentra nada, tiramos de equivalentes.
    return findMatches({ _t: [], ...item, ...(getCatalog().byId.get(Object.values(item.links || {})[0]) || {}) }, store, 12).map((m) => m.p);
  }, [q, store, open]);
  const current = item?.links?.[store];
  return (
    <Sheet open={open} onClose={onClose} title={`Elegir en ${storeById[store]?.name || ''}`} full>
      <input class="input" value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder="Buscar producto…" autoFocus />
      <div class="pick-list">
        {results.map((p) => (
          <button class={cls('cmp-row', p.id === current && 'selected')} key={p.id} onClick={() => onPick(p)}>
            <Thumb p={p} size={52} />
            <div class="grow left">
              <div class="clamp2">{p.n}</div>
              <div class="muted small">{p.f}</div>
            </div>
            <div class="right">
              <div class="strong">{productPrice(p) ? euro(productPrice(p).price) : <span class="muted small">en tienda</span>}</div>
              {p.pu != null && (
                <div class="muted small">
                  {euro(p.pu)}/{p.uf}
                </div>
              )}
            </div>
            {p.id === current && <IconCheck class="good" />}
          </button>
        ))}
        {!results.length && <p class="muted center pad">No hay resultados en {storeById[store]?.name}.</p>}
        <button class="btn ghost full" onClick={() => onPick(null)}>
          No lo compro en este súper
        </button>
      </div>
    </Sheet>
  );
}

// Alcampo no publica precios online: se apuntan aquí y quedan para los dos.
function ShelfPrice({ p }) {
  const cur = productPrice(p);
  const [v, setV] = useState(cur?.price ?? '');
  useEffect(() => setV(productPrice(p)?.price ?? ''), [p.id]);
  return (
    <form
      class="shelf-price"
      onSubmit={(e) => {
        e.preventDefault();
        setProductPrice(p, v === '' ? null : parseFloat(String(v).replace(',', '.')));
        toast('Precio guardado para los dos');
      }}
    >
      <div class="grow">
        <b>¿Cuánto cuesta en {storeById[p.s].name}?</b>
        <div class="muted small">{cur ? `Apuntado por ${cur.by || 'vosotros'}` : 'Apúntalo cuando lo veas en la tienda.'}</div>
      </div>
      <input class="input price-input" inputMode="decimal" value={v} onInput={(e) => setV(e.currentTarget.value)} placeholder="€" />
      <button class="btn primary sm">OK</button>
    </form>
  );
}
