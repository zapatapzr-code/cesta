import { useEffect, useState } from 'preact/hooks';
import { ListView } from './components/ListView.jsx';
import { SearchView } from './components/SearchView.jsx';
import { PantryView } from './components/PantryView.jsx';
import { HistoryView } from './components/HistoryView.jsx';
import { SettingsView, SyncPill } from './components/SettingsView.jsx';
import { ShopMode } from './components/ShopMode.jsx';
import { Welcome } from './components/Welcome.jsx';
import { ProductSheet } from './components/ProductSheet.jsx';
import { Toaster, toast } from './components/ui.jsx';
import { IconList, IconSearch, IconHome, IconClock, IconSettings } from './components/icons.jsx';
import { useSettings, useCol, startSync, readInviteFromHash, joinHousehold, heartbeat, getSettings } from './lib/db.js';
import { loadCatalog } from './lib/catalog.js';
import { storeById } from './lib/stores.js';
import { cls } from './lib/util.js';

const TABS = [
  ['lista', 'Lista', IconList],
  ['buscar', 'Buscar', IconSearch],
  ['casa', 'En casa', IconHome],
  ['historial', 'Historial', IconClock],
  ['ajustes', 'Ajustes', IconSettings],
];

const routeFromHash = () => location.hash.replace(/^#\/?/, '').split('?')[0] || 'lista';

export function App() {
  const settings = useSettings();
  const [route, setRoute] = useState(routeFromHash);
  const [product, setProduct] = useState(null);
  const [invite] = useState(readInviteFromHash);
  const items = useCol('items');
  const pantry = useCol('pantry');

  useEffect(() => {
    loadCatalog();
    startSync();
    const onHash = () => setRoute(routeFromHash());
    addEventListener('hashchange', onHash);
    const hb = setInterval(heartbeat, 60_000);
    const onVis = () => document.visibilityState === 'visible' && heartbeat();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      removeEventListener('hashchange', onHash);
      clearInterval(hb);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Enlace de invitación abierto con la app ya configurada.
  useEffect(() => {
    if (!invite?.id || !getSettings().onboarded) return;
    if (getSettings().household?.id === invite.id) return go('lista');
    if (confirm('¿Unirte al hogar compartido de tu pareja? Veréis la misma lista.')) {
      joinHousehold(invite.id, invite.config).then(() => toast('¡Ya compartís la lista! 💚'));
    }
    go('lista');
  }, []);

  const go = (r) => {
    location.hash = `/${r}`;
    window.scrollTo({ top: 0 });
  };

  if (!settings.onboarded) return <Welcome invite={invite} onDone={() => go('lista')} />;

  if (route.startsWith('super/')) {
    const store = route.split('/')[1];
    if (storeById[store])
      return (
        <>
          <ShopMode store={store} go={go} />
          <Toaster />
        </>
      );
  }

  const tab = TABS.find((t) => t[0] === route) ? route : 'lista';
  const pendingCount = items.filter((i) => !i.done).length;
  const needCount = pantry.filter((h) => h.status !== 'ok').length;

  return (
    <div class="app">
      <div class="topbar">
        <span class="brand">🧺 Cesta</span>
        <SyncPill />
      </div>
      <main>
        {tab === 'lista' && <ListView go={go} openProduct={setProduct} />}
        {tab === 'buscar' && <SearchView openProduct={setProduct} />}
        {tab === 'casa' && <PantryView />}
        {tab === 'historial' && <HistoryView go={go} />}
        {tab === 'ajustes' && <SettingsView />}
      </main>
      <nav class="tabbar">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} class={cls('tab', tab === id && 'active')} onClick={() => go(id)}>
            <span class="tab-icon">
              <Icon size={24} />
              {id === 'lista' && pendingCount > 0 && <span class="badge">{pendingCount}</span>}
              {id === 'casa' && needCount > 0 && <span class="badge warn">{needCount}</span>}
            </span>
            <span class="tab-label">{label}</span>
          </button>
        ))}
      </nav>
      <ProductSheet product={product} onClose={() => setProduct(null)} />
      <Toaster />
    </div>
  );
}
