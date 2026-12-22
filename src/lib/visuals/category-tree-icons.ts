import {
  Activity, Ambulance, Aperture, Apple, Axe, Bike, BookA, Brain, Brush, BrushCleaning, Bug, Cake, Calculator, Camera, Cctv,
  Code, Cog, CookingPot, Dog, DoorOpen, Disc3, Eye, Fence, FileCheck, FlameKindling, FlaskConical, Flower2, Hand, HandCoins,
  HardHat, Headset, HeartHandshake, House, HousePlus, KeyRound, Languages, Layers, Leaf, Megaphone, MonitorCog, Music, Network,
  NotebookPen, Package, PaintRoller, PartyPopper, PenTool, PlugZap, Ruler, Scale, Shield, ShieldCheck, ShowerHead, Smile,
  SmilePlus, Snowflake, Sofa, Speaker, Spool, Sprout, Stethoscope, TrafficCone, Tractor, Trash2, TriangleAlert, Users,
  UtensilsCrossed, WashingMachine, Wheat, Zap, Briefcase, type LucideIcon,
} from "lucide-react";
import { CATEGORY_ICONS } from "@/lib/data/category-icons";
import { treeLinkSection, treeServicePlace, type TreeCategory } from "@/lib/directory/group-tree";
import { sectionIcon, treeGroupIcon } from "@/lib/visuals/section-visuals";

/**
 * Icons of the categories of the group tree (lib/directory/group-tree.ts; owner 2026-12-09: one lucide icon per category,
 * the same on every row). A place category (section, subcategory or view) uses its place visual from section-visuals.ts;
 * a service-only category uses its own icon below, and every service of a category shows the category's icon. Only the
 * screens that draw category rows import this file (/servicios, «Más categorías»), so the menus stay light.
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
};

/** Icon of a tree category. */
export function treeCategoryIcon(category: TreeCategory, groupId?: string): LucideIcon {
  if (category.link && treeLinkSection(category.link)) return sectionIcon(category.link);
  if (category.section) return sectionIcon(category.section);
  return (category.icon && ICONS[category.icon]) || treeGroupIcon(groupId ?? "");
}

/** Icon of a service: its own icon first (lib/data/category-icons.ts, owner 2026-12-10), the same one chips, cards and pins show;
 * a service with no icon of its own uses its category's visual, then its group's. Before 2026-12-11 a service under a place
 * category took the category's icon first, so Vehículos showed nine wrenches in a row («mucho icono se repite»). */
export function treeServiceIcon(serviceId: string, groupId?: string | null): LucideIcon {
  if (CATEGORY_ICONS[serviceId]) return CATEGORY_ICONS[serviceId];
  const placed = treeServicePlace(serviceId);
  return placed ? treeCategoryIcon(placed.category, placed.group.id) : treeGroupIcon(groupId ?? "");
}
