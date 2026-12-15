import type React from "react";
import { cn } from "@/lib/utils";

/** Gorro navideño puesto sobre la parte superior de todo el símbolo (C y R) con la cola caída a la derecha. Solo se ve en temporada (html[data-navidad]); el resto del año no existe visualmente. */
function GorroNavideno() {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 140" className="ccr-gorro-navidad pointer-events-none absolute left-[5.1px] top-[-2.05px] hidden h-[16.1px] w-[23px]">
      <g className="ccr-gorro-navidad-mece">
        <path d="M26 84 C20 44 56 14 100 14 C146 14 182 42 178 86 C177 100 175 110 172 118 L158 114 C160 104 160 96 156 90 L100 96 Z" fill="#d6404b"/>
        <path d="M150 30 C174 46 182 68 178 94 C177 104 175 112 172 118 L160 115 C163 104 162 96 156 90 C166 76 164 50 150 30 Z" fill="#b02a35" opacity=".5"/>
        <path d="M100 18 C112 38 114 64 108 92" fill="none" stroke="#9e2330" strokeWidth="2" opacity=".5"/><path d="M58 30 C46 50 44 70 50 88" fill="none" stroke="#9e2330" strokeWidth="2" opacity=".4"/>
        <path d="M38 70 C40 44 64 24 98 20 C74 32 58 50 54 78 Z" fill="#fff" opacity=".2"/>
        <circle cx="22.0" cy="80.0" r="13.6" fill="#bcd2e3"/><circle cx="26.6" cy="81.1" r="13.6" fill="#bcd2e3"/><circle cx="31.2" cy="82.2" r="13.6" fill="#bcd2e3"/><circle cx="35.8" cy="83.2" r="13.6" fill="#bcd2e3"/><circle cx="40.4" cy="84.2" r="13.6" fill="#bcd2e3"/><circle cx="44.9" cy="85.0" r="13.6" fill="#bcd2e3"/><circle cx="49.5" cy="85.8" r="13.6" fill="#bcd2e3"/><circle cx="54.1" cy="86.5" r="13.6" fill="#bcd2e3"/><circle cx="58.7" cy="87.2" r="13.6" fill="#bcd2e3"/><circle cx="63.3" cy="87.8" r="13.6" fill="#bcd2e3"/><circle cx="67.9" cy="88.3" r="13.6" fill="#bcd2e3"/><circle cx="72.5" cy="88.8" r="13.6" fill="#bcd2e3"/><circle cx="77.1" cy="89.1" r="13.6" fill="#bcd2e3"/><circle cx="81.6" cy="89.4" r="13.6" fill="#bcd2e3"/><circle cx="86.2" cy="89.7" r="13.6" fill="#bcd2e3"/><circle cx="90.8" cy="89.9" r="13.6" fill="#bcd2e3"/><circle cx="95.4" cy="90.0" r="13.6" fill="#bcd2e3"/><circle cx="100.0" cy="90.0" r="13.6" fill="#bcd2e3"/><circle cx="104.6" cy="90.0" r="13.6" fill="#bcd2e3"/><circle cx="109.2" cy="89.9" r="13.6" fill="#bcd2e3"/><circle cx="113.8" cy="89.7" r="13.6" fill="#bcd2e3"/><circle cx="118.4" cy="89.4" r="13.6" fill="#bcd2e3"/><circle cx="122.9" cy="89.1" r="13.6" fill="#bcd2e3"/><circle cx="127.5" cy="88.8" r="13.6" fill="#bcd2e3"/><circle cx="132.1" cy="88.3" r="13.6" fill="#bcd2e3"/><circle cx="136.7" cy="87.8" r="13.6" fill="#bcd2e3"/><circle cx="141.3" cy="87.2" r="13.6" fill="#bcd2e3"/><circle cx="145.9" cy="86.5" r="13.6" fill="#bcd2e3"/><circle cx="150.5" cy="85.8" r="13.6" fill="#bcd2e3"/><circle cx="155.1" cy="85.0" r="13.6" fill="#bcd2e3"/><circle cx="159.6" cy="84.2" r="13.6" fill="#bcd2e3"/><circle cx="164.2" cy="83.2" r="13.6" fill="#bcd2e3"/><circle cx="168.8" cy="82.2" r="13.6" fill="#bcd2e3"/><circle cx="173.4" cy="81.1" r="13.6" fill="#bcd2e3"/><circle cx="178.0" cy="80.0" r="13.6" fill="#bcd2e3"/><circle cx="22.0" cy="80.0" r="12.2" fill="#fff"/><circle cx="26.6" cy="81.1" r="12.2" fill="#fff"/><circle cx="31.2" cy="82.2" r="12.2" fill="#fff"/><circle cx="35.8" cy="83.2" r="12.2" fill="#fff"/><circle cx="40.4" cy="84.2" r="12.2" fill="#fff"/><circle cx="44.9" cy="85.0" r="12.2" fill="#fff"/><circle cx="49.5" cy="85.8" r="12.2" fill="#fff"/><circle cx="54.1" cy="86.5" r="12.2" fill="#fff"/><circle cx="58.7" cy="87.2" r="12.2" fill="#fff"/><circle cx="63.3" cy="87.8" r="12.2" fill="#fff"/><circle cx="67.9" cy="88.3" r="12.2" fill="#fff"/><circle cx="72.5" cy="88.8" r="12.2" fill="#fff"/><circle cx="77.1" cy="89.1" r="12.2" fill="#fff"/><circle cx="81.6" cy="89.4" r="12.2" fill="#fff"/><circle cx="86.2" cy="89.7" r="12.2" fill="#fff"/><circle cx="90.8" cy="89.9" r="12.2" fill="#fff"/><circle cx="95.4" cy="90.0" r="12.2" fill="#fff"/><circle cx="100.0" cy="90.0" r="12.2" fill="#fff"/><circle cx="104.6" cy="90.0" r="12.2" fill="#fff"/><circle cx="109.2" cy="89.9" r="12.2" fill="#fff"/><circle cx="113.8" cy="89.7" r="12.2" fill="#fff"/><circle cx="118.4" cy="89.4" r="12.2" fill="#fff"/><circle cx="122.9" cy="89.1" r="12.2" fill="#fff"/><circle cx="127.5" cy="88.8" r="12.2" fill="#fff"/><circle cx="132.1" cy="88.3" r="12.2" fill="#fff"/><circle cx="136.7" cy="87.8" r="12.2" fill="#fff"/><circle cx="141.3" cy="87.2" r="12.2" fill="#fff"/><circle cx="145.9" cy="86.5" r="12.2" fill="#fff"/><circle cx="150.5" cy="85.8" r="12.2" fill="#fff"/><circle cx="155.1" cy="85.0" r="12.2" fill="#fff"/><circle cx="159.6" cy="84.2" r="12.2" fill="#fff"/><circle cx="164.2" cy="83.2" r="12.2" fill="#fff"/><circle cx="168.8" cy="82.2" r="12.2" fill="#fff"/><circle cx="173.4" cy="81.1" r="12.2" fill="#fff"/><circle cx="178.0" cy="80.0" r="12.2" fill="#fff"/><path d="M36 82 Q100 103 164 82" fill="none" stroke="#dce8f1" strokeWidth="3" strokeLinecap="round"/><circle cx="179.6" cy="124.0" r="7.4" fill="#bcd2e3"/><circle cx="177.8" cy="129.7" r="7.4" fill="#bcd2e3"/><circle cx="173.0" cy="133.1" r="7.4" fill="#bcd2e3"/><circle cx="167.0" cy="133.1" r="7.4" fill="#bcd2e3"/><circle cx="162.2" cy="129.7" r="7.4" fill="#bcd2e3"/><circle cx="160.4" cy="124.0" r="7.4" fill="#bcd2e3"/><circle cx="162.2" cy="118.3" r="7.4" fill="#bcd2e3"/><circle cx="167.0" cy="114.9" r="7.4" fill="#bcd2e3"/><circle cx="173.0" cy="114.9" r="7.4" fill="#bcd2e3"/><circle cx="177.8" cy="118.3" r="7.4" fill="#bcd2e3"/><circle cx="170.0" cy="124.0" r="12.1" fill="#bcd2e3"/><circle cx="179.6" cy="124.0" r="6.0" fill="#fff"/><circle cx="177.8" cy="129.7" r="6.0" fill="#fff"/><circle cx="173.0" cy="133.1" r="6.0" fill="#fff"/><circle cx="167.0" cy="133.1" r="6.0" fill="#fff"/><circle cx="162.2" cy="129.7" r="6.0" fill="#fff"/><circle cx="160.4" cy="124.0" r="6.0" fill="#fff"/><circle cx="162.2" cy="118.3" r="6.0" fill="#fff"/><circle cx="167.0" cy="114.9" r="6.0" fill="#fff"/><circle cx="173.0" cy="114.9" r="6.0" fill="#fff"/><circle cx="177.8" cy="118.3" r="6.0" fill="#fff"/><circle cx="170.0" cy="124.0" r="10.7" fill="#fff"/><circle cx="172.0" cy="126.5" r="4.3" fill="#dce8f1"/>
      </g>
    </svg>
  );
}


const COLORES_LUCES = ["#e5333f", "#ffb21e", "#27b36a", "#12a4e6"];
const TRAMOS_LUCES = [1, 26.75, 52.5, 78.25];

/** Guirnalda de luces sobre el nombre «ContrataCR». Solo se ve en temporada (html[data-navidad]); no toca las letras ni su separación. */
function LucesNavidenas() {
  const foco: React.ReactNode[] = [];
  let n = 0;
  TRAMOS_LUCES.forEach((x0) => {
    const ancho = 25.75;
    for (let i = 0; i < 5; i++) {
      const t = (i + 0.5) / 5;
      const x = x0 + ancho * t;
      const y = 2.2 + 14.4 * t * (1 - t);
      const c = COLORES_LUCES[n % 4];
      foco.push(
        <g key={n} className={n % 2 ? "ccr-luz ccr-luz-b" : "ccr-luz"}>
          <circle cx={x} cy={y + 2.6} r="2.5" fill={c} opacity=".28" />
          <rect x={x - 0.5} y={y + 1.3} width="1" height="1" fill="#2a3d2f" />
          <ellipse cx={x} cy={y + 3.2} rx="1.05" ry="1.35" fill={c} />
          <ellipse cx={x - 0.3} cy={y + 2.7} rx=".32" ry=".45" fill="#fff" opacity=".8" />
        </g>,
      );
      n++;
    }
  });
  return (
    <svg aria-hidden="true" viewBox="0 0 105 9" className="ccr-luces-navidad pointer-events-none absolute left-0 top-[-6.5px] hidden h-[9px] w-[105px] overflow-visible">
      <path d="M1 2.2 Q13.88 9.4 26.75 2.2 M26.75 2.2 Q39.62 9.4 52.5 2.2 M52.5 2.2 Q65.38 9.4 78.25 2.2 M78.25 2.2 Q91.12 9.4 104 2.2" fill="none" stroke="#2a3d2f" strokeWidth=".55" strokeLinecap="round" />
      {foco}
    </svg>
  );
}

export function ContrataCRMark({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  const src = tone === "dark" ? "/logo-mark-dark.png" : "/logo-mark-transparent.png";
  return (
    <span className={cn("relative inline-block h-8 w-8 shrink-0 align-top leading-none", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt="ContrataCR"
        width={32}
        height={32}
        className="h-8 w-8 select-none"
      />
      <GorroNavideno />
    </span>
  );
}
/* --- El logotipo (marca + palabra). Sin tamaños: uno solo, 32 + 19. --- */
// `as="span"` lets the same lockup sit inside a heading or other phrasing content.
export function ContrataCRLogo({ className, tone = "light", as: Root = "div" }: { className?: string; tone?: "light" | "dark"; as?: "div" | "span" }) {
  return (
    <Root className={cn("flex items-center gap-0 select-none", className)}>
      <ContrataCRMark tone={tone} />
      <span className="relative inline-block h-6 w-[105px] shrink-0">
        {/* Outlined Inter 800: identical before/after fonts load, including cold starts. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={tone === "dark" ? "/brand/wordmark-dark.svg" : "/brand/wordmark-light.svg"} alt="" aria-hidden="true" width={105} height={24} className="h-6 w-[105px] shrink-0" />
        <LucesNavidenas />
      </span>
    </Root>
  );
}

