'use client';
import { useState, type CSSProperties } from 'react';
import { DirectionsSheet } from '@/components/directory/card-directions';
import { DirectionsIcon } from '@/components/icons/directions-icon';
import { publicWorkplaces, directionsUrl, wazeUrl, type PublicWorkplace } from '@/lib/public-workplaces';
/**
 * Compact navigation controls share the social row; each provider keeps its own destination chooser.
 * IGUALES A LAS REDES: el mismo círculo de 36 px, el mismo ícono de 16 px y
 * el mismo gris que se vuelve celeste al pasar encima. La forma es la original
 * de cada marca (el pin de Google Maps y el Wazer), usada como máscara para que
 * tome el color del texto en vez de sus colores propios.
 */
export const SOCIAL = 'grid h-9 w-9 place-items-center rounded-full border border-[#e5e7eb] text-[#52627a] transition-colors hover:border-[#009FD9] hover:text-[#009FD9]';
export function BrandGlyph({ src }: { src: string }) {
  const mask: CSSProperties = { WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`, WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center', WebkitMaskSize: 'contain', maskSize: 'contain' };
  return <span aria-hidden="true" data-brand-glyph={src} className="block h-4 w-4 bg-current" style={mask} />;
}
export function WorkplaceDirections({ places, english = false }: { places?: PublicWorkplace[]; english?: boolean }) {
  const locations = publicWorkplaces(places);
  if (!locations.length) return null;
  const providers = [
    { name: 'Google Maps', url: directionsUrl, image: '/brand/maps/google-maps.png' },
    { name: 'Waze', url: wazeUrl, image: '/brand/waze/waze-glyph.png' },
  ];
  return <>{providers.map(({name, url, image}) => locations.length === 1 ? (
    <a key={name} data-directions-provider={name} href={url(locations[0])!} target="_blank" rel="noopener noreferrer" aria-label={`${name}: ${locations[0].name || (english ? 'Get directions' : 'Cómo llegar')}`} title={name} className={SOCIAL}><BrandGlyph src={image} /></a>
  ) : (
    <details key={name} className="group relative" data-directions-provider={name}>
      <summary aria-label={name} title={name} className={`${SOCIAL} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}><BrandGlyph src={image} /></summary>
      <div className="absolute right-0 z-20 mt-2 w-56 max-w-[calc(100vw-4rem)] shadow-lg divide-y divide-[#eef2f6] rounded-xl border border-[#e5e7eb] bg-white px-3 text-left">{locations.map(w => <a key={`${w.lat},${w.lng}`} href={url(w)!} target="_blank" rel="noopener noreferrer" className="block min-h-11 py-3 text-sm text-[#162543]"><span className="font-semibold">{w.name || name}</span>{w.address && <span className="mt-1 block break-words text-xs text-[#68778d]">{w.address}</span>}</a>)}</div>
    </details>
  ))}</>;
}

/**
 * Directory on (owner 2026-12-10): one «Cómo llegar» button next to the address, not Maps/Waze icons among the social
 * networks. It opens the same sheet as the business pages. Only for a professional with a fixed public place on the map
 * (publicWorkplaces): someone who only works at the client's place shows nothing.
 */
export function WorkplaceDirectionsButton({ places, english = false, className, showAddress = false }: { places?: PublicWorkplace[]; english?: boolean; /** Replaces the chip look (computer side card). */ className?: string; /** The address under the label (computer side card). */ showAddress?: boolean }) {
  const locations = publicWorkplaces(places);
  const [open, setOpen] = useState<{ i: number; el: HTMLElement } | null>(null);
  if (!locations.length) return null;
  const label = english ? 'Directions' : 'Cómo llegar';
  const current = open === null ? null : locations[open.i];
  return <>
    {locations.map((w, i) => (
      <button key={`${w.lat},${w.lng}`} type="button" data-pro-directions aria-haspopup="dialog" aria-expanded={open?.i === i} onClick={(e) => { const el = e.currentTarget; setOpen((o) => (o?.i === i ? null : { i, el })); }} className={className ?? "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#d7e1ea] bg-white px-4 py-2 text-sm font-bold text-[#162543] hover:border-[#009FD9]"}>
        <DirectionsIcon className="h-4 w-4 shrink-0" aria-hidden />
        {showAddress ? (
          <span className="flex min-w-0 flex-1 flex-col text-left">
            <span className="break-words text-[#007fae]">{locations.length > 1 && w.name ? `${label}: ${w.name}` : label}</span>
            {w.address && <span className="break-words text-[14px] font-normal text-[#68778d]">{w.address}</span>}
          </span>
        ) : <span className="break-words">{locations.length > 1 && w.name ? `${label}: ${w.name}` : label}</span>}
      </button>
    ))}
    {current && open && <DirectionsSheet key={open.i} name={current.name || label} maps={{ google: directionsUrl(current)!, waze: wazeUrl(current)! }} en={english} withMap={false} anchor={open.el} onClose={() => setOpen(null)} />}
  </>;
}

/** «Cómo llegar» tile of the phone quick actions: one place opens the app chooser; several jump to «Ubicación». */
export function WorkplaceQuickDirections({ places, english = false, className, listHref }: { places?: PublicWorkplace[]; english?: boolean; className: string; listHref: string }) {
  const locations = publicWorkplaces(places);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (!locations.length) return null;
  const label = english ? 'Directions' : 'Cómo llegar';
  const face = <><DirectionsIcon aria-hidden /><span>{label}</span></>;
  if (locations.length > 1) return <a href={listHref} data-pro-quick-directions className={className} onClick={(e) => { e.preventDefault(); document.querySelector(listHref)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }}>{face}</a>;
  return <>
    <button type="button" data-pro-quick-directions aria-haspopup="dialog" aria-expanded={!!anchor} className={className} onClick={(e) => { const el = e.currentTarget; setAnchor((a) => (a ? null : el)); }}>{face}</button>
    {anchor && <DirectionsSheet name={locations[0]!.name || label} maps={{ google: directionsUrl(locations[0]!)!, waze: wazeUrl(locations[0]!)! }} en={english} withMap={false} anchor={anchor} onClose={() => setAnchor(null)} />}
  </>;
}
