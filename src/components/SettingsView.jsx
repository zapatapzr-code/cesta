import { useState, useEffect } from 'preact/hooks';
import {
  useSettings,
  setSettings,
  useSync,
  useCol,
  firebaseConfig,
  hasBuiltinConfig,
  createHousehold,
  joinHousehold,
  leaveHousehold,
  inviteLink,
  getCol,
} from '../lib/db.js';
import { useCatalog, productFor } from '../lib/catalog.js';
import { STORES, storeById } from '../lib/stores.js';
import { prefetchImages } from '../lib/offline.js';
import { Avatar, toast, StoreDot } from './ui.jsx';
import { IconCloud, IconCloudOff, IconLink, IconDownload } from './icons.jsx';
import { cls, timeAgo } from '../lib/util.js';

export const COLORS = ['#12a150', '#ff6b57', '#5b6cff', '#e8a317', '#d946ef', '#0ea5e9', '#14b8a6', '#64748b'];

export function SyncPill() {
  const sync = useSync();
  const s = useSettings();
  if (!s.household) return null;
  const map = {
    online: ['Sincronizado', 'ok'],
    offline: ['Sin conexión · se guardará', 'warn'],
    connecting: ['Conectando…', 'warn'],
    error: ['Error de sincronización', 'bad'],
    local: ['Solo en este móvil', 'muted'],
  };
  const [label, tone] = map[sync.status] || map.local;
  return (
    <span class={cls('pill', tone)}>
      {sync.status === 'online' ? <IconCloud size={14} /> : <IconCloudOff size={14} />} {label}
    </span>
  );
}

export function SettingsView() {
  const s = useSettings();
  const sync = useSync();
  const members = useCol('members');
  const cat = useCatalog();
  const [code, setCode] = useState('');
  const [cfgText, setCfgText] = useState('');
  const [busy, setBusy] = useState(false);
  const [install, setInstall] = useState(null);

  useEffect(() => {
    const h = (e) => {
      e.preventDefault();
      setInstall(e);
    };
    addEventListener('beforeinstallprompt', h);
    return () => removeEventListener('beforeinstallprompt', h);
  }, []);

  const cfg = firebaseConfig();
  const share = async () => {
    const url = inviteLink();
    const text = `Únete a nuestra lista de la compra en Cesta 🧺 (código ${s.household.id})`;
    try {
      if (navigator.share) await navigator.share({ title: 'Cesta', text, url });
      else {
        await navigator.clipboard.writeText(url);
        toast('Enlace copiado');
      }
    } catch {}
  };

  return (
    <div class="view">
      <header class="page-head">
        <h1>Ajustes</h1>
      </header>

      <h4 class="section-title">Tú</h4>
      <div class="card pad-card">
        <label class="field">
          <span>Tu nombre</span>
          <input class="input" value={s.me.name} onChange={(e) => setSettings({ me: { ...s.me, name: e.currentTarget.value.trim() } })} placeholder="Ej: Lucía" />
        </label>
        <div class="swatches">
          {COLORS.map((c) => (
            <button key={c} class={cls('swatch', s.me.color === c && 'on')} style={{ background: c }} onClick={() => setSettings({ me: { ...s.me, color: c } })} aria-label={c} />
          ))}
        </div>
      </div>

      <h4 class="section-title">Lista compartida</h4>
      <div class="card pad-card">
        {!cfg && (
          <>
            <p>
              Para que lo que añade uno aparezca al momento en el móvil del otro, la app usa una base de datos gratuita de Firebase.
              Solo hace falta configurarla una vez (5 minutos, ver <b>README</b>), y pegar aquí su configuración:
            </p>
            <textarea class="input" rows={5} value={cfgText} onInput={(e) => setCfgText(e.currentTarget.value)} placeholder={'{ apiKey: "…", authDomain: "…", projectId: "…", appId: "…" }'} />
            <button
              class="btn primary full mt"
              onClick={() => {
                const c = parseConfig(cfgText);
                if (!c) return toast('No parece una configuración de Firebase válida');
                setSettings({ fbConfig: c });
                toast('Configuración guardada');
              }}
            >
              Guardar configuración
            </button>
            <p class="muted small mt">Mientras tanto, todo se guarda en este móvil y funciona igual.</p>
          </>
        )}

        {cfg && !s.household && (
          <>
            <p>Cread un hogar en un móvil y compartid la invitación con el otro.</p>
            <button
              class="btn primary full"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await createHousehold();
                setBusy(false);
              }}
            >
              Crear nuestro hogar
            </button>
            <div class="or">o únete con un código</div>
            <form
              class="row gap"
              onSubmit={async (e) => {
                e.preventDefault();
                if (code.trim().length < 6) return;
                setBusy(true);
                await joinHousehold(code.trim().toUpperCase());
                setBusy(false);
              }}
            >
              <input class="input grow code-input" value={code} onInput={(e) => setCode(e.currentTarget.value)} placeholder="CÓDIGO" />
              <button class="btn soft" disabled={busy}>
                Unirme
              </button>
            </form>
            {!hasBuiltinConfig && (
              <button class="link-btn mt" onClick={() => setSettings({ fbConfig: null })}>
                Cambiar configuración de Firebase
              </button>
            )}
          </>
        )}

        {cfg && s.household && (
          <>
            <div class="row between">
              <div>
                <div class="eyebrow">Código del hogar</div>
                <div class="hh-code">{s.household.id}</div>
              </div>
              <SyncPill />
            </div>
            {sync.error && <p class="bad small">{sync.error}</p>}
            <div class="members">
              {members
                .sort((a, b) => (b.seen || 0) - (a.seen || 0))
                .map((m) => (
                  <div class="member" key={m.id}>
                    <Avatar name={m.name} color={m.color} size={32} />
                    <div class="grow">
                      <b>{m.name}</b>
                      {m.id === s.deviceId && <span class="muted small"> (este móvil)</span>}
                      <div class="muted small">activo {timeAgo(m.seen)}</div>
                    </div>
                  </div>
                ))}
            </div>
            <button class="btn primary full" onClick={share}>
              <IconLink size={18} /> Invitar a tu pareja
            </button>
            <button
              class="link-btn mt danger-text"
              onClick={() => confirm('¿Salir del hogar? Este móvil dejará de sincronizarse.') && leaveHousehold()}
            >
              Salir del hogar
            </button>
          </>
        )}
      </div>

      <h4 class="section-title">Supermercados</h4>
      <div class="card list-card">
        {STORES.map((st) => (
          <div class="store-setting" key={st.id}>
            <StoreDot id={st.id} size={12} />
            <div class="grow">
              <b>{st.name}</b>
              <input
                class="input-inline"
                value={s.addresses[st.id] ?? st.address}
                onChange={(e) => setSettings({ addresses: { ...s.addresses, [st.id]: e.currentTarget.value } })}
              />
              <div class="muted small">{storeLine(st, cat.stores?.[st.id])}</div>
            </div>
            <label class="switch" title="Incluir en la comparativa">
              <input
                type="checkbox"
                checked={s.compareStores.includes(st.id)}
                onChange={(e) =>
                  setSettings({
                    compareStores: e.currentTarget.checked ? [...s.compareStores, st.id] : s.compareStores.filter((x) => x !== st.id),
                  })
                }
              />
              <span />
            </label>
          </div>
        ))}
        <label class="store-setting">
          <span class="grow">Súper habitual (fotos y precios en la lista)</span>
          <select class="input select" value={s.homeStore} onChange={(e) => setSettings({ homeStore: e.currentTarget.value })}>
            {STORES.filter((x) => x.catalog).map((x) => (
              <option value={x.id} key={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <h4 class="section-title">Sin conexión</h4>
      <div class="card pad-card">
        <p class="small">
          Catálogo del {cat.updatedAt ? new Date(cat.updatedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) : '…'}. Se
          actualiza solo cada semana. La app, la lista y el catálogo funcionan sin cobertura; las fotos se guardan al verlas.
        </p>
        <button
          class="btn soft full"
          onClick={async () => {
            const urls = [];
            for (const i of [...getCol('items'), ...getCol('pantry')])
              for (const st of STORES.filter((x) => x.catalog)) {
                const p = productFor(i, st.id).p;
                if (p?.img) urls.push(p.img);
              }
            const n = await prefetchImages(urls);
            toast(`${n} fotos guardadas para usar sin conexión`);
          }}
        >
          <IconDownload size={18} /> Guardar fotos de la lista y habituales
        </button>
        {install && (
          <button
            class="btn primary full mt"
            onClick={() => {
              install.prompt();
              setInstall(null);
            }}
          >
            Instalar la app en el móvil
          </button>
        )}
        <p class="muted small mt">
          En iPhone: Safari → Compartir → «Añadir a pantalla de inicio». En Android: menú ⋮ → «Instalar aplicación».
        </p>
      </div>
      <p class="muted small center pad">
        Cesta · precios orientativos obtenidos de las webs públicas de cada súper; pueden variar en tienda.
      </p>
    </div>
  );
}

function storeLine(st, info) {
  if (!st.catalog) return 'Precios apuntados a mano';
  const n = `${info?.count?.toLocaleString('es-ES') || '…'} productos`;
  if (info?.source === 'import') {
    const d = info.updatedAt ? new Date(info.updatedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : '…';
    return `${n} · precios importados el ${d}`;
  }
  return `${n} · ${st.priced ? 'precios cada semana' : 'precios apuntados en tienda'}`;
}

// Acepta el JSON o el objeto JS que da la consola de Firebase.
export function parseConfig(text) {
  try {
    const o = JSON.parse(text);
    if (o.apiKey && o.projectId) return o;
  } catch {}
  const get = (k) => (text.match(new RegExp(`${k}\\s*:\\s*["']([^"']+)["']`)) || [])[1];
  const c = {};
  for (const k of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) {
    const v = get(k);
    if (v) c[k] = v;
  }
  return c.apiKey && c.projectId ? c : null;
}
