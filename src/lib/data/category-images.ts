import { CATEGORY_GROUPS } from "@/lib/data/categories";

// ─── Per-category service IMAGES (sprint 512) ────────────────────────────────
// Real, curated photos (Unsplash CDN, same approach as the landing carousel/explore-tabs)
// keyed by CATEGORY id. A category WITHOUT an entry here falls back to a branded gradient +
// the group icon (see <ServiceImage>), so EVERY category always has a fitting visual.
//
// EASY TO EXTEND / REPLACE: just add or change a line —
//   nutricion: "https://images.unsplash.com/photo-XXXX?w=800&auto=format&fit=crop&q=70",
// (the owner reviews + swaps any that don't match, or uploads better ones later).
//
// "v" = verified (reused from the live landing carousel/explore-tabs, known-good).
// The rest are best-effort matches; broken URLs degrade to the branded fallback via onError.
//
// Se piden a Unsplash al tamaño justo (srcSet de 800 y 1100 px) y en el formato
// que el teléfono mejor lee (AVIF en el iPhone): pesan menos que una copia
// propia en WebP (7-oct-2026). Las dos que Unsplash ya no tenía se quitaron.
const U = (id: string) => `https://images.unsplash.com/photo-${id}?w=1100&auto=format&fit=crop&q=70`;

const CATEGORY_IMAGE: Record<string, string> = {
  electromecanica: U("1649038780045-235e4b6e40b4"), // técnico trabajando un motor eléctrico (1-oct-2026)
  soldadura: U("1504328345606-18bbc8c9d7d1"),   // soldador con careta (1-oct-2026)
  aire_acondicionado: U("1759772238012-9d5ad59ae637"), // equipo split en la pared (1-oct-2026)
  reparacion_electrodomesticos: U("1674471361352-a1977cf3f18e"), // técnico reparando un electrodoméstico (1-oct-2026)
  // ── Hogar y construcción ──
  plomeria: U("1749532125405-70950966b0e5"),  // foto clara 16-dic-2026: bhagya laxmi (Unsplash)
  electricidad: U("1621905251189-08b45d6a269e"),        // v
  construccion: U("1664662568348-24b1482b6354"),  // foto clara 16-dic-2026: Thatselby (Unsplash)
  pintura: U("1562259949-e8e7689d7828"),                // v
  carpinteria: U("1626081063434-79a2169791b1"),  // foto clara 16-dic-2026: Ryno Marais (Unsplash)
  pisos: U("1586023492125-27b2c045efd7"),               // v (explore-tabs)
  cerrajeria: U("1558002038-1055907df827"),
  techos: U("1632759145351-1d592919f522"),
  remodelacion: U("1781876633309-cbc3edd4c4e1"),  // foto clara 16-dic-2026: Mugabi Owen (Unsplash)
  // ── Jardín y exterior ──
  jardineria: U("1416879595882-3373a0480b5b"),          // v
  poda_arboles: U("1611843467160-25afb8df1074"),
  paisajismo: U("1558904541-efa843a96f01"),
  limpieza_piscinas: U("1576013551627-0cc20b96c2a7"),
  // ── Limpieza ──
  limpieza: U("1758272422155-d898efd14f81"),  // foto clara 16-dic-2026: Vitaly Gariev (Unsplash)
  limpieza_oficinas: U("1497366216548-37526070297c"),
  // ── Tecnología (verified tech photo reused for related ids) ──
  tecnologia: U("1518770660439-4636190af475"),          // v
  desarrollo_web: U("1547658719-da2b51169166"),
  reparacion_computadoras: U("1518770660439-4636190af475"),  // v
  soporte_tecnico: U("1658240527554-9cf987b4de49"),  // foto clara 16-dic-2026: Revendo (Unsplash)
  redes_internet: U("1729549223893-b340db51e577"),  // foto clara 16-dic-2026: Gavin Allanwood (Unsplash)
  diseno_grafico: U("1605719125065-3dd9e3f79057"),  // foto clara 16-dic-2026: Helena Lopes (Unsplash)
  diseno_apps: U("1512941937669-90a1b58e7e9c"),
  // ── Servicios empresariales ──
  contabilidad: U("1554224155-6726b3ff858f"),
  legal: U("1589829545856-d10d557cf95f"),
  consultoria: U("1454165804606-c3d57bc86b40"),
  marketing_digital: U("1542744173-05336fcc7ad4"),  // foto clara 16-dic-2026: Campaign Creators (Unsplash)
  fotografia: U("1541516160071-4bb0c5af65ba"),  // foto clara 16-dic-2026: Marco Xu (Unsplash)
  produccion_video: U("1594872669049-dc410962d0cc"),  // foto clara 16-dic-2026: Kyle Loftus (Unsplash)
  bienes_raices: U("1560518883-ce09059eeffa"),
  traduccion: U("1456513080510-7bf3a84b82f8"),
  // ── Salud y bienestar ──
  fisioterapia: U("1706353399656-210cca727a33"),
  entrenamiento_personal: U("1758875569256-f37c438cac65"),  // foto clara 16-dic-2026: Vitaly Gariev (Unsplash)
  entrenamiento_deportivo: U("1517649763962-0c623066013b"),
  nutricion: U("1490645935967-10de6ba17061"),
  masajes: U("1600334129128-685c5582fd35"),
  psicologia: U("1758273240403-052b3c99f636"),
  odontologia: U("1606811841689-23dfddce3e95"),
  medicina_domicilio: U("1758691461935-202e2ef6b69f"),
  enfermeria: U("1576765608535-5f04d1e3f289"),
  veterinaria: U("1700665537604-412e89a285c3"),  // foto clara 16-dic-2026: Jonatan Bustos (Unsplash)
  cuido_mascotas: U("1450778869180-41d0601e046e"),
  peluqueria_canina: U("1591946614720-90a587da4a36"),
  cuidado_adultos: U("1576765608535-5f04d1e3f289"),
  // ── Belleza y estética (verified belleza photo reused) ──
  peluqueria: U("1560066984-138dadb4c035"),             // v
  maquillaje: U("1487412947147-5cebf100ffc2"),
  unhas: U("1604654894610-df63bc536371"),
  estetica_facial: U("1570172619644-dfd03ed5d881"),
  depilacion: U("1626954079979-ec4f7b05e032"),
  // ── Educación y clases ──
  tutorias: U("1503676260728-1c00da094a0b"),
  idiomas: U("1546410531-bb4caa6b424d"),
  musica: U("1758524944402-1903b38f848f"),  // foto clara 16-dic-2026: Vitaly Gariev (Unsplash)
  matematicas: U("1635070041078-e363dbe005cb"),
  clases_cocina: U("1556910103-1c02745aae4d"),
  clases_manejo: U("1449965408869-eaa3f722e40d"),
  // ── Mudanzas y transporte (verified) ──
  mudanzas: U("1600518464441-9154a4dea21b"),            // v
  fletes: U("1601584115197-04ecc0da31d7"),
  mensajeria: U("1586528116311-ad8dd3c8310d"),
  // ── Eventos ──
  fotografia_eventos: U("1629756048377-09540f52caa1"),
  videografia: U("1492684223066-81342ee5ff30"),
  dj_sonido: U("1547210841-2ceb0c5f0679"),              // Unsplash: Krys Amon
  chef: U("1556911073-52527ac43761"),  // foto clara 16-dic-2026: Jason Briscoe (Unsplash)
  catering: U("1555244162-803834f70033"),
  decoracion: U("1633330977020-2bdfb8530cc2"),
  bartending: U("1681412330003-2ce8e52f4aa8"),  // foto clara 16-dic-2026: OurWhisky Foundation (Unsplash)
  // ── Seguridad (verified) ──
  seguridad: U("1557597774-9d273605dfa9"),              // v
  cctv: U("1557597774-9d273605dfa9"),              // v
  camaras_seguridad: U("1557597774-9d273605dfa9"),              // v
  guardas_seguridad: U("1551836022-d5d88e9218df"),
  alarmas: U("1697382608786-bcf4c113b86e"),            // teclado de alarma (antes repetía la de cerrajería)
  // ── Vehículos y movilidad (verified mecánica photo reused) ──
  mecanica: U("1771340012319-0b4fca008b54"),  // foto clara 16-dic-2026: Dextar Studio (Unsplash)
  hojalateria: U("1599256621730-535171e28e50"),
  electricidad_automotriz: U("1771340012319-0b4fca008b54"),  // foto clara 16-dic-2026: Dextar Studio (Unsplash)
  cambio_llantas: U("1486262715619-67b85e0b08d3"),
};

// CATEGORY id → its catalog GROUP id (drives the branded fallback gradient + icon).
const ID_TO_GROUP = new Map<string, string>();
for (const g of CATEGORY_GROUPS) for (const it of g.items) ID_TO_GROUP.set(it.id, g.id);

// Punto de enfoque (CSS object-position) de las fotos cuyo sujeto queda fuera del
// recorte vertical de las tarjetas (4/5). Sin entrada = centrado. Revisado el 1-oct-2026
// en computadora (1440) y teléfono (iPhone 15 Pro).
const CATEGORY_IMAGE_POSITION: Record<string, string> = {
  electricidad: "58% 50%",   // manos y tomacorriente al centro (antes solo la cara)
  plomeria: "80% 50%",       // el fontanero junto al lavamanos (foto clara 16-dic-2026)
  // Revisado otra vez el 1-oct-2026: el centro va sobre el TRABAJO (manos + herramienta), no la cara.
  fletes: "12% 50%",         // el camión quedaba partido en el borde izquierdo
  mudanzas: "14% 50%",       // los cargadores con la maceta
  consultoria: "78% 50%",    // la mano con el lápiz sobre los planos
  maquillaje: "22% 50%",     // la mano aplicando el labial
  estetica_facial: "45% 50%", // la brocha sobre el rostro
  fotografia_eventos: "38% 50%", // el fotógrafo con la cámara
  legal: "72% 50%",          // la estatua con la balanza
  bienes_raices: "42% 50%",  // la casita y las llaves
  marketing_digital: "20% 50%", // las manos en el teclado (foto clara 16-dic-2026)
  pintura: "30% 50%",        // el rodillo
  nutricion: "55% 50%",
  unhas: "50% 100%",         // las uñas, más arriba del título
};

export function categoryImagePosition(id: string): string {
  return CATEGORY_IMAGE_POSITION[id] ?? "center";
}

export function categoryImageUrl(id: string): string | undefined {
  return CATEGORY_IMAGE[id];
}

/** Responsive candidates avoid sending the 1100px original to small cards. */
export function categoryImageSrcSet(id: string): string | undefined {
  const url = CATEGORY_IMAGE[id];
  if (!url?.startsWith("https://images.unsplash.com/")) return undefined;
  return [320, 480, 640, 800, 1100].map(width => `${url.replace("w=1100", `w=${width}`)} ${width}w`).join(", ");
}
export function categoryGroupId(id: string): string {
  return ID_TO_GROUP.get(id) ?? "";
}
