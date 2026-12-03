// Súpers del barrio.
//  · catalog: hay catálogo con productos y fotos.
//  · priced: el catálogo trae precios (semanales, o importados en el caso de
//    Alcampo). Si no, se apuntan en la tienda (y se comparten entre los dos).
export const STORES = [
  { id: 'alcampo', name: 'Alcampo', short: 'Alcampo', address: 'C/ Pío XII', color: '#e98a00', catalog: true, priced: true, imported: true },
  { id: 'mercadona', name: 'Mercadona', short: 'Merca', address: 'C/ Guatemala, 13', color: '#0b8a43', catalog: true, priced: true },
  { id: 'aldi', name: 'ALDI', short: 'ALDI', address: 'Paseo de la Habana, 86', color: '#1f4fa3', catalog: true, priced: true },
  { id: 'dia', name: 'Dia', short: 'Dia', address: 'Tu Dia del barrio', color: '#e0262b', catalog: true, priced: true },
  { id: 'carrefour', name: 'Carrefour Express', short: 'Carrefour', address: 'Tu barrio', color: '#7a5bd7', catalog: false, priced: false },
];

export const CATALOG_STORES = STORES.filter((s) => s.catalog);
export const PRICED_STORES = STORES.filter((s) => s.priced);
export const storeById = Object.fromEntries(STORES.map((s) => [s.id, s]));

// Marcas propias y palabras que no describen el producto: se ignoran al
// buscar equivalentes entre súpers.
export const BRAND_WORDS = new Set(
  'hacendado deliplus bosque verde compy solcare dia nuestra alacena lactea cencerro molino bonte basic delicious selección seleccion mundial auchan alcampo producto carrefour classic pasticceria dulcesol bonnatur milsani lacura choceur tandil myvay golden seafood mamia el horno special moser roth'.split(
    ' ',
  ),
);

export const ALCAMPO_IMG = 'https://www.compraonline.alcampo.es/images-v3/37ea0506-72ec-4543-93c8-a77bb916ec12/';
