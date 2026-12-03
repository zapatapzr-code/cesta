// Datos de la pareja: lista, despensa (habituales), historial de compras y
// precios apuntados a mano. Siempre se guardan en el móvil (localStorage) y,
// si hay un "hogar" configurado, se sincronizan en tiempo real con Firestore.
import { useEffect, useState } from 'preact/hooks';
import { uid, randomCode } from './util.js';
import BUILTIN_CONFIG from '../firebase-config.js';

export const COLS = ['items', 'pantry', 'trips', 'prices', 'members'];
const LS = 'cesta:';
const read = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(LS + k)) ?? d;
  } catch {
    return d;
  }
};
const write = (k, v) => localStorage.setItem(LS + k, JSON.stringify(v));

const data = Object.fromEntries(COLS.map((c) => [c, read(c, {})]));
const subs = new Set();
let version = 0;
const emit = () => {
  version++;
  subs.forEach((f) => f(version));
};
const persist = (col) => write(col, data[col]);

// ------------------------------------------------------------------ ajustes
const DEFAULT_SETTINGS = {
  me: { name: '', color: '#12a150' },
  deviceId: uid(),
  household: null, // { id, joinedAt }
  fbConfig: null, // config web de Firebase pegada a mano (opcional)
  homeStore: 'alcampo',
  compareStores: ['alcampo', 'mercadona', 'aldi', 'dia'],
  addresses: {},
  onboarded: false,
};
let settings = { ...DEFAULT_SETTINGS, ...read('settings', {}) };
if (!read('settings', null)) write('settings', settings);
const settingSubs = new Set();

export const getSettings = () => settings;
export function setSettings(patch) {
  settings = { ...settings, ...(typeof patch === 'function' ? patch(settings) : patch) };
  write('settings', settings);
  settingSubs.forEach((f) => f(settings));
}
export function useSettings() {
  const [s, set] = useState(settings);
  useEffect(() => {
    settingSubs.add(set);
    return () => settingSubs.delete(set);
  }, []);
  return s;
}

// ---------------------------------------------------------------- colecciones
export function useCol(col) {
  const [, set] = useState(version);
  useEffect(() => {
    subs.add(set);
    return () => subs.delete(set);
  }, []);
  return Object.values(data[col]);
}
export const getCol = (col) => Object.values(data[col]);
export const getDoc = (col, id) => data[col][id];

let remote = null;

export function put(col, doc) {
  const d = { ...doc, id: doc.id || uid(), ts: Date.now(), by: settings.me.name || 'Yo' };
  for (const k of Object.keys(d)) if (d[k] === undefined) delete d[k];
  data[col][d.id] = d;
  persist(col);
  emit();
  remote?.put(col, d);
  return d;
}
export function patch(col, id, changes) {
  const cur = data[col][id];
  if (!cur) return;
  return put(col, { ...cur, ...(typeof changes === 'function' ? changes(cur) : changes) });
}
export function del(col, id) {
  if (!data[col][id]) return;
  delete data[col][id];
  persist(col);
  emit();
  remote?.del(col, id);
}

// Lo llama la capa de sincronización con el estado completo de una colección.
function applyRemote(col, docs) {
  data[col] = docs;
  persist(col);
  emit();
}

// -------------------------------------------------------------- sincronizar
const ENV_CONFIG = (() => {
  try {
    return import.meta.env.VITE_FIREBASE_CONFIG ? JSON.parse(import.meta.env.VITE_FIREBASE_CONFIG) : BUILTIN_CONFIG;
  } catch {
    return BUILTIN_CONFIG;
  }
})();
export const firebaseConfig = () => settings.fbConfig || ENV_CONFIG;
export const hasBuiltinConfig = !!ENV_CONFIG;

let sync = { status: 'local', error: null };
const syncSubs = new Set();
const setSync = (s) => {
  sync = { ...sync, ...s };
  syncSubs.forEach((f) => f(sync));
};
export function useSync() {
  const [s, set] = useState(sync);
  useEffect(() => {
    syncSubs.add(set);
    return () => syncSubs.delete(set);
  }, []);
  return s;
}

let connecting = null;
export async function startSync({ merge = false } = {}) {
  const cfg = firebaseConfig();
  const hh = settings.household;
  if (!cfg || !hh?.id) return setSync({ status: 'local' });
  if (connecting) return connecting;
  setSync({ status: 'connecting', error: null });
  connecting = import('./firebase-sync.js')
    .then(({ connect }) =>
      connect(cfg, hh.id, {
        cols: COLS,
        initial: merge ? data : null,
        onCol: applyRemote,
        onStatus: (status) => setSync({ status }),
      }),
    )
    .then((r) => {
      remote = r;
      remote.put('members', {
        id: settings.deviceId,
        name: settings.me.name || 'Sin nombre',
        color: settings.me.color,
        seen: Date.now(),
        ts: Date.now(),
      });
    })
    .catch((e) => {
      console.error(e);
      setSync({ status: 'error', error: e.message });
    })
    .finally(() => (connecting = null));
  return connecting;
}

export async function createHousehold() {
  setSettings({ household: { id: randomCode(10), joinedAt: Date.now() } });
  await startSync({ merge: true });
}

export async function joinHousehold(id, config) {
  if (config) setSettings({ fbConfig: config });
  setSettings({ household: { id, joinedAt: Date.now() } });
  if (remote) location.reload();
  else await startSync({ merge: true });
}

export function leaveHousehold() {
  setSettings({ household: null });
  location.reload();
}

export function inviteLink() {
  const hh = settings.household;
  if (!hh) return null;
  const url = new URL(location.href);
  url.hash = '';
  url.search = '';
  const params = new URLSearchParams({ h: hh.id });
  if (settings.fbConfig) params.set('c', btoa(JSON.stringify(settings.fbConfig)));
  return `${url.toString()}#/unirse?${params}`;
}

// Al abrir un enlace de invitación (#/unirse?h=...&c=...)
export function readInviteFromHash() {
  const m = location.hash.match(/^#\/unirse\?(.*)$/);
  if (!m) return null;
  const p = new URLSearchParams(m[1]);
  let config = null;
  try {
    if (p.get('c')) config = JSON.parse(atob(p.get('c')));
  } catch {}
  return { id: p.get('h'), config };
}

// Mantiene el "visto por última vez" del miembro.
export function heartbeat() {
  if (!remote) return;
  const me = data.members[settings.deviceId];
  if (!me || Date.now() - (me.seen || 0) > 60_000) {
    put('members', { ...(me || {}), id: settings.deviceId, name: settings.me.name || 'Sin nombre', color: settings.me.color, seen: Date.now() });
  }
}
