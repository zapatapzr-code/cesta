// Descarga imágenes por adelantado; el service worker las guarda en caché
// para que se vean dentro del súper aunque no haya cobertura.
const done = new Set();
export async function prefetchImages(urls) {
  if (!navigator.onLine) return 0;
  const todo = [...new Set(urls)].filter((u) => u && !done.has(u));
  let n = 0;
  await Promise.all(
    todo.map(async (u) => {
      try {
        await fetch(u, { mode: 'no-cors' });
        done.add(u);
        n++;
      } catch {}
    }),
  );
  return n;
}
