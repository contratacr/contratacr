import {
  Bean, Beef, Beer, BookA, Cake, BedDouble, BookOpen, Building2, Bus, Coffee, Compass, Droplets, Dumbbell, FileText, Fuel, Hammer,
  Hotel, House, IceCreamCone, Landmark, Mountain, PawPrint, Pill, ShoppingBag, ShoppingCart, SquareParking,
  Store, Utensils, Wrench, Scissors, Glasses, ScrollText,
  // Headings of the category tree without a production service group (lib/directory/category-tree.ts).
  Church, MapPinned, Truck, Martini, Palette, Radio, Trophy,
  // Subcategories of Tiendas and Restaurantes (taxonomy study 2026-12-09, rollout step 1; lib/directory/place-subcategories.ts).
  ChefHat, CookingPot, Croissant, Drumstick, Fish, FishSymbol, Flame, Flower, Gift, Ham, Hamburger, Lamp, Library, Pizza, Shirt,
  Plane, ShoppingBasket, Smartphone, Sandwich, Soup, Stethoscope, Volleyball, Wine, type LucideIcon,
} from "lucide-react";
import { categoryImageUrl } from "@/lib/data/category-images";
import { getCategoryGroupId } from "@/lib/data/categories";
import { getCategoryGroupIcon } from "@/lib/data/category-group-visuals";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { CATEGORY_ICONS } from "@/lib/data/category-icons";
import { placeSectionById } from "@/lib/directory/place-verticals";

/**
 * ONE source of truth for the photo and the icon of every business section, section variant, professional service group
 * and professional service (owner 2026-11-27: «si sale en la portada Talleres y en otro lado Talleres, misma imagen; igual
 * con los íconos mejorados»). Every screen imports from here; no screen keeps its own photo or icon map.
 *
 * Production stays as it is: the service photos (categoryImageUrl) and the service-group icons (getCategoryGroupIcon) keep
 * their production data files and this module reads them. The business sections (test only) bend to match production when a
 * label is shared (Belleza, Salud, Educación and the Talleres ↔ Mecánica photo). Table and history: docs/section-visuals.md.
 * The «improved» icon style (soft tinted circle, outline glyph) is <SectionIcon>/<CategoryIcon> in ./section-icon.tsx.
 */

const U = (id: string, w: number) => `https://images.unsplash.com/photo-${id}?w=${w}&auto=format&fit=crop&q=70`;

/** Business sections and their fixed variants ("section:variant"). photo = Unsplash id (null = icon only). */
const SECTION_VISUALS: Record<string, { photo: string | null; icon: LucideIcon }> = {
  restaurantes: { photo: "1621343607959-5d11ff0f1e39", icon: Utensils },
  cafes: { photo: "1595475038705-1af15f928681", icon: Coffee },
  "cafes:cafeterias": { photo: "1595475038705-1af15f928681", icon: Coffee },
  "cafes:bares": { photo: "1681412330003-2ce8e52f4aa8", icon: Beer }, // the Bartending photo
  "cafes:postres": { photo: null, icon: Croissant } /* «Panaderías y postres», old addresses only */,
  // One icon per type (owner 2026-12-26): the pins of /cafes?kind=…, the same glyphs as the rows of the category tree.
  "cafes:bakery": { photo: null, icon: Croissant },
  "cafes:pastry": { photo: null, icon: Cake },
  "cafes:ice_cream": { photo: null, icon: IceCreamCone },
  "cafes:pub": { photo: null, icon: Beer },
  "cafes:coffee_shop": { photo: null, icon: Bean },
  // Restaurant types (?cuisine= / ?soda=1). Photos of the home tabs (2026-12-22); the rest are icon only.
  "restaurantes:sodas": { photo: null, icon: ChefHat },
  "restaurantes:pizza": { photo: "1513104890138-7c749659a591", icon: Pizza },
  "restaurantes:pollo": { photo: "1626645738196-c2a7c87a8f58", icon: Drumstick },
  "restaurantes:hamburguesas": { photo: "1568901346375-23c9450c58cd", icon: Hamburger },
  "restaurantes:mariscos": { photo: "1565680018434-b513d5e5fd47", icon: Fish },
  "restaurantes:mexicana": { photo: "1565299585323-38d6b0865b47", icon: Flame },
  "restaurantes:china": { photo: null, icon: Soup },
  "restaurantes:italiana": { photo: null, icon: Wine },
  "restaurantes:japonesa": { photo: "1579871494447-9811cf80d66c", icon: FishSymbol },
  "restaurantes:carnes": { photo: "1600891964092-4316c288032e", icon: Ham },
  "restaurantes:sandwiches": { photo: null, icon: Sandwich },
  "restaurantes:asiatica": { photo: null, icon: CookingPot },
  supermercados: { photo: "1542838132-92c53300491e", icon: ShoppingCart },
  pulperias: { photo: "1698466632388-77a7495b89b5", icon: Store },
  ferreterias: { photo: "1581783898377-1c85bf937427", icon: Hammer },
  farmacias: { photo: "1648599980211-f8d72aef85ab", icon: Pill },
  gasolineras: { photo: "1678903434882-d8bc7782b953", icon: Fuel },
  talleres: { photo: "1771340012319-0b4fca008b54", icon: Wrench }, // = service Mecánica (production)
  bancos: { photo: "1758691737278-3af15b37af48", icon: Landmark },
  hospedaje: { photo: "1566073771259-6a8506099945", icon: BedDouble },
  "hospedaje:hoteles": { photo: "1566073771259-6a8506099945", icon: Hotel },
  "hospedaje:por-dias": { photo: null, icon: House },
  tours: { photo: "1519046904884-53103b34b206", icon: Compass },
  salud: { photo: "1576765608535-5f04d1e3f289", icon: Stethoscope }, // 2026-12-10: a heart read as «favorites» on a map pin; the group tile keeps its heart
  // Ópticas (group tree, owner 2026-12-09): opticians shown under Compras, served while Salud is off (?kind=optician).
  "salud:opticas": { photo: null, icon: Glasses },
  gimnasios: { photo: "1758875569256-f37c438cac65", icon: Dumbbell },
  veterinarias: { photo: "1681771768436-f5b67b83e194", icon: PawPrint },
  belleza: { photo: "1562322140-8baeececf3df", icon: Scissors }, // own photo (owner 2026-12-17: not the Peluquería photo next to it); also the service group Belleza
  parqueos: { photo: "1506521781263-d8422e82f27a", icon: SquareParking },
  lavacar: { photo: "1704796141009-5ed5cc8ca5f3", icon: Droplets },
  atracciones: { photo: "1705351978871-2b3316c25e6d", icon: Mountain },
  tiendas: { photo: "1441984904996-e0b6ba687e04", icon: ShoppingBag },
  // Store categories (?kind=, existing attributes.kind values).
  "tiendas:moda": { photo: null, icon: Shirt }, // same label as the service group «Moda» → its icon
  "tiendas:clothes": { photo: null, icon: Shirt },
  "tiendas:mobile_phone": { photo: "1511707171634-5f897ff02aa9", icon: Smartphone },
  "tiendas:tecnologia": { photo: null, icon: Smartphone },
  "tiendas:hogar": { photo: null, icon: Lamp }, // 2026-12-11: the sofa is the service «Muebles», the next row
  "tiendas:deportes": { photo: null, icon: Volleyball },
  "tiendas:books": { photo: "1507842217343-583bb7270b66", icon: BookA },
  "tiendas:libros": { photo: null, icon: Library },
  "tiendas:regalos": { photo: null, icon: Gift },
  "tiendas:floristerias": { photo: "1487530811176-3780de880c2d", icon: Flower },
  "tiendas:departamentos": { photo: null, icon: ShoppingBasket },
  "centros-comerciales": { photo: "1567958451986-2de427a4a0be", icon: Building2 },
  "mercados-y-carnicerias": { photo: "1757609907613-57c5ad21f12a", icon: Beef },
  "mercados-y-carnicerias:butcher": { photo: "1601642263169-e6159cd2320e", icon: Beef },
  // The photos of the two pages that mix several types show these ones: a farmers market, a beach trip (2026-12-26).
  "mercados-y-carnicerias:market": { photo: "1757609907613-57c5ad21f12a", icon: ShoppingBasket },
  "tours:travel_agency": { photo: "1519046904884-53103b34b206", icon: Plane },
  tramites: { photo: "1758518730162-09a142505bfd", icon: FileText },
  educacion: { photo: "1761208662734-fb46f1398551", icon: BookOpen }, // own photo (owner 2026-12-17: not the Tutorías photo next to it); also the service group Educación
  transporte: { photo: "1557223562-6c77ef16210f", icon: Bus },
};

/** Ids that have a visual (sections and "section:variant"). */
export const SECTION_VISUAL_IDS: readonly string[] = Object.keys(SECTION_VISUALS);

/** Photo URL of a business section or variant at the given width, or null when it has none. */
/** Unsplash id of a section's photo (key of SECTION_PHOTO_BLUR). */
export function sectionPhotoId(id: string): string | null {
  return SECTION_VISUALS[id]?.photo ?? null;
}

export function sectionPhoto(id: string, width = 700): string | null {
  const photo = SECTION_VISUALS[id]?.photo;
  return photo ? U(photo, width) : null;
}

/** Icon of a business section or variant (a variant without its own entry uses its section's). */
export function sectionIcon(id: string): LucideIcon {
  return SECTION_VISUALS[id]?.icon ?? SECTION_VISUALS[id.split(":")[0]]?.icon ?? Store;
}

/** Section of a directory vertical ("auto_services" → "talleres"). */
export function verticalSection(verticalId: string): string | null {
  return placeSectionById(verticalId)?.section ?? null;
}

/** Icon of a directory vertical: always its section's icon. */
export function sectionIconForVertical(verticalId: string): LucideIcon {
  return sectionIcon(verticalSection(verticalId) ?? "");
}

/** Photo of a directory vertical: always its section's photo. */
export function sectionPhotoForVertical(verticalId: string, width = 700): string | null {
  const section = verticalSection(verticalId);
  return section ? sectionPhoto(section, width) : null;
}

/** Icon of a group of the group tree (lib/directory/group-tree.ts, directory on): the production icon of the service group,
 * and its own icon for the headings that exist only in the tree. */
const TREE_ONLY_GROUP_ICONS: Record<string, LucideIcon> = {
  comer: ShoppingCart, dinero: Landmark, "servicios-publicos": ScrollText, "servicios-locales": Wrench, "mudanzas-y-envios": Truck, "vida-nocturna": Martini,
  "vida-activa": Trophy, arte: Palette, medios: Radio, "organizaciones-religiosas": Church, "sabor-local": MapPinned,
};
export function treeGroupIcon(groupId: string): LucideIcon {
  return TREE_ONLY_GROUP_ICONS[groupId] ?? getCategoryGroupIcon(groupId);
}

// ─── Professional services ──────────────────────────────────────────────────────────────────────────────────────────

/** Photo of a professional service at the given width (production data: lib/data/category-images.ts). */
export function categoryPhoto(categoryId: string, width = 1100): string | null {
  const url = categoryImageUrl(categoryId);
  return url ? url.replace(/w=\d+/, `w=${width}`) : null;
}

/** Icon of a professional service: its own icon (lib/data/category-icons.ts, owner 2026-12-10: Electricidad is a bolt, not the
 * sofa of Hogar); a service without one (a custom admin category) uses its group's icon. */
export function categoryIcon(categoryId: string): LucideIcon {
  // A duplicate id ("fontaneria") shows the icon of its live service, as its label already does.
  const live = canonicalServiceId(categoryId);
  return CATEGORY_ICONS[categoryId] ?? CATEGORY_ICONS[live] ?? getCategoryGroupIcon(getCategoryGroupId(categoryId) ?? getCategoryGroupId(live));
}

/** Icon of a professional service group (production data: lib/data/category-group-visuals.ts). */
export function serviceGroupIcon(groupId: string, iconKey?: string | null): LucideIcon {
  return getCategoryGroupIcon(groupId, iconKey);
}

/** One photo per service group: a service photo of the group; groups that share a label with a business section use the
 * section photo (same label → same photo); groups without any use the closest existing photo, never an invented one. */
const GROUP_SERVICE_PHOTO: Record<string, string> = {
  hogar: "electricidad", construccion_ingenieria: "construccion", limpieza: "limpieza", salud: "enfermeria",
  automotriz: "mecanica", tecnologia: "reparacion_computadoras", profesional: "contabilidad", comercios: "chef",
  creatividad: "diseno_grafico", eventos: "decoracion", agricultura: "jardineria", seguridad: "guardas_seguridad", mascotas: "veterinaria",
};
const GROUP_SECTION_PHOTO: Record<string, string> = { belleza: "belleza", educacion: "educacion", turismo: "tours", moda_y_cuidado_personal: "tiendas", restaurantes: "restaurantes" };

/** Photo URL of a service group at the given width, or null when none fits. */
export function serviceGroupPhoto(groupId: string, width = 700, groupIds: readonly string[] = []): string | null {
  const service = GROUP_SERVICE_PHOTO[groupId] ?? (GROUP_SECTION_PHOTO[groupId] ? undefined : groupIds.find((id) => categoryImageUrl(id)));
  if (service) return categoryPhoto(service, width);
  const section = GROUP_SECTION_PHOTO[groupId];
  return section ? sectionPhoto(section, width) : null;
}
