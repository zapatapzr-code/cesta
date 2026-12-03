import { useMemo, useState, useEffect, useRef } from 'preact/hooks';
import { useCatalog, search } from '../lib/catalog.js';
import { useCol } from '../lib/db.js';
import { CATALOG_STORES, PRICED_STORES, storeById } from '../lib/stores.js';
import { addToList, fromProduct, findHabitual, toggleHabitual } from '../lib/actions.js';
import { Thumb, Price, StoreBadge, StoreChip, toast, Empty } from './ui.jsx';
import { IconSearch, IconPlus, IconStar, IconX, IconTag } from './icons.jsx';
import { euro, cls, vibrate } from '../lib/util.js';

const SORTS = [
  ['relevance', 'Relevancia'],
  ['price', 'Precio'],
  ['unit', '€/kg·L'],
];

export function SearchView({ openProduct }) {
  const cat = useCatalog();
  useCol('pantry');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState(null);
  const [stores, setStores] = useState([]);
  const [sort, setSort] = useState('relevance');
  const [offers, setOffers] = useState(false);
  const [limit, setLimit] = useState(40);
  const [dq, setDq] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDq(q), 140);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => setLimit(40), [dq, category, stores, sort, offers]);

  const browsing = !dq && !category && !offers;
  const res = useMemo(
    () => (cat.status === 'ready' && !browsing ? search({ q: dq, cat: category, stores, sort, offers, limit }) : { total: 0, items: [] }),
    [cat.status, dq, category, stores.join(), sort, offers, limit],
  );

  // Lo más barato de cada súper dentro de los resultados (por €/unidad).
  const cheapest = useMemo(() => {
    if (!dq || res.total < 2) return [];
    const all = search({ q: dq, cat: category, stores, sort: 'unit', limit: 400 }).items;
    return PRICED_STORES.map((s) => all.find((p) => p.s === s.id && p.pu != null)).filter(Boolean);
  }, [res]);

  const toggleStore = (id) => setStores((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <div class="view">
      <header class="page-head">
        <div>
          <h1>Buscar</h1>
          <p class="muted">
            {cat.status === 'ready'
              ? `${cat.products.length.toLocaleString('es-ES')} productos · actualizado ${new Date(cat.updatedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`
              : 'Cargando catálogo…'}
          </p>
        </div>
      </header>
      <div class="search-bar sticky">
        <div class="search-input">
          <IconSearch size={20} />
          <input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder="Leche, aguacate, suavizante…" enterkeyhint="search" />
          {q && (
            <button class="icon-btn" onClick={() => setQ('')} aria-label="Borrar">
              <IconX size={18} />
            </button>
          )}
        </div>
        <div class="chips scroll-x">
          {CATALOG_STORES.map((s) => (
            <StoreChip key={s.id} id={s.id} active={stores.includes(s.id)} onClick={() => toggleStore(s.id)} />
          ))}
          <button class={cls('chip', offers && 'active')} onClick={() => setOffers(!offers)}>
            <IconTag size={14} /> Ofertas
          </button>
          <span class="chip-sep" />
          {SORTS.map(([id, label]) => (
            <button key={id} class={cls('chip ghost', sort === id && 'active')} onClick={() => setSort(id)}>
              {label}
            </button>
          ))}
        </div>
        {(category || dq) && (
          <div class="chips scroll-x">
            {cat.categories.map((c) => (
              <button key={c.id} class={cls('chip', category === c.id && 'active')} onClick={() => setCategory(category === c.id ? null : c.id)}>
                {c.emoji} {c.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {cat.status === 'error' && <Empty emoji="📡" title="No se pudo cargar el catálogo" text="Conéctate a internet una vez para descargarlo; después funciona sin conexión." />}

      {browsing && cat.status === 'ready' && (
        <div class="cat-grid">
          {cat.categories
            .filter((c) => c.id !== 'otros')
            .map((c) => (
              <button class="cat-tile" key={c.id} onClick={() => setCategory(c.id)}>
                <span class="cat-tile-emoji">{c.emoji}</span>
                <span>{c.name}</span>
              </button>
            ))}
        </div>
      )}

      {cheapest.length > 1 && (
        <div class="cheapest">
          <div class="eyebrow">Lo más barato por kilo/litro</div>
          <div class="cheapest-row">
            {cheapest.map((p) => (
              <button class="cheap-card" key={p.id} onClick={() => openProduct(p)}>
                <Thumb p={p} size={52} />
                <div class="left grow">
                  <StoreBadge id={p.s} />
                  <div class="clamp2 small">{p.n}</div>
                  <div class="strong small">
                    {euro(p.pu)}/{p.uf}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {!browsing && (
        <>
          <p class="muted small results-count">
            {res.total.toLocaleString('es-ES')} resultado{res.total !== 1 ? 's' : ''}
            {category && ` en ${cat.catById[category].name}`}
          </p>
          <div class="grid">
            {res.items.map((p) => (
              <ProductCard key={p.id} p={p} onOpen={() => openProduct(p)} />
            ))}
          </div>
          {res.total > res.items.length && (
            <button class="btn soft full" onClick={() => setLimit(limit + 60)}>
              Ver más
            </button>
          )}
          {!res.total && <Empty emoji="🔎" title="Nada por aquí" text="Prueba con otra palabra o quita filtros." />}
        </>
      )}
    </div>
  );
}

export function ProductCard({ p, onOpen }) {
  const habitual = !!findHabitual(fromProduct(p));
  const [added, setAdded] = useState(false);
  return (
    <div class="pcard" onClick={onOpen}>
      <div class="pcard-img">
        <Thumb p={p} size={130} />
        <span class="pcard-store">
          <StoreBadge id={p.s} />
        </span>
        {(p.pp || p.promo) && <span class="ribbon small">Oferta</span>}
        <button
          class={cls('pcard-star', habitual && 'on')}
          aria-label="Habitual"
          onClick={(e) => {
            e.stopPropagation();
            toast(toggleHabitual(fromProduct(p)) ? 'Guardado como habitual' : 'Ya no es habitual');
          }}
        >
          <IconStar size={16} />
        </button>
      </div>
      <div class="pcard-body">
        <div class="pcard-name clamp2">{p.n}</div>
        <div class="muted small clamp1">{p.f || ' '}</div>
        <div class="pcard-foot">
          <Price p={p} />
          <button
            class={cls('add-btn', added && 'added')}
            aria-label="Añadir a la lista"
            onClick={(e) => {
              e.stopPropagation();
              addToList(fromProduct(p));
              vibrate(15);
              setAdded(true);
              setTimeout(() => setAdded(false), 1200);
              toast(`Añadido: ${p.n}`);
            }}
          >
            {added ? '✓' : <IconPlus size={18} stroke={2.5} />}
          </button>
        </div>
      </div>
    </div>
  );
}
