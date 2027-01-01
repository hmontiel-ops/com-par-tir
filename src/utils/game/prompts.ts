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
  "Alebrije con patines",
  "Taquero malabarista",
  "Catrina andando en bicicleta",
  "Elote con lentes oscuros",
  "Chapulín tocando maracas",
  "Puesto de tacos espacial",
  "Trajinera en una tormenta",
  "Salsa tan picante que echa fuego",
  "Tortilla usándose como paracaídas",
  "Quetzalcóatl en el tráfico",
  "Concha de pan tomando café",
  "Serenata debajo de un balcón equivocado",
  "Piñata llena de aguacates",
  "Luchador cocinando hot cakes",
  "Nopal haciéndose una selfie",
  "Torta ahogada con salvavidas",
  "Quesadilla discutiendo si lleva queso",
  "Chilaquiles con casco de constructor",
  "Pozole hirviendo como volcán",
  "Guacamole en jacuzzi",
  "Molcajete haciendo ejercicio",
  "Jarrito de barro bailando jarabe tapatío",
  " Pirámide con escaleras eléctricas",
  "Vendedor de tamales en cohete",
  "Camión de helados perseguido por niños",
  "Organillero con changuito baterista",
  "Lotería mexicana cobrando vida",
  "Calavera de azúcar en patineta",
  "Pan de muerto saliendo del horno",
  "Rosca de reyes escondiendo al muñeco",
  "Tlacuache robando una concha",
  "Mapache lavando tortillas",
  "Águila comiendo tunas con tenedor",
  "Serpiente emplumada con bufanda",
  " Sombrero charro gigante como ovni",
  "Botas vaqueras caminando solas",
  "Trompo de pastor girando como tornado",
  "Aguas frescas en alberca gigante",
  "Horchata contra jamaica en ring de box",
  "Elotero tocando una corneta enorme",
  "Puesto de quesadillas en la cima de un volcán",
  "Luchador tejiendo una chambrita",
  "Mariachi tocando bajo el agua",
  "Ajolote manejando un microbús",
  "Microbús volando sobre el tráfico",
  " Semáforo bailando salsa",
  "Perro callejero esperando su taco",
  "Gato durmiendo encima de los garrafones",
  "Señora regando la banqueta con manguera láser",
  " Chancla voladora con radar",
  "Comal lanzando tortillas como frisbee",
  "Olla de frijoles con candado",
  "Bote de yogur lleno de frijoles",
  "Caja de galletas llena de hilos y agujas",
  "Limón exprimido hasta la última gota",
  "Cilantro y perejil mirándose al espejo",
  "Chile habanero boxeando",
  "Mango con chile en la playa",
  "Paleta helada derritiéndose en el desierto",
  "Raspado de hielo del tamaño de un iglú",
  "Algodón de azúcar flotando como nube",
  "Feria de pueblo con rueda de la fortuna gigante",
  "Caballito de carrusel escapando a galope",
  "Puesto de canicas en Marte",
  "Piñata de estrella esquivando el palo",
  " Niño con ojos vendados buscando la piñata",
  "Guitarra de Paracho tocando sola",
  "Acordeón larguísimo dando la vuelta a la cuadra",
  "Marimba tocada por tres cangrejos",
  "Danzante con penacho bajo la lluvia",
  " Volador de Papantla mareado",
  "Cenote con peces luminosos",
  "Ballena saludando a una lancha en Baja California",
  "Mariposa monarca con maleta de viaje",
  "Jaguar tomando siesta en hamaca",
  "Tucán vendiendo boletos de cine",
  "Iguana tomando el sol con sombrero",
  "Burrito envuelto en cobija de tigre",
  "Cobija de tigre colgada en tendedero espacial",
  "Tendedero de ropa volando con el viento",
  "Tinaco en la azotea despegando como cohete",
  "Gasero gritando con megáfono gigante",
  "Carrito de camotes echando vapor como tren",
  "Bolero lustrando botas de astronauta",
  "Puesto de periódicos leído por palomas",
  "Kiosco del zócalo flotando en globo",
].map((s) => {
  const clean = s.trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
});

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
  "Cíclope poniéndose gotas en el ojo",
  "Genio atrapado en una botella de refresco",
  "Godzilla pisando un bloque de juguete",
  "Superhéroe atorado en puerta giratoria",
  "Villano acariciando un gatito esponjoso",
  "Dragón con hipo echando chispas",
  "Hechicero olvidando su contraseña mágica",
  "Alfombra mágica en lavado de autos",
  "Pirata con perico que habla por celular",
  "Cofre del tesoro lleno de calcetines perdidos",
  "Barco pirata navegando en una fuente",
  "Vikingo tejiendo una bufanda",
  "Gladiador peleando contra una aspiradora",
  "Faraón armando su propia pirámide",
  "Esfinge haciendo crucigramas",
  "Centauro comprando cuatro zapatos",
  "Pegaso estacionado en doble fila",
  "Medusa peinándose frente al espejo",
  "Minotauro perdido en un centro comercial",
  "Sirena tomando clases de bicicleta",
  "Kraken preparando sushi",
  "Buzo jugando ajedrez con un tiburón",
  "Astronauta regando una planta en Marte",
  "Cohete espacial buscando estacionamiento",
  "Platillo volador atorado en un árbol",
  "Marciano probando limón por primera vez",
  "Satélite tomándose una foto en el espacio",
  "Robot paseando a un perro mecánico",
  "Androide llorando viendo una telenovela",
  "Científico loco preparando limonada",
  "Máquina del tiempo hecha con cartón",
  "Dinosaurio intentando aplaudir con brazos cortos",
  "Cavernícola descubriendo el control remoto",
  "Mamut con secadora de cabello",
  "Espada legendaria atorada en una tostadora",
  "Castillo inflable vigilado por un dragón",
  "Duende escondiendo las llaves del coche",
  "Hada madrina arreglando una llanta ponchada",
  "Ogro preparando ensalada gourmet",
  "Gigante jugando con un tren de juguete",
  "Hombre invisible bajo la lluvia con gabardina",
  "Frankenstein cargándose con enchufe de celular",
  "Vampiro usando bloqueador solar en la playa",
  "Momia intentando correr en caminadora",
  "Esqueleto tocando el xilófono en sus costillas",
  "Fantasma atrapado dentro de una lavadora",
  "Bruja leyendo recetas en una tableta",
  "Escoba voladora con espejos retrovisores",
  "Caldero mágico hirviendo palomitas de maíz",
  "Agente secreto bajando por cuerda de espagueti",
  "Detective siguiendo huellas de pato",
  "Ladrón de banco llevando un cochinito de alcancía",
  "Vaquero del viejo oeste en patín eléctrico",
  "Sheriff persiguiendo un cactus rodante",
  "Samurái cortando una sandía en el aire",
  "Ninja escondido detrás de un poste delgado",
  "Karateca rompiendo una barra de pan",
  "Estrella de rock tocando guitarra con una escoba",
  "Director de cine grabando a una hormiga",
  "Estatua de museo estirándose cuando nadie mira",
  "Cuadro famoso saliéndose de su marco",
  " Genio concediendo deseos por videollamada",
  "Monstruo marino con patito de hule",
  "Yeti tomando chocolate caliente con ventilador",
  "Pie Grande comprando zapatos gigantes",
  "Lobo feroz soplando velitas de cumpleaños",
  "Tres cochinitos construyendo un rascacielos",
  "Pinocho haciendo una presentación con nariz larga",
  "Caperucita haciendo entregas en motoneta",
  "Rapunzel usando su trenza como cuerda para saltar",
  "Aladino atrapado en hora pico en su alfombra",
  "Hércules abriendo un frasco de mermelada muy duro",
  "Poseidón surfeando con su tridente",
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
  "Refrigerador corriendo un maratón",
  "Sillón tragándose el control remoto",
  "Lavadora centrifugando como nave espacial",
  "Tostadora lanzando pan hasta el techo",
  "Despertador huyendo para que no lo apaguen",
  "Almohada peleando contra otra almohada",
  "Paraguas volando con todo y persona",
  "Semáforo indeciso con diez colores",
  "Árbol caminando para buscar sombra",
  "Girasol siguiendo una lámpara de escritorio",
  "Pez dorado manejando su pecera con ruedas",
  "Hormiga levantando una sandía entera",
  "Abeja con casco de aviador",
  "Mosquito tocando violín en la oreja",
  "Araña tejiendo un suéter con ocho agujas",
  "Erizo intentando inflar un globo",
  "Puercoespín abrazando una almohada",
  "Hipopótamo bailando ballet con tutú",
  "Rinoceronte pintando un cuadro delicado",
  "Cocodrilo cepillándose cincuenta dientes",
  "Avestruz escondiendo la cabeza en una maceta",
  "Pavo real presumiendo un abanico gigante",
  "Pelícano llevando correo en el pico",
  "Gaviota robándose unas papas fritas",
  "Foca equilibrando una pizza en la nariz",
  "Morsa tocando saxofón sobre un témpano",
  "Nutria flotando con lentes de natación",
  "Perezoso llegando tarde en patineta",
  "Koala dormido abrazado a un semáforo",
  "Castor construyendo una presa con libros",
  "Topo saliendo en medio de una cancha de golf",
  "Camello tomando refresco con tres popotes",
  "León secándose la melena en el salón",
  "Tigre intentando esconderse detrás de una persiana",
  "Gorila tocando un ukelele diminuto",
  "Chimpancé dando una clase de matemáticas",
  "Oveja contando humanos para dormir",
  "Cabra escalando una torre de hot cakes",
  "Cerdito ahorrando monedas en una alcancía humana",
  "Burro leyendo un mapa al revés",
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
 * Returns true if `input` contains any emoji, pictograph, dingbat, keycap, or
 * emoji variation selector, matching PostgreSQL `public.contains_emoji(text)`.
 */
export function containsDisallowedEmoji(input: string): boolean {
  if (!input) return false;
  for (const ch of input) {
    const cp = ch.codePointAt(0) ?? 0;
    if (
      (cp >= 0x1f000 && cp <= 0x1faff) ||
      (cp >= 0x2600 && cp <= 0x27bf) ||
      (cp >= 0x231a && cp <= 0x23fa) ||
      cp === 0xfe0f ||
      cp === 0x20e3 ||
      cp === 0x3030 ||
      cp === 0x303d ||
      cp === 0x3297 ||
      cp === 0x3299 ||
      cp === 0x2b50 ||
      cp === 0x2b55
    ) {
      return true;
    }
  }
  return false;
}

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
