import { Fragment } from 'preact';
import { useMemo, useState, useEffect } from 'preact/hooks';
import { useCol, useSettings, patch } from '../lib/db.js';
import { useCatalog } from '../lib/catalog.js';
import { priceFor, toggleDone, setQty, finishTrip, linkProduct, setManualPrice, addToList } from '../lib/actions.js';
import { storeById, PRICED_STORES } from '../lib/stores.js';
import { Thumb, Sheet, Stepper, toast, StoreBadge, Empty } from './ui.jsx';
import { ProductPicker } from './ProductSheet.jsx';
import { IconBack, IconCheck, IconSwap, IconPlus } from './icons.jsx';
import { euro, cls, vibrate } from '../lib/util.js';
import { prefetchImages } from '../lib/offline.js';

export function ShopMode({ store, go }) {
  const s = storeById[store];
  const items = useCol('items');
  useCol('prices');
  const cat = useCatalog();
  const settings = useSettings();
  const [pick, setPick] = useState(null);
  const [priceFor_, setPriceFor] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [showDone, setShowDone] = useState(true);

  // Precarga las fotos para tenerlas aunque no haya cobertura dentro.
  useEffect(() => {
    if (cat.status !== 'ready') return;
    prefetchImages(items.map((i) => priceFor(i, store).product?.img).filter(Boolean));
  }, [cat.status, items.length]);

  const rows = useMemo(
    () =>
      items.map((i) => {
        const r = priceFor(i, store);
        const p = r.product;
        // Orden de pasillo: el de la categoría del súper; si no, categoría unificada.
        const order = s.catalog && p ? p.o : (cat.categories || []).findIndex((c) => c.id === i.cat) * 1000;
        const aisle = s.catalog && p ? p.sc : cat.catById[i.cat]?.name || 'Otros';
        return { i, r, p, order, aisle };
      }),
    [items, store, cat.status],
  );
  const pending = rows.filter((x) => !x.i.done).sort((a, b) => a.order - b.order);
  const done = rows.filter((x) => x.i.done);
  const total = done.reduce((a, x) => a + (x.r.price || 0) * (x.i.qty || 1), 0);
  const pct = rows.length ? Math.round((done.length / rows.length) * 100) : 0;

  let lastAisle = null;
  return (
    <div class="shop" style={{ '--sc': s.color }}>
      <header class="shop-head">
        <button class="icon-btn light" onClick={() => go('lista')} aria-label="Volver">
          <IconBack />
        </button>
        <div class="grow">
          <div class="shop-title">{s.name}</div>
          <div class="shop-sub">{settings.addresses[store] || s.address}</div>
        </div>
        <div class="shop-total">
          <div class="small">En el carro</div>
          <b>{euro(total)}</b>
        </div>
      </header>
      <div class="shop-progress">
        <div style={{ width: `${pct}%` }} />
      </div>
      <div class="shop-body">
        {!s.priced && (
          <div class="hint">
            {s.catalog
              ? `${s.name} no publica sus precios online. Al coger cada producto, toca «Apuntar precio»: queda guardado para los dos y la comparativa lo usará las próximas veces.`
              : `${s.name} no publica su catálogo online: verás la foto de referencia de otro súper. Apunta el precio que veas y la comparativa lo tendrá en cuenta.`}
          </div>
        )}
        {!rows.length && <Empty emoji="🛒" title="No hay nada en la lista" text="Vuelve y añade productos." />}
        {pending.map(({ i, r, p, aisle }) => {
          const head = aisle !== lastAisle ? aisle : null;
          lastAisle = aisle;
          return (
            <Fragment key={i.id}>
              {head && <h4 class="aisle">{head}</h4>}
              <ShopCard
                i={i}
                r={r}
                p={p}
                store={s}
                onToggle={() => {
                  vibrate(20);
                  toggleDone(i);
                }}
                onSwap={() => setPick(i)}
                onPrice={() => setPriceFor(i)}
              />
            </Fragment>
          );
        })}
        {pending.length === 0 && rows.length > 0 && (
          <div class="all-done">
            <div class="big-emoji">🎉</div>
            <h3>¡Lo tenéis todo!</h3>
          </div>
        )}
        {done.length > 0 && (
          <>
            <h4 class="aisle done-title" onClick={() => setShowDone(!showDone)}>
              En el carro ({done.length}) {showDone ? '▾' : '▸'}
            </h4>
            {showDone &&
              done.map(({ i, r, p }) => (
                <ShopCard key={i.id} i={i} r={r} p={p} store={s} onToggle={() => toggleDone(i)} onSwap={() => setPick(i)} onPrice={() => setPriceFor(i)} />
              ))}
          </>
        )}
        <QuickAddShop />
      </div>
      <footer class="shop-foot">
        <button class="btn primary full big" disabled={!done.length} onClick={() => setConfirm(true)}>
          Terminar compra · {euro(total)}
        </button>
      </footer>

      <ProductPicker
        open={!!pick}
        store={store}
        item={pick}
        onClose={() => setPick(null)}
        onPick={(p) => {
          linkProduct(pick, store, p ? p.id : 'none');
          setPick(null);
        }}
      />
      <PriceSheet item={priceFor_} store={store} onClose={() => setPriceFor(null)} />
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="Terminar compra">
        <div class="form">
          <div class="summary-total">
            <span class="muted">Total estimado</span>
            <b>{euro(total)}</b>
          </div>
          <p class="muted small">
            {done.length} producto{done.length > 1 ? 's' : ''} comprado{done.length > 1 ? 's' : ''} en {s.name}.
            {pending.length > 0 && ` Los ${pending.length} que faltan se quedan en la lista.`} Los habituales se marcarán como «hay en casa».
          </p>
          <button
            class="btn primary full big"
            onClick={() => {
              finishTrip(store, items);
              setConfirm(false);
              toast('Compra guardada en el historial 🧾');
              go('historial');
            }}
          >
            Guardar en el historial
          </button>
        </div>
      </Sheet>
    </div>
  );
}

function ShopCard({ i, r, p, store, onToggle, onSwap, onPrice }) {
  const ref = !store.catalog && p; // foto de referencia de otro súper
  return (
    <div class={cls('shop-card', i.done && 'is-done')} onClick={onToggle}>
      <div class="shop-img">
        <Thumb p={p} cat={i.cat} size={96} />
        {ref && (
          <span class="ref-badge">
            <StoreBadge id={p.s} />
          </span>
        )}
        <span class={cls('check big', i.done && 'on')}>
          <IconCheck size={20} stroke={3} />
        </span>
      </div>
      <div class="grow shop-info">
        <div class="shop-name">{p && store.catalog ? p.n : i.name}</div>
        {p && store.catalog && p.n !== i.name && <div class="muted small clamp1">Lista: {i.name}</div>}
        {p?.f && store.catalog && <div class="muted small">{p.f}</div>}
        {i.note && <div class="note small">📝 {i.note}</div>}
        {!store.priced && r.price == null && <RefPrice i={i} />}
        <div class="shop-row">
          <span class="shop-price">
            {r.price != null ? (
              euro(r.price)
            ) : (
              <button
                class="btn soft sm"
                onClick={(e) => {
                  e.stopPropagation();
                  onPrice();
                }}
              >
                € Apuntar precio
              </button>
            )}
            {r.auto && r.source === 'catalog' && <span class="tag warn">sugerido</span>}
            {r.source === 'manual' && <span class="tag">apuntado</span>}
          </span>
          <Stepper small value={i.qty || 1} onChange={(v) => setQty(i, v)} />
        </div>
        <div class="shop-actions" onClick={(e) => e.stopPropagation()}>
          {store.catalog && (
            <button class="link-btn" onClick={onSwap}>
              <IconSwap size={14} /> Otro producto
            </button>
          )}
          <button class="link-btn" onClick={onPrice}>
            € Precio real
          </button>
        </div>
      </div>
    </div>
  );
}

function PriceSheet({ item, store, onClose }) {
  const [v, setV] = useState('');
  useEffect(() => {
    if (item) setV(priceFor(item, store).price ?? '');
  }, [item]);
  return (
    <Sheet open={!!item} onClose={onClose} title="Precio en tienda">
      {item && (
        <form
          class="form"
          onSubmit={(e) => {
            e.preventDefault();
            setManualPrice(item, store, v === '' ? null : parseFloat(String(v).replace(',', '.')));
            toast('Precio guardado');
            onClose();
          }}
        >
          <p>
            <b>{item.name}</b>
          </p>
          <input class="input big-input" inputMode="decimal" value={v} onInput={(e) => setV(e.currentTarget.value)} placeholder="0,00 €" autoFocus />
          <p class="muted small">Se guarda para los dos y se usa en la comparativa de este súper.</p>
          <button class="btn primary full">Guardar</button>
        </form>
      )}
    </Sheet>
  );
}

function QuickAddShop() {
  const [q, setQ] = useState('');
  return (
    <form
      class="shop-add"
      onSubmit={(e) => {
        e.preventDefault();
        if (!q.trim()) return;
        addToList({ name: q.trim(), cat: 'otros' });
        setQ('');
      }}
    >
      <IconPlus size={18} />
      <input value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder="¿Algo que no estaba en la lista?" />
    </form>
  );
}

// Precio orientativo: lo más barato de los súpers con precio automático.
function RefPrice({ i }) {
  let best = null;
  for (const st of PRICED_STORES) {
    const r = priceFor(i, st.id);
    if (r.price != null && (!best || r.price < best.price)) best = { ...r, store: st };
  }
  if (!best) return null;
  return (
    <div class="muted small">
      Referencia: {euro(best.price)} en {best.store.short}
    </div>
  );
}
