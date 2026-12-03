import { render } from 'preact';
import { App } from './App.jsx';
import './styles.css';

render(<App />, document.getElementById('app'));

// Service worker (modo sin conexión). Se actualiza solo al publicar versión.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }));
  // En la primera visita el catálogo se pidió antes de que existiera el
  // service worker: lo pedimos otra vez para que quede guardado offline.
  navigator.serviceWorker.addEventListener('controllerchange', () => fetch('./data/catalog.json').catch(() => {}), { once: true });
}
