import {
  Activity, Ambulance, Aperture, Apple, Axe, Bike, BookA, Brain, Brush, BrushCleaning, Bug, Cake, Calculator, Camera, Cctv,
  Code, Cog, CookingPot, Dog, DoorOpen, Disc3, Eye, Fence, FileCheck, FlameKindling, FlaskConical, Flower2, Hand, HandCoins,
  HardHat, Headset, HeartHandshake, House, HousePlus, KeyRound, Languages, Layers, Leaf, Megaphone, MonitorCog, Music, Network,
  NotebookPen, Package, PaintRoller, PartyPopper, PenTool, PlugZap, Ruler, Scale, Shield, ShieldCheck, ShowerHead, Smile,
  SmilePlus, Snowflake, Sofa, Speaker, Spool, Sprout, Stethoscope, TrafficCone, Tractor, Trash2, TriangleAlert, Users,
  UtensilsCrossed, WashingMachine, Wheat, Zap, Briefcase, Bird, FerrisWheel, Landmark, Sun, Trees, Waves,
  Baby, Bean, Beer, CreditCard, Shirt, ShoppingBasket, Croissant, Fish, Gamepad2, IceCreamCone, Milk, Plane, Ship, Tent, ToyBrick, type LucideIcon,
} from "lucide-react";
import { CATEGORY_ICONS } from "@/lib/data/category-icons";
import { treeServicePlace, type TreeRow } from "@/lib/directory/group-tree";
import { sectionIcon, treeGroupIcon } from "@/lib/visuals/section-visuals";

/**
 * Icons of the rows of the category tree (lib/directory/category-tree.ts). A place row (section, subcategory or view) uses
 * its place visual from section-visuals.ts unless it names an `icon`: a glyph below or a service whose icon it shares. A
 * service row uses its own icon (lib/data/category-icons.ts). Only the screens that draw category rows import this file.
 */
const ICONS: Readonly<Record<string, LucideIcon>> = {
  activity: Activity, ambulance: Ambulance, aperture: Aperture, apple: Apple, axe: Axe, bike: Bike, "book-a": BookA,
  brain: Brain, brush: Brush, "brush-cleaning": BrushCleaning, bug: Bug, cake: Cake, calculator: Calculator, camera: Camera,
  cctv: Cctv, code: Code, cog: Cog, "cooking-pot": CookingPot, dog: Dog, "door-open": DoorOpen, "disc-3": Disc3, eye: Eye,
  fence: Fence, "file-check": FileCheck, "flame-kindling": FlameKindling, "flask-conical": FlaskConical, "flower-2": Flower2,
  hand: Hand, "hand-coins": HandCoins, "hard-hat": HardHat, headset: Headset, sofa: Sofa, "heart-handshake": HeartHandshake, house: House,
  "house-plus": HousePlus, "key-round": KeyRound, languages: Languages, layers: Layers, leaf: Leaf, megaphone: Megaphone,
  "monitor-cog": MonitorCog, music: Music, network: Network, "notebook-pen": NotebookPen, package: Package,
  "paint-roller": PaintRoller, "party-popper": PartyPopper, "pen-tool": PenTool, "plug-zap": PlugZap, ruler: Ruler,
  scale: Scale, shield: Shield, "shield-check": ShieldCheck, "shower-head": ShowerHead, smile: Smile, "smile-plus": SmilePlus,
  snowflake: Snowflake, speaker: Speaker, spool: Spool, sprout: Sprout, stethoscope: Stethoscope, "traffic-cone": TrafficCone,
  tractor: Tractor, "trash-2": Trash2, "triangle-alert": TriangleAlert, users: Users, "utensils-crossed": UtensilsCrossed,
  "washing-machine": WashingMachine, wheat: Wheat, zap: Zap, briefcase: Briefcase,
  bird: Bird, "ferris-wheel": FerrisWheel, landmark: Landmark, sun: Sun, trees: Trees, waves: Waves,
  baby: Baby, bean: Bean, beer: Beer, croissant: Croissant, "credit-card": CreditCard, shirt: Shirt, "shopping-basket": ShoppingBasket, fish: Fish, "gamepad-2": Gamepad2, "ice-cream-cone": IceCreamCone, milk: Milk, plane: Plane, ship: Ship,
  tent: Tent, "toy-brick": ToyBrick,
};

/** Icon of a row of the tree. */
export function treeRowIcon(row: TreeRow, headingId?: string): LucideIcon {
  if (row.service) return CATEGORY_ICONS[row.service] ?? SERVICE_ICONS[row.service] ?? treeGroupIcon(headingId ?? "");
  if (row.icon?.includes(":")) return sectionIcon(row.icon);
  if (row.icon) return ICONS[row.icon] ?? CATEGORY_ICONS[row.icon] ?? SERVICE_ICONS[row.icon] ?? treeGroupIcon(headingId ?? "");
  return row.section ? sectionIcon(row.link ?? row.section) : treeGroupIcon(headingId ?? "");
}

/** Services without an icon of their own in the catalogue. */
const SERVICE_ICONS: Readonly<Record<string, LucideIcon>> = {
  alarmas_para_vehiculos: ShieldCheck, asistente_administrativo: Headset, call_center: Headset, clases_de_doblaje: Music,
  consultoria_alimentaria: Briefcase, hidro_lavado_de_paredes_y_techos: BrushCleaning, imprenta: Megaphone,
  logistica_y_distribucion: Package, manufactura: Cog, vendedor: Users,
};

/** Icon of a service: its own icon first (owner 2026-12-10), the same one chips, cards and pins show; an admin category
 * without one uses its heading's. */
export function treeServiceIcon(serviceId: string, groupId?: string | null): LucideIcon {
  const placed = treeServicePlace(serviceId);
  return CATEGORY_ICONS[serviceId] ?? SERVICE_ICONS[serviceId] ?? (placed ? treeRowIcon(placed.category, placed.group.id) : treeGroupIcon(groupId ?? ""));
}
