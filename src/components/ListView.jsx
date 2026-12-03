import { useMemo, useState, useEffect } from 'preact/hooks';
import { useCol, useSettings, getSettings, del } from '../lib/db.js';
import { useCatalog, search, productFor, mainProduct, makeProbe, findMatches, getCatalog } from '../lib/catalog.js';
import { addToList, setQty, toggleDone, clearDone, compareStores, bestSplit, priceFor, linkProduct, setManualPrice, manualPrice, findHabitual, toggleHabitual, fromProduct, itemKey } from '../lib/actions.js';
import { STORES, storeById } from '../lib/stores.js';
import { Thumb, StoreDot, StoreBadge, Avatar, Empty, Stepper, Sheet, toast, CatEmoji } from './ui.jsx';
import { ProductPicker } from './ProductSheet.jsx';
import { IconPlus, IconCheck, IconCart, IconChevron, IconStar, IconTrash, IconSwap, IconSparkle } from './icons.jsx';
import { euro, cls, normalize, vibrate, timeAgo } from '../lib/util.js';

export function ListView({ go, openProduct }) {
  const items = useCol('items');
  const members = useCol('members');
  useCol('prices');
  const cat = useCatalog();
  const settings = useSettings();
  const [editing, setEditing] = useState(null);
  const [picking, setPicking] = useState(false);

  const pending = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  const colorOf = (name) => members.find((m) => m.name === name)?.color || (name === settings.me.name ? settings.me.color : '#9aa0a6');

  const groups = useMemo(() => {
    const g = {};
    for (const i of pending) (g[i.cat || 'otros'] ||= []).push(i);
    const order = (cat.categories || []).map((c) => c.id);
    return Object.entries(g).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }, [items, cat.status]);

  return (
    <div class="view">
      <header class="page-head">
        <div>
          <h1>Lista</h1>
          <p class="muted">
            {pending.length ? `${pending.length} producto${pending.length > 1 ? 's' : ''} por comprar` : 'Todo comprado'}
          </p>
        </div>
      </header>

      <QuickAdd openProduct={openProduct} />

      {pending.length > 0 && cat.status === 'ready' && <CompareCard items={pending} onShop={() => setPicking(true)} />}

      {!items.length && (
        <Empty emoji="🧺" title="La lista está vacía" text="Escribe arriba lo que necesitáis, busca en el catálogo o marca en «En casa» lo que se os acaba.">
          <button class="btn soft" onClick={() => go('casa')}>
            Ir a «En casa»
          </button>
        </Empty>
      )}

      {groups.map(([c, list]) => (
        <section class="group" key={c}>
          <h4 class="group-title">
            <CatEmoji cat={c} /> {cat.catById[c]?.name || 'Otros'}
            <span class="count">{list.length}</span>
          </h4>
          <div class="card list-card">
            {list
              .sort((a, b) => (a.created || 0) - (b.created || 0))
              .map((i) => (
                <ItemRow key={i.id} item={i} store={settings.homeStore} color={colorOf(i.by)} onOpen={() => setEditing(i.id)} />
              ))}
          </div>
        </section>
      ))}

      {done.length > 0 && (
        <section class="group">
          <h4 class="group-title">
            <span class="cat-emoji">✅</span> En el carro
            <span class="count">{done.length}</span>
            <button class="link-btn" onClick={() => clearDone()}>
              Quitar de la lista
            </button>
          </h4>
          <div class="card list-card done">
            {done.map((i) => (
              <ItemRow key={i.id} item={i} store={settings.homeStore} color={colorOf(i.by)} onOpen={() => setEditing(i.id)} />
            ))}
          </div>
        </section>
      )}

      {pending.length > 0 && (
        <button class="fab" onClick={() => setPicking(true)}>
          <IconCart size={20} /> Ir a comprar
        </button>
      )}

      <ItemSheet id={editing} onClose={() => setEditing(null)} />
      <StorePickerSheet
        open={picking}
        items={pending}
        onClose={() => setPicking(false)}
        onPick={(s) => {
          setPicking(false);
          go(`super/${s}`);
        }}
      />
    </div>
  );
}

function ItemRow({ item, store, color, onOpen }) {
  const r = priceFor(item, store);
  const p = r.product || mainProduct(item);
  return (
    <div class={cls('item-row', item.done && 'is-done')} onClick={onOpen}>
      <button
        class={cls('check', item.done && 'on')}
        aria-label={item.done ? 'Desmarcar' : 'Marcar como comprado'}
        onClick={(e) => {
          e.stopPropagation();
          vibrate(12);
          toggleDone(item);
        }}
      >
        <IconCheck size={16} stroke={3} />
      </button>
      <Thumb p={p} cat={item.cat} size={44} />
      <div class="grow item-text">
        <div class="item-name">{item.name}</div>
        <div class="item-sub">
          <span class="by-dot" style={{ background: color }} title={`Añadido por ${item.by}`} />
          {r.price != null ? (
            <span>
              {euro(r.price)} <span class="muted">en {storeById[store]?.short}</span>
            </span>
          ) : (
            <span class="muted">{item.by ? `${item.by} · ${timeAgo(item.ts)}` : timeAgo(item.ts)}</span>
          )}
          {item.note && <span class="note">· {item.note}</span>}
        </div>
      </div>
      {!item.done && <Stepper small value={item.qty || 1} onChange={(v) => setQty(item, v)} />}
    </div>
  );
}

// ---------------------------------------------------------------- añadir
function QuickAdd({ openProduct }) {
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState(false);
  const pantry = useCol('pantry');
  const settings = useSettings();
  const nq = normalize(q);
  const sugg = useMemo(() => {
    if (nq.length < 2) return { habits: [], products: [] };
    const habits = pantry.filter((h) => normalize(h.name).includes(nq)).slice(0, 3);
    const products = search({ q, limit: 8, stores: null }).items;
    return { habits, products };
  }, [nq]);

  const addFree = () => {
    const name = q.trim();
    if (!name) return;
    const best = search({ q: name, limit: 1, stores: [settings.homeStore] }).items[0];
    addToList({ name: name.charAt(0).toUpperCase() + name.slice(1), cat: best?.c || 'otros' });
    vibrate(15);
    setQ('');
  };

  return (
    <div class={cls('quick-add', focus && nq.length >= 2 && 'open')}>
      <form
        class="qa-form"
        onSubmit={(e) => {
          e.preventDefault();
          addFree();
        }}
      >
        <IconPlus class="qa-icon" />
        <input
          value={q}
          onInput={(e) => setQ(e.currentTarget.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 200)}
          placeholder="Añadir: leche, tomates, detergente…"
          enterkeyhint="done"
          aria-label="Añadir producto"
        />
        {q && (
          <button type="submit" class="btn primary sm">
            Añadir
          </button>
        )}
      </form>
      {focus && nq.length >= 2 && (
        <div class="qa-sugg">
          <button class="sugg free" onMouseDown={(e) => e.preventDefault()} onClick={addFree}>
            <span class="sugg-ico">✏️</span>
            <span class="grow left">
              Añadir «<b>{q.trim()}</b>»
            </span>
          </button>
          {sugg.habits.map((h) => (
            <button
              class="sugg"
              key={h.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                addToList({ name: h.name, cat: h.cat, links: h.links, pantryId: h.id });
                setQ('');
              }}
            >
              <span class="sugg-ico">⭐</span>
              <span class="grow left">{h.name}</span>
              <span class="muted small">habitual</span>
            </button>
          ))}
          {sugg.products.map((p) => (
            <div class="sugg" key={p.id}>
              <button class="sugg-main" onMouseDown={(e) => e.preventDefault()} onClick={() => openProduct(p)}>
                <Thumb p={p} size={40} />
                <span class="grow left sugg-text">
                  <span class="clamp2">{p.n}</span>
                  <span class="sugg-meta">
                    <StoreBadge id={p.s} /> <span class="muted clamp1">{p.f}</span>
                  </span>
                </span>
                <span class="strong">{euro(p.p)}</span>
              </button>
              <button
                class="icon-btn add"
                aria-label="Añadir"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  addToList(fromProduct(p));
                  vibrate(15);
                  toast(`Añadido: ${p.n}`);
                  setQ('');
                }}
              >
                <IconPlus size={18} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------- comparar totales
function CompareCard({ items, onShop }) {
  const settings = useSettings();
  const rows = compareStores(items, settings.compareStores);
  const valid = rows.filter((r) => r.found);
  const best = valid.length ? valid.reduce((a, b) => (b.found > a.found || (b.found === a.found && b.total < a.total) ? b : a)) : null;
  const split = bestSplit(items, settings.compareStores);
  const [open, setOpen] = useState(false);
  return (
    <div class="card compare">
      <div class="compare-head" onClick={() => setOpen(!open)}>
        <div>
          <div class="eyebrow">¿Dónde sale más barato?</div>
          {best && (
            <div class="compare-best">
              <StoreDot id={best.store} size={10} /> {storeById[best.store].name} · <b>{euro(best.total)}</b>
            </div>
          )}
        </div>
        <IconChevron class={cls('chev', open && 'rot')} />
      </div>
      <div class="compare-bars">
        {rows.map((r) => {
          const max = Math.max(...rows.map((x) => x.total)) || 1;
          return (
            <div class={cls('cbar', best?.store === r.store && 'best')} key={r.store} onClick={onShop}>
              <div class="cbar-top">
                <span>
                  <StoreDot id={r.store} /> {storeById[r.store].short}
                </span>
                <b>{r.found ? euro(r.total) : '—'}</b>
              </div>
              <div class="cbar-track">
                <div class="cbar-fill" style={{ width: `${(r.total / max) * 100}%`, background: storeById[r.store].color }} />
              </div>
              <div class="cbar-sub muted">
                {r.found}/{r.count} con precio
                {!storeById[r.store].priced && r.found < r.count && ' · apunta precios en tienda'}
              </div>
            </div>
          );
        })}
      </div>
      {open && (
        <div class="compare-more">
          <p>
            <IconSparkle size={16} /> Comprando cada cosa donde es más barata: <b>{euro(split.total)}</b>{' '}
            <span class="muted">
              ({Object.entries(split.per)
                .map(([s, n]) => `${n} en ${storeById[s].short}`)
                .join(', ')}
              )
            </span>
          </p>
          <p class="muted small">
            Los productos sin elegir en un súper se comparan con su equivalente más parecido. Tócalos en la lista para fijar el que
            compráis.
          </p>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------- elegir súper
export function StorePickerSheet({ open, items, onClose, onPick }) {
  const settings = useSettings();
  const rows = open ? compareStores(items, STORES.map((s) => s.id)) : [];
  return (
    <Sheet open={open} onClose={onClose} title="¿En qué súper estás?">
      <div class="store-pick">
        {STORES.map((s) => {
          const r = rows.find((x) => x.store === s.id);
          return (
            <button class="store-option" key={s.id} style={{ '--sc': s.color }} onClick={() => onPick(s.id)}>
              <span class="store-logo">{s.name.charAt(0)}</span>
              <span class="grow left">
                <b>{s.name}</b>
                <span class="muted small block">{settings.addresses[s.id] || s.address}</span>
              </span>
              <span class="right">
                {r?.found ? <b>{euro(r.total)}</b> : <span class="muted small">sin precios</span>}
                {r && <span class="muted small block">{r.found}/{r.count}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------- editar elemento
function ItemSheet({ id, onClose }) {
  const items = useCol('items');
  useCol('pantry');
  useCol('prices');
  const settings = useSettings();
  const item = items.find((i) => i.id === id);
  const [pickStore, setPickStore] = useState(null);
  const [last, setLast] = useState(null);
  useEffect(() => {
    if (item) setLast(item);
  }, [item]);
  const it = item || last;
  if (!it) return <Sheet open={false} onClose={onClose} />;
  const habitual = !!findHabitual(it);
  return (
    <>
      <Sheet open={!!item} onClose={onClose} title="Editar">
        <div class="form">
          <label class="field">
            <span>Nombre</span>
            <input class="input" value={it.name} onChange={(e) => updateItem(it, { name: e.currentTarget.value })} />
          </label>
          <div class="row gap">
            <label class="field grow">
              <span>Nota</span>
              <input class="input" value={it.note || ''} placeholder="Ej: la de oferta, maduros…" onChange={(e) => updateItem(it, { note: e.currentTarget.value })} />
            </label>
            <label class="field">
              <span>Cantidad</span>
              <Stepper value={it.qty || 1} onChange={(v) => setQty(it, v)} />
            </label>
          </div>
          <h4 class="section-title">Producto en cada súper</h4>
          {STORES.filter((s) => settings.compareStores.includes(s.id) || s.priced).map((s) => {
            const r = priceFor(it, s.id);
            if (!s.catalog) {
              const m = manualPrice(it, s.id);
              return (
                <div class="store-line" key={s.id}>
                  <StoreBadge id={s.id} />
                  <span class="grow muted small">Precio apuntado a mano</span>
                  <input
                    class="input price-input"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    placeholder="€"
                    value={m?.price ?? ''}
                    onChange={(e) => setManualPrice(it, s.id, e.currentTarget.value === '' ? null : parseFloat(e.currentTarget.value))}
                  />
                </div>
              );
            }
            return (
              <div class="store-block" key={s.id}>
                <button class="store-line" onClick={() => setPickStore(s.id)}>
                  <StoreBadge id={s.id} />
                  <Thumb p={r.product} cat={it.cat} size={40} />
                  <span class="grow left">
                    <span class="clamp1 block">{r.product ? r.product.n : it.links?.[s.id] === 'none' ? 'No lo compramos aquí' : 'Sin equivalente · toca para elegir'}</span>
                    {r.product && (
                      <span class={cls('small', r.auto ? 'warn' : 'muted')}>{r.auto ? 'Sugerido · toca para elegir' : r.product.f}</span>
                    )}
                  </span>
                  {s.priced || r.price != null ? <b>{euro(r.price)}</b> : null}
                  <IconSwap size={18} class="muted" />
                </button>
                {!s.priced && r.product && (
                  <label class="store-price-row">
                    <span class="grow muted small">Precio en {s.name} (apuntado en tienda)</span>
                    <input
                      class="input price-input"
                      inputMode="decimal"
                      placeholder="€"
                      value={r.price ?? ''}
                      onChange={(e) => {
                        const v = e.currentTarget.value.replace(',', '.');
                        setManualPrice(it, s.id, v === '' ? null : parseFloat(v), r.product);
                      }}
                    />
                  </label>
                )}
              </div>
            );
          })}
          <div class="row gap mt">
            <button
              class={cls('btn soft grow', habitual && 'star-on')}
              onClick={() => toast(toggleHabitual(it) ? 'Guardado como habitual' : 'Ya no es habitual')}
            >
              <IconStar size={18} /> {habitual ? 'Es habitual' : 'Marcar habitual'}
            </button>
            <button
              class="btn danger"
              onClick={() => {
                del('items', it.id);
                onClose();
              }}
            >
              <IconTrash size={18} /> Quitar
            </button>
          </div>
          {it.by && (
            <p class="muted small center">
              Añadido por {it.by} · {timeAgo(it.created || it.ts)}
            </p>
          )}
        </div>
      </Sheet>
      <ProductPicker
        open={!!pickStore}
        store={pickStore}
        item={it}
        onClose={() => setPickStore(null)}
        onPick={(p) => {
          linkProduct(it, pickStore, p ? p.id : 'none');
          setPickStore(null);
        }}
      />
    </>
  );
}

import { patch } from '../lib/db.js';
function updateItem(it, changes) {
  patch('items', it.id, changes);
}
