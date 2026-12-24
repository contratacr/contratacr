"use client";

import { IdentidadEnEspera, RegistroSkeleton } from "@/components/ui/section-skeletons";
import { rutaInternaSegura } from "@/lib/navigation/ruta-interna";
import {parseQuoteProfileReturn} from "@/lib/pro/manual-lead-quote-capability";
import { signupLegalAcceptance } from "@/lib/privacy/legal-version";

import { useRegistrationIntent } from "@/hooks/use-registration-intent";

import { AvatarFileInput } from "@/components/ui/avatar-file-input";

import { pareceFijoDeCostaRica } from "@/lib/telefono-movil";

import { useState, useEffect, useRef, useMemo } from "react";
import { prefijoDeIdioma, rutaConIdioma } from "@/lib/prefijo-de-idioma";
import { useTranslations, useLocale } from "next-intl";
import { ContenidoQueGira } from "@/components/auth/contenido-que-gira";
import { Link, useRouter } from "@/i18n/navigation";
import {
  CheckCircle2, ArrowLeft, AlertCircle, Circle, Camera, X, Plus, Search, ChevronDown,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CabeceraDeTramite } from "@/components/layout/focused-header";
import { CabeceraDeEntrada, useFlujoDeEntrada } from "@/components/auth/cabecera-de-entrada";
import { Input } from "@/components/ui/input";
import { CasillaDeTerminos } from "@/components/auth/casilla-de-terminos";
import { Button } from "@/components/ui/button";
import { PhoneInput, isPhoneComplete } from "@/components/ui/phone-input";
import { PriceInput } from "@/components/ui/price-input";
import { SelectMenu } from "@/components/ui/select-menu";
import { formatFullPersonName } from "@/lib/display-name";
import { unidadParaCategoria, unidadesDeTarifa, type PricingType } from "@/lib/pricing";
import { EtiquetaOpcional } from "@/components/ui/etiqueta-campo";
import { IdentityField } from "@/components/ui/identity-field";
import { createClient } from "@/lib/supabase/client";
import { SocialSignupButtons } from "@/components/auth/social-signup-buttons";
import { cn } from "@/lib/utils";
import { OtpVerification } from "@/components/auth/otp-verification";
import { useAuth } from "@/hooks/use-auth";
import { caminoDePasos, usePasosConAtras, useSelectorConAtras } from "@/hooks/use-cerrar-con-atras";
import { Modal } from "@/components/ui/modal";
import { CategorySuggestionBox } from "@/components/ui/category-suggestion";
import { pickerGroups as groupForPicker } from "@/lib/directory/picker-groups";
import { useSiteFeatures } from "@/components/site-features";
import { CategoryGroupPicker, PICKER_FRAME, PICKER_ROW, type CategoryPickerGroup } from "@/components/ui/category-group-picker";
import { anyVideoConsultCategory, getCategoryGroupLabel, getCategoryLabel, getAllCategories, normalizeText, ALL_CATEGORIES } from "@/lib/data/categories";
import { refreshCustomCategories, useCustomCategories } from "@/lib/data/use-custom-categories";
import { type Workplace } from "@/components/maps/workplaces-picker";
import { AttentionModalities, focusBaseField, needsBaseField } from "@/components/dashboard/pro/attention-modalities";
import { isFixedWorkplace } from "@/lib/public-workplaces";
import { computeSearchAreas, primaryArea, hasBaseCanton } from "@/lib/location";
import { useAvailabilityCheck } from "@/hooks/use-availability-check";
import { detectSocialOnly, providerLabel } from "@/lib/auth-method";
import { NAME_MAX_LENGTH, limitText } from "@/lib/text-limits";
import { writeStoredMode } from "@/hooks/use-mode";
import { PROFILE_IMAGE_OPTIONS, getImageUploadPreparationErrorCode, prepareImageForUpload, uploadPhotoFormDataWithRetry } from "@/lib/client-image-upload";
import { trackMetaEvent, trackMetaConversion } from "@/lib/analytics/meta-pixel";
import { readAttribution } from "@/lib/analytics/attribution";
import { FilaInterruptor } from "@/components/ui/fila-interruptor";
import { BARRA_ACCION_FIJA, useBarraAccionFija } from "@/components/ui/acciones-al-pie";
import { irAlInicio } from "@/lib/ir-al-inicio";
import { categoryIcon } from "@/lib/visuals/section-visuals";
import { rowIconTono } from "@/lib/visuals/row-icon";
import { markNewAccount } from "@/lib/auth/new-account";
import { borrarBorradorDeRegistro, guardarBorradorDeRegistro, leerBorradorDeRegistro, registroRecargado } from "@/lib/auth/registro-borrador";
import { canOffer } from "@/lib/auth/capabilities";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { BusinessNameSearch, type NegocioEncontrado } from "@/components/auth/business-name-search";
import { placeSlugSchema } from "@/lib/directory/schemas";
import { slugDeRutaDeReclamo } from "@/lib/directory/reclamo-pendiente";
import { servicioParaNegocio } from "@/lib/directory/servicio-de-negocio";
import { MAX_PROFILE_CATEGORIES, canAddCategory } from "@/lib/profile-categories-limit";

/** The e-mail code screen in the history: on top of the first step, not one of the numbered ones. */
const PASO_CODIGO = 9;

// Category data lives in src/lib/data/categories.ts (single source of truth).
// The service catalog picker shares the same taxonomy and grouped UI used in
// the professional services panel.

// ─── Schemas ──────────────────────────────────────────────────────────────────

function validateCedulaFormat(v: string): boolean {
  const d = v.replace(/\D/g, "");
  return /^[1-9]\d{8}$/.test(d) || /^\d{11,12}$/.test(d) || /^\d{10}$/.test(d);
}

// Schemas are built INSIDE the component (useMemo) so their messages localize —
// see `makeSchemas` near the top of RegisterProfessionalPage.
type Step1Data = { fullName: string; cedula: string; email: string; password: string; confirmPassword: string };
type Step2Data = { category: string; whatsapp: string; address?: string };
type Step3Data = { yearsExperience?: string; hourlyRate?: string; rateUnit?: Exclude<PricingType, "a_convenir"> };

// ─── Helper components ────────────────────────────────────────────────────────

function PasswordChecklist({ password }: { password: string }) {
  const t = useTranslations("resetPassword");
  const rules = [
    { label: t("rule8"), ok: password.length >= 8 },
    { label: t("ruleUpper"), ok: /[A-Z]/.test(password) },
    { label: t("ruleLower"), ok: /[a-z]/.test(password) },
    { label: t("ruleNumber"), ok: /[0-9]/.test(password) },
    { label: t("ruleSpecial"), ok: /[!@#$%^&*]/.test(password) },
  ];
  if (!password) return null;
  return (
    <div className="flex flex-col gap-1 mt-1">
      {rules.map((r) => (
        <div key={r.label} className="flex items-center gap-2">
          {r.ok ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
          ) : (
            <Circle className="h-3.5 w-3.5 text-gray-300 shrink-0" />
          )}
          <span className={`text-xs ${r.ok ? "text-emerald-600" : "text-gray-400"}`}>
            {r.label}
          </span>
        </div>
      ))}
    </div>
  );
}

function StepIndicator({ current, labels }: { current: number; labels: string[] }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-8">
      {labels.map((label, i) => (
        <div key={label} className="flex items-center gap-2">
          <div
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition",
              i < current
                ? "bg-[#009FD9] text-white"
                : i === current
                ? "bg-[#009FD9] text-white ring-4 ring-[#009FD9]/20"
                : "bg-[#e5e7eb] text-[#68778d]"
            )}
          >
            {i < current ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
          </div>
          <span
            className={cn(
              "text-sm font-medium hidden sm:block",
              i === current ? "text-[#009FD9]" : "text-[#68778d]"
            )}
          >
            {label}
          </span>
          {i < labels.length - 1 && (
            <div
              className={cn("h-px w-8 sm:w-12 transition", i < current ? "bg-[#009FD9]" : "bg-[#e5e7eb]")}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Photo picker ─────────────────────────────────────────────────────────────

function PhotoPicker({
  preview,
  onFile,
  onRemove,
}: {
  preview: string | null;
  onFile: (f: File) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("registration.pro");
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col items-center gap-3 mb-4">
      {preview ? (
        <img
          src={preview}
          alt={t("photoAlt")}
          className="h-24 w-24 rounded-full object-cover border-2 border-[#e5e7eb]"
        />
      ) : (
        <div className="h-24 w-24 rounded-full bg-[#EBF5FB] border-2 border-dashed border-[#bfdbfe] flex items-center justify-center">
          <Camera className="h-8 w-8 text-[#009FD9]" />
        </div>
      )}

      {preview ? (
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => ref.current?.click()}>
            <Camera className="h-4 w-4" /> {t("photoChange")}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onRemove} className="text-red-500 hover:text-red-600">
            <X className="h-4 w-4" /> {t("photoRemove")}
          </Button>
        </div>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => ref.current?.click()}>
          <Camera className="h-4 w-4" /> {t("photoAdd")}
        </Button>
      )}

      <AvatarFileInput ref={ref} className="hidden" onFile={onFile} />
    </div>
  );
}

function ServiceCatalogModal({
  open,
  title,
  excludedIds,
  defaultName,
  onClose,
  onSelect,
}: {
  open: boolean;
  title: string;
  excludedIds: string[];
  defaultName?: string;
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const locale = useLocale();
  const t = useTranslations("servicesEditor");
  const tp = useTranslations("categoriesPage");
  const customCategories = useCustomCategories();
  void customCategories;
  const [query, setQuery] = useState("");
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

  function resetPicker() {
    setQuery("");
    setActiveGroupId(null);
  }

  // Al abrir sin catálogo dinámico, se pide otra vez: así el listado se completa
  // solo en vez de quedarse corto hasta recargar la página.
  useEffect(() => {
    if (open && getAllCategories().length === 0) void refreshCustomCategories({ force: true });
  }, [open]);

  const pickerList = useMemo(() => {
    const excluded = new Set(excludedIds);
    // Si el catálogo dinámico aún no llegó (o llegó vacío), se usa el fijo: una
    // lista en blanco dejaba la pantalla muerta, sin servicios ni explicación.
    const catalogo = getAllCategories();
    const base = (catalogo.length > 0 ? catalogo : ALL_CATEGORIES).filter((c) => !excluded.has(c.id));
    const q = normalizeText(query.trim());
    if (!q) return base;
    return base.filter(
      (c) => normalizeText(getCategoryLabel(c.id, locale)).includes(q) || c.keywords.some((k) => normalizeText(k).includes(q))
    );
  }, [excludedIds, query, locale, customCategories]);

  const directoryOn = useSiteFeatures().directorySections.length > 0;
  const pickerGroups = useMemo<CategoryPickerGroup[]>(() => {
    // The same divisions as Categorías; the business types in a group of their own (picker-groups.ts).
    return groupForPicker(pickerList, directoryOn, locale);
  }, [pickerList, directoryOn, locale]);

  function select(id: string) {
    onSelect(id);
    resetPicker();
    onClose();
  }

  function closePicker() {
    resetPicker();
    onClose();
  }
  useSelectorConAtras({ abierto: open, grupo: activeGroupId, ponerGrupo: setActiveGroupId, cerrar: closePicker });

  return (
    <Modal
      historial={false}
      open={open}
      onClose={closePicker}
      onBack={activeGroupId ? () => setActiveGroupId(null) : undefined}
      title={activeGroupId ? pickerGroups.find((g) => g.id === activeGroupId)?.label ?? getCategoryGroupLabel(activeGroupId, locale) : title}
      closeLabel={t("cancel")}
      mobilePresentation="fullscreen"
      bodyClassName="px-0 py-0"
    >
      <div className="sticky top-0 z-10 bg-white px-5 pb-3 pt-4 sm:px-6">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#68778d]" />
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveGroupId(null); }}
            placeholder={t("pickerSearch")}
            className="h-11 w-full rounded-xl border border-[#e5e7eb] bg-white pl-9 pr-4 text-sm text-[#162543] transition placeholder:text-[#68778d] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]"
          />
        </div>
      </div>
      <div className={cn("px-5 sm:px-6", pickerList.length === 0 && query.trim() ? "pb-2 pt-0" : "py-2")}>
        {pickerList.length === 0 && query.trim() ? null : query.trim() ? (
          <div className={cn("grid grid-cols-1", PICKER_FRAME)}>
            {pickerList.map((cat) => {
              const Icono = categoryIcon(cat.id);
              return (
                <button key={cat.id} type="button" onClick={() => select(cat.id)}
                  className={cn("flex w-full items-center gap-3 py-2.5 text-left text-[15px] font-semibold leading-snug text-[#162543] transition-colors hover:bg-[#f9fafb] hover:text-[#0089bb]", PICKER_ROW)}>
                  <span className={rowIconTono("hielo", "sm")}><Icono className="h-[18px] w-[18px]" aria-hidden /></span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{getCategoryLabel(cat.id, locale)}</span>
                  <Plus className="h-4 w-4 shrink-0 text-[#009FD9]" />
                </button>
              );
            })}
          </div>
        ) : (
          <CategoryGroupPicker
            groups={pickerGroups}
            activeGroupId={activeGroupId}
            onActiveGroupChange={setActiveGroupId}
            onSelect={select}
            backLabel={t("pickerBack")}
            countLabel={(count) => t("pickerOptionsCount", { count })}
            optionAction={<Plus className="h-4 w-4 shrink-0 text-[#009FD9]" />}
            hideBack
            framed
          />
        )}

        <div className={cn("text-center", pickerList.length === 0 && query.trim() ? "mt-1" : "mt-4")}>
          <p className="text-sm font-extrabold text-[#162543]">{tp("notListed")}</p>
          <p className="mx-auto mt-1 max-w-[280px] text-xs leading-5 text-[#6b7280]">
            {tp("suggestDescription")}
          </p>
          <CategorySuggestionBox
            className="mt-3"
            prominent
            notListedLabel={tp("suggestCta")}
            placeholder={t("suggestNamePlaceholder")}
            sendLabel={t("suggestSend")}
            sendingLabel={t("suggestSending")}
            cancelLabel={t("cancel")}
            thanksLabel={t("suggestThanks")}
            defaultName={query || defaultName}
          />
        </div>
      </div>
    </Modal>
  );
}

function ServicePickerTrigger({
  value,
  placeholder,
  onClick,
  error,
}: {
  value?: string;
  placeholder: string;
  onClick: () => void;
  error?: string;
}) {
  const locale = useLocale();
  const selectedLabel = value ? getCategoryLabel(value, locale) : "";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-invalid={!!error}
      className={cn(
        "group flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border bg-white px-3.5 py-2 text-left text-sm transition hover:border-[#009FD9] hover:bg-white",
        error ? "border-red-400" : "border-[#e5e7eb]"
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        {selectedLabel ? (
          <span className="min-w-0 break-words text-left font-medium text-[#162543]">{selectedLabel}</span>
        ) : (
          <>
            <Search className="h-4 w-4 shrink-0 text-[#68778d]" />
            <span className="min-w-0 break-words text-left text-[#68778d]">{placeholder}</span>
          </>
        )}
      </span>
      <ChevronDown className="h-4 w-4 shrink-0 text-[#68778d] transition-colors group-hover:text-[#009FD9]" />
    </button>
  );
}

// ─── "Registrarme sin cédula" (skip identity verification) ────────────────────
// A pro can register WITHOUT a cédula: they simply appear without the "Verificado"
// badge and can verify later from their panel. This is a low-friction choice, not
// an exceptions/review case. Subtle disclosure anchored under the cédula field.
function NoCrIdToggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const t = useTranslations("registration.pro");
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="self-start text-sm font-medium text-[#009FD9] hover:underline cursor-pointer"
    >
      {checked ? t("hasCrIdLink") : t("noCrIdLink")}
    </button>
  );
}

function NoCrIdFields({
  fullName, onFullName, nameError,
}: {
  fullName: string; onFullName: (v: string) => void; nameError?: string;
}) {
  const t = useTranslations("registration.pro");
  return (
    <div className="flex flex-col gap-3">
      <Input
        label={<>{t("manualName")} <span className="text-red-500">*</span></>}
        placeholder={t("manualNameHint")}
        value={fullName}
        maxLength={NAME_MAX_LENGTH}
        onChange={(e) => onFullName(limitText(e.target.value, NAME_MAX_LENGTH))}
        error={nameError}
      />
      <p className="flex items-start gap-2 text-xs text-[#6b7280]">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#68778d]" />
        <span>{t("skipCedulaNote")}</span>
      </p>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

// Las acciones del trámite viven en su propia franja pegada al fondo, como en
// Crear proyecto: blanca, con línea arriba y el respiro del borde del teléfono.
// Antes quedaban al final del formulario, así que en una forma larga había que
// bajar hasta el fondo para encontrar «Continuar», y debajo seguía el pie
// completo del sitio —Servicios, Soporte, redes— en medio de un trámite. Solo
// aplica con sesión: sin ella arriba va el navbar entero y la página es una
// página normal, con su pie.
/** Lugares que siguen activos (misma regla que el panel): zonas a domicilio encendidas o locales que reciben clientes. */
function activeWorkplacesOf(places: Workplace[]): Workplace[] {
  return places.filter((w) => w.level !== "country" && (w.homeService !== false || (isFixedWorkplace(w) && w.receivesClients !== false)));
}
/** «Todo Costa Rica» cuenta solo si la zona sigue encendida. */
function hasCountryCoverageOf(places: Workplace[]): boolean {
  return places.some((w) => w.level === "country" && w.homeService !== false);
}

function BarraDeAcciones({ activa, children }: { activa: boolean; children: React.ReactNode }) {
  useBarraAccionFija(activa);
  if (!activa) return <div className="mt-2 flex gap-3">{children}</div>;
  return (
    <div className={cn(BARRA_ACCION_FIJA, "z-20 mt-auto flex gap-3 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 sm:-mx-8 sm:-mb-8 sm:sticky sm:bottom-0 sm:rounded-b-3xl sm:px-6")}>
      {children}
    </div>
  );
}

export default function RegisterProfessionalPage() {
  useRegistrationIntent("professional");
  const t = useTranslations("registration.pro");
  const tRp = useTranslations("resetPassword");
  const tUnidad = useTranslations("servicesEditor");
  const locale = useLocale();
  const rc = useTranslations("ProRegistrationCopy");
  const router = useRouter();

  // Schemas built here so the validation messages localize. Password rules +
  // "passwords don't match" reuse the shared resetPassword labels.
  const { step1Schema, step2Schema, step3Schema } = useMemo(() => ({
    step1Schema: z
      .object({
        fullName: z.string().min(1, t("valNameRequired")).min(3, t("valNameShort")).max(NAME_MAX_LENGTH, t("valNameRequired")),
        cedula: z.string(),
        email: z.string().min(1, t("valEmailRequired")).email(t("valEmailInvalid")),
        password: z
          .string()
          .min(8, tRp("rule8"))
          .regex(/[A-Z]/, tRp("ruleUpper"))
          .regex(/[a-z]/, tRp("ruleLower"))
          .regex(/[0-9]/, tRp("ruleNumber"))
          .regex(/[!@#$%^&*]/, tRp("ruleSpecial")),
        confirmPassword: z.string().min(1, t("valConfirmRequired")),
      })
      // Vuelve el «Confirmar contraseña» (5-oct-2026, lo pidió Isaac): se había
      // quitado el 6-sep por el ojo de mostrarla, pero un error de tipeo en la
      // contraseña deja la cuenta inaccesible desde el primer día.
      .refine((d) => d.password === d.confirmPassword, {
        message: tRp("passwordsDontMatch"),
        path: ["confirmPassword"],
      }),
    step2Schema: z.object({
      category: z.string().min(1, t("valCategoryRequired")),
      whatsapp: z.string().min(8, t("valWhatsappRequired")).max(15, t("valWhatsappInvalid")),
      address: z.string().optional(),
    }),
    step3Schema: z.object({
      yearsExperience: z.string().optional(),
      hourlyRate: z.string().optional(),
      rateUnit: z.enum(["por_hora", "por_consulta", "por_proyecto", "por_dia", "paquete"]).optional(),
    }),
  }), [t, tRp]);
  const { user: currentUser, loading: authLoading } = useAuth();
  const quoteReturnRef=useRef<{path:string;account:string}|null>(null),quoteFlowRef=useRef(false);
  const [quoteReturnSnapshot,setQuoteReturnSnapshot]=useState<{path:string;account:string}|null>(null);
  const quoteReturn=quoteReturnSnapshot?.account===currentUser?.id?quoteReturnSnapshot:null;
  useEffect(()=>{const params=new URLSearchParams(window.location.search);if(params.has('quoteReturnTo')||params.has('quoteReturnActor'))quoteFlowRef.current=true;const candidate=parseQuoteProfileReturn(params.get('quoteReturnTo'),params.get('quoteReturnActor'));if(candidate)quoteReturnRef.current=candidate;if(currentUser?.id&&quoteReturnRef.current?.account!==currentUser.id)quoteReturnRef.current=null;setQuoteReturnSnapshot(quoteReturnRef.current);},[currentUser?.id]);
  function backToQuoteLead(){const target=quoteReturnRef.current;if(!target||target.account!==currentUser?.id)return;let sameReferrer=false;try{const previous=new URL(document.referrer);sameReferrer=previous.origin===window.location.origin&&previous.pathname+previous.search===target.path;}catch{/* No reliable previous document. */}if(sameReferrer&&window.history.length>1){window.history.back();return;}window.location.replace(target.path);}

  const authMetadata = currentUser?.app_metadata as { provider?: string; providers?: string[] } | undefined;
  const connectedProvider =
    authMetadata?.provider && authMetadata.provider !== "email"
      ? authMetadata.provider
      : authMetadata?.providers?.find((provider) => provider !== "email") ?? null;
  const connectedProviderLabel = connectedProvider ? providerLabel(connectedProvider) : null;

  // Signed out (owner 2026-11-27): the account step is a step of «Crear cuenta»: phones get «← Cuenta profesional»
  // (back to the account-type choice, through the history or its address) and the code step «← Verificar correo».
  const { directoryOn: directorioEncendido, redirect: redirectDelFlujo } = useFlujoDeEntrada();
  // Came from «Reclamar negocio» (owner test 2026-12-21): signed out, the claim sign-up is the short account form
  // (/registro/cliente, no personal ID, ends complete and returns to the claim); the business is verified IN the claim.
  // Signed in with this form half done, its first back arrow returns to that claim instead of the home page.
  const claimSlug = slugDeRutaDeReclamo(redirectDelFlujo);

  // step: -1=loading, 0=identity/account, 1=service+location, 2=profile+photo
  // -1 = who is signed in is still being looked up. The server already knows there is nobody: the first step comes in the first HTML.
  const [step, setStep] = useState(() => (authLoading || currentUser || claimSlug ? -1 : 0));
  const [whatsappValue, setWhatsappValue] = useState("");
  const [aceptaLlamadas, setAceptaLlamadas] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  // Apple (1.2) pide aceptación, no solo que se muestren los términos.
  const [terminosAceptados, setTerminosAceptados] = useState(false);
  // After a successful create we navigate to the panel. Render a full-screen
  // loader meanwhile so the form/step never flashes back (item 6).
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photoPreviewObjectUrlRef = useRef<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const formTopRef = useRef<HTMLDivElement | null>(null);
  const [workplaces, setWorkplaces] = useState<Workplace[]>([]);
  // Encendido sin zona todavía: las zonas solas no lo dicen y al recargar se apagaba.
  const [aDomicilio, setADomicilio] = useState(false);
  const [videoCoverageCountry, setVideoCoverageCountry] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  // Falta la base con «Todo Costa Rica»: el error vive dentro de su campo, nunca suelto.
  const [baseError, setBaseError] = useState<string | null>(null);
  // A local place with its pin placed but not yet saved with «Guardar lugar».
  const [localDraftPending, setLocalDraftPending] = useState(false);
  const [otpEmail, setOtpEmail] = useState<string | null>(null);
  // One registration (owner 2026-12-16): the chooser has no second question any more, so Back goes to /registro itself.
  const choiceHref = `/registro${redirectDelFlujo ? `?redirect=${encodeURIComponent(redirectDelFlujo)}` : ""}`;
  const claimHref = claimSlug ? `/negocios/${claimSlug}/reclamar` : null;

  useEffect(() => {
    if (!claimSlug || authLoading || currentUser) return;
    router.replace(`/registro/cliente?redirect=${encodeURIComponent(redirectDelFlujo ?? "")}`);
  }, [claimSlug, authLoading, currentUser, router, redirectDelFlujo]);

  useEffect(() => () => {
    if (photoPreviewObjectUrlRef.current) URL.revokeObjectURL(photoPreviewObjectUrlRef.current);
  }, []);

  const [step1Data, setStep1Data] = useState<Step1Data | null>(null);
  const [step2Data, setStep2Data] = useState<Step2Data | null>(null);
  // OAuth (quick-login) professionals never pass through the email/password
  // identity step, so we collect their (required) cédula in the service step.
  const [oauthCedula, setOauthCedula] = useState("");
  const [oauthCedulaError, setOauthCedulaError] = useState<string | null>(null);
  // "No tengo identificación costarricense" → manual review (admin exceptions).
  const [noCrId, setNoCrId] = useState(false);
  // "¿No es tu información?" — the padrón matched but the user says it's not theirs.
  // Routed to the SAME manual-review path as no_cr_id (never auto-verified).
  const [identityMismatch, setIdentityMismatch] = useState(false);
  const [oauthFullName, setOauthFullName] = useState("");
  const [oauthNameError, setOauthNameError] = useState<string | null>(null);
  // A converting client may already have a verified cédula on file — never re-ask
  // for it (re-entering would error as "already registered"). null = still loading.
  const [accountCedula, setAccountCedula] = useState<string | null>(null);
  // Additional categories (multi-category support). Primary = step2 `category`.
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const [extraCatInput, setExtraCatInput] = useState("");
  // The extra-profession picker stays hidden behind a clear "+ Agregar otra
  // profesión" action so it never reads as a stray second dropdown.
  const [showExtraProf, setShowExtraProf] = useState(false);
  const [primaryServicePickerOpen, setPrimaryServicePickerOpen] = useState(false);
  const [extraServicePickerOpen, setExtraServicePickerOpen] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [publicBusinessNameOnly, setPublicBusinessNameOnly] = useState(false);
  // «¿Es su negocio? Reclámelo» (owner 2026-12-16): a directory place picked in the business-name field. After the
  // account exists the form goes to that place's existing claim page; the claim's own verification decides.
  const [claimPlace, setClaimPlace] = useState<NegocioEncontrado | null>(null);
  const [borradorListo, setBorradorListo] = useState(false);
  // ?negocio=1 (old /registro/empresa links and the «Agregar mi negocio» card): the business-name field gets the focus.
  const businessInputRef = useRef<HTMLInputElement | null>(null);
  const [focusBusiness, setFocusBusiness] = useState(false);
  useEffect(() => { setFocusBusiness(new URLSearchParams(window.location.search).get("negocio") === "1"); }, []);
  useEffect(() => {
    const el = businessInputRef.current;
    if (!focusBusiness || step !== 0 || !el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "center" });
    setFocusBusiness(false);
  }, [focusBusiness, step, accountCedula]);

  const form1 = useForm<Step1Data>({
    resolver: zodResolver(step1Schema),
    mode: "onBlur",
    // El foco lo lleva scrollToFirstError al primero de la PANTALLA: el nombre y la identificación no están registrados y
    // react-hook-form saltaba al correo.
    shouldFocusError: false,
    defaultValues: { fullName: "", cedula: "", email: "", password: "", confirmPassword: "" },
  });
  const form2 = useForm<Step2Data>({
    resolver: zodResolver(step2Schema),
    mode: "onBlur",
    defaultValues: { category: "", whatsapp: "", address: "" },
  });
  const form3 = useForm<Step3Data>({
    resolver: zodResolver(step3Schema),
    mode: "onBlur",
    defaultValues: { yearsExperience: "", hourlyRate: "", rateUnit: "por_hora" },
  });
  // La unidad sugerida sigue al servicio principal hasta que la persona elige
  // una a mano (18-nov-2026: solo "Por trabajo"/"Por consulta" y "Por hora").
  const [unidadTocada, setUnidadTocada] = useState(false);
  const watchedPrimaryCategory = form2.watch("category");
  // Owner test 2026-12-21: the business picked («¿Es alguno de estos?») or typed in «Nombre comercial» prefills the
  // main service when it clearly names one (servicio-de-negocio.ts). Once, only while empty; always editable.
  const [categoriaSugerida, setCategoriaSugerida] = useState(false);
  const sugerenciaAplicada = useRef(false);
  useEffect(() => {
    if (step !== 1 || sugerenciaAplicada.current || form2.getValues("category")) return;
    const id = servicioParaNegocio(claimPlace?.name ?? businessName, claimPlace?.verticalId ?? null, locale);
    sugerenciaAplicada.current = true;
    if (!id) return;
    form2.setValue("category", id, { shouldValidate: true });
    setCategoriaSugerida(true);
  }, [step, claimPlace, businessName, locale, form2]);
  const selectedServiceIds = useMemo(
    () => [watchedPrimaryCategory, ...extraCategories].filter(Boolean),
    [watchedPrimaryCategory, extraCategories],
  );
  const canOfferVideoConsult = useMemo(
    () => anyVideoConsultCategory(selectedServiceIds),
    [selectedServiceIds],
  );
  useEffect(() => {
    if (step < 0 || otpEmail || redirecting) return;
    // Cada paso estrena arriba (irAlInicio insiste contra la inercia de Safari).
    irAlInicio();
  }, [otpEmail, redirecting, step]);

  // On a failed submit, jump to the first field with an error.
  function scrollToFirstError() {
    setTimeout(() => {
      const el = document.querySelector('[aria-invalid="true"]') as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus?.();
      }
    }, 50);
  }

  /** Con otro campo en rojo, el esquema no llega a revisar la identificación ni la confirmación: se marcan aquí. */
  function onStep1Invalid() {
    const { cedula, password, confirmPassword } = form1.getValues();
    if (!noCrId && !identityMismatch && !validateCedulaFormat(cedula ?? "")) {
      form1.setError("cedula", { message: t(cedula ? "errIdFormat" : "errIdRequired") });
    }
    if (confirmPassword && password !== confirmPassword) form1.setError("confirmPassword", { message: tRp("passwordsDontMatch") });
    scrollToFirstError();
  }

  const watchedPassword = form1.watch("password") ?? "";
  const watchedEmail = form1.watch("email") ?? "";
  const watchedCedula = form1.watch("cedula") ?? "";

  // Real-time duplicate detection (email/password identity step)
  const emailCheck = useAvailabilityCheck(watchedEmail, "email", !currentUser);
  const cedulaCheck = useAvailabilityCheck(watchedCedula, "cedula", !currentUser);
  // Real-time cédula check for OAuth professionals
  const oauthCedulaCheck = useAvailabilityCheck(oauthCedula, "cedula", !!currentUser);

  useEffect(() => {
    if (!authLoading) {
      // Recargó a medio trámite: la pantalla de carga espera a que el borrador diga el paso (abajo), sin pasar por el primero.
      const porRestaurar = !!currentUser && !borradorListo && registroRecargado() && !!leerBorradorDeRegistro(currentUser.id)?.paso;
      if (!porRestaurar) setStep((prev) => (prev === -1 ? 0 : prev));
      // Pre-fill photo preview + legal name from OAuth provider if available
      if (currentUser) {
        if (!photoPreview) {
          const oauthPhoto =
            (currentUser.user_metadata?.avatar_url as string) ||
            (currentUser.user_metadata?.picture as string) ||
            null;
          if (oauthPhoto) setPhotoPreview(oauthPhoto);
        }
        setOauthFullName((prev) =>
          prev ||
          (currentUser.user_metadata?.full_name as string) ||
          (currentUser.user_metadata?.name as string) ||
          ""
        );
        // Reuse a cédula already on the account (e.g. a client converting to pro).
        (async () => {
          const supabase = createClient();
          // Own cédula/name via the SECURITY DEFINER RPC (sensitive columns are
          // no longer directly selectable — see migration 047).
          const { data: prof } = await supabase.rpc("get_my_profile");
          const existing = (prof?.cedula as string) || (currentUser.user_metadata?.cedula as string) || "";
          setAccountCedula(existing);
          if (existing) setOauthCedula(existing);
          if (prof?.full_name) setOauthFullName((prev) => prev || (prof.full_name as string));
        })();
      } else {
        setAccountCedula("");
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, currentUser]);

  // Entrar a «Ofrecer mis servicios» empieza SIEMPRE en el primer paso. Antes,
  // si la identidad ya estaba confirmada, el trámite se abría a media forma —en
  // «Servicios»— sin decir por qué, y de paso ese salto peleaba con la flecha
  // del encabezado: al retroceder al primer paso volvía a empujar adelante, y
  // nadie podía revisar su cédula ni su nombre. Lo ya llenado sigue ahí; lo que
  // no se hereda es el punto de entrada.

  // Salvo al RECARGAR esta misma pantalla: ahí se sigue en el paso donde iba (registro-borrador.ts), y solo si la cuenta ya
  // dio su identidad.
  useEffect(() => {
    if (authLoading || !currentUser || accountCedula === null || borradorListo) return;
    const b = leerBorradorDeRegistro(currentUser.id);
    setBorradorListo(true);
    if (!b) { setStep((prev) => (prev === -1 ? 0 : prev)); return; }
    const meta = currentUser.user_metadata ?? {};
    const conIdentidad = !!accountCedula || !!meta.cedula || b.sinCedula || b.noEsMiInformacion || meta.professional_no_cr_id === true || meta.professional_identity_mismatch === true;
    const paso = registroRecargado() && conIdentidad ? b.paso : 0;
    if (b.sinCedula) setNoCrId(true);
    if (b.noEsMiInformacion) setIdentityMismatch(true);
    if (b.negocio) { setBusinessName(b.negocio); setPublicBusinessNameOnly(b.soloNegocio); }
    if (b.lugar) setClaimPlace(b.lugar);
    if (b.categoria) form2.setValue("category", b.categoria);
    if (b.whatsapp) { form2.setValue("whatsapp", b.whatsapp); setWhatsappValue(b.whatsapp); }
    setExtraCategories(b.otras);
    setAceptaLlamadas(b.aceptaLlamadas);
    setWorkplaces(b.zonas);
    setADomicilio(b.aDomicilio);
    setVideoCoverageCountry(b.video);
    if (b.tarifa) form3.setValue("hourlyRate", b.tarifa);
    if (b.unidadTocada && b.unidad) { form3.setValue("rateUnit", b.unidad as Step3Data["rateUnit"]); setUnidadTocada(true); }
    if (paso === 2) setStep2Data({ category: b.categoria, whatsapp: b.whatsapp, address: "" });
    setStep((prev) => (prev <= 0 ? paso : prev));
  }, [authLoading, currentUser, accountCedula, borradorListo, form2, form3]);

  const tarifaEscrita = form3.watch("hourlyRate") ?? "";
  const unidadEscrita = form3.watch("rateUnit") ?? "";
  useEffect(() => {
    if (!currentUser || !borradorListo || step < 0 || redirecting) return;
    guardarBorradorDeRegistro(currentUser.id, {
      paso: step, sinCedula: noCrId, noEsMiInformacion: identityMismatch,
      negocio: businessName, soloNegocio: publicBusinessNameOnly, lugar: claimPlace,
      categoria: watchedPrimaryCategory ?? "", otras: extraCategories, whatsapp: whatsappValue, aceptaLlamadas,
      zonas: workplaces, aDomicilio, video: videoCoverageCountry, tarifa: tarifaEscrita, unidad: unidadEscrita, unidadTocada,
    });
  }, [currentUser, borradorListo, step, redirecting, noCrId, identityMismatch, businessName, publicBusinessNameOnly, claimPlace, watchedPrimaryCategory, extraCategories, whatsappValue, aceptaLlamadas, workplaces, aDomicilio, videoCoverageCountry, tarifaEscrita, unidadEscrita, unidadTocada]);

  // «Atrás» del navegador y del gesto hacen lo mismo que la flecha: un paso, y desde el primero salen de la página. La
  // pantalla del código va encima del primer paso y, dejada atrás, no vuelve con «adelante».
  function irAlPaso(n: number) {
    setOtpEmail(null);
    if (n === 0 && !currentUser) { form1.setValue("password", ""); form1.setValue("confirmPassword", ""); }
    setStep(n);
  }
  usePasosConAtras({
    camino: otpEmail ? [0, PASO_CODIGO] : caminoDePasos(Math.max(step, 0)),
    activo: step >= 0 && !redirecting,
    pagina: true,
    alVolver: (n) => { if (n !== null) irAlPaso(n); },
  });

  const [noProfile, setNoProfile] = useState(false);
  // Registro guard — a user who is ALREADY a professional must never land on the
  // registration/convert flow; bounce them to their professional panel. A client
  // converting to professional has NO `professionals` row yet, so they stay and
  // continue the flow (this is the "Ofrecer mis servicios" path).
  useEffect(() => {
    // Publishing updates auth metadata before its final redirect. Do not let
    // the existing-professional guard race that redirect and drop completion.
    if (authLoading || !currentUser || submitting || redirecting) return;
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      // A failed request is not «no profile»: an account that already offers services waits, tries again, and goes to its
      // panel (which has its own retry) instead of being asked to register a second time.
      const offers = canOffer(currentUser);
      let data: { id: string } | null = null;
      for (const wait of offers ? [0, 600, 1800] : [0]) {
        if (wait) await new Promise((r) => window.setTimeout(r, wait));
        if (cancelled) return;
        const answer = await withPromiseTimeout(
          supabase.from("professionals").select("id").eq("profile_id", currentUser.id).maybeSingle(),
          6_000,
          "registration-professional-timeout",
        ).catch(() => null);
        if (answer && !answer.error) { data = answer.data; if (!data) setNoProfile(true); break; }
        if (offers) data = { id: "" };
      }
      if (!cancelled && data) {
        borrarBorradorDeRegistro(currentUser.id);
        setRedirecting(true);
        writeStoredMode("offer");
        // Navegación COMPLETA, no del enrutador: el destino (/cotizar,
        // /empleos/publicar…) acababa de mandar aquí a esta cuenta cuando aún no
        // era profesional, y el enrutador reusaba esa respuesta guardada: la
        // página la devolvía al registro y el registro a la página, en bucle.
        window.location.replace(destinoTrasCrear());
      }
    })();
    return () => { cancelled = true; };
  }, [authLoading, currentUser, router, submitting, redirecting]);

  // Quien llegó aquí para publicar algo (o para reservar) vuelve a eso al
  // terminar; sin destino guardado, al panel profesional de siempre.
  function destinoTrasCrear(): string {
    const quoteTarget=quoteReturnRef.current;
    if(quoteTarget&&quoteTarget.account===currentUser?.id)return quoteTarget.path;
    if(quoteFlowRef.current)return `${prefijoDeIdioma(locale)}/dashboard/profesional?mode=offer`;
    // A picked directory place: straight to its existing claim page (signed in by now), never claimed here.
    if (claimPlace && placeSlugSchema.safeParse(claimPlace.slug).success) return rutaConIdioma(locale, `/negocios/${claimPlace.slug}/reclamar`);
    const guardado = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("redirect");
    // Only checked, not rewritten: the helper returns it decoded once more, and a draft with «&» in its text would be cut there.
    if (guardado?.startsWith("/") && rutaInternaSegura(guardado)) {
      return /^\/(es|en)(\/|$)/.test(guardado) ? guardado : rutaConIdioma(locale, guardado);
    }
    return `${prefijoDeIdioma(locale)}/dashboard/profesional?mode=offer`;
  }

  function handlePhotoSelect(file: File) {
    setPhotoFile(file);
    if (photoPreviewObjectUrlRef.current) URL.revokeObjectURL(photoPreviewObjectUrlRef.current);
    const url = URL.createObjectURL(file);
    photoPreviewObjectUrlRef.current = url;
    setPhotoPreview(url);
  }

  function handlePhotoRemove() {
    if (photoPreviewObjectUrlRef.current) URL.revokeObjectURL(photoPreviewObjectUrlRef.current);
    photoPreviewObjectUrlRef.current = null;
    setPhotoFile(null);
    setPhotoPreview(null);
  }

  // ── Cédula API lookup — commented out, activate when credentials arrive ──
  // async function lookupCedula(cedula: string) {
  //   if (!validateCedulaFormat(cedula)) return;
  //   const res = await fetch(`/api/cedula/${cedula.replace(/\D/g, "")}`);
  //   if (res.ok) {
  //     const { fullName } = await res.json();
  //     form1.setValue("firstName", fullName.split(" ")[0] ?? "");
  //     form1.setValue("firstLastName", fullName.split(" ")[1] ?? "");
  //     form1.setValue("secondLastName", fullName.split(" ").slice(2).join(" ") ?? "");
  //   }
  // }

  async function onStep1(data: Step1Data) {
    if (!terminosAceptados) { setError(t("termsRequired")); return; }
    if (emailCheck.taken) {
      // If the existing account is social-only, guide to that provider specifically.
      const provider = await detectSocialOnly(data.email);
      form1.setError("email", { message: provider ? t("errSocialAccount", { provider: providerLabel(provider) }) : t("errEmailTaken") });
      return;
    }
    // Cédula format required UNLESS the pro has no CR identification OR flagged the
    // padrón match as "not mine" (both → manual review; the cédula isn't stored).
    if (!noCrId && !identityMismatch && !validateCedulaFormat(data.cedula ?? "")) {
      form1.setError("cedula", { message: t(data.cedula ? "errIdFormat" : "errIdRequired") });
      scrollToFirstError();
      return;
    }
    if (!noCrId && !identityMismatch && cedulaCheck.taken) {
      form1.setError("cedula", { message: t("errIdTaken") });
      scrollToFirstError();
      return;
    }
    // Manual-review cases still need a typed name.
    if ((noCrId || identityMismatch) && (data.fullName ?? "").trim().length < 3) {
      form1.setError("fullName", { message: t("errNameRequired") });
      return;
    }
    setStep1Data(data);

    if (currentUser) {
      setStep(1);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const fullName = limitText(data.fullName.trim(), NAME_MAX_LENGTH);
      const skipCedula = noCrId || identityMismatch;
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: data.email,
        password: data.password,
        options: {
          data: {
            legal_acceptance: signupLegalAcceptance(locale),
            full_name: fullName,
            cedula: skipCedula ? null : data.cedula.replace(/\D/g, ""),
            role: "client",
            intended_role: "professional",
            professional_signup_started: true,
            professional_no_cr_id: noCrId,
            professional_identity_mismatch: identityMismatch,
            onboarding_completed: false,
          },
        },
      });

      if (signUpError) throw signUpError;
      if (!signUpData.user?.id) throw new Error(t("errCreateAccount"));
      if (Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
        throw new Error(t("errAccountExists"));
      }

      if (signUpData.session) {
        setStep(1);
      } else {
        setOtpEmail(data.email);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("errTitle");
      const codigo = (err as { codigo?: string } | null)?.codigo;
      // Los textos que quedan son los de SUPABASE, que no controlamos y llegan
      // siempre en inglés; los nuestros se reconocen por código.
      if (
        codigo === "email_taken" ||
        codigo === "cedula_taken" ||
        msg.includes("already registered") ||
        msg.includes("already been registered") ||
        msg.includes("already exists")
      ) {
        const provider = await detectSocialOnly(data.email);
        form1.setError("email", { message: provider ? t("errSocialAccount", { provider: providerLabel(provider) }) : t("errAccountExists") });
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  // Persist the confirmed identity on the account, so an interrupted signup
  // resumes exactly here — the same guarantee the email/password path gets from
  // its signUp metadata.
  function persistOauthIdentity(extra: Record<string, unknown> = {}) {
    void createClient().auth.updateUser({
      data: { professional_signup_started: true, ...extra },
    }).catch(() => { /* resume is a convenience; the form keeps working without it */ });
  }

  function onCurrentUserIdentityContinue() {
    if (accountCedula) {
      setOauthCedulaError(null);
      setOauthNameError(null);
      persistOauthIdentity();
      setStep(1);
      return;
    }
    const conCedula = !noCrId && !identityMismatch;
    const errorDeCedula = conCedula && !validateCedulaFormat(oauthCedula) ? t("errIdRequired") : conCedula && oauthCedulaCheck.taken ? t("errIdTaken") : null;
    const errorDeNombre = oauthFullName.trim().length < 3 ? t("errNameRequired") : null;
    if (errorDeCedula || errorDeNombre) {
      setOauthCedulaError(errorDeCedula);
      setOauthNameError(errorDeNombre);
      scrollToFirstError();
      return;
    }
    setOauthNameError(null);
    setOauthCedulaError(null);
    persistOauthIdentity({
      ...(noCrId || identityMismatch ? {} : { cedula: oauthCedula.replace(/\D/g, "") }),
      ...(oauthFullName.trim() ? { full_name: oauthFullName.trim() } : {}),
    });
    setStep(1);
  }

  function onStep2(data: Step2Data) {
    // The WhatsApp number must match the exact digit length of its country.
    if (!isPhoneComplete(data.whatsapp)) {
      form2.setError("whatsapp", { message: t("errPhoneIncomplete") });
      return;
    }
    if (pareceFijoDeCostaRica(data.whatsapp)) {
      form2.setError("whatsapp", { message: t("errPhoneFijo") });
      return;
    }
    // SIEMPRE hace falta al menos una zona, aunque cubra todo el país.
    //
    // Antes, marcar «cubro todo Costa Rica» dejaba terminar el registro sin
    // decir NADA de dónde se trabaja, y el resultado era lo contrario de lo
    // que la casilla promete: 63 de 288 profesionales quedaron sin una sola
    // zona y por lo tanto fuera de toda búsqueda por lugar (medido). Ni la
    // provincia, ni el cantón, ni los pines, ni el mapa, ni la bio decían
    // dónde estaban: no había forma de recuperarlo sin preguntarles.
    //
    // Todo profesional sale de algún lado, aunque viaje a todo el país o
    // atienda por videoconsulta. La cobertura nacional es un AÑADIDO a esa
    // base, no un sustituto.
    // Solo cuentan los lugares activos: apagar «Atiendo a domicilio» o «Atiendo
    // en mi local» deja las filas guardadas pero pausadas, igual que en el panel.
    if (!hasBaseCanton(activeWorkplacesOf(workplaces))) {
      // El local ya tiene su punto pero falta tocar «Guardar lugar»: decirlo así.
      if (localDraftPending) { setLocationError(t("errWorkplaceGuardar")); return; }
      // Con «Todo Costa Rica» encendido el campo «¿Desde dónde trabaja?» está a la
      // vista: el error se dice ahí y se lleva el foco. Sin ese campo en pantalla
      // (solo videoconsulta), vale el mensaje general.
      if (needsBaseField(workplaces)) { setBaseError(t("errWorkplacePais")); focusBaseField(); return; }
      setLocationError(t("errWorkplaceSiempre"));
      return;
    }
    setLocationError(null);
    setBaseError(null);
    setStep2Data(data);
    setStep(2);
  }

  async function onStep3(data: Step3Data) {
    if (!step2Data) return;
    setSubmitting(true);
    setError(null);

    try {
      // ── 1. Upload photo if provided ────────────────────────────────────────
      let photoUrl: string | undefined;
      if (photoFile) {
        try {
          setUploadingPhoto(true);
          const preparedFile = await prepareImageForUpload(photoFile, PROFILE_IMAGE_OPTIONS);
          const fd = new FormData();
          fd.append("file", preparedFile);
          fd.append("type", "avatar");
          const upload = await uploadPhotoFormDataWithRetry(fd);
          if (!upload.ok || !upload.data.url) throw new Error(upload.data.error || t("photoError"));
          photoUrl = upload.data.url;
        } catch (error) {
          const code = getImageUploadPreparationErrorCode(error);
          setError(code === "too_large" ? t("photoTooLarge") : code === "unsupported" ? t("photoUnsupported") : error instanceof Error && error.message ? error.message : t("photoError"));
          setSubmitting(false);
          setUploadingPhoto(false);
          return;
        } finally {
          setUploadingPhoto(false);
        }
      }

      const supabase = createClient();
      let submitUser = currentUser;
      if (!submitUser) {
        const { data: sessionData } = await supabase.auth.getUser();
        submitUser = sessionData.user;
      }
      if (!submitUser) throw new Error(t("errCreateAccount"));

      const userId = submitUser.id;
      const userEmail = submitUser.email ?? step1Data?.email ?? "";

      // ── 3. Build names for the profile upsert ─────────────────────────────
      const fullName = limitText(
        oauthFullName.trim() ||
          (submitUser.user_metadata?.full_name as string) ||
          (submitUser.user_metadata?.name as string) ||
          (submitUser.email?.split("@")[0] ?? "profesional"),
        NAME_MAX_LENGTH,
      );

      // «Todo el país» no es un lugar: es cobertura. Se saca de la lista y va
      // a `coverage_areas`, igual que hace el editor de perfil. Antes se quedaba
      // en `workplaces` sin provincia y no contaba para nada.
      // Misma semántica que el panel (profile-editor): una modalidad apagada deja
      // sus lugares pausados (homeService:false / receivesClients:false) y no se
      // envían; solo viajan los lugares activos.
      const hasCountryWorkplace = hasCountryCoverageOf(workplaces);
      const activeWorkplaces = activeWorkplacesOf(workplaces);
      const selectedProfessions = [step2Data.category, ...extraCategories].filter(Boolean);
      const submitVideoCoverageCountry = anyVideoConsultCategory(selectedProfessions) && videoCoverageCountry;
      const coverageAreas = [
        ...(hasCountryWorkplace || submitVideoCoverageCountry ? [{ level: "country" as const }] : []),
        ...activeWorkplaces.filter((w) => w.homeService !== false && !isFixedWorkplace(w)).map((w) => ({
          level: w.level === "provincia" || (!w.cantonId && !!w.provinciaId) ? "provincia" as const : "canton" as const,
          provinciaId: w.provinciaId,
          cantonId: w.cantonId,
        })),
      ];
      const hasExactWorkplace = activeWorkplaces.some((w) => w.receivesClients !== false && w.lat != null && w.lng != null);
      const hasCoverageZone = activeWorkplaces.some((w) => w.homeService !== false);
      const serviceType = [hasExactWorkplace ? "fixed" : null, hasCoverageZone ? "mobile" : null].filter(Boolean).join(",") || "mobile";
      const { provincias, cantones, coverageProvincias, coverageCountry } = computeSearchAreas(activeWorkplaces, coverageAreas);
      const primary = primaryArea(activeWorkplaces, coverageAreas);
      const primaryPin = activeWorkplaces.find((w) => isFixedWorkplace(w) && w.receivesClients !== false);
      const submitMetadata = submitUser.user_metadata ?? {};
      const storedNoCrId = submitMetadata.professional_no_cr_id === true;
      const storedIdentityMismatch = submitMetadata.professional_identity_mismatch === true;
      const skipCedula = noCrId || identityMismatch || storedNoCrId || storedIdentityMismatch;

      // ── 4. Create/upsert profile + professional record ─────────────────────
      const proRes = await fetch("/api/register/professional", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          email: userEmail,
          fullName,
          attribution: readAttribution(),
          businessName: limitText(businessName.trim(), NAME_MAX_LENGTH) || null,
          publicBusinessNameOnly: !!businessName.trim() && publicBusinessNameOnly,
          cedula: skipCedula ? null : (step1Data?.cedula?.replace(/\D/g, "") ?? (accountCedula || oauthCedula ? (accountCedula || oauthCedula).replace(/\D/g, "") : null)),
          // Skipping the cédula (noCrId) is a normal unverified registration — NOT a
          // review case. Only "¿No es tu información?" (identityMismatch) routes to
          // manual review; both simply mean no cédula is stored (so no auto-verify).
          noCrId: identityMismatch || storedIdentityMismatch,
          idDocNote: (identityMismatch || storedIdentityMismatch) ? "El usuario indicó que la información del padrón no es suya." : null,
          photoUrl,
          category: step2Data.category,
          professions: selectedProfessions,
          serviceType,
          province: primary.provinciaId ?? null,
          canton: primary.cantonId ?? null,
          // Work zones (provincia/cantón + optional pin) + denormalized search arrays.
          workplaces: activeWorkplaces,
          coverageAreas,
          searchProvincias: provincias,
          searchCantones: cantones,
          coverageProvincias,
          coverageCountry,
          videoconsulta: submitVideoCoverageCountry,
          address: primaryPin?.address || step2Data.address || null,
          lat: primaryPin?.lat ?? null,
          lng: primaryPin?.lng ?? null,
          whatsapp: step2Data.whatsapp,
          allowPhoneCall: aceptaLlamadas,
          yearsExperience: data.yearsExperience,
          hourlyRate: data.hourlyRate,
          rateUnit: unidadParaCategoria(unidadTocada ? data.rateUnit : undefined, step2Data.category),
        }),
      });

      if (!proRes.ok) {
        const { error: proErr, code: proCode } = await proRes.json();
        // El CÓDIGO viaja con el error: es lo que se mira para decidir, porque
        // un texto se traduce y se reescribe. Antes esto se resolvía buscando
        // «ya está registrado» dentro del mensaje, así que traducirlo al inglés
        // —lo que hacía falta para el usuario en inglés— habría hecho que esa
        // cuenta existente dejara de detectarse.
        const fallo = new Error(proErr ?? t("errCreateProfile")) as Error & { codigo?: string };
        fallo.codigo = typeof proCode === "string" ? proCode : undefined;
        throw fallo;
      }
      const proReceipt = await proRes.json().catch(() => ({}));
      trackMetaConversion(proReceipt.metaConversion);

      // Persist the professional role in auth metadata too, so navigating away
      // and back never reverts to the role-selection screen (and a converted
      // client stays professional across sessions).
      try {
        await supabase.auth.updateUser({
          data: {
            role: "professional",
            intended_role: null,
            is_provider: true,
            professional_signup_started: false,
            professional_no_cr_id: false,
            professional_identity_mismatch: false,
            onboarding_completed: true,
          },
        });
      } catch { /* best-effort */ }
      // Show the full-screen loader BEFORE navigating so the photo step never
      // flashes back. Hard navigation so the refreshed session (new role) is read.
      borrarBorradorDeRegistro(userId);
      setRedirecting(true);
      writeStoredMode("offer");
      trackMetaEvent("CompleteRegistration", {
        content_name: "professional_registration",
        status: "professional",
      });
      // To the panel (owner 2026-12-22): someone who has just finished a registration should not land on another list of
      // things to do. The panel says that the account is ready and already shows how many steps are left.
      markNewAccount();
      // The pixel sends its beacon asynchronously; a hard navigation on the very
      // next tick could cancel it, and the registration would never reach Meta.
      // The loader is already on screen, so the pause is invisible.
      window.setTimeout(() => {
        window.location.href = destinoTrasCrear();
      }, 300);
      return;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("errTitle");
      if (
        msg.includes("already registered") ||
        msg.includes("already been registered") ||
        msg.includes("already exists") ||
        msg.includes("ya está registrado") ||
        msg.includes("Ya existe una cuenta")
      ) {
        // Specific guidance when the existing account is social-only (use Google).
        const provider = step1Data?.email ? await detectSocialOnly(step1Data.email) : null;
        setError(provider ? t("errSocialAccount", { provider: providerLabel(provider) }) : t("errAccountExists"));
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
      setUploadingPhoto(false);
    }
  }

  // ── OTP screen ──────────────────────────────────────────────────────────────
  if (otpEmail) {
    return (
      <div className="ccr-account-page ccr-paso-codigo min-h-dvh flex flex-col bg-white">
        {/* 15-nov-2026: «Atrás» en el paso 0 va al inicio, no al panel: el panel manda una cuenta que puede ofrecer pero aún no tiene fila de profesional de vuelta a /registro/profesional, y se formaba un bucle. */}
        {currentUser ? <CabeceraDeTramite title={t("headerTitle")} backHref={quoteReturn?.path??claimHref??"/"} onBack={step > 0 ? () => setStep(step - 1) : quoteReturn ? backToQuoteLead : undefined} backLabel={step > 0 ? t("back") : quoteReturn ? rc("backToLead") : undefined} /> : <CabeceraDeEntrada siempre title={t("verifyEmailHeader")} onBack={() => setOtpEmail(null)} />}
        <main className="flex-1 ccr-centrado-seguro py-12 px-4">
          <div className="w-full max-w-sm">
            <div className="bg-white rounded-3xl shadow-sm border border-[#e5e7eb] p-6 sm:p-8">
              {quoteReturn&&<Button type="button" variant="ghost" className="mb-3 hidden lg:inline-flex" onClick={()=>{if(step>0)setStep(step-1);else backToQuoteLead();}}><ArrowLeft aria-hidden="true" className="h-4 w-4"/>{step>0?t("back"):rc("backToLead")}</Button>}
              <OtpVerification email={otpEmail} onVerified={() => { setOtpEmail(null); setStep(1); }} />
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ── Auth loading ─────────────────────────────────────────────────────────────
  // An account that already offers services never sees the form while its profile is being looked up (it used to flash step 1
  // and jump to the panel).
  if (step === -1 || (!noProfile && !submitting && !redirecting && canOffer(currentUser))) {
    return <RegistroSkeleton pasos />;
  }

  // ── Post-create redirect — clean loader, never flash the form/step back ──────
  if (redirecting) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#009FD9] border-t-transparent" />
        <p className="text-sm text-[#6b7280]">{t("creatingAccount")}</p>
      </div>
    );
  }

  const stepLabels = [t("steps.identity"), t("steps.service"), t("steps.profile")];
  const indicatorStep = step;
  const hasBusinessName = businessName.trim().length > 0;
  const businessNameOnlyLabel = rc("businessNameOnly");
  const businessArea = primaryArea(activeWorkplacesOf(workplaces));
  const businessNameField = (
    <div className="space-y-2.5">
      <BusinessNameSearch
        ref={businessInputRef}
        label={<>{t("businessName")} <span className="text-[#68778d] font-normal">{t("optionalParen")}</span></>}
        placeholder={t("businessPlaceholder")}
        value={businessName}
        onChange={(next) => {
          setBusinessName(next);
          if (!next.trim()) setPublicBusinessNameOnly(false);
        }}
        picked={claimPlace}
        onPick={setClaimPlace}
        searchEnabled={directorioEncendido}
        provincia={businessArea.provinciaId ?? null}
        canton={businessArea.cantonId ?? null}
        english={locale === "en"}
      />
      {hasBusinessName && (
        <FilaInterruptor
          titulo={businessNameOnlyLabel}
          checked={publicBusinessNameOnly}
          onChange={setPublicBusinessNameOnly}
        />
      )}
    </div>
  );

  return (
    <div className="ccr-account-page min-h-dvh flex flex-col bg-white">
      {/* 15-nov-2026: «Atrás» en el paso 0 va al inicio, no al panel: el panel manda una cuenta que puede ofrecer pero aún no tiene fila de profesional de vuelta a /registro/profesional, y se formaba un bucle. */}
      {currentUser ? <CabeceraDeTramite title={t("headerTitle")} backHref={quoteReturn?.path??claimHref??"/"} onBack={step > 0 ? () => setStep(step - 1) : quoteReturn ? backToQuoteLead : undefined} backLabel={step > 0 ? t("back") : quoteReturn ? rc("backToLead") : undefined} /> : <CabeceraDeEntrada siempre title={t("accountHeader")} parentHref={choiceHref} onBack={step > 0 ? () => irAlPaso(step - 1) : undefined} />}
      {/* Con sesión la tarjeta se pega arriba, debajo del título: `ccr-centrado-seguro`
          la centra a lo alto de la pantalla y en un paso corto eso dejaba un
          hueco enorme entre la cabecera y el formulario. Sin sesión sigue
          centrada, que es como se ve una página de registro suelta. */}
      <main className={currentUser ? "flex flex-1 flex-col items-center px-4 pt-4 max-sm:pb-6 sm:pb-8" : "flex-1 ccr-centrado-seguro px-4 py-12"}>
        <div ref={formTopRef} className={cn("w-full max-w-md scroll-mt-24", currentUser && "sm:my-auto sm:max-w-lg sm:py-8")}>
          {/* Same container treatment as the client registration ("Crear cuenta de
              cliente"): a clean white card (rounded-3xl, hairline border, soft shadow,
              p-8) on a #fafafa page, centered. The multi-step form lives inside it.
              La tarjeta mide lo que mida su contenido: quien fija abajo la
              franja de acciones es la propia franja, no el alto de la tarjeta.
              Estirarla dejaba una caja blanca enorme y vacía en el paso de la
              foto, que es el más corto de los tres. */}
          <div className="bg-white rounded-3xl shadow-sm border border-[#e5e7eb] p-8">
          {quoteReturn&&<Button type="button" variant="ghost" className="mb-3 hidden lg:inline-flex" onClick={()=>{if(step>0)setStep(step-1);else backToQuoteLead();}}><ArrowLeft aria-hidden="true" className="h-4 w-4"/>{step>0?t("back"):rc("backToLead")}</Button>}
          {/* El título del trámite va en la tarjeta, encima de los pasos. En
              el teléfono con sesión ya lo dice la cabecera («Ofrecer mis
              servicios»), así que ahí no se repite. */}
          <div className={cn("text-center mb-5", currentUser ? "hidden lg:block" : "max-lg:sr-only")}>
            <h1 className="text-2xl font-bold text-[#162543]">
              {step === 2 ? t("photoStepTitle") : currentUser ? t("headerTitle") : t("title")}
            </h1>
          </div>
          <StepIndicator current={indicatorStep} labels={stepLabels} />

          {error && (
            <div className="flex flex-col gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 mb-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-4 w-4 text-red-500 mt-0.5 shrink-0" />
                <p className="text-sm text-red-700">{error}</p>
              </div>
              {error === t("errAccountExists") && (
                <Link
                  href="/login"
                  className="self-start ml-7 text-sm font-semibold text-[#009FD9] hover:underline"
                >
                  {t("goToLogin")}
                </Link>
              )}
            </div>
          )}

          {/* ── OAuth identity confirmation (identity step only) ───────────── */}
          {currentUser && step === 0 && (
            <div className="mb-4 overflow-hidden rounded-2xl border border-[#d8eef8] bg-white">
              <div className="px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#6b7280]">
                    {connectedProviderLabel ? t("oauthConfirmedWithProvider", { provider: connectedProviderLabel }) : t("oauthConfirmed")}
                  </p>
                  <p className="break-words text-sm font-bold text-[#162543] [overflow-wrap:anywhere]">{currentUser.email}</p>
                </div>
              </div>
            </div>
          )}

          {/* ── Step 0: Identity / account confirmation ─────────────────── */}
          {step === 0 && !currentUser && (
            <div className="flex flex-col gap-4">
            {/* Quick start: connect Google (or Apple in the app) and come back to
                this same form with the account already created — the identity and
                service steps still follow, without email/password. */}
            <SocialSignupButtons />
            <form noValidate onSubmit={form1.handleSubmit(onStep1, onStep1Invalid)} className="flex flex-col gap-4">
              {!noCrId ? (
                <>
                  {/* Identity: cédula → padrón lookup → confirm official name. */}
                  <IdentityField
                    cedula={form1.watch("cedula") ?? ""}
                    fullName={form1.watch("fullName") ?? ""}
                    onCedulaChange={(c) => form1.setValue("cedula", c, { shouldValidate: true })}
                    onFullNameChange={(n) => form1.setValue("fullName", limitText(n, NAME_MAX_LENGTH), { shouldValidate: true })}
                    onResult={(r) => { if (r.found) setIdentityMismatch(false); }}
                    onMismatch={() => setIdentityMismatch(true)}
                    cedulaError={form1.formState.errors.cedula?.message ?? (!identityMismatch && cedulaCheck.taken ? t("errIdentificationTaken") : undefined)}
                    nameError={form1.formState.errors.fullName?.message}
                  />
                </>
              ) : (
                <NoCrIdFields
                  fullName={form1.watch("fullName") ?? ""}
                  onFullName={(n) => form1.setValue("fullName", limitText(n, NAME_MAX_LENGTH), { shouldValidate: true })}
                  nameError={form1.formState.errors.fullName?.message}
                />
              )}

              {/* Belongs to the identification field — a subtle disclosure right
                  under it, not a floating checkbox at the end of the form. */}
              <NoCrIdToggle checked={noCrId} onChange={setNoCrId} />

              {businessNameField}

              <div className="pt-4">
                <Input
                  label={<>{t("email")} <span className="text-red-500">*</span></>}
                  type="email"
                  placeholder={t("emailPlaceholder")}
                  error={form1.formState.errors.email?.message ?? (emailCheck.taken ? t("errEmailTaken") : undefined)}
                  {...form1.register("email")}
                />
              </div>

              <div>
                <Input
                  label={<>{t("password")} <span className="text-red-500">*</span></>}
                  type="password"
                  autoComplete="new-password"
                  placeholder={t("passwordPlaceholder")}
                  error={form1.formState.errors.password?.message}
                  {...form1.register("password")}
                />
                <PasswordChecklist password={watchedPassword} />
              </div>

              <Input
                label={<>{t("confirmPassword")} <span className="text-red-500">*</span></>}
                type="password"
                autoComplete="new-password"
                placeholder={tRp("confirmPlaceholder")}
                error={form1.formState.errors.confirmPassword?.message}
                {...form1.register("confirmPassword")}
              />

              {/* La aceptación va antes del botón, no debajo: es lo que Apple
                  pide mostrar antes de registrarse (regla 1.2). */}
              <CasillaDeTerminos reuseRecordedAcceptance aceptado={terminosAceptados} onCambio={setTerminosAceptados} />
              <BarraDeAcciones activa={!!currentUser}>
                <Button type="submit" size="lg" className={cn("flex-1", submitting && "disabled:opacity-100")} aria-busy={submitting || undefined} disabled={submitting || !terminosAceptados}>
                  <ContenidoQueGira ocupado={submitting} textoOcupado={t("creatingAccount")}>{t("continue")}</ContenidoQueGira>
                </Button>
              </BarraDeAcciones>
            </form>
            </div>
          )}

          {/* ── Step 0: Identity for an already-connected account ─────────── */}
          {step === 0 && currentUser && (
            <div className="flex flex-col gap-4">
              {accountCedula === null ? (
                <IdentidadEnEspera />
              ) : accountCedula ? (
                <div className="rounded-2xl border border-[#d8eef8] bg-white px-4 py-3">
                  <p className="text-xs font-semibold text-[#6b7280]">{t("identityAlreadyRegistered")}</p>
                  <p className="mt-1 break-words text-sm font-bold text-[#162543]">
                    {t("usesAccountId", { name: formatFullPersonName(oauthFullName) || t("yourAccount") })}
                  </p>
                </div>
              ) : !noCrId ? (
                <IdentityField
                  cedula={oauthCedula}
                  fullName={oauthFullName}
                  onCedulaChange={(c) => { setOauthCedula(c); setOauthCedulaError(null); }}
                  onFullNameChange={(n) => { setOauthFullName(limitText(n, NAME_MAX_LENGTH)); setOauthNameError(null); }}
                  onResult={(r) => { if (r.found) setIdentityMismatch(false); }}
                  onMismatch={() => setIdentityMismatch(true)}
                  cedulaError={oauthCedulaError ?? (!identityMismatch && oauthCedulaCheck.taken ? t("errIdentificationTaken") : undefined)}
                  nameError={oauthNameError ?? undefined}
                />
              ) : (
                <NoCrIdFields
                  fullName={oauthFullName}
                  onFullName={(n) => { setOauthFullName(limitText(n, NAME_MAX_LENGTH)); setOauthNameError(null); }}
                  nameError={oauthNameError ?? undefined}
                />
              )}

              {accountCedula === "" && (
                <NoCrIdToggle checked={noCrId} onChange={setNoCrId} />
              )}

              {accountCedula !== null && businessNameField}

              <BarraDeAcciones activa>
                <Button
                  type="button"
                  size="lg"
                  className="flex-1"
                  disabled={accountCedula === null}
                  onClick={onCurrentUserIdentityContinue}
                >
                  {t("continue")}
                </Button>
              </BarraDeAcciones>
            </div>
          )}

          {step === 1 && (
            <form noValidate onSubmit={form2.handleSubmit(onStep2, scrollToFirstError)} className="flex flex-col gap-4">

              {/* Profession: searchable service combobox. */}
              <section className="flex flex-col gap-3">
                {/* Sin encabezado de sección: cada bloque tiene UN campo y su
                    rótulo ya dice de qué es. «Servicios» encima de «Tu servicio
                    principal», «Zonas de trabajo» encima de «¿En qué zonas
                    ofreces tus servicios?» y «Contacto» encima de «Número de
                    contacto» era la misma frase dos veces, una corta y otra
                    larga. El rótulo se queda porque es el que va pegado al
                    campo; la línea de arriba sigue separando los bloques. */}
                <div>
                  <div>
                <label className="text-sm font-medium text-[#374151] block mb-1.5">
                  {t("professionPrincipal")} <span className="text-red-500">*</span>
                </label>
                <p className="-mt-0.5 mb-2 text-xs leading-5 text-[#68778d]">{t("categoryHelp")}</p>
                <ServicePickerTrigger
                  value={form2.watch("category") ?? ""}
                  onClick={() => setPrimaryServicePickerOpen(true)}
                  placeholder={t("searchProfession")}
                  error={form2.formState.errors.category?.message}
                />
                <ServiceCatalogModal
                  open={primaryServicePickerOpen}
                  title={t("professionPrincipal")}
                  excludedIds={extraCategories}
                  onClose={() => setPrimaryServicePickerOpen(false)}
                  onSelect={(v) => {
                    form2.setValue("category", v, { shouldValidate: true });
                    setCategoriaSugerida(false);
                    setExtraCategories((prev) => prev.filter((x) => x !== v));
                  }}
                />
                {categoriaSugerida && form2.watch("category") && (
                  <p data-servicio-sugerido className="mt-1.5 text-xs text-[#52627a]">
                    {t("servicioSugerido")}
                  </p>
                )}
                {form2.formState.errors.category?.message && (
                  <p className="mt-1 text-xs text-red-500">
                    {form2.formState.errors.category.message}
                  </p>
                )}

                {/* Additional professions (optional, multi-profession). The picker
                    is revealed by an explicit "+ Agregar otra profesión" action so
                    it reads as a clear ADD, not a second dropdown. */}
                <div className="mt-2 flex flex-col gap-2">
                  {extraCategories.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {extraCategories.map((c) => (
                        <span key={c} className="inline-flex items-center gap-1.5 rounded-lg bg-[#EBF5FB] text-[#0089bb] text-sm font-medium pl-3 pr-1.5 py-1.5">
                          {getCategoryLabel(c, locale)}
                          <button type="button" onClick={() => setExtraCategories((prev) => prev.filter((x) => x !== c))} className="rounded-md p-0.5 hover:bg-[#009FD9]/20 transition-colors" aria-label={t("remove")}>
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {showExtraProf ? (
                    <>
                      <ServicePickerTrigger
                        value={extraCatInput}
                        onClick={() => setExtraServicePickerOpen(true)}
                        placeholder={t("searchAnotherProfession")}
                      />
                      <ServiceCatalogModal
                        open={extraServicePickerOpen}
                        title={t("addAnotherProfession")}
                        excludedIds={[form2.watch("category") ?? "", ...extraCategories].filter(Boolean)}
                        onClose={() => {
                          setExtraServicePickerOpen(false);
                          setShowExtraProf(false);
                        }}
                        onSelect={(v) => {
                          const primary = form2.watch("category");
                          if (v && v !== primary && !extraCategories.includes(v) && canAddCategory([primary, ...extraCategories])) {
                            setExtraCategories((prev) => [...prev, v]);
                          }
                          setExtraCatInput("");
                          setShowExtraProf(false);
                        }}
                      />
                    </>
                  ) : form2.watch("category") && !canAddCategory([form2.watch("category"), ...extraCategories]) ? (
                    <p data-testid="categories-limit-notice" className="text-xs leading-5 text-[#68778d]">{t("categoryLimit", { max: MAX_PROFILE_CATEGORIES })}</p>
                  ) : form2.watch("category") ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowExtraProf(true);
                        setExtraServicePickerOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-[#009FD9] hover:underline cursor-pointer"
                    >
                      <Plus className="h-4 w-4" /> {t("addAnotherProfession")}
                    </button>
                  ) : null}
                  </div>
                </div>

              {/* Work zones — provincia/cantón FIRST (drives /buscar), optional exact
                  pin. "Me desplazo" travel is enabled later in the panel. */}
                  {/* La tarifa va JUNTO AL SERVICIO (5-oct-2026): es el precio de
                      ese servicio, no de la foto. Opcional: en blanco, el perfil
                      dice «Consultar precio». */}
                  <div className="mt-3">
                    <label htmlFor="tarifa-por-hora" className="mb-1.5 block text-sm font-medium text-[#374151]">
                      <EtiquetaOpcional>{t("rateLabel")}</EtiquetaOpcional>
                    </label>
                    {/* Por trabajo (o por consulta en salud) y por hora: las mismas
                        dos unidades que el editor de servicios (18-nov-2026). */}
                    <div className="flex items-stretch gap-2">
                      <div className="min-w-0 flex-1">
                        <PriceInput
                          id="tarifa-por-hora"
                          placeholder={t("ratePlaceholder")}
                          value={form3.watch("hourlyRate") ?? ""}
                          onChange={(v) => form3.setValue("hourlyRate", v)}
                        />
                      </div>
                      <SelectMenu
                        value={unidadParaCategoria(unidadTocada ? form3.watch("rateUnit") : undefined, form2.watch("category"))}
                        onChange={(value) => { setUnidadTocada(true); form3.setValue("rateUnit", value as Exclude<PricingType, "a_convenir">); }}
                        className="w-36 shrink-0 sm:w-40"
                        options={unidadesDeTarifa(form2.watch("category")).map((unidad) => ({ value: unidad, label: tUnidad(`priceUnits.${unidad}`) }))}
                      />
                    </div>
                    <p className="mt-1.5 text-xs leading-snug text-[#68778d]">{t("rateHelp")}</p>
                  </div>
                </div>
              </section>
              <section className="flex flex-col gap-3 pt-4">
                  <div className="flex flex-col gap-2" data-field="location">
                  <label className="text-sm font-medium text-[#374151]">
                    {t("workplacesLabel")} <span className="text-red-500">*</span>
                  </label>
                  <AttentionModalities
                    value={workplaces}
                    onChange={(n) => { setWorkplaces(n); setLocationError(null); setBaseError(null); }}
                    initialHome={aDomicilio}
                    onHomeChange={setADomicilio}
                    baseError={baseError}
                    english={locale === "en"}
                    canVideo={canOfferVideoConsult}
                    video={videoCoverageCountry}
                    onVideoChange={(next) => { setVideoCoverageCountry(next); setLocationError(null); }}
                    onLocalDraftPendingChange={setLocalDraftPending}
                  />
                  {locationError && <p role="alert" className="text-xs text-red-500">{locationError}</p>}
                </div>
              </section>

              {/* WhatsApp */}
              <section className="pt-4">
                  <PhoneInput
                    label={t("whatsapp")}
                    required
                    value={whatsappValue}
                    onChange={(digits) => { setWhatsappValue(digits); form2.setValue("whatsapp", digits, { shouldValidate: true }); }}
                    error={form2.formState.errors.whatsapp?.message}
                  />
                  {/* Este número SÍ es público: es el botón de WhatsApp de su
                      ficha. Antes la ayuda decía «para la información de tu
                      cuenta», que no solo es vago sino falso, y nadie se
                      enteraba de que estaba publicando su teléfono. */}
                  <p className="mt-1.5 text-xs text-[#68778d]">{t("whatsappHint")}</p>
                  {/* Se pregunta AQUÍ y no en el panel: medido en producción,
                      solo 3 de 288 profesionales volvieron a tocar su perfil
                      después del primer día. Lo que no se pide al registrarse,
                      no se pide nunca. Viene puesto porque es el mismo número
                      que ya está dando; un toque lo apaga. */}
                  {/* Un renglón y un interruptor, idéntico a «Contacto» en Mi
                      perfil: el mismo control tiene que verse igual en los dos
                      lados, si no parecen dos ajustes distintos. */}
                  <FilaInterruptor
                    className="mt-3"
                    titulo={t("allowCallsLabel")}
                    checked={aceptaLlamadas}
                    onChange={setAceptaLlamadas}
                  />
              </section>

              <BarraDeAcciones activa={!!currentUser}>
                {/* En el teléfono retrocede la flecha de la cabecera (con o sin
                    sesión, dueño 2026-11-27); en computadora no hay esa cabecera
                    y el «Atrás» vuelve aquí. */}
                {(
                  <Button
                    variant="outline"
                    size="lg"
                    type="button"
                    className="hidden lg:inline-flex"
                    onClick={() => irAlPaso(0)}
                  >
                    <ArrowLeft className="h-4 w-4" /> {t("back")}
                  </Button>
                )}
                <Button type="submit" size="lg" className="flex-1">
                  {t("continue")}
                </Button>
              </BarraDeAcciones>
            </form>
          )}

          {/* ── Step 2: Profile + Photo ──────────────────────────────────── */}
          {step === 2 && (
            <form noValidate onSubmit={form3.handleSubmit(onStep3, scrollToFirstError)} className="flex flex-col gap-4">
              {/* Photo upload. Guidance about services / casos de éxito lives in
                  the panel's profile-completion flow. */}
              <PhotoPicker preview={photoPreview} onFile={handlePhotoSelect} onRemove={handlePhotoRemove} />

              <BarraDeAcciones activa={!!currentUser}>
                {(
                  <Button variant="outline" size="lg" type="button" onClick={() => setStep(1)} className={cn("shrink-0 px-4 sm:px-7", "hidden lg:inline-flex")}>
                    <ArrowLeft className="h-4 w-4" /> {t("back")}
                  </Button>
                )}
                <Button
                  type="submit"
                  size="lg"
                  className={cn("h-auto min-h-12 min-w-0 flex-1 px-4 py-2 sm:px-7", (submitting || uploadingPhoto) && "disabled:opacity-100")}
                  aria-busy={submitting || uploadingPhoto || undefined}
                  disabled={submitting || uploadingPhoto}
                >
                  {/* C16: el rótulo se vuelve un giro sin cambiar el ancho; «Subiendo foto…» o «Publicando perfil…» se anuncian. */}
                  <ContenidoQueGira ocupado={submitting || uploadingPhoto} textoOcupado={uploadingPhoto ? t("uploadingPhoto") : t("creating")}>
                    <span className="min-w-0 whitespace-normal break-words text-center">{t("create")}</span>
                  </ContenidoQueGira>
                </Button>
              </BarraDeAcciones>
            </form>
          )}

          {!currentUser && (
            <p className="text-center text-sm text-[#6b7280] mt-6">
              {t("alreadyHaveAccount")}{" "}
              <Link href="/login" className="text-[#009FD9] font-medium hover:underline">
                {t("signIn")}
              </Link>
            </p>
          )}
          </div>
        </div>
      </main>
    </div>
  );
}
