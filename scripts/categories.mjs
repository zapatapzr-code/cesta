// Categorías unificadas de la app. Cada súper tiene su propio árbol de
// categorías; aquí las traducimos a un conjunto común para poder comparar.
export const CATEGORIES = [
  { id: 'fruta', name: 'Fruta y verdura', emoji: '🥬' },
  { id: 'carne', name: 'Carne', emoji: '🥩' },
  { id: 'pescado', name: 'Pescado y marisco', emoji: '🐟' },
  { id: 'charcuteria', name: 'Charcutería y quesos', emoji: '🧀' },
  { id: 'lacteos', name: 'Lácteos y huevos', emoji: '🥛' },
  { id: 'panaderia', name: 'Pan y bollería', emoji: '🥖' },
  { id: 'despensa', name: 'Despensa', emoji: '🥫' },
  { id: 'desayuno', name: 'Desayuno y dulces', emoji: '☕' },
  { id: 'preparados', name: 'Platos preparados', emoji: '🍱' },
  { id: 'congelados', name: 'Congelados', emoji: '🧊' },
  { id: 'aperitivos', name: 'Aperitivos', emoji: '🥨' },
  { id: 'bebidas', name: 'Agua, refrescos y zumos', emoji: '🥤' },
  { id: 'bodega', name: 'Vino, cerveza y licores', emoji: '🍷' },
  { id: 'limpieza', name: 'Limpieza y hogar', emoji: '🧽' },
  { id: 'higiene', name: 'Higiene y belleza', emoji: '🧴' },
  { id: 'bebe', name: 'Bebé', emoji: '🍼' },
  { id: 'mascotas', name: 'Mascotas', emoji: '🐾' },
  { id: 'otros', name: 'Otros', emoji: '📦' },
];

// Reglas por orden de prioridad (sobre texto normalizado, sin tildes).
const RULES = [
  ['preparados', /platos? preparad/],
  ['lacteos', /^leche|natillas flan/],
  ['fruta', /naranjas mandarinas/],
  ['mascotas', /\b(mascota|perro|gato|animal)/],
  ['bebe', /\b(bebe|infantil|panal|potito|biberon|chupete|papilla)/],
  ['congelados', /congelad|\bhelado|\bhielo\b/],
  ['bodega', /\b(bodega|vino|cerveza|licor|cava|sidra|ginebra|whisky|ron|vermou?th?|sangria|brandy|tequila|vodka)/],
  ['panaderia', /^pan\b|\bpan (de|para|tostado|rallado|recien)|panaderia|pasteleria|bolleria|\bpicos\b|rosquill|magdalena|hojaldre|\bmasas\b|\bhorno\b|tartas|roscon|panettone/],
  ['desayuno', /chocolate|cacao|galleta|cereal|\bcafes?\b|capsulas|infusion|\bte\b|azucar|caramelo|chicle|golosina|mermelada|\bmiel\b|edulcorante|turron|tortitas|barritas|dulce/],
  ['aperitivos', /aperitivo|patatas fritas|snack|frutos secos|aceituna|encurtido|palomitas|cortezas|pipas|pouches/],
  ['bebidas', /\b(agua|refresco|zumo|bebida|isotonic|energetic|gaseosa|tonica|batido|cola|limonada|kombucha|horchata|naranja|melocoton)/],
  ['limpieza', /limpia|limpieza|\bhogar\b|detergente|lavavajilla|vajilla|papel higienico|celulosa|basura|insecticida|ambientador|menaje|estropajo|lejia|suavizante|friegasuelo|\bpilas\b|film|calzado|fregona/],
  ['higiene', /higiene|cuidado|cabello|facial|corporal|maquillaje|parafarmacia|fitoterapia|perfume|desodorante|afeitado|bucal|\bgel\b|champu|acondicionador|colonia|intima|protector solar|depilacion|tintes|coloracion|labios|\bojos\b|manicura|botiquin|compresas|jabon|nutricion/],
  ['despensa', /^conserva|conservas|salsa|especia|sazonador|\bsal\b|aceite|vinagre|alino|ketchup|mayonesa|arroz|legumbre|garbanzo|lenteja|alubia|pasta|fideo|macarron|lasana|noodle|harina|levadura|caldo|sopa|crema|pure|quinoa|atun|sardina|caballa|berberecho|internacional|preparado/],
  ['pescado', /pescado|marisco|pescaderia|salmon|merluza|bacalao|gamba|sepia|calamar|ahumado|salazon|surimi|mejillon/],
  ['charcuteria', /charcut|queso|jamon|embutido|fiambre|chorizo|salchichon|lomo|pate|fuet|mortadela|chopped|bacon|iberico|curado|semicurado|tierno|rallado|untable|lonchas|azul y de cabra|sobrasada/],
  ['carne', /carne|vacuno|cerdo|pollo|pavo|conejo|cordero|hamburguesa|salchicha|empanado|despiece|arreglo|\baves\b|picada/],
  ['fruta', /fruta|verdura|hortaliza|ensalada|lechuga|patata|setas|tomate|platano|manzana|frutos rojos|hierbas aromaticas|ajos|brocoli|calabacin|melon|citricos|limones/],
  ['lacteos', /huevo|leche|lacteo|mantequilla|margarina|yogur|postre|\bnata\b|kefir|natillas|flan|bifidus|griegos|naturales y desnatados|liquidos/],
  ['preparados', /pizza|platos? preparad|listos? para|comida|sandwich|tortilla|gazpacho|salmorejo|hummus|guacamole|empanada|pitas/],
];

// Si el padre es inequívoco (p. ej. "Congelados" o "Bebé"), manda el padre.
const STRONG = new Set(['mascotas', 'bebe', 'congelados', 'bodega', 'limpieza', 'higiene', 'aperitivos', 'pescado', 'charcuteria']);

export function normalize(s = '') {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const match = (text) => {
  const t = normalize(text);
  if (t) for (const [id, re] of RULES) if (re.test(t)) return id;
  return null;
};

export function mapCategory(sub, parent) {
  const p = match(parent);
  if (p && STRONG.has(p)) return p;
  return match(sub) || p || 'otros';
}
