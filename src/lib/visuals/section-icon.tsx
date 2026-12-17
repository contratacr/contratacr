import { categoryIcon, sectionIcon, sectionIconForVertical, serviceGroupIcon, verticalSection } from "@/lib/visuals/section-visuals";
import { IconBadge, type VisualIconSize } from "@/lib/visuals/icon-badge";
import { tonoDe } from "@/lib/iconos-tonos";

/* The circle itself lives in icon-badge.tsx, which does not load the icon maps: shared pieces (empty states, the
   notification bell) import it from there. */
export * from "@/lib/visuals/icon-badge";

/** Icon of a business section, a section variant ("cafes:bares") or a directory vertical (`vertical`). */
export function SectionIcon({ id, vertical, size, active, className, glyphClassName }: { id?: string; vertical?: string; size?: VisualIconSize; active?: boolean; className?: string; glyphClassName?: string }) {
  const icon = vertical ? sectionIconForVertical(vertical) : sectionIcon(id ?? "");
  // Its fixed tone (lib/iconos-tonos.ts): the same section looks the same everywhere.
  const tono = tonoDe("seccion", vertical ? verticalSection(vertical) : id);
  return <IconBadge icon={icon} size={size} active={active} tono={tono} className={className} glyphClassName={glyphClassName} data={{ "data-section-icon": id ?? vertical ?? "" }} />;
}

/** Icon of a professional service (its group's icon) or, with `group`, of a service group. A group has its fixed tone
 * (lib/iconos-tonos.ts); a single service is browsing, so hielo. */
export function CategoryIcon({ id, group, size, active, className, glyphClassName }: { id?: string; group?: string; size?: VisualIconSize; active?: boolean; className?: string; glyphClassName?: string }) {
  const icon = group ? serviceGroupIcon(group) : categoryIcon(id ?? "");
  return <IconBadge icon={icon} size={size} active={active} tono={group ? tonoDe("grupo", group) : "hielo"} className={className} glyphClassName={glyphClassName} data={{ "data-category-icon": group ?? id ?? "" }} />;
}
