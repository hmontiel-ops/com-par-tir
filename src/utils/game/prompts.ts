import type { PromptCategory } from "./types";

export const MEXICO_PROMPTS: readonly string[] = [
  "Taco volador",
  "Piñata enojada",
  "Cactus con sombrero",
  "Robot bailando cumbia",
  "Aguacate levantando pesas",
  "Extraterrestre comprando elotes",
  "Churro gigante",
  "Luchador con máscara brillante",
  "Mariachi en la luna",
  "Ajolote feliz",
  "Xoloitzcuintle con suéter",
  "Trompo girando",
  "Balero volando",
  "Panadero abrazando un bolillo",
  "Tamal escapando de la olla",
  "alebrije con patines",
  "Taquero malabarista",
  "Catrina andando en bicicleta",
  "Elote con lentes oscuros",
  "Chapulín tocando maracas",
  "Puesto de tacos espacial",
  "trajinera en una tormenta",
  "Salsa tan picante que echa fuego",
  "Tortilla usándose como paracaídas",
  "Quetzalcóatl en el tráfico",
  "Concha de pan tomando café",
  "Serenata debajo de un balcón equivocado",
  "Piñata llena de aguacates",
  "Luchador cocinando hot cakes",
  "Nopal haciéndose una selfie",
].map((s) => s.charAt(0).toUpperCase() + s.slice(1));

export const POP_PROMPTS: readonly string[] = [
  "Superhéroe planchando su capa",
  "Vampiro comiendo ajo por error",
  "Zombi tomando té",
  "Bruja en una aspiradora",
  "Lámpara mágica con genio",
  "Mago sacando un gato del sombrero",
  "Detective con lupa gigante",
  "Científico con poción verde",
  "Submarino amarillo",
  "Dragón cocinando malvaviscos",
  "Pirata buscando sus llaves",
  "Sirena con paraguas",
  "Unicornio en el dentista",
  "Momia enredada en papel",
  "Monstruo debajo de la cama",
  "Gnomo pescando en una taza",
  "Robot quedándose sin batería",
  "Caballero medieval pidiendo pizza",
  "Extraterrestre abduciendo una vaca",
  "Espía escondido en una maceta",
  "Fantasma asustado de un ratón",
  "Hombre lobo en la estética",
  "Dinosaurio viendo un meteorito con binoculares",
  "Princesa reparando un motor",
  "Ninja tropezando con sus agujetas",
  "Viajero del tiempo perdido en el súper",
  "Rey buscando su corona debajo del sillón",
  " Cíclope poniéndose gotas en el ojo",
  " Genio atrapado en una botella de refresco",
  " Godzilla pisando un bloque de juguete",
].map((s) => s.trim());

export const ABSURD_PROMPTS: readonly string[] = [
  "Gato astronauta",
  "Pingüino chef",
  "Abuela en patineta",
  "Pulpo tocando guitarra",
  "Perro con lentes de sol",
  "Elefante en bicicleta",
  "Fantasma comiendo pizza",
  "Dinosaurio tomando café",
  "Vaca surfeando",
  "Tiburón en una bañera",
  "Llama en un elevador",
  "Murciélago durmiendo en hamaca",
  "Gallina manejando un taxi",
  "Plátano con bigote",
  "Oso polar tomando el sol",
  "Tortuga con cohete",
  "Camaleón en un arcoíris",
  "Rana tocando el piano",
  "Hámster gigante",
  "Jirafa con bufanda muy larga",
  "Mapache lavando ropa",
  "Pato con botas de lluvia",
  "Cangrejo haciendo yoga",
  "Perico hablando por teléfono",
  "Nube llorando dulces",
  "Volcán de helado",
  "Casa caminando con patas",
  "Búho con audífonos",
  "Astronauta paseando un perro",
  "Pez globo explotando de risa",
  "Cebra perdiendo sus rayas",
  "Caracol en una carrera",
  "Caballo con patines",
  "Ardilla guardando monedas",
  "Flamenco en un solo pie",
  "Oso panda haciendo karate",
  "Canguro con mochila",
  "Pulpo haciendo malabares",
  "Gato atrapado en una caja",
  "Perro salchicha muy largo",
  "Muñeco de nieve en la playa",
  "Pingüino con flotador",
  "Taza de café corriendo",
  "Huevo estrellado asustado",
  "Donut con corona",
  "Palomitas viendo una película",
  "Fresa con gafas",
  "Sandía sonriente",
  "Reloj derritiéndose",
  "Zapatos bailando solos",
  "Sombrero con vida propia",
  "Tren cruzando las nubes",
  "Globo aerostático de gato",
  "Lápiz dibujándose a sí mismo",
  "Tijeras corriendo",
  "Cámara tomando una selfie",
  "Guitarra eléctrica en llamas",
  "Batería tocada por un pulpo",
  "Balón de fútbol con alas",
  "Paracaidista cayendo en pastel",
  "Buzo encontrando una bicicleta",
  "Chef persiguiendo una albóndiga",
  "Payaso en monociclo",
  "Bailarina sobre una moneda",
  "Cantante en la regadera",
  "Bombero rescatando un gatito",
  "Cartero perseguido por un perro",
  "Mesero con diez platos",
  "Peluquero cortando un arbusto",
  "Pescador atrapando una bota",
];

export const SPANISH_PROMPTS: readonly string[] = [
  ...MEXICO_PROMPTS,
  ...POP_PROMPTS,
  ...ABSURD_PROMPTS,
];

export const PROMPTS_BY_CATEGORY: Readonly<
  Record<PromptCategory, readonly string[]>
> = {
  all: SPANISH_PROMPTS,
  mexico: MEXICO_PROMPTS,
  pop: POP_PROMPTS,
  absurd: ABSURD_PROMPTS,
};

/**
 * Normalizes a Spanish prompt for duplicate detection, matching PostgreSQL
 * `public.normalize_prompt_key(text)` byte-for-byte (case-, accent-,
 * punctuation-, and whitespace-insensitive).
 */
export function normalizePromptKey(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function shuffleCopy(
  items: readonly string[],
  randomFn: () => number,
): string[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(randomFn() * (i + 1)));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Builds an ordered candidate deck for `public.claim_prompt_suggestion`:
 * shuffled prompts from the room's chosen category first, followed by shuffled
 * overflow prompts from the rest of the catalog, placing any locally excluded
 * keys (such as the prompt currently on screen) at the tail.
 */
export function buildShuffledPromptCandidates(
  category: PromptCategory = "all",
  excludeNormalizedKeys: ReadonlySet<string> = new Set(),
  randomFn: () => number = Math.random,
): string[] {
  const primaryDeck = PROMPTS_BY_CATEGORY[category] ?? SPANISH_PROMPTS;
  const primaryKeys = new Set(primaryDeck.map(normalizePromptKey));
  const overflowDeck =
    category === "all"
      ? []
      : SPANISH_PROMPTS.filter(
          (item) => !primaryKeys.has(normalizePromptKey(item)),
        );

  const combined = [
    ...shuffleCopy(primaryDeck, randomFn),
    ...shuffleCopy(overflowDeck, randomFn),
  ];

  if (excludeNormalizedKeys.size === 0) {
    return combined;
  }

  const fresh: string[] = [];
  const deferred: string[] = [];
  for (const item of combined) {
    if (excludeNormalizedKeys.has(normalizePromptKey(item))) {
      deferred.push(item);
    } else {
      fresh.push(item);
    }
  }
  return [...fresh, ...deferred];
}

/**
 * Picks a random Spanish drawable prompt from the selected category, avoiding
 * any already seen in the current session until the deck has cycled through.
 */
export function pickRandomPrompt(
  exclude: ReadonlySet<string> = new Set(),
  randomFn: () => number = Math.random,
  category: PromptCategory = "all",
): string {
  const deck = PROMPTS_BY_CATEGORY[category] ?? SPANISH_PROMPTS;
  const candidates = deck.filter((item) => !exclude.has(item));
  const pool = candidates.length > 0 ? candidates : deck;
  const index = Math.min(pool.length - 1, Math.floor(randomFn() * pool.length));
  return pool[index];
}
