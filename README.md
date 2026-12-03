# 🧺 Cesta — la lista de la compra de los dos

App web instalable (PWA) para hacer la compra en pareja desde el móvil:

- **Lista compartida en tiempo real**: lo que añade uno aparece al instante en el móvil del otro, con el color de quien lo añadió.
- **Funciona sin cobertura**: la app, la lista, el catálogo y las fotos que ya habéis visto quedan guardados en el móvil. Los cambios hechos sin conexión se sincronizan solos al volver a tenerla.
- **Catálogo real de ~35.000 productos** con foto y precio, de los 4 súpers del barrio:
  - **Alcampo** (C/ Pío XII): ~23.000 productos de alimentación, droguería, higiene, bebé y mascotas, con foto, precio, €/kg·L y promociones. Se cargan desde un archivo que exportáis vosotros (ver «Actualizar los precios de Alcampo").
  - **Mercadona** (C/ Guatemala, 13): ~4.400 productos con precio (almacén de Madrid).
  - **ALDI** (Paseo de la Habana, 86): ~2.450 productos con precio.
  - **Dia**: ~5.600 productos con precio y ofertas Club Dia.
- **Buscador** por nombre o por categoría, filtrado por súper, ofertas y orden por precio o por €/kg·L, con «lo más barato por kilo» de cada súper.
- **Comparador**: cada producto muestra sus equivalentes en los otros súpers; la lista calcula **cuánto os costaría en cada súper** y cuánto comprando cada cosa donde es más barata.
- **Modo súper**: eliges en qué súper estás y la lista se ordena por **pasillos de ese súper**, con la **foto del producto concreto de esa cadena**, precio, cantidades y un total del carro.
- **En casa (habituales)**: vuestros básicos con estado 🟢 Hay / 🟡 Queda poco / 🔴 Se acabó. Al marcarlos se añaden solos a la lista, y al terminar la compra vuelven a 🟢. Incluye un **kit básico del primer piso** para empezar.
- **Historial**: cada compra con su total, gasto mensual (últimos 6 meses), reparto por súper, lo que más compráis y «repetir compra».
- **Precio real**: en el modo súper podéis corregir cualquier precio si en la tienda es distinto (o apuntar los de Carrefour Express, que no publica catálogo). Un precio apuntado manda sobre el del catálogo hasta la siguiente actualización.
- Diseño cuidado para móvil, tema claro/oscuro automático, instalable en la pantalla de inicio.

## Súpers configurados

| Súper | Dirección | Productos y fotos | Precios |
|---|---|---|---|
| Alcampo | C/ Pío XII | Sí (archivo importado, ver abajo) | Del archivo importado; se renuevan cuando lo volváis a importar |
| Mercadona | C/ Guatemala, 13 (28016) | Sí (API pública de tienda.mercadona.es) | Automáticos cada semana |
| ALDI | Paseo de la Habana, 86 | Sí (páginas de categoría de aldi.es, listadas en su sitemap) | Automáticos cada semana (precio nacional) |
| Dia | Editable en Ajustes | Sí (API pública de dia.es) | Automáticos cada semana |
| Carrefour Express | Editable en Ajustes | No (su web bloquea el acceso automatizado) | Apuntados en tienda |

Las direcciones se pueden cambiar en **Ajustes → Supermercados**. Solo se leen páginas que cada cadena permite rastrear en su `robots.txt`, con un agente identificado y sin hacerse pasar por un navegador.

### Actualizar los precios de Alcampo

La web de Alcampo no deja que la actualización automática de los lunes lea sus precios, así que su catálogo se carga desde un archivo (CSV o JSON) que exportáis vosotros desde compraonline.alcampo.es. Basta con que tenga estas columnas (el resto se ignora):

`id, nombre, marca, formato, precio, precio_unidad, unidad_precio, oferta, imagen, categoria, subcategoria`

```bash
npm run import-alcampo -- ~/Downloads/alcampo.csv
```

El importador se queda solo con lo que usa la app (nombre limpio, marca, formato, precio, €/kg·L, promociones válidas en tienda, categoría y foto), lo guarda en `data/alcampo.json` y actualiza el catálogo. Subid ese archivo al repositorio: el workflow de cada lunes lo reutiliza junto a los precios nuevos de Mercadona, ALDI y Dia. Conviene repetir la importación cada pocas semanas; en **Ajustes → Supermercados** se ve la fecha de los precios de Alcampo.

## Puesta en marcha (una vez, ~15 min)

### 1. Publicar la app (GitHub Pages, gratis)

1. Crea un repositorio en GitHub (puede ser privado si tienes GitHub Pro; si no, público) y sube esta carpeta.
2. En el repo: **Settings → Pages → Source: GitHub Actions**.
3. Ve a **Actions → «Catálogo semanal y despliegue» → Run workflow**. En unos minutos la app estará en `https://TU_USUARIO.github.io/NOMBRE_REPO/`.

A partir de ahí, cada lunes se descarga el catálogo nuevo y se publica solo.

### 2. Sincronización entre los dos móviles (Firebase, gratis)

1. Entra en <https://console.firebase.google.com> → **Crear proyecto** (sin Analytics).
2. **Build → Firestore Database → Crear base de datos** (ubicación `europe-southwest1` Madrid, modo producción).
3. En Firestore → **Reglas**, pega el contenido de [`firestore.rules`](firestore.rules) y publica.
4. **Build → Authentication → Comenzar → Anónimo → Habilitar.**
5. **Configuración del proyecto (⚙️) → Tus apps → Web (`</>`)**, registra la app y copia el objeto `firebaseConfig`.
6. Dos opciones para dárselo a la app:
   - **Recomendada**: en GitHub, **Settings → Secrets and variables → Actions → Variables → New variable** con nombre `FIREBASE_CONFIG` y como valor el JSON, por ejemplo
     `{"apiKey":"…","authDomain":"…","projectId":"…","appId":"…"}`. Vuelve a ejecutar el workflow.
   - O pégalo directamente en la app: **Ajustes → Lista compartida**.
7. En un móvil: **Ajustes → Crear nuestro hogar → Invitar a tu pareja**. Al abrir el enlace en el otro móvil, ya compartís la lista.

> La configuración web de Firebase no es secreta; lo que protege vuestros datos es el código del hogar (10 caracteres aleatorios) y que nadie puede listar los hogares existentes.

### 3. Instalar en el móvil

- **iPhone**: abre la web en Safari → Compartir → *Añadir a pantalla de inicio*.
- **Android**: Chrome → menú ⋮ → *Instalar aplicación*.

Antes de ir a un súper sin cobertura, abre una vez la lista con conexión (o pulsa **Ajustes → Guardar fotos de la lista y habituales**).

## Desarrollo

```bash
npm install
npm run dev        # servidor local con recarga
npm run scrape     # descarga el catálogo (≈3 min); --only=mercadona|dia|aldi|alcampo
npm run import-alcampo -- archivo.csv   # carga el catálogo de Alcampo con precios
npm run build      # genera dist/
```

Estructura:

- `scripts/scrape.mjs` · extractor semanal (Mercadona + Dia) → `public/data/catalog.json`
- `scripts/aldi-alcampo.mjs` · extractor de ALDI (y, si no hay archivo importado, nombres y fotos de Alcampo desde su sitemap)
- `scripts/import-alcampo.mjs` · importa el catálogo de Alcampo con precios → `data/alcampo.json`
- `scripts/categories.mjs` · categorías comunes y reglas para traducir las de cada súper
- `src/lib/catalog.js` · carga, búsqueda y emparejado de productos equivalentes entre súpers
- `src/lib/db.js` · datos locales + sincronización; `src/lib/firebase-sync.js` · Firestore (con caché offline)
- `src/lib/actions.js` · lista, habituales, precios, comparativas, cerrar compra
- `src/components/*` · pantallas (Lista, Buscar, En casa, Historial, Ajustes, Modo súper)

Para añadir otro súper con datos online, añade una función en `SCRAPERS` (scripts/scrape.mjs) que devuelva productos con el mismo formato y regístralo en `src/lib/stores.js`.

## Limitaciones conocidas

- Los precios son los de la tienda online de cada cadena; en la tienda física pueden variar ligeramente. Podéis apuntar el precio real desde el modo súper.
- El emparejado de equivalentes entre súpers es automático (por nombre, categoría y tamaño) y a veces no acierta; en la lista podéis fijar el producto exacto de cada súper y la app lo recuerda.
- Los precios de Alcampo son los del día en que se exportó el archivo: no se renuevan solos cada lunes. Carrefour bloquea toda su web, así que sus precios se apuntan en la tienda.
- Las promociones «solo online» de Alcampo se descartan porque no valen en la tienda física.
- ALDI publica precios nacionales (pueden variar en Baleares y Canarias, no en Madrid).
- Si un lunes falla la descarga de un súper, se mantienen los datos de la semana anterior.
