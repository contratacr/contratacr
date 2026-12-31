"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";

/** The final word and seal form one unbreakable inline unit. */
export function InlineIdentityName({ name, short, badge, href, onNameClick, className = "" }: {
  /** `short`: shown instead when `name` does not fit in one line (first name and first surname). */
  name: string; short?: string; badge?: ReactNode; href?: string; onNameClick?: () => void; className?: string;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const [shorten, setShorten] = useState(false);
  const hasBadge = !!badge;
  useEffect(() => {
    // The line is the nearest ancestor that is laid out as a block: an inline one is as wide as its text.
    let line = box.current?.parentElement ?? null;
    while (line && getComputedStyle(line).display === "inline") line = line.parentElement;
    if (!line || !short || short === name) return;
    const measure = () => {
      const style = getComputedStyle(box.current!);
      const pen = document.createElement("canvas").getContext("2d");
      if (!pen) return;
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const own = getComputedStyle(line!);
      const room = line!.clientWidth - parseFloat(own.paddingLeft) - parseFloat(own.paddingRight) - (hasBadge ? parseFloat(style.fontSize) * 1.3 : 0);
      if (room > 0) setShorten(pen.measureText(name.trim()).width > room);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(line);
    void document.fonts?.ready.then(measure);
    return () => watch.disconnect();
  }, [name, short, hasBadge]);
  const clean = (shorten && short ? short : name).trim();
  const split = clean.lastIndexOf(" ");
  const finalWord = Array.from(clean.slice(split + 1));
  // Very long unspaced commercial names can wrap too; keep their final
  // characters attached to the seal without creating horizontal overflow.
  const tail = (finalWord.length > 12 ? finalWord.slice(-8) : finalWord).join("");
  const prefix = clean.slice(0, clean.length - tail.length);
  // Both text portions open the same profile, but expose one keyboard and
  // screen-reader link with the complete name. The seal is a separate action.
  const text = (value: string, secondary = false) => href
    ? <Link href={href} aria-label={secondary ? undefined : clean} aria-hidden={secondary || undefined} tabIndex={secondary ? -1 : undefined} className="inline group-hover/name:text-[#009FD9] group-hover/name:underline">{value}</Link>
    : onNameClick ? <button type="button" onClick={onNameClick} aria-label={secondary ? undefined : clean} aria-hidden={secondary || undefined} tabIndex={secondary ? -1 : undefined} className="inline !min-h-0 text-left font-[inherit] group-hover/name:text-[#009FD9]">{value}</button>
      : value;
  return <span ref={box} data-inline-identity-name className={`min-w-0 whitespace-normal [overflow-wrap:anywhere] ${className}`}>
    <span data-identity-name-text className="group/name"><span data-profile-name-start>{prefix && text(prefix.trimEnd())}{prefix.endsWith(" ") && " "}</span><span data-identity-name-tail data-profile-name-tail className="whitespace-nowrap [overflow-wrap:normal]"><span data-profile-name-last-word>{text(tail, Boolean(prefix))}</span>{badge && <span data-identity-name-badge className="relative -top-[0.07em] ml-[0.3em] inline-flex items-center align-middle leading-none [&_[data-verified-seal]]:h-[1em] [&_[data-verified-seal]]:w-[1em] [&_[data-verification-badge]]:before:absolute [&_[data-verification-badge]]:before:-inset-2">{badge}</span>}</span></span>
  </span>;
}
