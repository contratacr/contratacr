"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { rutaConIdioma } from "@/lib/prefijo-de-idioma";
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
 *  - «Ver negocio» opens its page over the form, to look only, so nothing filled in is lost. «No es mi negocio» gives the field
 *    back as the person had typed it and stops offering that place (owner 2026-12-22).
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

/** The business page as people see it, inside the form's window. Sandboxed without scripts: no menus, no visit counted, nothing to press. */
function Previa({ p, english, onClose, onNotMine }: { p: NegocioEncontrado; english: boolean; onClose: () => void; onNotMine: () => void }) {
  const [ready, setReady] = useState(false);
  const boton = "inline-flex min-h-11 flex-1 items-center justify-center rounded-full px-4 text-sm font-bold";
  return (
    <Modal open onClose={onClose} title={p.name} manageFocus mobilePresentation="fullscreen" size="lg" bodyClassName="p-0"
      backLabel={english ? "Back to registration" : "Volver al registro"}
      footer={(
        <div className="flex w-full gap-2" data-business-preview-actions>
          <button type="button" data-business-preview-no onClick={onNotMine} className={`${boton} border border-[#d6dde5] bg-white text-[#162543]`}>{english ? "Not my business" : "No es mi negocio"}</button>
          <button type="button" data-business-preview-yes onClick={onClose} className={`${boton} bg-[#009FD9] text-white`}>{english ? "It is mine" : "Es mi negocio"}</button>
        </div>
      )}>
      <div className="relative h-[70dvh] max-sm:h-full max-sm:min-h-[60dvh]">
        {!ready && <div aria-hidden="true" className="absolute inset-0 animate-pulse bg-[#eef2f6] motion-reduce:animate-none" />}
        <iframe data-business-preview={p.slug} title={p.name} sandbox="allow-same-origin" src={rutaConIdioma(english ? "en" : "es", `/negocios/${p.slug}`)}
          onLoad={(e) => {
            const doc = e.currentTarget.contentDocument;
            if (doc?.head) {
              const css = doc.createElement("style");
              css.textContent = "body>*{pointer-events:none}.ccr-app-header,.ccr-native-bottom-nav,.ccr-barra-accion,.ccr-navbar-spacer,.ccr-menu-fondo,.ccr-menu-completo,.ccr-aviso-cookies,footer,nav[data-testid],[data-similar-band],[data-place-mobile-bar],[data-place-actions-bar],div:has(>[role=tablist]),[data-place-map-preview]{display:none!important}html{height:auto!important;overflow:auto!important}body{height:auto!important;max-height:none!important;overflow:visible!important}.sticky{position:static!important}main{position:static!important;height:auto!important;max-height:none!important;overflow:visible!important;margin-top:0!important}";
              doc.head.append(css);
              // Inside the app the page scrolls in its own container, under its header: here it is a plain page of this window.
              doc.documentElement.classList.remove("ccr-native-app", "ccr-native-bottom-nav-visible");
            }
            setReady(true);
          }}
          className={`absolute inset-0 h-full w-full border-0 bg-white ${ready ? "" : "opacity-0"}`} />
      </div>
    </Modal>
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
  const [previa, setPrevia] = useState(false);
  /** What the person had typed before picking, and the places they said are not theirs. */
  const escrito = useRef("");
  const [descartados, setDescartados] = useState<readonly string[]>([]);
  const visibles = items.filter((p) => !descartados.includes(p.slug));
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

  const elegir = (p: NegocioEncontrado) => { escrito.current = value; onPick(p); onChange(limitText(p.name, NAME_MAX_LENGTH)); };

  const noEsMio = () => {
    if (picked) setDescartados((d) => [...d, picked.slug]);
    setPrevia(false);
    onPick(null);
    onChange(escrito.current);
  };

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
        aria-describedby={searchEnabled && visibles.length ? "registro-negocios-encontrados" : undefined}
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
          <div className="ccr-par-botones mt-3 flex flex-wrap gap-2">
            <button type="button" data-business-claim-preview onClick={() => setPrevia(true)}
              className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">
              {t("Ver negocio", "View business")}
            </button>
            <button type="button" data-business-claim-undo onClick={noEsMio}
              className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full border border-[#d6dde5] bg-white px-4 text-sm font-bold text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">
              {t("No es mi negocio", "Not my business")}
            </button>
          </div>
          {previa && <Previa p={picked} english={english} onClose={() => setPrevia(false)} onNotMine={noEsMio} />}
        </div>
      )}

      {searchEnabled && !picked && visibles.length > 0 && buscado === q && (
        <div id="registro-negocios-encontrados" data-business-results className="overflow-hidden rounded-2xl border border-[#e5e7eb]">
          <p className="px-4 pt-3 text-[13px] font-semibold text-[#475569]">{t("¿Es alguno de estos?", "Is it one of these?")}</p>
          <ul className="mt-1 divide-y divide-[#eef2f6]">
            {visibles.map((p, n) => (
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
