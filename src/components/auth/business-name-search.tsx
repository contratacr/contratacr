"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { BusinessAvatar } from "@/components/directory/business-avatar";
import { placePhotoSrc } from "@/lib/directory/place-photos";
import { deslizarPaso } from "@/lib/motion/campo";
import { NAME_MAX_LENGTH, limitText } from "@/lib/text-limits";

/**
 * One registration (owner 2026-12-16): «Nombre comercial o de su negocio (opcional)» in the professional form is also a
 * search against the directory (/api/negocio/buscar, debounced, 3+ characters, up to 5 places, filtered by the province
 * and canton when the person already chose them).
 *  - Picking a place shows «¿Es su negocio? Reclámelo»: after the account is created the form goes to that place's
 *    EXISTING claim page (/negocios/<slug>/reclamar), where the usual verification decides. Nothing is claimed here.
 *  - No match: the typed text stays the professional's business_name, as always.
 * Directory off (production): the plain field, exactly as before. Rows and names wrap, never truncated.
 * Motion: the claim card enters with C14 (deslizarPaso), static with reduced motion.
 */
export type NegocioEncontrado = {
  slug: string; name: string; area: string; address: string | null; verticalId: string; claimable: boolean;
  photo: { url: string; kind: "logo" | "photo" } | null;
};

type Props = {
  label: React.ReactNode; placeholder?: string; value: string; onChange: (v: string) => void;
  picked: NegocioEncontrado | null; onPick: (p: NegocioEncontrado | null) => void;
  searchEnabled: boolean; provincia?: string | null; canton?: string | null; english?: boolean;
};

const MIN = 3, MAX_ITEMS = 5, DEBOUNCE_MS = 300;

function Foto({ p }: { p: NegocioEncontrado }) {
  if (p.photo?.kind === "photo") {
    return (
      <span aria-hidden="true" className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#eef2f6]">
        {/* eslint-disable-next-line @next/next/no-img-element -- 320 px variant of the business's own photo */}
        <img src={placePhotoSrc(p.photo.url, 320)} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
      </span>
    );
  }
  return <BusinessAvatar name={p.name} verticalId={p.verticalId} logo={p.photo?.url ?? null} className="h-12 w-12" />;
}

function Direccion({ p }: { p: NegocioEncontrado }) {
  const linea = [p.address, p.area].filter(Boolean).join(" · ");
  if (!linea) return null;
  return (
    <span className="mt-0.5 flex items-start gap-1 text-[13px] leading-snug text-[#5b6b80]">
      <MapPin aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 break-words [overflow-wrap:anywhere]">{linea}</span>
    </span>
  );
}

export const BusinessNameSearch = forwardRef<HTMLInputElement, Props>(function BusinessNameSearch(
  { label, placeholder, value, onChange, picked, onPick, searchEnabled, provincia, canton, english = false }, ref,
) {
  const t = (es: string, en: string) => (english ? en : es);
  const [items, setItems] = useState<NegocioEncontrado[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [buscado, setBuscado] = useState("");
  const tarjeta = useRef<HTMLDivElement>(null);
  const q = value.trim();

  useEffect(() => {
    // Too short, picked or off: nothing is fetched; the list only shows for the text it answered (buscado === q).
    if (!searchEnabled || picked || q.length < MIN) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setBuscando(true);
      const params = new URLSearchParams({ q, limit: String(MAX_ITEMS), fotos: "1" });
      if (english) params.set("locale", "en");
      if (provincia) params.set("provincia", provincia);
      if (canton) params.set("canton", canton);
      try {
        const r = await fetch(`/api/negocio/buscar?${params}`, { signal: ctrl.signal });
        const data = r.ok ? await r.json() as { items?: NegocioEncontrado[] } : { items: [] };
        setItems((data.items ?? []).slice(0, MAX_ITEMS));
        setBuscado(q);
      } catch { if (!ctrl.signal.aborted) { setItems([]); setBuscado(q); } }
      finally { if (!ctrl.signal.aborted) setBuscando(false); }
    }, DEBOUNCE_MS);
    return () => { ctrl.abort(); window.clearTimeout(timer); };
  }, [q, searchEnabled, picked, provincia, canton, english]);

  useEffect(() => { if (picked) deslizarPaso(tarjeta.current, 1); }, [picked]);

  const elegir = (p: NegocioEncontrado) => { onPick(p); onChange(limitText(p.name, NAME_MAX_LENGTH)); };

  return (
    <div className="space-y-2.5" data-business-name-search={searchEnabled ? "on" : "off"}>
      <Input
        ref={ref}
        id="registro-nombre-negocio"
        label={label}
        placeholder={placeholder}
        value={value}
        maxLength={NAME_MAX_LENGTH}
        autoComplete="organization"
        aria-describedby={searchEnabled && items.length ? "registro-negocios-encontrados" : undefined}
        rightIcon={searchEnabled && buscando && !picked && q.length >= MIN ? <Search aria-hidden="true" className="h-4 w-4 animate-pulse motion-reduce:animate-none" /> : undefined}
        onChange={(e) => { if (picked) onPick(null); onChange(limitText(e.target.value, NAME_MAX_LENGTH)); }}
      />

      {searchEnabled && picked && (
        <div ref={tarjeta} data-business-claim={picked.slug} data-business-claim-target={`/negocios/${picked.slug}/reclamar`}
          className="rounded-2xl border border-[#cfe7f3] bg-[#f5fbfe] p-4">
          <div className="flex items-start gap-3">
            <Foto p={picked} />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-bold leading-snug text-[#162543]">{t("¿Es su negocio? Reclámelo", "Is this your business? Claim it")}</p>
              <p className="mt-0.5 break-words text-sm font-semibold leading-snug text-[#162543] [overflow-wrap:anywhere]">{picked.name}</p>
              <Direccion p={picked} />
            </div>
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-[#475569]">
            {t("Al crear su cuenta le llevamos a verificar que el negocio es suyo. Hasta que se verifique, no aparece como suyo.",
              "After creating your account we take you to verify that the business is yours. Until it is verified, it does not show as yours.")}
          </p>
          <button type="button" data-business-claim-undo onClick={() => onPick(null)}
            className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#007fae] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">
            {t("No es mi negocio", "Not my business")}
          </button>
        </div>
      )}

      {searchEnabled && !picked && items.length > 0 && buscado === q && (
        <div id="registro-negocios-encontrados" data-business-results className="overflow-hidden rounded-2xl border border-[#e5e7eb]">
          <p className="px-4 pt-3 text-[13px] font-semibold text-[#475569]">{t("¿Es alguno de estos?", "Is it one of these?")}</p>
          <ul className="mt-1 divide-y divide-[#eef2f6]">
            {items.map((p, n) => (
              <li key={p.slug} className="ccr-entrada" style={{ animationDelay: `${n * 40}ms` }}>
                <button type="button" data-business-result={p.slug} disabled={!p.claimable} onClick={() => elegir(p)}
                  className="flex min-h-11 w-full items-start gap-3 px-4 py-3 text-left transition-colors active:bg-[#f1f9fc] disabled:cursor-default [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#f7fbfd] [@media(hover:hover)_and_(pointer:fine)]:disabled:hover:bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#009FD9]">
                  <Foto p={p} />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] font-semibold leading-snug text-[#162543] [overflow-wrap:anywhere]">{p.name}</span>
                    <Direccion p={p} />
                    {!p.claimable && <span className="mt-0.5 block text-[13px] text-[#5b6b80]">{t("Este negocio ya tiene responsable.", "This business already has a manager.")}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="border-t border-[#eef2f6] px-4 py-3 text-[13px] leading-relaxed text-[#5b6b80]">
            {t("Si no aparece, siga: guardamos el nombre que escribió.", "If it is not listed, just continue: we keep the name you typed.")}
          </p>
        </div>
      )}
    </div>
  );
});
