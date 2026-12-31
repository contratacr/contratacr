"use client";

import { useSearchParams } from "next/navigation";
import { trackMetaConversion } from "@/lib/analytics/meta-pixel";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { confirmarSalidaSinGuardar } from "@/lib/confirmar-salida";
import { soltarFoco } from "@/lib/soltar-foco";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, BadgeCheck, Check, ChevronRight, ImagePlus, Loader2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PanelEmptyState } from "@/components/ui/content-loading";
import { PriceInput } from "@/components/ui/price-input";
import { Modal } from "@/components/ui/modal";
import { refreshCustomCategories } from "@/lib/data/use-custom-categories";
import { CategorySuggestionBox } from "@/components/ui/category-suggestion";
import { pickerGroupLabel, pickerGroups as groupForPicker } from "@/lib/directory/picker-groups";
import { useSiteFeatures } from "@/components/site-features";
import { CategoryGroupPicker, type CategoryPickerGroup } from "@/components/ui/category-group-picker";
import { SelectMenu } from "@/components/ui/select-menu";
import { cn } from "@/lib/utils";
import { anyVideoConsultCategory, getAllCategories, getCategoryLabel, normalizeText } from "@/lib/data/categories";
import { useCustomCategories } from "@/lib/data/use-custom-categories";
import { TAX_INCLUDED_SUFFIX, formatServicePrice, splitPricingLabel, unidadParaCategoria, unidadesDeTarifa, type PricingType } from "@/lib/pricing";
import { useReportSaveStatus } from "@/components/dashboard/save-status-context";
import { useCerrarConAtras, useSelectorConAtras } from "@/hooks/use-cerrar-con-atras";
import { UnsavedChangesGuard } from "@/components/dashboard/unsaved-changes-guard";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { parseMoneyAmount } from "@/lib/money-limits";
import { AppTooltip } from "@/components/ui/app-tooltip";
import { IMAGE_ACCEPT } from "@/lib/upload-validation";
import { PUBLIC_IMAGE_OPTIONS, getImageUploadPreparationErrorCode, prepareImageForUpload, uploadPhotoFormDataWithRetry } from "@/lib/client-image-upload";
import { professionalCredentialSuggestion, serviceSupportsProfessionalCredential } from "@/lib/professional-credentials";
import { SectionHeadline } from "@/components/dashboard/section-headline";
import { AutoSaveHint } from "@/components/dashboard/auto-save-hint";
import { PIE_VENTANA_BASE } from "@/components/ui/acciones-al-pie";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { FilaInterruptor } from "@/components/ui/fila-interruptor";
import { MAX_PROFILE_CATEGORIES, canAddCategory, categoriesChangeAllowed } from "@/lib/profile-categories-limit";
import { saveMyProfessional } from "@/lib/session/my-account";

export type ProService = {
  id: string;
  name: string;
  description?: string;
  price?: string;          // display string (kept in sync from amount+type)
  priceAmount?: number;    // colones (optional)
  priceType?: PricingType; // por_hora | por_proyecto | …
  years?: number;          // years of experience in THIS service
  months?: number;         // extra months of experience in THIS service
  startedAt?: string;      // YYYY-MM: when this service started
  imageUrl?: string;       // optional public cover image for this service
  professionalCredentialLabel?: string;
  professionalCredentialNumber?: string;
  professionalCredentialIssuer?: string;
  // Which service (category id) this info belongs to. The model is SERVICES-ONLY:
  // each service the pro offers = one catalog category, with ONE info object.
  category?: string;
  // Active/inactive toggle (sprint 486). An INACTIVE service is "paused" — kept in the
  // editor but HIDDEN from clients (public profile). Undefined/true = active (back-compat).
  active?: boolean;
};

interface ServicesEditorProps {
  categoryToComplete?: string | null;
  professionalId: string;
  primaryCategory?: string;
  initialProfessions?: string[];
  initialServices?: ProService[];
  onSaved?: (intent?: "section" | "internal") => void;
  focusField?: string | null;
  focusKey?: number;
  /** The window opened by a pending step was closed without saving. */
  onFocusClosed?: () => void;
}

function genId() {
  return `svc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// Price units offered in the service modal's <select> (the "Consultar precio"
// checkbox covers a_convenir separately, so it's excluded here).

interface ServiceFormState {
  description: string;
  priceUnit: PricingType;   // a non-a_convenir unit (por_hora, por_proyecto, …)
  priceAmount: string;
  aConsultar: boolean;      // "Consultar precio" → persists as priceType a_convenir
  startedAt: string;
  imageUrl: string;
  professionalCredentialLabel: string;
  professionalCredentialNumber: string;
  professionalCredentialIssuer: string;
}
const EMPTY_FORM: ServiceFormState = { description: "", priceUnit: "a_convenir", priceAmount: "", aConsultar: false, startedAt: "", imageUrl: "", professionalCredentialLabel: "", professionalCredentialNumber: "", professionalCredentialIssuer: "" };
// 2000 (antes 600): un profesional pidió espacio para explicar bien su
// servicio (9-oct-2026). En la ficha se recorta a dos líneas con «Ver
// descripción completa», así que un texto largo no ensucia la tarjeta.
const SERVICE_DESCRIPTION_MAX_LENGTH = 2000;
const PROFESSIONAL_CREDENTIAL_MAX_LENGTH = 80;

function trimCredential(value: string) {
  return value.trim().slice(0, PROFESSIONAL_CREDENTIAL_MAX_LENGTH);
}

function monthValueFromExperience(years?: number, months?: number) {
  const totalMonths = Math.max(0, (years ?? 0) * 12 + (months ?? 0));
  if (totalMonths <= 0) return "";
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - totalMonths, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function experienceFromMonthValue(value: string) {
  if (!/^\d{4}-\d{2}$/.test(value)) return null;
  const [yearRaw, monthRaw] = value.split("-");
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return null;
  const now = new Date();
  const currentTotal = now.getFullYear() * 12 + now.getMonth();
  const startedTotal = year * 12 + (month - 1);
  const diff = currentTotal - startedTotal;
  if (diff < 0) return null;
  return { years: Math.floor(diff / 12), months: diff % 12 };
}

function monthLabel(month: number, locale: string) {
  const dateLocale = locale === "en" ? "en-US" : "es-CR";
  const label = new Date(2026, month - 1, 1).toLocaleDateString(dateLocale, { month: "long" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function ServiceStartMonthPicker({
  value,
  onChange,
  locale,
}: {
  value: string;
  onChange: (value: string) => void;
  locale: string;
}) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const selectedYear = /^\d{4}-\d{2}$/.test(value) ? value.slice(0, 4) : "";
  const selectedMonth = /^\d{4}-\d{2}$/.test(value) ? String(Number(value.slice(5, 7))) : "";
  const yearOptions = Array.from({ length: currentYear - 1970 + 1 }, (_, index) => {
    const year = currentYear - index;
    return { value: String(year), label: String(year) };
  });
  const maxMonth = selectedYear && Number(selectedYear) === currentYear ? currentMonth : 12;
  const monthOptions = Array.from({ length: maxMonth }, (_, index) => {
    const month = index + 1;
    return { value: String(month), label: monthLabel(month, locale) };
  });
  const commit = (year: string, month: string) => {
    if (!year || !month) {
      onChange("");
      return;
    }
    onChange(`${year}-${String(Number(month)).padStart(2, "0")}`);
  };
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5">
        <SelectMenu
          value={selectedMonth}
          onChange={(month) => commit(selectedYear || String(currentYear), month)}
          options={monthOptions}
          placeholder={locale === "en" ? "Month" : "Mes"}
        />
        <SelectMenu
          value={selectedYear}
          onChange={(year) => {
            const month = selectedMonth && Number(selectedMonth) <= (Number(year) === currentYear ? currentMonth : 12)
              ? selectedMonth
              : "";
            commit(year, month);
          }}
          options={yearOptions}
          placeholder={locale === "en" ? "Year" : "Año"}
        />
      </div>
    </div>
  );
}

export function ServicesEditor({
  categoryToComplete,
  professionalId,
  primaryCategory,
  initialProfessions = [],
  initialServices = [],
  onSaved,
  focusField,
  focusKey,
  onFocusClosed,
}: ServicesEditorProps) {
  const locale = useLocale();
  const requestParams = useSearchParams();
  const requestedCategory = categoryToComplete ?? requestParams.get("serviceRequest");
  const openedRequest = useRef<string | null>(null);
  const t = useTranslations("servicesEditor");
  const tSub = useTranslations("proPanel.subtitles");
  const seedProfessions =
    initialProfessions.length > 0
      ? initialProfessions
      : primaryCategory
        ? [primaryCategory]
        : [];

  // The pro's SERVICES = a list of catalog category ids (services-only model).
  const [professions, setProfessions] = useState<string[]>(seedProfessions);
  // Per-service INFO objects (one per service/category — consolidated on edit).
  const [services, setServices] = useState<ProService[]>(initialServices);
  // What is stored: the limit of categories compares every save against it.
  const savedProfessionsRef = useRef<string[]>(seedProfessions);
  const [limitNotice, setLimitNotice] = useState(false);

  // Service picker (modal): used for both adding and changing a service.
  const [pickerMode, setPickerMode] = useState<"add" | "change" | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");
  const catalogoRef = useRef<HTMLDivElement>(null);
  const [activePickerGroupId, setActivePickerGroupId] = useState<string | null>(null);
  // Admin-approved custom categories — selectable as services too.
  const customCategories = useCustomCategories();
  const customCategoryRefreshKey = customCategories.map((category) => category.id).join("|");
  const allCategories = useMemo(() => {
    const categories = getAllCategories();
    return customCategoryRefreshKey ? categories : categories;
  }, [customCategoryRefreshKey]);
  function closePicker() {
    soltarFoco();
    setPickerMode(null);
    setPickerQuery("");
    setActivePickerGroupId(null);
  }

  // Leaving the picker without choosing (arrow or the phone's back): opened from «Complete su perfil», it goes back there.
  function dismissPicker() {
    closePicker();
    if (focusField?.startsWith("service")) onFocusClosed?.();
  }

  // Service info form (modal). editCategory = "" → closed.
  const [editCategory, setEditCategory] = useState<string>("");
  const [editOriginalCategory, setEditOriginalCategory] = useState<string>("");
  const [form, setForm] = useState<ServiceFormState>(EMPTY_FORM);
  const formAbiertoConRef = useRef<string>("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const { dialogNode, confirm } = useAppDialog();
  const [pendingNewCategory, setPendingNewCategory] = useState<string | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const serviceImageInputRef = useRef<HTMLInputElement>(null);
  const categoryFieldRef = useRef<HTMLDivElement>(null);
  const priceFieldRef = useRef<HTMLDivElement>(null);
  const experienceFieldRef = useRef<HTMLDivElement>(null);

  function reportFormError(message: string, field?: RefObject<HTMLDivElement | null>) {
    setFormError(message);
    if (!field) return;
    requestAnimationFrame(() => {
      field.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      field.current
        ?.querySelector<HTMLElement>("input:not(:disabled), button:not(:disabled), textarea:not(:disabled)")
        ?.focus({ preventScroll: true });
    });
  }

  // App-wide autosave: report status to the section title row (inline, no layout shift).
  useReportSaveStatus(saving, saved, dirty);

  const primary = professions[0];

  function effectiveCategory(s: ProService): string {
    return s.category ?? primary ?? "";
  }

  // The single INFO object for a service (the first match; legacy multiples are
  // consolidated into one the next time the pro saves that service).
  function serviceInfo(prof: string): ProService | undefined {
    return services.find((s) => effectiveCategory(s) === prof);
  }
  // A service is active unless ALL of its info rows are explicitly inactive.
  function serviceActive(prof: string): boolean {
    const items = services.filter((s) => effectiveCategory(s) === prof);
    return items.length === 0 ? true : items.some((s) => s.active !== false);
  }

  function effectiveCategoryForState(service: ProService, fallbackPrimary: string | undefined): string {
    return service.category ?? fallbackPrimary ?? "";
  }

  function activeServiceCountForState(nextProfessions: string[], nextServices: ProService[]): number {
    const fallbackPrimary = nextProfessions[0];
    return nextProfessions.filter((prof) => {
      const items = nextServices.filter((service) => effectiveCategoryForState(service, fallbackPrimary) === prof);
      return items.length === 0 ? true : items.some((service) => service.active !== false);
    }).length;
  }

  function ensureAtLeastOneActiveService(nextProfessions: string[], nextServices: ProService[]): boolean {
    if (activeServiceCountForState(nextProfessions, nextServices) > 0) return true;
    setSaved(false);
    setFormError(t("keepOneActive"));
    return false;
  }

  async function persist(
    nextProfessions: string[],
    nextServices: ProService[],
    options: { intent?: "section" | "internal" } = {},
  ): Promise<boolean> {
    if (!ensureAtLeastOneActiveService(nextProfessions, nextServices)) return false;
    // At most MAX_PROFILE_CATEGORIES categories. A profile that already had more keeps editing and removing; it cannot grow.
    if (!categoriesChangeAllowed(savedProfessionsRef.current, nextProfessions)) {
      setSaved(false);
      setFormError(t("limitReached", { max: MAX_PROFILE_CATEGORIES }));
      return false;
    }
    setFormError(null);
    setSaving(true);
    const supportsVideoConsult = anyVideoConsultCategory(nextProfessions);
    const update: Record<string, unknown> = {
      professions: nextProfessions,
      category_id: nextProfessions[0] ?? null,
      services: nextServices,
    };
    if (!supportsVideoConsult) {
      update.videoconsulta = false;
      update.coverage_areas = [];
      update.coverage_provincias = [];
      update.coverage_country = false;
    }
    try {
      const { error } = await saveMyProfessional(professionalId, update);
      if (error) throw error;
      savedProfessionsRef.current = nextProfessions;

      void fetch("/api/analytics/professional-ready", { method: "POST" }).then(async response => {
        if (response.ok) trackMetaConversion((await response.json()).metaConversion);
      }).catch(() => {});
      setSaved(true);
      setDirty(false);
      setTimeout(() => setSaved(false), 3000);
      onSaved?.(options.intent ?? "section");
      return true;
    } catch (error) {
      console.error("[services-editor] service save failed", error);
      setSaved(false);
      setFormError(locale === "en"
        ? "Could not save the service changes. Try again."
        : "No se pudieron guardar los cambios del servicio. Intente de nuevo.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  // Add a service from the catalog picker → then go STRAIGHT to editing its information
  // (price/description/años), so the pro is never left on an "what now?" state.
  function addService(id: string) {
    if (!id || professions.includes(id)) return;
    if (!canAddCategory(professions)) { closePicker(); setLimitNotice(true); return; }
    closePicker();
    setPendingNewCategory(id);
    openEditInfo(id);
  }

  function changeEditingService(id: string) {
    if (!id) return;
    if (id !== editOriginalCategory && professions.includes(id)) {
      reportFormError(t("alreadyAdded"), categoryFieldRef);
      closePicker();
      return;
    }
    const suggestedCredential = professionalCredentialSuggestion(id, locale);
    setForm((current) => ({
      ...current,
      professionalCredentialLabel: suggestedCredential?.label ?? "",
      professionalCredentialNumber: "",
      professionalCredentialIssuer: suggestedCredential?.issuer ?? "",
    }));
    setEditCategory(id);
    setFormError(null);
    closePicker();
  }

  // Make a service the PRINCIPAL one (index 0 = principal everywhere — drives card price).
  const [recienPrincipal, setRecienPrincipal] = useState<string | null>(null);
  function makePrincipal(id: string) {
    if (professions[0] === id) return;
    const next = [id, ...professions.filter((p) => p !== id)];
    setProfessions(next);
    setSaved(false);
    void persist(next, services, { intent: "internal" });
    // El servicio SUBE al primer lugar, y eso pasaba sin que se notara: la
    // tarjeta desaparecía de donde estaba. Ahora la pantalla la sigue hasta
    // arriba, se resalta unos segundos y dice qué cambió.
    setRecienPrincipal(id);
    window.setTimeout(() => {
      document.querySelector(`[data-servicio="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
    window.setTimeout(() => setRecienPrincipal((actual) => (actual === id ? null : actual)), 4000);
  }

  // Remove a service entirely (the category + its info), while keeping at least one active service.
  // Se aplica de inmediato, así que se confirma antes.
  async function removeService(id: string) {
    const next = professions.filter((p) => p !== id);
    const nextServices = services.filter((s) => effectiveCategory(s) !== id);
    if (!ensureAtLeastOneActiveService(next, nextServices)) return;
    const result = await confirm({
      title: t("deleteTitle"),
      description: t("deleteBody"),
      confirmLabel: t("deleteConfirm"),
      cancelLabel: t("deleteCancel"),
      tone: "danger",
    });
    if (!result.confirmed) return;
    setProfessions(next);
    setServices(nextServices);
    setSaved(false);
    await persist(next, nextServices, { intent: "internal" });
  }

  // Toggle a service active/inactive (inactive = paused, hidden from clients). Stored on
  // the service's info — created on the fly when the service has no info object yet.
  function toggleServiceActive(prof: string) {
    const items = services.filter((s) => effectiveCategory(s) === prof);
    const nextActive = !serviceActive(prof);
    let next: ProService[];
    if (items.length === 0) {
      next = [...services, { id: genId(), name: getCategoryLabel(prof, locale), category: prof, active: nextActive }];
    } else {
      next = services.map((s) => (effectiveCategory(s) === prof ? { ...s, active: nextActive } : s));
    }
    if (!ensureAtLeastOneActiveService(professions, next)) return;
    setServices(next);
    setSaved(false);
    void persist(professions, next, { intent: "internal" });
  }

  // Open the info editor for a service, pre-filled from its current info.
  function openEditInfo(prof: string) {
    const rep = serviceInfo(prof);
    const isAsk = rep?.priceType === "a_convenir";
    const suggestedCredential = professionalCredentialSuggestion(prof, locale);
    const siguiente = {
      description: rep?.description ?? "",
      priceUnit: unidadParaCategoria(rep?.priceType, prof),
      priceAmount: rep?.priceAmount != null ? String(rep.priceAmount) : "",
      aConsultar: isAsk,
      startedAt: rep?.startedAt ?? monthValueFromExperience(rep?.years, rep?.months),
      imageUrl: rep?.imageUrl ?? "",
      professionalCredentialLabel: rep?.professionalCredentialLabel ?? suggestedCredential?.label ?? "",
      professionalCredentialNumber: rep?.professionalCredentialNumber ?? "",
      professionalCredentialIssuer: rep?.professionalCredentialIssuer ?? suggestedCredential?.issuer ?? "",
    };
    formAbiertoConRef.current = JSON.stringify({ ...siguiente, categoria: prof });
    setForm(siguiente);
    setFormError(null);
    if (professions.includes(prof)) setPendingNewCategory(null);
    setEditOriginalCategory(prof);
    setEditCategory(prof);
  }

  function serviceMissingTarget(field: string | null | undefined): string | null {
    const activeProfessions = professions.filter((prof) => serviceActive(prof));
    const candidates = activeProfessions.length > 0 ? activeProfessions : professions;
    if (field === "services") return professions[0] ?? null;
    if (field === "serviceDescription") {
      return candidates.find((prof) => !serviceInfo(prof)?.description?.trim()) ?? candidates[0] ?? null;
    }
    if (field === "servicePrice") {
      return candidates.find((prof) => {
        const info = serviceInfo(prof);
        return !(
          info?.priceType === "a_convenir" ||
          (typeof info?.priceAmount === "number" && info.priceAmount > 0) ||
          !!info?.price?.trim()
        );
      }) ?? candidates[0] ?? null;
    }
    if (field === "serviceExperience") {
      return candidates.find((prof) => {
        const info = serviceInfo(prof);
        return !(
          (typeof info?.startedAt === "string" && /^\d{4}-\d{2}$/.test(info.startedAt)) ||
          (typeof info?.years === "number" && info.years > 0) ||
          (typeof info?.months === "number" && info.months > 0)
        );
      }) ?? candidates[0] ?? null;
    }
    if (field === "serviceImage") {
      return candidates.find((prof) => !serviceInfo(prof)?.imageUrl?.trim()) ?? candidates[0] ?? null;
    }
    if (field === "serviceCredential") {
      return candidates.find((prof) => !serviceInfo(prof)?.professionalCredentialNumber?.trim()) ?? candidates[0] ?? null;
    }
    return professions.find((prof) => !serviceInfo(prof)) ?? professions[0] ?? null;
  }

  useLayoutEffect(() => {
    if (focusField === "services" && focusKey) {
      if (!canAddCategory(professions)) { setLimitNotice(true); return; }
      setPickerMode("add");
      setPickerQuery("");
      setActivePickerGroupId(null);
      return;
    }
    if (!focusField?.startsWith("service") || !focusKey) return;
    const target = serviceMissingTarget(focusField);
    if (target) openEditInfo(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusField, focusKey]);

  useEffect(() => {
    if (!requestedCategory) { openedRequest.current = null; return; }
    if (openedRequest.current === requestedCategory) return;
    let active = true;
    void refreshCustomCategories({ force: true });
    void fetch("/api/categories/requests", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!active || !(data.invitations ?? []).some((i: { categoryId: string }) => i.categoryId === requestedCategory)) return;
      // Wait for the approved catalog before opening: never render an unknown slug.
      if (!allCategories.some(c => c.id === requestedCategory)) return;
      openedRequest.current = requestedCategory;
      addService(requestedCategory);
      const url = new URL(window.location.href);
      url.searchParams.delete("serviceRequest");
      window.history.replaceState(null, "", url.pathname + url.search);
    }).catch(() => setFormError(t("requestLoadError")));
    return () => { active = false; };
    // The modal is opened once per explicit request, not on form changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedCategory, customCategoryRefreshKey]);

  const formConCambios = editCategory !== "" && formAbiertoConRef.current !== "" &&
    formAbiertoConRef.current !== JSON.stringify({ ...form, categoria: editCategory });

  function cancelFormDirecto() {
    setEditCategory("");
    setEditOriginalCategory("");
    setForm(EMPTY_FORM);
    setFormError(null);
    setPendingNewCategory(null);
    if (focusField?.startsWith("service")) onFocusClosed?.();
  }

  function cancelForm() {
    if (!formConCambios) { cancelFormDirecto(); return; }
    confirmarSalidaSinGuardar(cancelFormDirecto);
  }

  const formOpen = editCategory !== "";
  // «Atrás» del navegador con el formulario abierto vuelve a la lista de servicios, como la flecha (y pregunta igual).
  useCerrarConAtras(formOpen, cancelForm);
  useSelectorConAtras({ abierto: pickerMode !== null, grupo: activePickerGroupId, ponerGrupo: setActivePickerGroupId, cerrar: dismissPicker });

  // Wait until the portal and its scroll container have been laid out. Do not
  // focus the input: opening the keyboard would move the target again.
  useEffect(() => {
    if (!formOpen || focusField !== "servicePrice" || !focusKey) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        priceFieldRef.current?.scrollIntoView({ block: "center", behavior: "instant" });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [formOpen, focusField, focusKey]);

  async function handleServiceImageSelect(file: File) {
    setImageUploading(true);
    setFormError(null);
    try {
      const preparedFile = await prepareImageForUpload(file, { ...PUBLIC_IMAGE_OPTIONS, maxDimension: 1400 });
      const fd = new FormData();
      fd.append("file", preparedFile);
      fd.append("type", "portfolio");
      const upload = await uploadPhotoFormDataWithRetry(fd);
      const uploadedUrl = upload.data.url;
      if (!upload.ok || !uploadedUrl) throw new Error(upload.data.error || "No se pudo subir la imagen.");
      setForm((current) => ({ ...current, imageUrl: uploadedUrl }));
    } catch (error) {
      console.error("[services-editor] service image upload failed", error);
      const code = getImageUploadPreparationErrorCode(error);
      setFormError(code === "too_large"
        ? (locale === "en" ? "That photo is too large. Choose a lighter photo or take a new one." : "La foto es muy pesada. Elija una foto más liviana o tome una nueva.")
        : code === "unsupported"
          ? (locale === "en" ? "Use a JPG, PNG, WEBP, AVIF, HEIC, HEIF, or GIF image." : "Use una imagen JPG, PNG, WEBP, AVIF, HEIC, HEIF o GIF.")
          : (locale === "en" ? "Could not upload the service image. Try again." : "No se pudo subir la imagen del servicio. Intente de nuevo."));
    } finally {
      setImageUploading(false);
    }
  }

  async function handleFormSave() {
    // Require an explicit price OR the deliberate "Consultar precio" choice.
    if (!form.aConsultar && !form.priceAmount.trim()) {
      reportFormError(t("priceRequired"), priceFieldRef);
      return;
    }
    setFormError(null);

    const originalCategory = editOriginalCategory || editCategory;
    if (editCategory !== originalCategory && professions.includes(editCategory)) {
      reportFormError(t("alreadyAdded"), categoryFieldRef);
      return;
    }

    const priceType: PricingType = form.aConsultar ? "a_convenir" : unidadParaCategoria(form.priceUnit, editCategory);
    const amount = form.aConsultar
      ? undefined
      : parseMoneyAmount(form.priceAmount) ?? undefined;
    const priceDisplay = formatServicePrice(amount, priceType) ?? undefined;
    const description = form.description.trim().slice(0, SERVICE_DESCRIPTION_MAX_LENGTH);
    const experience = experienceFromMonthValue(form.startedAt);
    if (!experience || (experience.years <= 0 && experience.months <= 0)) {
      reportFormError(t("experienceRequired"), experienceFieldRef);
      return;
    }

    // Consolidate this service's category to exactly ONE info object — preserving the
    // existing id (caso de éxito linkage) and active state. The display name comes
    // from the current catalog so old saved labels stay consistent across the app.
    const rep = serviceInfo(originalCategory) ?? serviceInfo(editCategory);
    const info: ProService = {
      id: rep?.id ?? genId(),
      name: getCategoryLabel(editCategory, locale),
      description: description || undefined,
      priceAmount: amount,
      priceType,
      price: priceDisplay,
      years: experience.years,
      months: experience.months,
      startedAt: form.startedAt,
      imageUrl: form.imageUrl || undefined,
      professionalCredentialLabel: serviceSupportsProfessionalCredential(editCategory)
        ? trimCredential(form.professionalCredentialLabel) || undefined
        : undefined,
      professionalCredentialNumber: serviceSupportsProfessionalCredential(editCategory)
        ? trimCredential(form.professionalCredentialNumber) || undefined
        : undefined,
      professionalCredentialIssuer: serviceSupportsProfessionalCredential(editCategory)
        ? trimCredential(form.professionalCredentialIssuer) || undefined
        : undefined,
      category: editCategory,
      active: rep?.active ?? true,
    };
    const nextProfessions = pendingNewCategory === originalCategory && !professions.includes(originalCategory)
      ? [...professions, editCategory]
      : professions.map((prof) => (prof === originalCategory ? editCategory : prof));
    const next = [
      ...services.filter((s) => {
        const category = effectiveCategory(s);
        return category !== originalCategory && category !== editCategory;
      }),
      info,
    ];
    const didSave = await persist(nextProfessions, next, { intent: "internal" });
    if (!didSave) return;
    window.dispatchEvent(new Event("ccr:services-saved"));
    setProfessions(nextProfessions);
    setServices(next);
    setPendingNewCategory(null);
    setEditOriginalCategory(editCategory);
    setEditCategory("");
    setForm(EMPTY_FORM);
  }

  // Services available to add (taxonomy minus the ones already added), filtered by the
  // picker's search (label + keywords, accent-insensitive).
  const pickerList = useMemo(() => {
    const base = allCategories.filter((c) => pickerMode === "change"
      ? c.id === editCategory || !professions.includes(c.id)
      : !professions.includes(c.id));
    const q = normalizeText(pickerQuery.trim());
    if (!q) return base;
    return base.filter(
      (c) => normalizeText(getCategoryLabel(c.id, locale)).includes(q) || c.keywords.some((k) => normalizeText(k).includes(q))
    );
  }, [allCategories, editCategory, pickerMode, pickerQuery, professions, locale]);

  const directoryOn = useSiteFeatures().directorySections.length > 0;
  const pickerGroups = useMemo<CategoryPickerGroup[]>(() => {
    // The same divisions as Categorías; the business types in a group of their own (picker-groups.ts).
    return groupForPicker(pickerList, directoryOn, locale);
  }, [pickerList, directoryOn, locale]);

  // ── The elegant, single list-level "Agregar servicio" action (opens the catalog). ──
  function cancelListChanges() {
    setProfessions(seedProfessions);
    setServices(initialServices);
    setDirty(false);
    setSaved(false);
    setFormError(null);
  }

  const addServiceButton = (
    <button
      type="button"
      // With the limit reached the button explains instead of opening the catalogue.
      onClick={() => {
        if (!canAddCategory(professions)) { setLimitNotice(true); return; }
        setLimitNotice(false); setPickerMode("add"); setPickerQuery(""); setActivePickerGroupId(null);
      }}
      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0089bb] sm:w-auto sm:px-6"
    >
      <Plus className="h-4 w-4" /> {t("addProfession")}
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      {dialogNode}
      {formError && !formOpen ? (
        <p className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-600">{formError}</p>
      ) : null}
      {limitNotice && canAddCategory(professions) === false ? (
        <p role="status" data-testid="categories-limit-notice" className="rounded-lg border border-[#dbe7ef] bg-[#f2fafe] px-3 py-2 text-sm font-medium text-[#162543]">
          {t("limitReached", { max: MAX_PROFILE_CATEGORIES })}
        </p>
      ) : null}

      {professions.length === 0 ? (
        /* No services yet → a calm, actionable empty state. */
        // El MISMO vacío del resto del app: era una réplica a mano con su
        // propio círculo y sus propios tamaños.
        <PanelEmptyState plano icon={Plus} title={t("emptyTitle")} description={t("emptyHelp")} action={addServiceButton} />
      ) : (
        <>
          {/* Qué es la sección a la izquierda y el botón de crear a la derecha,
              como en todas las secciones. A ancho completo solo tiene sentido en
              el teléfono: en una pantalla de computadora era una barra azul de
              lado a lado para dos palabras. */}
          <SectionHeadline subtitulo={tSub("services")}>{addServiceButton}</SectionHeadline>
          {/* ONE service per card: name + price (focal), description, then clearly grouped
              actions. No catalog image in the panel (it's for the public profile only). */}
          <div className="grid min-w-0 grid-cols-1 gap-3.5">
            {professions.map((prof) => {
              const isPrincipal = professions.indexOf(prof) === 0;
              const info = serviceInfo(prof);
              const isActive = serviceActive(prof);
              const priceLabel = info?.priceType === "a_convenir"
                ? t("priceConsult")
                : formatServicePrice(info?.priceAmount, info?.priceType, locale) ?? info?.price ?? t("priceConsult");
              const priceParts = splitPricingLabel(priceLabel);
              return (
                <section
                  key={prof}
                  data-servicio={prof}
                  data-recien-principal={recienPrincipal === prof ? "" : undefined}
                  style={recienPrincipal === prof ? { boxShadow: "0 0 0 2px #009FD9", transition: "box-shadow 300ms" } : undefined}
                  className={cn(
                    "flex min-w-0 max-w-full flex-col overflow-hidden rounded-2xl border bg-white p-4 shadow-sm transition-shadow sm:p-5",
                    isActive ? "border-[#e5e7eb] hover:shadow-md" : "border-[#e5e7eb] bg-white"
                  )}
                >
                  {/* Header: focal name + price on the left, active toggle pinned far right. */}
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3 overflow-hidden">
                    <div className="min-w-0 overflow-hidden">
                      <h3 className={cn("text-[16px] font-bold leading-tight [overflow-wrap:anywhere]", isActive ? "text-[#162543]" : "text-[#68778d]")}>
                        {getCategoryLabel(prof, locale)}
                      </h3>
                      <p className={cn("mt-1.5 text-[13px] font-semibold", isActive ? "text-[#0089bb]" : "text-[#68778d]")}>
                        {priceParts.amount}
                        {priceParts.unit && <span className="text-[#6b7280]"> {priceParts.unit}</span>}
                        {priceParts.taxSuffix && <span className="ml-1 text-[10px] tracking-wide text-[#68778d]">{priceParts.taxSuffix}</span>}
                      </p>
                    </div>
                    {/* Active/inactive toggle — FAR RIGHT (end of the header row). */}
                    <button
                      type="button"
                      onClick={() => toggleServiceActive(prof)}
                      aria-label={isActive ? t("hideService") : t("publishService")}
                      aria-pressed={isActive}
                      className="inline-flex shrink-0 items-center gap-2 rounded-md px-1 py-0.5 text-xs font-bold text-[#526277] transition-colors hover:text-[#162543] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9] focus-visible:ring-offset-2"
                    >
                      <ToggleSwitch checked={isActive} />
                    </button>
                  </div>

                  {/* Description group — calm supporting text (or a gentle prompt). */}
                  {info?.description ? (
                    <p className="mt-3 text-[13px] leading-relaxed text-[#6b7280] [overflow-wrap:anywhere]">{info.description}</p>
                  ) : (
                    <p className="mt-3 text-[13px] italic leading-relaxed text-[#68778d]">{t("noDescriptionYet")}</p>
                  )}
                  <div className="mt-3 min-h-[18px]">
                    {isPrincipal ? (
                      <span className="text-xs font-bold text-[#0089bb]" role={recienPrincipal === prof ? "status" : undefined}>
                        {recienPrincipal === prof ? t("principalNow") : t("principal")}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => makePrincipal(prof)}
                        className="text-left text-xs font-bold text-[#0089bb] underline-offset-4 transition-colors hover:text-[#0077a3] hover:underline"
                      >
                        {t("makePrincipal")}
                      </button>
                    )}
                  </div>

                  {/* Actions group — separated by spacing. The PRIMARY "Editar información"
                      is isolated on the left so it's identical on every card; secondary actions
                      stay in the right cluster. */}
                  <div className="mt-4 flex items-center gap-1.5 pt-3">
                    <button
                      type="button"
                      onClick={() => openEditInfo(prof)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-[#0089bb] transition-colors hover:bg-[#EBF5FB]"
                    >
                      <Pencil className="h-3.5 w-3.5" /> {t("editInfo")}
                    </button>
                    <div className="ml-auto flex items-center gap-0.5">
                      <AppTooltip label={t("removeProfession")}>
                        <button
                          type="button"
                          onClick={() => void removeService(prof)}
                          aria-label={t("removeProfession")}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#68778d] transition-colors hover:bg-red-50 hover:text-red-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </AppTooltip>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>

          {/* Sin botón: la lista se guarda sola y esto lo confirma. */}
          <AutoSaveHint saving={saving} saved={saved} />
        </>
      )}

      {/* ── Edit a service's information ──────────────────────────────── */}
      {formOpen && (
        <Modal
          historial={false}
          onClose={cancelForm}
          mobilePresentation="fullscreen"
          // Más ancha en computadora: a 512 px el formulario se sentía de
          // teléfono y la descripción se escribía en una columna angosta.
          size="lg"
          title={pendingNewCategory ? t("addProfession") : t("editInfo")}
          closeLabel={t("cancel")}
          footerNotice={formError ? (
            <div
              role="alert"
              aria-live="assertive"
              data-testid="service-form-error"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-semibold leading-5 text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : undefined}
          footer={
            <>
            <Button type="button" variant="outline" size="lg" onClick={cancelForm} className="hidden sm:inline-flex sm:px-6">
              {t("cancel")}
            </Button>
            <Button
              type="button"
              size="lg"
              onClick={handleFormSave}
              loading={saving}
              disabled={saving || imageUploading}
              data-testid="service-edit-save"
              className="w-full select-none sm:w-auto sm:px-8"
            >
              {/* El rótulo no cambia al guardar: el giro ya lo dice y el botón
                  conserva su ancho. Sí cambia mientras sube una imagen, que es
                  otra espera y conviene nombrarla. */}
              {imageUploading
                ? (locale === "en" ? "Uploading image…" : "Subiendo imagen…")
                : pendingNewCategory ? t("addProfession") : t("saveChanges")}
            </Button>
            </>
          }
          footerClassName="block sm:flex sm:justify-end sm:gap-3"
          bodyClassName={cn("bg-white px-4 py-5", focusField === "servicePrice" && "!pb-[30dvh]")}
        >
          <div className="flex flex-col gap-4 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm">
            <div ref={categoryFieldRef}>
              <label className="mb-1.5 block text-sm font-medium text-[#374151]">{t("serviceLabel")} <span className="text-red-500">*</span></label>
              <button
                type="button"
                onClick={() => { setPickerMode("change"); setPickerQuery(""); setActivePickerGroupId(null); }}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-[#e5e7eb] bg-white px-4 text-left transition-colors hover:border-[#b9d9e8] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]"
              >
                <span className="min-w-0 break-words text-[15px] font-semibold text-[#162543]">
                  {editCategory ? getCategoryLabel(editCategory, locale) : t("pickerSearch")}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-bold text-[#009FD9]">
                  {t("changeServiceTitle").replace(/ .*/, "")}
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
              <p className="mt-2 text-xs leading-5 text-[#68778d]">{t("formHelp")}</p>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-[#374151]">
                {t("descBrief")} <span className="text-[#68778d] font-normal">{t("optional")}</span>
              </label>
              <textarea
                className="min-h-[150px] w-full resize-y rounded-xl lg:min-h-[220px] border border-[#e5e7eb] bg-white px-4 py-3 text-sm text-[#162543] placeholder:text-[#68778d] focus:outline-none focus:ring-2 focus:ring-[#009FD9] focus:border-transparent transition"
                placeholder={t("offerDescPlaceholder")}
                value={form.description}
                maxLength={SERVICE_DESCRIPTION_MAX_LENGTH}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value.slice(0, SERVICE_DESCRIPTION_MAX_LENGTH) }))}
              />
              <p className="mt-1.5 text-right text-xs text-[#6b7280]">
                {t("descriptionLimit", { count: form.description.length, max: SERVICE_DESCRIPTION_MAX_LENGTH })}
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-[#374151]">
                {t("imageHeading")} <span className="font-normal text-[#68778d]">{t("optional")}</span>
              </label>
              <div className="overflow-hidden rounded-2xl border border-[#dbe7ef] bg-[#f8fbfe]">
                {form.imageUrl ? (
                  <div className="relative h-36 bg-[#eef1f5] sm:h-44">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={form.imageUrl} alt="" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setForm((current) => ({ ...current, imageUrl: "" }))}
                      className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-white/95 text-[#162543] shadow-sm transition-colors hover:bg-red-50 hover:text-red-600"
                      aria-label={locale === "en" ? "Remove service image" : "Eliminar imagen del servicio"}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => serviceImageInputRef.current?.click()}
                    disabled={imageUploading}
                    className="flex min-h-32 w-full flex-col items-center justify-center gap-2 px-4 py-6 text-center transition-colors hover:bg-[#eef9fd] disabled:cursor-wait"
                  >
                    <span className="grid h-11 w-11 place-items-center rounded-full ccr-caja-icono-plana">
                      {imageUploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                    </span>
                    <span className="text-sm font-extrabold text-[#0089bb]">
                      {locale === "en" ? "Add service image" : "Agregar imagen"}
                    </span>
                    <span className="max-w-xs text-xs leading-relaxed text-[#64748b]">
                      {locale === "en" ? "Show this service with a real photo." : "Muestre este servicio con una foto real."}
                    </span>
                  </button>
                )}
                {form.imageUrl && (
                  <button
                    type="button"
                    onClick={() => serviceImageInputRef.current?.click()}
                    disabled={imageUploading}
                    className="flex h-11 w-full items-center justify-center gap-2 border-t border-[#dbe7ef] text-sm font-bold text-[#0089bb] transition-colors hover:bg-[#eef9fd] disabled:cursor-wait disabled:opacity-70"
                  >
                    {imageUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                    {locale === "en" ? "Change image" : "Cambiar imagen"}
                  </button>
                )}
                <input
                  ref={serviceImageInputRef}
                  type="file"
                  accept={IMAGE_ACCEPT}
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void handleServiceImageSelect(file);
                  }}
                />
              </div>
            </div>

            <div ref={priceFieldRef} data-service-price-field>
              {!form.aConsultar && <>
              <label className="mb-1.5 block text-sm font-medium text-[#374151]">{t("priceRef")} {!form.aConsultar && <span className="text-red-500">*</span>}</label>
              <div className="flex items-stretch gap-2">
                <div className={cn("flex-1", form.aConsultar && "opacity-50 pointer-events-none")}>
                  <PriceInput
                    placeholder={t("amountPlaceholder")}
                    value={form.priceAmount}
                    onChange={(v) => {
                      setForm((f) => ({ ...f, priceAmount: v }));
                      setFormError(null);
                    }}
                    suffix={form.aConsultar ? undefined : TAX_INCLUDED_SUFFIX}
                    className="h-11"
                  />
                </div>
                <SelectMenu
                  value={unidadParaCategoria(form.priceUnit, editCategory)}
                  onChange={(value) => setForm((current) => ({ ...current, priceUnit: value as PricingType }))}
                  disabled={form.aConsultar}
                  className="w-32 shrink-0 sm:w-40"
                  options={unidadesDeTarifa(editCategory).map((unidad) => ({ value: unidad, label: t(`priceUnits.${unidad}`) }))}
                />
              </div>
              <p className="mt-2 text-xs leading-5 text-[#68778d]">{t("priceRefHelp")}</p>
              </>}
              <FilaInterruptor
                className="mt-3"
                testId="servicio-consultar-precio"
                titulo={t("aConsultarLabel")}
                checked={form.aConsultar}
                onChange={(valor) => { setForm((f) => ({ ...f, aConsultar: valor })); setFormError(null); }}
              />
              {form.aConsultar && <p className="mt-2 text-xs leading-5 text-[#68778d]">{t("aConsultarHelp")}</p>}
            </div>

            <div ref={experienceFieldRef}>
              <label className="mb-1.5 block text-sm font-medium text-[#374151]">
                {t("experienceLabel")} <span className="text-red-500">*</span>
              </label>
              <ServiceStartMonthPicker
                value={form.startedAt}
                locale={locale}
                onChange={(startedAt) => {
                  setForm((f) => ({ ...f, startedAt }));
                  setFormError(null);
                }}
              />
            </div>

            {professionalCredentialSuggestion(editCategory, locale) && (
              <div className="space-y-3">
                <div className="flex items-start gap-2.5">
                  <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#009FD9]" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-medium text-[#374151]">
                      {locale === "en" ? "Professional credential" : "Credencial profesional"}
                      <span className="ml-1 font-normal text-[#68778d]">{t("optional")}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-[#64748b]">
                      {locale === "en"
                        ? "Helps clients verify your professional authorization."
                        : "Ayuda a los clientes a verificar su autorización profesional."}
                    </p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-[#526277]">
                    {form.professionalCredentialLabel || (locale === "en" ? "Credential number" : "Número de credencial")}
                    <input
                      value={form.professionalCredentialNumber}
                      maxLength={PROFESSIONAL_CREDENTIAL_MAX_LENGTH}
                      onChange={(event) => setForm((current) => ({ ...current, professionalCredentialNumber: event.target.value }))}
                      placeholder={locale === "en" ? "Enter the number" : "Ingrese el número"}
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#dbe7ef] bg-white px-3 text-sm text-[#162543] outline-none transition-colors focus:border-[#009FD9]"
                    />
                  </label>
                  <label className="text-xs font-medium text-[#526277]">
                    {locale === "en" ? "Issuing organization" : "Entidad emisora"}
                    <input
                      value={form.professionalCredentialIssuer}
                      maxLength={PROFESSIONAL_CREDENTIAL_MAX_LENGTH}
                      onChange={(event) => setForm((current) => ({ ...current, professionalCredentialIssuer: event.target.value }))}
                      placeholder={locale === "en" ? "Professional association" : "Colegio o entidad"}
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#dbe7ef] bg-white px-3 text-sm text-[#162543] outline-none transition-colors focus:border-[#009FD9]"
                    />
                  </label>
                </div>
              </div>
            )}
            </div>
        </Modal>
      )}

      {/* ── Service picker (same catalog for add + change) ─────────────── */}
      {pickerMode && (
        <Modal
          historial={false}
          onClose={dismissPicker}
          // La barra de arriba dice en qué nivel estás, como en la app: dentro de
          // una categoría el título es la categoría y la flecha sube al listado;
          // en el listado, la flecha vuelve al formulario del servicio (al agregar
          // uno nuevo no hay nada detrás, así que ahí la equis es fiel).
          title={activePickerGroupId
            ? pickerGroupLabel(activePickerGroupId, locale, directoryOn)
            : pickerMode === "change" ? t("changeServiceTitle") : t("pickerTitle")}
          closeLabel={t("cancel")}
          backLabel={activePickerGroupId || pickerMode === "change" ? t("pickerBack") : undefined}
          onBack={activePickerGroupId
            ? () => setActivePickerGroupId(null)
            : pickerMode === "change" ? closePicker : undefined}
          mobilePresentation="fullscreen"
          bodyClassName="flex flex-col overflow-hidden bg-white px-0 py-0"
        >
          <div data-testid="services-add-picker" className="flex min-h-0 flex-1 flex-col">
            {/* El buscador esta pegado arriba y la lista pasa por debajo: sin
                sombra, las filas se cortaban contra el como si no hubiera nada
                mas. La mide el mismo enganche que usa el resto del app. */}
            <div className={cn("sticky top-0 z-10 shrink-0 bg-white px-4 pb-3 pt-4 transition-shadow sm:px-5")}>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#68778d]" />
                <input
                  value={pickerQuery}
                  onChange={(e) => { setPickerQuery(e.target.value); setActivePickerGroupId(null); }}
                  placeholder={t("pickerSearch")}
                  className="h-12 w-full rounded-2xl border border-[#e5e7eb] bg-white pl-10 pr-4 text-[15px] text-[#162543] shadow-sm transition placeholder:text-[#68778d] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]"
                />
              </div>
            </div>
            <div ref={catalogoRef} data-testid="services-add-picker-scroll" className={cn(
              "min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white px-4 pb-5 sm:px-5",
              pickerList.length === 0 && pickerQuery.trim() ? "pt-0" : "pt-1"
            )}>
              {/* Sin resultados no se deja el lienzo en blanco: se dice que no
                  hay nada y se apunta a la barra de abajo, que es la salida. */}
              {pickerList.length === 0 && pickerQuery.trim() ? (
              <div className="flex flex-col items-center px-6 pt-12 text-center">
                <span className="ccr-caja-icono grid h-12 w-12 place-items-center rounded-full">
                  <Search className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-semibold text-[#162543]">{t("pickerNoResults")}</p>
                <p className="mt-1 text-sm leading-relaxed text-[#6b7280]">{t("pickerNoResultsHint")}</p>
              </div>
              ) : (
              <div className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_10px_26px_-24px_rgba(15,23,42,0.6)]">
              {pickerQuery.trim() ? (
                <div className="grid grid-cols-1">
                  {pickerList.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => pickerMode === "change" ? changeEditingService(cat.id) : addService(cat.id)}
                      className={cn(
                        "group flex items-center justify-between gap-2 border-b border-[#eef2f6] bg-white px-4 py-3.5 text-left text-sm font-medium text-[#374151] transition-colors last:border-b-0 hover:bg-[#f8fbfe] hover:text-[#0089bb]",
                        pickerMode === "change" && cat.id === editCategory && "bg-[#f2fafe] font-semibold text-[#0089bb]",
                      )}
                    >
                      <span className="min-w-0 [overflow-wrap:anywhere]">{getCategoryLabel(cat.id, locale)}</span>
                      {pickerMode === "change" && cat.id === editCategory
                        ? <Check className="h-4 w-4 shrink-0 text-[#009FD9]" />
                        : <Plus className="h-4 w-4 shrink-0 text-[#009FD9]" />}
                    </button>
                  ))}
                </div>
              ) : (
                <CategoryGroupPicker
                  groups={pickerGroups}
                  selectedId={pickerMode === "change" ? editCategory : undefined}
                  activeGroupId={activePickerGroupId}
                  onActiveGroupChange={setActivePickerGroupId}
                  onSelect={(id) => pickerMode === "change" ? changeEditingService(id) : addService(id)}
                  backLabel={t("pickerBack")}
                  hideBack
                  countLabel={(count) => t("pickerOptionsCount", { count })}
                  optionAction={<Plus className="h-4 w-4 shrink-0 text-[#009FD9]" />}
                  className="gap-0"
                  groupClassName="rounded-none border-b border-[#eef2f6] px-4 py-3.5 last:border-b-0 hover:bg-[#f8fbfe]"
                  optionClassName="rounded-none border-b border-[#eef2f6] px-4 py-4 last:border-b-0 hover:bg-[#f8fbfe]"
                />
              )}
              </div>
              )}
            </div>
            {/* La salida cuando nada de la lista sirve vive en su propia barra
                al pie, fija, igual que el botón de publicar en las demás
                pantallas. Al final de una lista de catorce grupos había que
                recorrerla entera para encontrarla, y al abrirse el campo el
                teclado la perseguía. Aquí ya está donde el teclado la deja. */}
            <div className={PIE_VENTANA_BASE}>
              <CategorySuggestionBox
                forOffering
                variante="boton"
                prominent
                rowTitle={t("suggestHeading")}
                notListedLabel={t("suggestCategory")}
                placeholder={t("suggestNamePlaceholder")}
                sendLabel={t("suggestSend")}
                sendingLabel={t("suggestSending")}
                cancelLabel={t("cancel")}
                thanksLabel={t("suggestThanks")}
                defaultName={pickerQuery}
                onPick={(id) => pickerMode === "change" ? changeEditingService(id) : addService(id)}
                allow={(id) => !professions.includes(id)}
              />
            </div>
          </div>
        </Modal>
      )}
      {/* El formulario abierto con cambios también pregunta: sin contarlo aquí nadie atendía el aviso de cancelForm y se
          cerraba perdiendo lo escrito. Guardar se hace con el botón del formulario, que sabe mostrar lo que falta. */}
      <UnsavedChangesGuard
        dirty={dirty || (formConCambios && !saving)}
        onSave={formConCambios ? undefined : () => persist(professions, services)}
        onDiscard={formConCambios ? undefined : cancelListChanges}
      />
    </div>
  );
}
