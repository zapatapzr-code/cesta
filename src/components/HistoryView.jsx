import { useMemo, useState } from 'preact/hooks';
import { useCol, del } from '../lib/db.js';
import { repeatTrip } from '../lib/actions.js';
import { storeById } from '../lib/stores.js';
import { Empty, Sheet, StoreBadge, Thumb, toast, StoreDot } from './ui.jsx';
import { IconRepeat, IconTrash, IconChevron } from './icons.jsx';
import { euro, fmtDate, cls } from '../lib/util.js';

const monthKey = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const monthName = (k, len = 'long') =>
  new Date(`${k}-01T12:00:00`).toLocaleDateString('es-ES', { month: len, ...(len === 'long' ? { year: 'numeric' } : {}) });

export function HistoryView({ go }) {
  const trips = useCol('trips').sort((a, b) => b.date - a.date);
  const [open, setOpen] = useState(null);

  const stats = useMemo(() => {
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push(monthKey(d));
    }
    const byMonth = Object.fromEntries(months.map((m) => [m, 0]));
    const byStore = {};
    const freq = {};
    for (const t of trips) {
      const k = monthKey(t.date);
      if (k in byMonth) byMonth[k] += t.total;
      byStore[t.store] = (byStore[t.store] || 0) + t.total;
      for (const l of t.lines) {
        const key = l.generic || l.name;
        freq[key] ||= { name: key, n: 0, img: l.img, cat: l.cat };
        freq[key].n += l.qty;
      }
    }
    const cur = byMonth[months[5]];
    const prev = byMonth[months[4]];
    const top = Object.values(freq)
      .sort((a, b) => b.n - a.n)
      .slice(0, 8);
    const avg = trips.length ? trips.reduce((a, t) => a + t.total, 0) / trips.length : 0;
    return { months, byMonth, byStore, cur, prev, top, avg };
  }, [trips]);

  if (!trips.length)
    return (
      <div class="view">
        <header class="page-head">
          <h1>Historial</h1>
        </header>
        <Empty emoji="🧾" title="Todavía no hay compras" text="Cuando terminéis una compra en el modo súper, aparecerá aquí con su total, para que veáis cuánto gastáis cada mes.">
          <button class="btn soft" onClick={() => go('lista')}>
            Ir a la lista
          </button>
        </Empty>
      </div>
    );

  const max = Math.max(...Object.values(stats.byMonth), 1);
  const diff = stats.prev ? ((stats.cur - stats.prev) / stats.prev) * 100 : null;
  const storeTotal = Object.values(stats.byStore).reduce((a, b) => a + b, 0) || 1;

  return (
    <div class="view">
      <header class="page-head">
        <div>
          <h1>Historial</h1>
          <p class="muted">
            {trips.length} compra{trips.length > 1 ? 's' : ''} · media {euro(stats.avg)}
          </p>
        </div>
      </header>

      <div class="card stats">
        <div class="eyebrow">Gasto de {monthName(stats.months[5])}</div>
        <div class="stat-big">
          {euro(stats.cur)}
          {diff != null && <span class={cls('delta', diff > 0 ? 'bad' : 'good')}>{diff > 0 ? '▲' : '▼'} {Math.abs(diff).toFixed(0)}%</span>}
        </div>
        <div class="bars">
          {stats.months.map((m) => (
            <div class="bar-col" key={m}>
              <div class="bar-val">{stats.byMonth[m] ? Math.round(stats.byMonth[m]) : ''}</div>
              <div class="bar" style={{ height: `${(stats.byMonth[m] / max) * 100}%` }} />
              <div class="bar-lbl">{monthName(m, 'short').replace('.', '')}</div>
            </div>
          ))}
        </div>
        <div class="store-split">
          {Object.entries(stats.byStore).map(([s, v]) => (
            <div key={s} style={{ flex: v / storeTotal, background: storeById[s]?.color }} title={storeById[s]?.name} />
          ))}
        </div>
        <div class="store-legend">
          {Object.entries(stats.byStore).map(([s, v]) => (
            <span key={s}>
              <StoreDot id={s} /> {storeById[s]?.short} {Math.round((v / storeTotal) * 100)}%
            </span>
          ))}
        </div>
      </div>

      {stats.top.length > 2 && (
        <>
          <h4 class="section-title">Lo que más compráis</h4>
          <div class="top-row scroll-x">
            {stats.top.map((t) => (
              <div class="top-item" key={t.name}>
                <Thumb p={{ img: t.img, c: t.cat }} size={56} />
                <div class="small clamp2">{t.name}</div>
                <div class="muted small">×{t.n}</div>
              </div>
            ))}
          </div>
        </>
      )}

      <h4 class="section-title">Compras</h4>
      <div class="card list-card">
        {trips.map((t) => (
          <button class="trip-row" key={t.id} onClick={() => setOpen(t)}>
            <span class="trip-date">
              <b>{new Date(t.date).getDate()}</b>
              <span>{new Date(t.date).toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}</span>
            </span>
            <span class="grow left">
              <StoreBadge id={t.store} />
              <span class="muted small block">
                {t.lines.length} productos · {t.by}
              </span>
            </span>
            <b>{euro(t.total)}</b>
            <IconChevron size={18} class="muted" />
          </button>
        ))}
      </div>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `${storeById[open.store]?.name} · ${fmtDate(open.date)}` : ''} full>
        {open && (
          <>
            <div class="summary-total">
              <span class="muted">Total</span>
              <b>{euro(open.total)}</b>
            </div>
            <div class="card list-card">
              {open.lines.map((l, i) => (
                <div class="item-row" key={i}>
                  <Thumb p={{ img: l.img, c: l.cat }} size={40} />
                  <div class="grow item-text">
                    <div class="item-name">{l.name}</div>
                    <div class="item-sub muted">
                      {l.qty} × {euro(l.price)}
                    </div>
                  </div>
                  <b>{l.price != null ? euro(l.price * l.qty) : '—'}</b>
                </div>
              ))}
            </div>
            <div class="row gap mt">
              <button
                class="btn primary grow"
                onClick={() => {
                  repeatTrip(open);
                  toast('Productos añadidos a la lista');
                  setOpen(null);
                  go('lista');
                }}
              >
                <IconRepeat size={18} /> Repetir compra
              </button>
              <button
                class="btn danger"
                onClick={() => {
                  if (confirm('¿Borrar esta compra del historial?')) {
                    del('trips', open.id);
                    setOpen(null);
                  }
                }}
              >
                <IconTrash size={18} />
              </button>
            </div>
          </>
        )}
      </Sheet>
    </div>
  );
}
