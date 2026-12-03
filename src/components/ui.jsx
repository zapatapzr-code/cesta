import { useEffect, useRef, useState } from 'preact/hooks';
import { storeById } from '../lib/stores.js';
import { getCatalog } from '../lib/catalog.js';
import { euro, cls, timeAgo } from '../lib/util.js';
import { productPrice } from '../lib/actions.js';
import { IconX } from './icons.jsx';

export function StoreDot({ id, size = 8 }) {
  const s = storeById[id];
  return <span class="store-dot" style={{ background: s?.color, width: `${size}px`, height: `${size}px` }} />;
}

export function StoreChip({ id, short, active, onClick, small }) {
  const s = storeById[id];
  return (
    <button
      type="button"
      class={cls('chip store-chip', active && 'active', small && 'small')}
      style={{ '--sc': s?.color }}
      onClick={onClick}
    >
      <StoreDot id={id} />
      {short ? s?.short : s?.name}
    </button>
  );
}

export function StoreBadge({ id }) {
  const s = storeById[id];
  return (
    <span class="store-badge" style={{ '--sc': s?.color }}>
      {s?.short}
    </span>
  );
}

export function CatEmoji({ cat }) {
  return <span class="cat-emoji">{getCatalog().catById[cat]?.emoji || '🛒'}</span>;
}

// Imagen de producto con carga perezosa y "placeholder" con el emoji.
export function Thumb({ p, cat, size = 56, class: c }) {
  const [err, setErr] = useState(false);
  const src = p?.img;
  return (
    <div class={cls('thumb', c)} style={{ width: `${size}px`, height: `${size}px` }}>
      {src && !err ? (
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setErr(true)} />
      ) : (
        <span style={{ fontSize: `${size * 0.45}px` }}>{getCatalog().catById[p?.c || cat]?.emoji || '🛒'}</span>
      )}
    </div>
  );
}

export function Price({ p, big }) {
  if (!p) return null;
  const m = productPrice(p);
  // Sin precio en el catálogo, o con uno apuntado en tienda más reciente.
  if (p.p == null || m?.source === 'manual') {
    return (
      <div class={cls('price', big && 'big')}>
        {m ? (
          <>
            <span class="now">{euro(m.price)}</span>
            <span class="unit">apuntado {timeAgo(m.ts)}</span>
          </>
        ) : (
          <span class="no-price">Precio en tienda</span>
        )}
      </div>
    );
  }
  return (
    <div class={cls('price', big && 'big')}>
      <span class={cls('now', (p.pp || p.promo) && 'offer')}>{euro(p.p)}</span>
      {p.pp && <span class="was">{euro(p.pp)}</span>}
      {p.pu != null && p.uf && p.uf !== 'ud' && (
        <span class="unit">
          {euro(p.pu)}/{p.uf}
        </span>
      )}
    </div>
  );
}

export function Sheet({ open, onClose, title, children, full }) {
  const [show, setShow] = useState(open);
  const ref = useRef();
  useEffect(() => {
    if (open) setShow(true);
    else {
      const t = setTimeout(() => setShow(false), 260);
      return () => clearTimeout(t);
    }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    document.body.classList.add('noscroll');
    return () => {
      removeEventListener('keydown', onKey);
      document.body.classList.remove('noscroll');
    };
  }, [open]);
  if (!show) return null;
  return (
    <div class={cls('sheet-wrap', open ? 'in' : 'out')}>
      <div class="sheet-backdrop" onClick={onClose} />
      <div class={cls('sheet', full && 'full')} ref={ref} role="dialog" aria-modal="true">
        <div class="sheet-grip" />
        {title && (
          <div class="sheet-head">
            <h3>{title}</h3>
            <button class="icon-btn" onClick={onClose} aria-label="Cerrar">
              <IconX />
            </button>
          </div>
        )}
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  );
}

let toastSet = null;
export function toast(msg, action) {
  toastSet?.({ msg, action, id: Date.now() });
}
export function Toaster() {
  const [t, set] = useState(null);
  toastSet = set;
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => set(null), 2200);
    return () => clearTimeout(h);
  }, [t]);
  if (!t) return null;
  return (
    <div class="toast" key={t.id}>
      <span>{t.msg}</span>
      {t.action && (
        <button
          onClick={() => {
            t.action.fn();
            set(null);
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>
  );
}

export function Avatar({ name, color, size = 22 }) {
  return (
    <span class="avatar" style={{ background: color || '#888', width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.48}px` }} title={name}>
      {(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function Empty({ emoji, title, text, children }) {
  return (
    <div class="empty">
      <div class="empty-emoji">{emoji}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

export function Stepper({ value, onChange, small }) {
  return (
    <div class={cls('stepper', small && 'small')} onClick={(e) => e.stopPropagation()}>
      <button onClick={() => onChange(value - 1)} aria-label="Menos">
        −
      </button>
      <span>{value}</span>
      <button onClick={() => onChange(value + 1)} aria-label="Más">
        +
      </button>
    </div>
  );
}
