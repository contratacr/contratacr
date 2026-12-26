import { mayuscula, sinPunto } from "./_comun";

/**
 * WHERE PEOPLE STUDY IN COSTA RICA (23-Dec-2026). «ulacit», «la U Latina» or «el tec» come out with the official name. Only names seen
 * in the lists of SINAES, CONESUP (MEP) and CONAPE or in the site of the institution. One that is not here stays as it was written; an
 * acronym of several is asked. Only the flows of the server import this file: it is not in what the browser downloads.
 */
type Fila = readonly [nombre: string, sigla: string, tambien?: string];
const TABLA: readonly Fila[] = [
  // Public
  ["Universidad de Costa Rica", "UCR", "university of costa rica|la u de costa rica"],
  ["Universidad Nacional", "UNA", "universidad nacional de costa rica|national university of costa rica|u nacional|la nacional"],
  ["Instituto Tecnológico de Costa Rica", "TEC", "itcr|tecnologico de costa rica|tecnologico de cartago|instituto tecnologico|costa rica institute of technology|technological institute of costa rica"],
  ["Universidad Estatal a Distancia", "UNED", "universidad a distancia|u a distancia|la u estatal|universidad estatal|distance state university"],
  ["Universidad Técnica Nacional", "UTN", "u tecnica nacional|universidad tecnica|la tecnica nacional|national technical university"],
  ["Instituto Nacional de Aprendizaje", "INA", "national learning institute|national training institute"],
  ["Colegio Universitario de Cartago", "CUC", ""],
  ["Colegio Universitario de Limón", "CUNLIMON", ""],
  // Private universities
  ["Universidad Latinoamericana de Ciencia y Tecnología", "ULACIT", "ulasit|ulacid|ulazit|ulacti|latin american university of science and technology"],
  ["Universidad Latina de Costa Rica", "ULatina", "universidad latina|u latina|latina de costa rica|latin university of costa rica|latina university"],
  ["Universidad Internacional de las Américas", "UIA", "internacional de las americas|international university of the americas"],
  ["Universidad Americana", "UAM", "u americana"],
  ["Universidad Hispanoamericana", "UH", "u hispanoamericana|universidad hispano americana|u hispano americana|u hispano|la hispanoamericana|la hispano"],
  ["Universidad Fidélitas", "", "fidelitas|u fidelitas|fidelita"],
  ["Universidad de Ciencias Médicas", "UCIMED", "ciencias medicas|university of medical sciences"],
  ["Universidad de Iberoamérica", "UNIBE", "universidad iberoamericana|u de iberoamerica"],
  ["Universidad Autónoma de Centro América", "UACA", "autonoma de centroamerica|la autonoma|u autonoma"],
  ["Universidad Internacional San Isidro Labrador", "UISIL", "san isidro labrador"],
  ["Universidad Florencio del Castillo", "UCA", "florencio del castillo|u florencio"],
  ["Universidad Veritas", "", "veritas|u veritas"],
  ["Universidad CENFOTEC", "", "cenfotec|senfotec"],
  ["Universidad Católica de Costa Rica", "", "universidad catolica|u catolica|la catolica|catholic university of costa rica"],
  ["Universidad San Marcos", "USAM", "u san marcos"],
  ["Universidad Santa Lucía", "USL", "u santa lucia"],
  ["Universidad Santa Paula", "USP", "u santa paula"],
  ["Universidad Libre de Costa Rica", "ULICORI", "universidad libre|u libre"],
  ["Universidad Metropolitana Castro Carazo", "UMCA", "castro carazo|metropolitana castro carazo"],
  ["Universidad Adventista de Centro América", "UNADECA", "universidad adventista|u adventista"],
  ["Universidad EARTH", "", "earth|la earth|earth university"],
  ["INCAE Business School", "", "incae"],
  ["Universidad De La Salle", "", "universidad la salle|u la salle|la salle"],
  ["Universidad de San José", "", "u de san jose|universidad san jose"],
  ["Universidad Creativa", "", "u creativa|la creativa"],
  ["Universidad del Turismo", "UTUR", ""],
  ["Universidad para la Cooperación Internacional", "UCI", "cooperacion internacional"],
  ["Universidad LEAD", "ULEAD", "lead university|la lead"],
  ["Universidad Central", "", "u central"],
  ["Universidad Escuela Libre de Derecho", "", "escuela libre de derecho"],
  ["Universidad Federada de Costa Rica", "", "universidad federada|u federada"],
  ["Universidad Isaac Newton", "UIN", "isaac newton"],
  ["Universidad Magíster", "", "u magister|la magister"],
  ["Universidad Braulio Carrillo", "", "u braulio carrillo"],
  ["Universidad Invenio", "", "invenio"],
  ["Universidad Bíblica Latinoamericana", "UBL", "universidad biblica"],
  ["Universidad para la Paz", "UPAZ", "u para la paz|university for peace|upeace"],
  ["Universidad Politécnica Internacional", "UPI", "politecnica internacional|u politecnica"],
  ["Universidad Independiente de Costa Rica", "", "universidad independiente"],
  ["Universidad de las Ciencias y el Arte de Costa Rica", "", "universidad de las ciencias y el arte|ciencias y el arte"],
  ["Universidad San Juan de la Cruz", "", "san juan de la cruz"],
  ["Universidad Fundepos", "", "fundepos|fundepos alma mater"],
  ["Universidad Evangélica de las Américas", "UNELA", ""],
  // Institutes and schools
  ["Colegio Universitario Boston", "", "universitario boston|la boston"],
  ["Centro Agronómico Tropical de Investigación y Enseñanza", "CATIE", ""],
  ["Escuela Técnica Agrícola e Industrial", "ETAI", ""],
  ["Centro Cultural Costarricense Norteamericano", "CCCN", "centro cultural norteamericano|cultural norteamericano|costa rican north american cultural center|centro cultural costarricense-norteamericano"],
];
export const CUANTAS = TABLA.length;
/** Said like this it can be several: the person chooses. Without options, the name is missing. */
const VARIAS: readonly [RegExp, readonly string[]][] = [
  [/^(?:(?:en|at) )?(?:la )?(?:uc|u c)$/, ["Universidad Central", "Universidad Católica de Costa Rica", "Universidad Creativa"]],
  [/^(?:(?:en|at) )?(?:la )?(?:(?:u|universidad) )?internacional$|^international university$/, ["Universidad Internacional de las Américas", "Universidad Internacional San Isidro Labrador", "Universidad Politécnica Internacional"]],
  [/^(?:(?:en|at) )?(?:la )?(?:(?:u|universidad) )?santa$/, ["Universidad Santa Lucía", "Universidad Santa Paula"]],
  [/^(?:(?:en|at) )?(?:la )?(?:u|universidad) latinoamericana$/, ["Universidad Latinoamericana de Ciencia y Tecnología", "Universidad Bíblica Latinoamericana"]],
  [/^(?:(?:en|at) )?(?:la )?u(?:niversidad)? san$/, ["Universidad San Marcos", "Universidad de San José", "Universidad San Juan de la Cruz"]],
];
const SIN_NOMBRE = /^(?:(?:en|at|in|a|the) )?(?:(?:el|la|un|una|mi|the|my|a) )?(?:ctp|colegio tecnico(?: profesional)?|tecnico profesional|liceo|colegio|cole|instituto|academia|u|uni|universidad|university|college|school|high school|cindea|ipec)$/;
const AQUI = "costa rica|san jose|heredia|cartago|alajuela|puntarenas|limon|guanacaste|san pedro|liberia|perez zeledon|san isidro|santa cruz|nicoya|san carlos|ciudad quesada|turrialba|grecia|san ramon|golfito|palmares|guapiles|escazu|tibas|curridabat|canas|sarapiqui|atenas|puriscal|desamparados|barrio dent|pacifico";
/** These are also words of the language or something else: they need capitals, their article or to be the whole answer. */
const CUIDADO = new Set(["una", "tec", "uca", "uci", "uh", "uia", "usl", "usp", "upi", "uin", "utn", "uam", "ubl"]);

const pliega = (t: string) => [...t.normalize("NFC")].map((c) => c.normalize("NFD").charAt(0).toLowerCase().charAt(0) || " ").join("");
const escapa = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const conSigla = ([nombre, sigla]: Fila) => (sigla ? `${nombre} (${sigla})` : nombre);
type Alias = { fila: Fila; como: string; sigla: boolean };
const ALIAS: readonly Alias[] = TABLA.flatMap((fila): Alias[] => [
  { fila, como: pliega(fila[0]), sigla: false },
  ...(fila[1] ? [{ fila, como: pliega(fila[1]), sigla: true }] : []),
  ...(fila[2] ? fila[2].split("|").map((como) => ({ fila, como, sigla: como === "itcr" })) : []),
]).sort((a, b) => b.como.length - a.como.length);
/** Long names of one word that people misspell: one letter of difference is the same one. */
const DISTINTAS: ReadonlyMap<string, Fila> = new Map(TABLA.flatMap((f): [string, Fila][] => ["ulacit", "fidelitas", "ucimed", "cenfotec", "hispanoamericana", "unadeca", "ulicori", "fundepos"].filter((k) => pliega(`${f[0]} ${f[1]}`).split(/[^a-z]+/).includes(k)).map((k) => [k, f])));
function unaLetra(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}
export type Hallada = { nombre: string; opciones?: undefined; resto: string } | { nombre?: undefined; opciones: string[]; resto: string };
/** The institution said in a text, with its official name, and the text without it. `respuesta`: the whole text answers «where?». */
export function institucion(texto: string, respuesta = false): Hallada | null {
  const t0 = texto.normalize("NFC"), t = pliega(t0), limpio = t.replace(/[^a-z0-9]+/g, " ").trim(), mayus = /\p{Ll}/u.test(t0) || t0.trim().split(/\s+/).length < 3;
  if (!limpio) return null;
  for (const [re, opciones] of VARIAS) if (re.test(limpio)) return { opciones: [...opciones], resto: "" };
  for (const a of ALIAS) {
    const letras = a.sigla ? [...a.como].map(escapa).join("\\.?") : escapa(a.como);
    const re = new RegExp(`(?<![a-z0-9])((?:en |at |de |from |in )?(?:(?:la|el|the|del|al) )?(?:(?:u|universidad) )?)(${letras})(?![a-z0-9])\\.?`, "g");
    for (const m of t.matchAll(re)) {
      const i = m.index, desde = i + m[1].length, fin = i + m[0].length, original = t0.slice(desde, desde + m[2].length);
      if (a.sigla && CUIDADO.has(a.como) || a.como === "earth" || a.como === "la salle") {
        const alta = mayus && /^[\p{Lu}.]+$/u.test(original), sola = limpio === a.como || limpio === `la ${a.como}` || limpio === `el ${a.como}` || limpio === `en la ${a.como}` || limpio === `en el ${a.como}`;
        const articulo = a.como === "una" ? /\ben la (?:u )?$/.test(m[1]) : /(?:\b(?:la|el|del|al|u|universidad|the) )$/.test(m[1]);
        if (!alta && !articulo && !(respuesta && sola) && a.como !== "la salle") continue;
      }
      // «Universidad Nacional de Colombia» is another one.
      const sigue = t.slice(fin), pais = /^ (?:de|del|of) (?:la |el |los |las )?([a-z]+(?: [a-z]+)?)/.exec(sigue);
      if (!a.sigla && pais && !new RegExp(`^(?:${AQUI})\\b`).test(pais[1])) continue;
      if (a.sigla || /^(?:u|la|universidad) /.test(a.como) || a.como.includes(" ") || a.como.length > 5 || respuesta || a.como === "earth" || a.como === "incae") {
        const sede = !a.sigla && pais && !/^costa rica/.test(pais[1]) ? new RegExp(`^ (?:de|del|of) (?:la |el )?(${AQUI})\\b`).exec(sigue) : null;
        // The acronym after the name, «Universidad de Costa Rica (UCR)», goes with it.
        const cola = new RegExp(`^(?: (?:de|of) costa rica\\b)?\\s*\\(?${a.fila[1] ? escapa(pliega(a.fila[1])) : "(?!)"}\\)?(?![a-z0-9])`).exec(sigue)?.[0].length ?? /^ (?:de|of) costa rica\b/.exec(sigue)?.[0].length ?? 0;
        const lugar = sede ? t0.slice(fin + sede[0].length - sede[1].length, fin + sede[0].length) : "";
        return { nombre: conSigla(a.fila) + (lugar ? `, ${nombreDeLugar(lugar)}` : ""), resto: `${t0.slice(0, i)} , ${t0.slice(fin + Math.max(cola, sede?.[0].length ?? 0))}` };
      }
    }
  }
  // «La Latina»: that name alone, where an institution is being talked about.
  if (/(?:^| )la latina(?: |$)/.test(limpio) || respuesta && limpio === "latina") return { nombre: conSigla(TABLA.find((f) => f[1] === "ULatina")!), resto: t0.replace(/(?:en\s+)?(?:la\s+)?latina/i, " , ") };
  if (/(?:^| )la americana(?: |$)/.test(limpio) || respuesta && limpio === "americana") return { nombre: "Universidad Americana (UAM)", resto: t0.replace(/(?:en\s+)?(?:la\s+)?americana/i, " , ") };
  for (const m of t.matchAll(/[a-z]{6,}/g)) for (const [k, fila] of DISTINTAS) if (unaLetra(m[0], k)) {
    const antes = /(?:(?:en|at|de|from) )?(?:(?:la|el|the) )?(?:(?:u|universidad) )?$/.exec(t.slice(0, m.index))?.[0].length ?? 0;
    return { nombre: conSigla(fila), resto: `${t0.slice(0, m.index - antes)} , ${t0.slice(m.index + m[0].length)}` };
  }
  return SIN_NOMBRE.test(limpio) ? { opciones: [], resto: "" } : null;
}
/** Every institution named, official: the check of what the model wrote knows them. */
export function institucionesDe(texto: string): string {
  const l: string[] = [];
  for (const trozo of texto.split(/[\n,;.]+/)) { let x = trozo; for (let i = 0; i < 4; i++) { const h = institucion(x, true); if (!h) break; l.push(h.nombre ?? h.opciones.join(" ")); if (!h.resto.replace(/[^\p{L}]/gu, "")) break; x = h.resto; } }
  return l.join("\n");
}

const MENORES = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "en", "a", "of", "the", "and", "at", "for", "in", "con", "para"]);
const SIGLAS = new Set(["ctp", "cindea", "ipec", "covao", "ina", "uned", "ucr", "tec", "itcr", "cecudi", "cnp"]);
const TILDES: Record<string, string> = { excel: "Excel", autocad: "AutoCAD", photoshop: "Photoshop", tecnico: "técnico", tecnica: "técnica", tecnologico: "tecnológico", ingles: "inglés", frances: "francés", portugues: "portugués", electronica: "electrónica", mecanica: "mecánica", informatica: "informática", quimica: "química", fisica: "física", matematica: "matemática", matematicas: "matemáticas", economia: "economía", enfermeria: "enfermería", contaduria: "contaduría", ingenieria: "ingeniería", electrico: "eléctrico", electrica: "eléctrica", maestria: "maestría", diseno: "diseño", grafico: "gráfico", publica: "pública", publico: "público", turistica: "turística", turistico: "turístico", estetica: "estética", gastronomia: "gastronomía", panaderia: "panadería", reposteria: "repostería", pedagogia: "pedagogía", carpinteria: "carpintería", soldaduria: "soldaduría", fotografia: "fotografía", computacion: "computación", computo: "cómputo", medicas: "médicas", medica: "médica", topografia: "topografía", filosofia: "filosofía", geografia: "geografía", ebanisteria: "ebanistería", ofimatica: "ofimática", robotica: "robótica", jose: "José", maria: "María", ramon: "Ramón", limon: "Limón", perez: "Pérez", tibas: "Tibás", escazu: "Escazú", napoleon: "Napoleón", lucia: "Lucía", garcia: "García", jesus: "Jesús", belen: "Belén", canas: "Cañas", poas: "Poás", santisima: "Santísima" };
const conTilde = (w: string): string => {
  const k = w.toLowerCase(), v = TILDES[k] ?? (/[a-z]{3,}cion$/.test(k) ? k.replace(/cion$/, "ción") : /[a-z]{2,}logia$/.test(k) ? k.replace(/logia$/, "logía") : "");
  return !v || k !== w && w === w.toUpperCase() ? w : /^\p{Lu}/u.test(w) ? mayuscula(v) : v;
};
/** «administracion de empresas» → «Administración de empresas». Only spelling. */
export const bienEscrito = (t0: string, en = false, t = t0.replace(/^\s*(?:el\s+)?bachi(?=\s|$)/i, "Bachillerato")): string => mayuscula(sinPunto((/\p{Ll}/u.test(t) || t.trim().length <= 6 ? t : t.toLowerCase()).replace(/\s+/g, " ")).replace(/[\p{L}]+/gu, (w) => (SIGLAS.has(w.toLowerCase()) ? w.toUpperCase() : en ? w : conTilde(w))));
/** A place that is not in the table: its words, with capitals where a name has them. */
export function nombreDeLugar(t: string): string {
  const x = sinPunto(t.replace(/\s+/g, " ")), altas = !/\p{Ll}/u.test(x) && /\s/.test(x), bajas = !/\p{Lu}/u.test(x);
  const y = !altas && !bajas ? mayuscula(x).replace(/\bctp\b/gi, "CTP") : x.toLowerCase().split(" ").map((w, i) => (SIGLAS.has(pliega(w)) ? w.toUpperCase() : i && MENORES.has(w) ? w : mayuscula(conTilde(w)))).join(" ");
  return y.replace(/^CTP (?:de |del )?(?=\p{L})/u, (m) => `Colegio Técnico Profesional ${/del $/i.test(m) ? "del" : "de"} `);
}
