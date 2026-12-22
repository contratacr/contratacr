"use client";
import { useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { HOME_FIRST_HEADINGS } from "@/lib/directory/category-tree";
import { headingHref } from "@/lib/directory/category-menu";
import { treeGroupIcon } from "@/lib/visuals/section-visuals";
import { IconBadge } from "@/lib/visuals/icon-badge";
import { cn } from "@/lib/utils";

const TILE = "ccr-toque flex h-full w-full flex-col items-center gap-2 rounded-2xl px-1 py-3 text-center text-[13px] font-bold leading-tight text-[#162543] transition-colors hover:bg-[#EBF5FB] hover:text-[#007fae] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9] sm:text-[15px]";

/**
 * Categories of the home, directory on (owner 2026-12-22): the headings of the category tree in its order. The first
 * HOME_FIRST_HEADINGS show at once and «Más» opens the rest in place. All of them are in the HTML from the start, so
 * nothing loads or moves above when it opens. A heading opens its categories (/servicios?grupo=…).
 */
export function HomeHeadings({ headings, more, less }: { headings: { id: string; label: string }[]; more: string; less: string }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <ul id="home-categorias" data-home-headings className="grid grid-cols-3 gap-1 sm:grid-cols-4 sm:gap-2 lg:grid-cols-6">
      {headings.map((h, i) => (
        <li key={h.id} hidden={!open && i >= HOME_FIRST_HEADINGS}>
          <Link href={headingHref(h.id)} prefetch={false} data-home-heading={h.id} data-b3 style={{ ["--b3" as string]: Math.floor(i / 3) + 1 }} className={TILE}>
            <IconBadge icon={treeGroupIcon(h.id)} size="lg" className="!shadow-none" />
            <span className="[overflow-wrap:break-word] max-w-full">{h.label}</span>
          </Link>
        </li>
      ))}
      <li>
        <button
          ref={toggle}
          type="button"
          data-home-more=""
          data-b3
          style={{ ["--b3" as string]: 4 }}
          aria-expanded={open}
          aria-controls="home-categorias"
          onClick={() => {
            // Closing removes the rows above the button: keep the block in view.
            if (open) window.requestAnimationFrame(() => toggle.current?.scrollIntoView({ block: "nearest" }));
            setOpen(!open);
          }}
          className={cn(TILE, "cursor-pointer")}
        >
          <IconBadge icon={MoreHorizontal} size="lg" active={open} className="!shadow-none" />
          <span>{open ? less : more}</span>
        </button>
      </li>
    </ul>
  );
}
