/**
 * The improved icon in a list row (owner 2026-12-10: «poner iconos mejorados en toda la app, que sea lo que nos describa»):
 * the circle of icon-badge.tsx, without shadow, with a navy glyph of stroke 1.8. It goes around the leading icon that labels
 * a row (panel, menus, tools, settings, help, profile facts); never around icons inside buttons, tab bars, header bars,
 * inputs, chips or chevrons. Plain class strings, so any module can use them. It is the class form of
 * components/ui/icono-mejorado.tsx; `tono` (cielo / hielo, owner 2026-12-16) comes from lib/iconos-tonos.ts.
 */
import { claseTono, type TonoIcono } from "@/lib/iconos-tonos";

const BASE = "grid shrink-0 place-items-center rounded-full [&_svg]:stroke-[1.8]";
const SIZE = { md: "h-10 w-10 [&_svg]:h-5 [&_svg]:w-5", sm: "h-9 w-9 [&_svg]:h-[18px] [&_svg]:w-[18px]" } as const;
const TONE = {
  brand: "!shadow-none",
  /** Selected row: the brand-blue gradient with a white glyph. */
  active: "bg-[linear-gradient(135deg,#33b8ea_0%,#0089c2_100%)] text-white",
  /** Destructive row (sign out, delete). */
  danger: "bg-red-50 text-red-600",
} as const;

export function rowIcon(tone: keyof typeof TONE = "brand", size: keyof typeof SIZE = "md", tono: TonoIcono = "hielo"): string {
  return `${BASE} ${SIZE[size]} ${tone === "brand" ? `${claseTono(tono)} ` : ""}${TONE[tone]}`;
}
/** The brand row icon in a given tone: rowIcon("brand", size, tono). */
export function rowIconTono(tono: TonoIcono, size: keyof typeof SIZE = "md"): string {
  return rowIcon("brand", size, tono);
}

/** 40 px (full-width rows) and 36 px (compact menus and sheets). */
export const ROW_ICON = rowIcon();
export const ROW_ICON_SM = rowIcon("brand", "sm");
