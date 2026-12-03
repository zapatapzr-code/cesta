// Sincronización en tiempo real con Cloud Firestore. Se carga bajo demanda
// (solo si hay hogar configurado). Firestore guarda una copia local en
// IndexedDB: con el móvil sin cobertura se sigue leyendo y escribiendo, y los
// cambios se suben solos al recuperar la conexión.
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';

export async function connect(config, householdId, { cols, initial, onCol, onStatus }) {
  const app = getApps().find((a) => a.name === 'cesta') || initializeApp(config, 'cesta');
  try {
    await signInAnonymously(getAuth(app));
  } catch (e) {
    // Si el inicio de sesión anónimo no está activado, seguimos sin él
    // (funciona si las reglas de Firestore no lo exigen).
    console.warn('Auth anónima no disponible:', e.code || e.message);
  }
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  const ref = (col, id) => doc(db, 'households', householdId, col, id);

  // Al crear o unirse a un hogar subimos lo que ya hubiera en este móvil.
  if (initial) {
    const batch = writeBatch(db);
    let n = 0;
    for (const col of cols)
      for (const d of Object.values(initial[col] || {})) {
        batch.set(ref(col, d.id), d, { merge: true });
        n++;
      }
    if (n) await batch.commit().catch((e) => console.warn('merge', e));
  }

  const status = {};
  for (const col of cols) {
    onSnapshot(
      collection(db, 'households', householdId, col),
      { includeMetadataChanges: true },
      (snap) => {
        const docs = {};
        snap.forEach((d) => (docs[d.id] = d.data()));
        onCol(col, docs);
        status[col] = snap.metadata.fromCache ? 'offline' : 'online';
        onStatus(Object.values(status).every((s) => s === 'online') ? 'online' : 'offline');
      },
      (err) => onStatus('error', err),
    );
  }

  return {
    put: (col, d) => setDoc(ref(col, d.id), d).catch((e) => console.warn(e)),
    del: (col, id) => deleteDoc(ref(col, id)).catch((e) => console.warn(e)),
  };
}
