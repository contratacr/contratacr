"use client";

import { withBar } from "@/components/layout/tap-feedback";
import { trackMetaConversion } from "@/lib/analytics/meta-pixel";

import { flushSync } from "react-dom";

import { rutaPromocion } from "@/lib/marketplace-url";
import { useEffect, useMemo, useRef, useState } from "react";
import { AvisoSinVerificar } from "@/components/ui/aviso-sin-verificar";
import { PhoneInput } from "@/components/ui/phone-input";
import { UnsavedChangesGuard } from "@/components/dashboard/unsaved-changes-guard";
import { usePasosDeFormulario } from "@/hooks/use-pasos-de-formulario";
import { cn } from "@/lib/utils";
import { FilaInterruptor } from "@/components/ui/fila-interruptor";
import { BARRA_ACCION_FIJA, BARRA_ACCION_VENTANA, useBarraAccionFija } from "@/components/ui/acciones-al-pie";
import { useHairlineOnScroll } from "@/components/util/use-hairline-on-scroll";
import { ArrowLeft, Check, ChevronDown, ImagePlus, Search, X } from "lucide-react";
import { useLocale } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { OFFER_PRICE_UNITS, OFFER_TYPES, formatOfferBeforePrice, formatOfferPrice, offerDiscountPercent, sanitizeOfferImages, type ProfessionalOffer, precioMinimoDePromocion } from "@/lib/offers";
import { SelectMenu, type SelectMenuOption } from "@/components/ui/select-menu";
import { FutureDatePicker } from "@/components/ui/future-date-picker";
import { PROVINCES, getCantonById, getCantonsByProvince, getProvinceById } from "@/lib/data/cr-geography";
import { crTodayISO } from "@/lib/time-cr";
import { MAX_MONEY_AMOUNT, MAX_OFFER_QUANTITY, formatNumberForMessage, isWholeNumberInRange, parseOptionalWholeNumber } from "@/lib/forms/numeric-validation";
import { marketplaceLocale, offerPriceUnitLabel, offerTypeLabel } from "@/lib/marketplace-copy";
import {
  PUBLIC_IMAGE_OPTIONS,
  getImageUploadPreparationErrorCode,
  prepareImageForUpload,
  uploadPhotoFormDataWithRetry,
} from "@/lib/client-image-upload";
import { IMAGE_ACCEPT } from "@/lib/upload-validation";
import { invalidateAppData } from "@/lib/app-data-invalidation";
import { Button } from "@/components/ui/button";
import { CABECERA_BOTON, CABECERA_BOTON_FICHA, CABECERA_FILA_FICHA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { borrarBorrador, guardarBorrador, rutaParaEntrar } from "@/lib/borrador-sin-sesion";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { useSiteFeatures } from "@/components/site-features";
import { OptionRows } from "@/components/projects/guided-request-fields";
import { GrupoDePaso, ResumenDePasos, TITULO_PASO, type FilaDeResumen } from "@/components/ui/formulario-por-pasos";
import { PasosDelFormulario, RayitasDePasos } from "@/components/ui/pasos-en-cabecera";
import { iniciarSeccionArriba, noInsistirArriba } from "@/lib/ir-al-inicio";
import { readMyProfessional } from "@/lib/session/my-account";

type OfferFormProps = {
  /** Sin perfil (sin sesión): al publicar se guarda el borrador y se pide entrar. */
  professionalId: string | null;
  /** Fotos de un borrador guardado antes de entrar. */
  initialFiles?: File[];
  serviceOptions: SelectMenuOption[];
  backHref?: string;
  initialOffer?: Partial<ProfessionalOffer> | null;
  presentation?: "page" | "modal";
  onSaved?: (id: string, title: string) => void;
  /** Salida explícita cuando el formulario vive en una ventana. */
  onCancel?: () => void;
};

type FieldErrors = Partial<Record<"title" | "service" | "description" | "images" | "price" | "priceBefore" | "quantity" | "whatsapp", string>>;

const TODAY = crTodayISO();

// Publicar promoción por pasos (2026-12-10, con el directorio encendido = test): una pantalla por paso, como
// «Publicar solicitud». Producción sigue con el formulario de una sola página. Cada campo con error sabe en qué paso
// vive: al publicar, la vista vuelve a ese paso. La fecha de vigencia avisa con el mensaje general (paso 4).
const PASO_REVISAR = 7;
const PASO_VIGENCIA = 4;
const PASO_DE_CAMPO: Record<keyof FieldErrors, number> = { title: 1, service: 1, price: 3, priceBefore: 3, quantity: 3, images: 5, description: 5, whatsapp: 7 };
/** Un paso visible: sus campos uno debajo del otro. */
const GRUPO = "flex flex-col gap-5";
type ResumenDeCampos = { title: string; description: string; currentPrice: number; beforePrice: number; quantityAvailable: number | null; locationLabel: string };
const FIELD_CLASS = "mt-1.5 h-11 w-full rounded-xl border border-[#d7e1ea] bg-white px-3 text-sm outline-none transition-colors focus:border-[#009fd9]";
const TEXTAREA_CLASS = "mt-1.5 min-h-28 w-full resize-y rounded-xl border border-[#d7e1ea] bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-[#009fd9]";

const OFFER_FORM_COPY = {
  es: {
    back: "Volver",
    backToOffers: "Volver a promociones",
    editTitle: "Editar promoción",
    publishTitle: "Publicar promoción",
    subtitle: "Publique una promoción clara y fácil de comparar.",
    title: "Título",
    titlePlaceholder: "Ej. Paquete de fotografía",
    type: "Tipo",
    service: "Servicio",
    selectService: "Seleccione un servicio",
    servicePlaceholder: "Ejemplo: Redes e internet",
    serviceNotFound: "No encontramos ese servicio.",
    description: "Descripción",
    descriptionPlaceholder: "Qué incluye, condiciones y cómo se entrega.",
    pareceEmpleo: "Esto parece una vacante, no una promoción. Las promociones son de lo que usted hace; si está buscando a alguien para contratar, va en Empleos, donde la gente se postula y le llega el currículum.",
    pareceEmpleoCta: "Publicarlo como empleo",
    images: "Imágenes",
    imageHelp: "Agregue de 1 a 5 fotos. La primera será la portada.",
    addPhoto: "Agregar foto",
    priceAndValidity: "Precio y vigencia",
    currentPrice: "Precio actual",
    previousPrice: "Precio anterior",
    negotiable: "Precio a consultar",
    negotiableHelp: "La promoción sale sin precio y la gente le escribe para preguntarlo.",
    optional: "opcional",
    currency: "Moneda",
    colones: "Colones (CRC)",
    dollars: "Dólares (USD)",
    unit: "Unidad",
    quantity: "Cantidad disponible",
    moreOptions: "Más opciones (moneda, unidad, cantidad)",
    availableUntil: "Disponible hasta",
    availabilityHelp: "La promoción se ocultará automáticamente después de esta fecha.",
    untilSoldOut: "Hasta agotar existencias",
    untilSoldOutHelp: "Sin fecha de cierre: la pausa o la marca como agotada cuando se termine.",
    dateRequired: "Elija hasta qué fecha vale la promoción o active Hasta agotar existencias.",
    location: "Ubicación",
    province: "Provincia",
    allCostaRica: "Todo Costa Rica",
    wholeProvince: "Toda la provincia",
    wholeProvinceOf: (province: string) => `Toda la provincia de ${province}`,
    saving: "Guardando...",
    publishing: "Publicando...",
    save: "Guardar cambios",
    cancel: "Cancelar",
    publish: "Publicar promoción",
    uploadFailed: "No pudimos subir una imagen.",
    uploadTooLarge: "La imagen es demasiado grande y no pudimos optimizarla. Pruebe con otra foto.",
    uploadUnsupported: "Ese formato de imagen no es compatible. Use JPG, PNG, WEBP, HEIC, HEIF o GIF.",
    titleError: "Escriba un título de al menos 3 caracteres.",
    serviceError: "Seleccione un servicio de ContrataCR de las sugerencias.",
    descriptionError: "Describa la promoción con al menos 20 caracteres.",
    imagesError: "Agregue al menos una imagen de la promoción.",
    priceError: "Ingrese el precio de la promoción.",
    priceMinError: "Ingrese el precio real de la promoción (mínimo ₡100).",
    previousPriceError: "El precio anterior debe ser mayor o igual al actual.",
    priceRangeError: (maximum: string) => `Ingrese un precio entre 1 y ${maximum}.`,
    previousPriceRangeError: (maximum: string) => `Ingrese un precio anterior de hasta ${maximum}.`,
    quantityRangeError: (maximum: string) => `Ingrese una cantidad entre 1 y ${maximum}.`,
    dateError: "La fecha de vigencia no puede estar en el pasado.",
    reviewError: "Revise los campos marcados antes de publicar.",
    databaseUnavailable: "La base de datos de promociones todavía no está habilitada.",
    numericError: "Uno de los precios o cantidades es demasiado alto. Revise los valores ingresados.",
    saveError: "No pudimos guardar la promoción. Revise la información e inténtelo nuevamente.",
    publishError: "No pudimos publicar la promoción.",
    whatsapp: "WhatsApp",
    siguiente: "Siguiente",
    atras: "Atrás",
    pasos: ["Qué ofrece", "¿Qué tipo de promoción es?", "Precio y descuento", "Vigencia", "Fotos y descripción", "¿Dónde la ofrece?", "Revisar y publicar"],
    revisarYGuardar: "Revisar y guardar",
    filaQue: "Qué ofrece",
    filaServicio: "Servicio",
    filaTipo: "Tipo de promoción",
    filaPrecio: "Precio",
    filaVigencia: "Vigencia",
    filaFotos: "Fotos",
    filaDescripcion: "Descripción",
    filaDonde: "Dónde",
    sinIndicar: "Sin indicar",
    sinUbicacion: "Sin ubicación indicada",
    antes: (precio: string) => `antes ${precio}`,
    descuento: (n: number) => `${n}% de descuento`,
    cantidad: (n: number) => `${n} ${n === 1 ? "disponible" : "disponibles"}`,
    hasta: (fecha: string) => `Hasta el ${fecha}`,
    fotos: (n: number) => n ? `${n} ${n === 1 ? "foto" : "fotos"}` : "Ninguna",
    notaContacto: "La gente le escribe a este WhatsApp. Si lo deja vacío, se usa el de su cuenta.",
  },
  en: {
    back: "Back",
    backToOffers: "Back to promotions",
    editTitle: "Edit promotion",
    publishTitle: "Post a promotion",
    subtitle: "Post a clear promotion that is easy to compare.",
    title: "Title",
    titlePlaceholder: "E.g. Photography package",
    type: "Type",
    service: "Service",
    selectService: "Select a service",
    servicePlaceholder: "Example: Networks and internet",
    serviceNotFound: "We could not find that service.",
    description: "Description",
    descriptionPlaceholder: "What it includes, conditions, and how it is delivered.",
    pareceEmpleo: "This looks like a job opening, not a promotion. Promotions are deals on what you do; if you are looking to hire someone, it belongs in Jobs, where people apply and you get their résumé.",
    pareceEmpleoCta: "Post it as a job",
    images: "Images",
    imageHelp: "Add 1 to 5 photos. The first one will be the cover.",
    addPhoto: "Add photo",
    priceAndValidity: "Price and availability",
    currentPrice: "Current price",
    previousPrice: "Previous price",
    negotiable: "Price on request",
    negotiableHelp: "The promotion shows no price and people message you to ask.",
    optional: "optional",
    currency: "Currency",
    colones: "Costa Rican colones (CRC)",
    dollars: "US dollars (USD)",
    unit: "Unit",
    quantity: "Available quantity",
    moreOptions: "More options (currency, unit, quantity)",
    availableUntil: "Available until",
    availabilityHelp: "The promotion will be hidden automatically after this date.",
    untilSoldOut: "While supplies last",
    untilSoldOutHelp: "No end date: pause it or mark it sold out when it runs out.",
    dateRequired: "Choose an end date or turn on While supplies last.",
    location: "Location",
    province: "Province",
    allCostaRica: "All Costa Rica",
    wholeProvince: "Entire province",
    wholeProvinceOf: (province: string) => `Entire province of ${province}`,
    saving: "Saving...",
    publishing: "Publishing...",
    save: "Save changes",
    cancel: "Cancel",
    publish: "Post promotion",
    uploadFailed: "We could not upload an image.",
    uploadTooLarge: "The image is too large and could not be optimized. Try another photo.",
    uploadUnsupported: "That image format is not supported. Use JPG, PNG, WEBP, HEIC, HEIF, or GIF.",
    titleError: "Enter a title with at least 3 characters.",
    serviceError: "Select a ContrataCR service from the suggestions.",
    descriptionError: "Describe the promotion with at least 20 characters.",
    imagesError: "Add at least one promotion image.",
    priceError: "Enter the current promotion price.",
    priceMinError: "Enter the real promotion price (at least ₡100).",
    previousPriceError: "The previous price must be greater than or equal to the current price.",
    priceRangeError: (maximum: string) => `Enter a price between 1 and ${maximum}.`,
    previousPriceRangeError: (maximum: string) => `Enter a previous price up to ${maximum}.`,
    quantityRangeError: (maximum: string) => `Enter a quantity between 1 and ${maximum}.`,
    dateError: "The availability date cannot be in the past.",
    reviewError: "Review the highlighted fields before publishing.",
    databaseUnavailable: "The promotions database is not enabled yet.",
    numericError: "One of the prices or quantities is too high. Review the values entered.",
    saveError: "We could not save the promotion. Review the information and try again.",
    publishError: "We could not publish the promotion.",
    whatsapp: "WhatsApp",
    siguiente: "Next",
    atras: "Back",
    pasos: ["What you offer", "What type of promotion is it?", "Price and discount", "Availability", "Photos and description", "Where do you offer it?", "Review and post"],
    revisarYGuardar: "Review and save",
    filaQue: "What you offer",
    filaServicio: "Service",
    filaTipo: "Promotion type",
    filaPrecio: "Price",
    filaVigencia: "Availability",
    filaFotos: "Photos",
    filaDescripcion: "Description",
    filaDonde: "Where",
    sinIndicar: "Not specified",
    sinUbicacion: "No location given",
    antes: (precio: string) => `was ${precio}`,
    descuento: (n: number) => `${n}% off`,
    cantidad: (n: number) => `${n} available`,
    hasta: (fecha: string) => `Until ${fecha}`,
    fotos: (n: number) => n ? `${n} ${n === 1 ? "photo" : "photos"}` : "None",
    notaContacto: "People message you on this WhatsApp. If you leave it empty, your account's number is used.",
  },
} as const;

// Con el directorio encendido (test), lo que clasifica una promoción se llama «Categoría», no «Servicio» (10-dic-2026).
const CATEGORY_COPY = {
  es: { service: "Servicio", filaServicio: "Servicio", selectService: "Seleccione un servicio", serviceNotFound: "No encontramos ese servicio.", serviceError: "Seleccione un servicio de las sugerencias." },
  en: { service: "Service", filaServicio: "Service", selectService: "Select a service", serviceNotFound: "We could not find that service.", serviceError: "Select a service from the suggestions." },
} as const;

function RequiredLabel({ children }: { children: React.ReactNode }) {
  return <span>{children} <span className="text-red-500">*</span></span>;
}

function FieldError({ children }: { children?: string }) {
  return children ? <p data-campo-con-error="" role="alert" className="mt-1.5 text-xs font-medium text-red-600">{children}</p> : null;
}

// En producción aparecieron dos vacantes publicadas como ofertas —«Operario en
// techos» y «Ocupo un excelente barbero para mi salón»—. Una oferta es una
// promoción de lo que uno hace; un empleo es una plaza que uno busca llenar.
// Estas señales, de a dos, delatan una vacante: se avisa y se manda a la puerta
// correcta, sin bloquear. Mismo criterio que ya usa Publicar proyecto.
const SENALES_DE_VACANTE: RegExp[] = [
  /\b(?:ocupo|necesito|necesitamos|busco|buscamos|se\s+necesita|se\s+busca|requiero|requerimos|solicito|solicitamos)\b/i,
  /\b(?:operari[oa]|ayudante|pe[óo]n|asistente|colaborador|emplead[oa]|personal|vacante|plaza|puesto|contratar|contrataci[óo]n)\b/i,
  /\b(?:salario|sueldo|pago\s+(?:quincenal|semanal|mensual)|por\s+hora|jornada|medio\s+tiempo|tiempo\s+completo|horario\s+de)\b/i,
  /\b(?:requisitos|experiencia\s+comprobable|con\s+experiencia|enviar\s+curr[íi]culum|curr[íi]culum|hoja\s+de\s+vida|cv\b)\b/i,
];

/** Dos señales, no una: «necesito» o «con experiencia» también aparecen en una
 *  promoción legítima. */
function pareceVacante(texto: string): boolean {
  const limpio = (texto ?? "").trim();
  if (limpio.length < 12) return false;
  return SENALES_DE_VACANTE.filter((senal) => senal.test(limpio)).length >= 2;
}

export function OfferForm({ professionalId, serviceOptions, backHref = "/promociones", initialOffer = null, initialFiles, presentation = "page", onSaved, onCancel }: OfferFormProps) {
  const { cabeceraRef, conLinea } = useHairlineOnScroll();
  const locale = marketplaceLocale(useLocale());
  const asCategory = useSiteFeatures().directorySections.length > 0;
  const copy = asCategory
    ? { ...OFFER_FORM_COPY[locale], ...CATEGORY_COPY[locale] } as unknown as (typeof OFFER_FORM_COPY)[typeof locale]
    : OFFER_FORM_COPY[locale];
  const localeCode = locale === "en" ? "en-US" : "es-CR";
  const editing = Boolean(initialOffer?.id);
  const router = useRouter();
  useBarraAccionFija();
  const [saving, setSaving] = useState(false);
  // El WhatsApp de ESTA promoción: viene el de la cuenta y se puede cambiar.
  const [whatsapp, setWhatsapp] = useState<string>(initialOffer?.contact_whatsapp ?? "");
  useEffect(() => {
    if (initialOffer?.contact_whatsapp || !professionalId) return;
    let vivo = true;
    void readMyProfessional().then(({ data }) => {
      const guardado = String((data as { whatsapp?: string | null } | null)?.whatsapp ?? "").trim();
      if (vivo && guardado) queueMicrotask(() => setWhatsapp(guardado));
    });
    return () => { vivo = false; };
  }, [initialOffer?.contact_whatsapp, professionalId]);
  // El formulario se referencia para llevar la vista al primer campo señalado,
  // y recuerda si hay algo escrito para avisar antes de salir sin publicar.
  const formRef = useRef<HTMLFormElement>(null);
  const [conCambios, setConCambios] = useState(false);
  const [textoEscrito, setTextoEscrito] = useState(`${initialOffer?.title ?? ""} ${initialOffer?.description ?? ""}`);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [files, setFiles] = useState<File[]>(initialFiles ?? []);
  const [offerType, setOfferType] = useState<string>(initialOffer?.offer_type ?? "service_offer");
  const initialServiceOption = serviceOptions.find((option) => option.value === initialOffer?.service_category_id);
  const initialServiceValue = initialServiceOption?.value
    ?? serviceOptions.find((option) => option.label.toLocaleLowerCase(localeCode) === initialOffer?.service_label?.toLocaleLowerCase(localeCode))?.value
    ?? "";
  const [selectedServiceValue, setSelectedServiceValue] = useState(initialServiceValue);
  const [serviceInput, setServiceInput] = useState("");
  const [serviceSuggestionsOpen, setServiceSuggestionsOpen] = useState(false);
  const [currency, setCurrency] = useState<string>(initialOffer?.currency ?? "CRC");
  // «Precio a consultar»: sin número. Antes el precio era obligatorio con
  // mínimo 1 y la mitad de las promociones de producción decían «₡1».
  const sinPrecio = false;
  const [priceUnit, setPriceUnit] = useState<string>(initialOffer?.price_unit ?? "total");
  const [validUntil, setValidUntil] = useState(initialOffer?.valid_until ?? "");
  // Sin fecha de cierre = "Hasta agotar existencias" (15-nov-2026). Es lo que
  // ya significaba una promoción sin fecha; ahora se elige a la vista.
  const [hastaAgotar, setHastaAgotar] = useState(!initialOffer?.valid_until);
  const [locationProvince, setLocationProvince] = useState("");
  const [locationCanton, setLocationCanton] = useState("");
  const [existingImageUrls, setExistingImageUrls] = useState<string[]>(Array.isArray(initialOffer?.image_urls) ? initialOffer.image_urls : []);
  // Todos sus servicios se ven al abrir: antes el panel salía vacío hasta
  // escribir una letra, y el profesional no sabía qué podía elegir.
  const serviceLabels = useMemo(() => serviceOptions
    .map((option) => option.label)
    .filter((label, index, list) => label && list.findIndex((item) => item.toLocaleLowerCase(localeCode) === label.toLocaleLowerCase(localeCode)) === index),
  [localeCode, serviceOptions]);
  const visibleServiceSuggestions = useMemo(() => {
    const needle = serviceInput.trim().toLocaleLowerCase(localeCode);
    if (!needle) return serviceLabels;
    return serviceLabels.filter((label) => label.toLocaleLowerCase(localeCode).includes(needle));
  }, [localeCode, serviceInput, serviceLabels]);
  const selectedServiceOption = useMemo(() => {
    return serviceOptions.find((option) => option.value === selectedServiceValue) ?? null;
  }, [selectedServiceValue, serviceOptions]);

  const previews = useMemo(() => files.map((file) => ({ file, url: URL.createObjectURL(file) })), [files]);
  useEffect(() => () => previews.forEach((preview) => URL.revokeObjectURL(preview.url)), [previews]);
  const locationCantons = getCantonsByProvince(locationProvince);

  function addFiles(nextFiles: FileList | null) {
    // Copy the selection now: the input's FileList is live, and it is emptied
    // the moment the input value is reset below — before React runs the
    // deferred state updater. Reading it lazily attached nothing.
    const picked = nextFiles ? Array.from(nextFiles) : [];
    if (!picked.length) return;
    setFiles((current) => {
      const remaining = Math.max(0, 5 - existingImageUrls.length - current.length);
      return [...current, ...picked.slice(0, remaining)];
    });
    setFieldErrors((current) => ({ ...current, images: undefined }));
  }

  async function uploadImages() {
    const urls: string[] = [];
    const uploadedFiles = new Set<File>();
    const preserveCompletedUploads = () => {
      if (!urls.length) return;
      setExistingImageUrls((current) => sanitizeOfferImages([...current, ...urls]));
      setFiles((current) => current.filter((file) => !uploadedFiles.has(file)));
    };
    for (const file of files) {
      try {
        // Mobile camera photos commonly exceed the request-body limit. Resize and
        // normalize them before the request, matching the profile/gallery flow.
        const preparedFile = await prepareImageForUpload(file, PUBLIC_IMAGE_OPTIONS);
        const body = new FormData();
        body.append("file", preparedFile);
        body.append("type", "portfolio");
        const response = await uploadPhotoFormDataWithRetry(body);
        if (!response.ok || !response.data.url) {
          // Se decide con el CÓDIGO, no con el texto. Antes esto miraba si el
          // mensaje del servidor decía «supera el límite» o «formato no
          // permitido»: traducir esas cadenas —que es justo lo que había que
          // hacer para el usuario en inglés— habría roto la clasificación en
          // silencio y todo habría caído en «no se pudo subir».
          const motivo = (response.data as { code?: string }).code;
          if (motivo === "muy_grande") throw new Error(copy.uploadTooLarge);
          if (motivo === "formato") throw new Error(copy.uploadUnsupported);
          throw new Error(copy.uploadFailed);
        }
        urls.push(response.data.url);
        uploadedFiles.add(file);
      } catch (uploadError) {
        // Do not upload successful files again when a later image fails or the
        // user retries publishing; that also prevents avoidable rate limiting.
        preserveCompletedUploads();
        const code = getImageUploadPreparationErrorCode(uploadError);
        if (code === "too_large") throw new Error(copy.uploadTooLarge);
        if (code === "unsupported") throw new Error(copy.uploadUnsupported);
        throw uploadError instanceof Error ? uploadError : new Error(copy.uploadFailed);
      }
    }
    preserveCompletedUploads();
    return sanitizeOfferImages(urls);
  }

  // Pasos: con el directorio encendido (test), el mismo criterio de «Publicar solicitud». Editar una promoción, o volver
  // con un borrador guardado antes de entrar, abre en el resumen: solo falta revisar y tocar el botón.
  const porPasos = useSiteFeatures().directorySections.length > 0;
  // Each step is one entry of the history: the browser's back and the phone's gesture go up one step, like «Atrás», and
  // from the step the form opened on they leave it (asking first when something was written).
  const { paso, anterior, ponerPaso: setPaso, salir, soltar } = usePasosDeFormulario({
    inicio: initialOffer ? PASO_REVISAR : 1,
    irA: (n) => irA(n),
    cerrarVentana: presentation === "modal" ? (onCancel ?? (() => {})) : undefined,
    reemplazar: () => router.replace(backHref),
  });
  const atras = () => irA(anterior ?? paso - 1);
  const [resumen, setResumen] = useState<ResumenDeCampos>(() => ({
    title: initialOffer?.title ?? "",
    description: initialOffer?.description ?? "",
    currentPrice: initialOffer?.price_now ?? 0,
    beforePrice: initialOffer?.price_before ?? 0,
    quantityAvailable: initialOffer?.quantity_available ?? null,
    locationLabel: initialOffer?.location_label ?? "",
  }));

  // Las mismas reglas de siempre, en un solo lugar: «Siguiente» revisa las del paso que se ve y «Publicar» todas.
  // La fecha de vigencia no marca un campo: devuelve el mensaje general, como antes.
  function validar(form: FormData) {
    const title = String(form.get("title") || "").trim();
    const description = String(form.get("description") || "").trim();
    const currentPrice = parseOptionalWholeNumber(form.get("price_now")) ?? 0;
    const beforePrice = parseOptionalWholeNumber(form.get("price_before")) ?? 0;
    const quantityAvailable = parseOptionalWholeNumber(form.get("quantity_available"));
    const selectedLocationProvince = getProvinceById(locationProvince);
    const selectedLocationCanton = getCantonById(locationCanton);
    const locationLabel = locationProvince === "all_cr"
      ? copy.allCostaRica
      : selectedLocationCanton && selectedLocationProvince
        ? `${selectedLocationCanton.name}, ${selectedLocationProvince.name}`
        : selectedLocationProvince
          ? copy.wholeProvinceOf(selectedLocationProvince.name)
          : String(form.get("location_label_fallback") || "").trim();
    const nextErrors: FieldErrors = {};
    if (title.length < 3) nextErrors.title = copy.titleError;
    const selectedService = selectedServiceOption;
    if (!selectedService) nextErrors.service = copy.serviceError;
    if (description.length < 20) nextErrors.description = copy.descriptionError;
    if (files.length === 0 && existingImageUrls.length === 0) nextErrors.images = copy.imagesError;
    if (!sinPrecio) {
      if (currentPrice <= 0) nextErrors.price = copy.priceError;
      if (beforePrice > 0 && beforePrice < currentPrice) nextErrors.priceBefore = copy.previousPriceError;
      if (!isWholeNumberInRange(currentPrice, 1, MAX_MONEY_AMOUNT)) nextErrors.price = copy.priceRangeError(formatNumberForMessage(MAX_MONEY_AMOUNT));
      if (!isWholeNumberInRange(beforePrice || null, 1, MAX_MONEY_AMOUNT)) nextErrors.priceBefore = copy.previousPriceRangeError(formatNumberForMessage(MAX_MONEY_AMOUNT));
      // ₡1 typed to skip the field is not a price (2026-12-30).
      if (currentPrice > 0 && currentPrice < precioMinimoDePromocion(currency)) nextErrors.price = copy.priceMinError;
    }
    if (!isWholeNumberInRange(quantityAvailable, 1, MAX_OFFER_QUANTITY)) nextErrors.quantity = copy.quantityRangeError(formatNumberForMessage(MAX_OFFER_QUANTITY));
    const errorDeFecha = !hastaAgotar && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)
      ? copy.dateRequired
      : !hastaAgotar && validUntil < TODAY ? copy.dateError : "";
    return { title, description, currentPrice, beforePrice, quantityAvailable, locationLabel, selectedService, nextErrors, errorDeFecha };
  }

  function llevarAlError() {
    // El primer error A LA VISTA: por pasos, el orden del documento no es el de los pasos y uno oculto no se desplaza.
    requestAnimationFrame(() => {
      // A step just opened insists on its top for half a second: pressing the button at once undid this move.
      noInsistirArriba();
      const visibles = Array.from(formRef.current?.querySelectorAll<HTMLElement>("[data-campo-con-error]") ?? []);
      visibles.find((el) => el.offsetParent !== null)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  function irA(n: number) {
    const destino = Math.max(1, Math.min(n, PASO_REVISAR));
    if (destino === PASO_REVISAR && formRef.current) {
      const v = validar(new FormData(formRef.current));
      setResumen({ title: v.title, description: v.description, currentPrice: v.currentPrice, beforePrice: v.beforePrice, quantityAvailable: v.quantityAvailable, locationLabel: v.locationLabel });
    }
    setError("");
    setPaso(destino);
    // Cada paso empieza arriba, con «Paso N de M» a la vista (la cabecera fija del teléfono no lo tapa). En una
    // ventana, el cuerpo de la ventana se desplaza solo hasta el formulario.
    requestAnimationFrame(() => {
      // A page: the same top as any new screen (window and the app's <main>, against iOS inertia).
      if (presentation === "page") { iniciarSeccionArriba(); return; }
      const caja = formRef.current?.getBoundingClientRect();
      if (caja && caja.top < 0) formRef.current?.scrollIntoView({ block: "start" });
    });
  }

  function siguiente() {
    if (!formRef.current) return;
    const { nextErrors, errorDeFecha } = validar(new FormData(formRef.current));
    if (paso === PASO_VIGENCIA && errorDeFecha) { setError(errorDeFecha); return; }
    const deEstePaso = Object.fromEntries(Object.entries(nextErrors).filter(([campo]) => PASO_DE_CAMPO[campo as keyof FieldErrors] === paso)) as FieldErrors;
    setFieldErrors(deEstePaso);
    if (Object.keys(deEstePaso).length) { llevarAlError(); return; }
    irA(paso + 1);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Enter en un paso anterior avanza; solo el resumen publica.
    if (porPasos && paso !== PASO_REVISAR) { siguiente(); return; }
    const form = new FormData(event.currentTarget);
    const { title, description, currentPrice, beforePrice, quantityAvailable, locationLabel, selectedService, nextErrors, errorDeFecha } = validar(form);
    if (errorDeFecha) {
      if (porPasos) setPaso(PASO_VIGENCIA);
      setError(errorDeFecha);
      return;
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      // Por pasos, primero al paso que tiene el problema.
      if (porPasos) setPaso(Math.min(...Object.keys(nextErrors).map((campo) => PASO_DE_CAMPO[campo as keyof FieldErrors])));
      // Llevar la vista al primer campo señalado.
      llevarAlError();
    }
    if (Object.keys(nextErrors).length > 0) {
      setError(copy.reviewError);
      return;
    }

    // Sin sesión: se guarda todo —fotos incluidas— y se pide entrar. Al
    // volver, el formulario se abre lleno y solo falta tocar «Publicar».
    if (!professionalId) {
      await guardarBorrador("promocion", {
        service_category_id: selectedService!.value,
        title,
        description,
        offer_type: offerType,
        service_label: selectedService!.label,
        price_now: sinPrecio ? null : currentPrice,
        price_before: sinPrecio ? null : beforePrice || null,
        currency,
        price_unit: priceUnit,
        location_label: locationLabel || null,
        valid_until: !hastaAgotar && /^\d{4}-\d{2}-\d{2}$/.test(validUntil) ? validUntil : null,
        quantity_available: quantityAvailable,
        contact_whatsapp: whatsapp.trim() || null,
      }, files);
      // El guardián de «cambios sin guardar» se apaga ANTES de salir: con un
      // setState normal seguía puesto y el navegador frenaba la salida.
      flushSync(() => setConCambios(false));
      window.location.assign(rutaParaEntrar(prefijoDeIdioma(locale), "/promociones/publicar"));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const imageUrls = sanitizeOfferImages([...existingImageUrls, ...(await uploadImages())]);
      const payload = {
        id: editing ? initialOffer?.id : null,
        professional_id: professionalId,
        service_category_id: selectedService!.value,
        title,
        description,
        offer_type: offerType,
        service_label: selectedService!.label,
        image_urls: imageUrls,
        price_now: sinPrecio ? null : currentPrice,
        price_before: sinPrecio ? null : beforePrice || null,
        currency,
        price_unit: priceUnit,
        location_label: locationLabel || null,
        valid_until: !hastaAgotar && /^\d{4}-\d{2}-\d{2}$/.test(validUntil) ? validUntil : null,
        quantity_available: quantityAvailable,
        contact_whatsapp: whatsapp.trim() || null,
        status: editing ? (initialOffer?.status ?? "published") : "published",
      };
      const response = await fetch("/api/offers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.id) {
        // Lo que dice el servidor es lo que hay que corregir («Indica la
        // ubicación…»): se muestra tal cual. Antes se tapaba con un mensaje
        // genérico si no empezaba con «No pudimos».
        const delServidor = new Error(typeof data?.error === "string" ? data.error : copy.saveError);
        (delServidor as Error & { delServidor?: boolean }).delServidor = typeof data?.error === "string";
        throw delServidor;
      }
      trackMetaConversion(data.metaConversion);
      invalidateAppData("offers");
      if (!editing) borrarBorrador("promocion");
      if (presentation === "modal") {
        onSaved?.(data.id, title);
        setSaving(false);
        return;
      }
      const returnToPanel = backHref.includes("/dashboard/profesional");
      setConCambios(false);
      // The entries of the steps leave first: replacing the one on top would leave the form underneath, and «atrás» from
      // what was just published would open it again.
      const destino = withBar(`${rutaPromocion({ id: data.id, title })}${returnToPanel ? "?from=panel" : ""}`);
      soltar(() => { router.replace(destino); router.refresh(); });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      const knownUploadError = [copy.uploadFailed, copy.uploadTooLarge, copy.uploadUnsupported].some((known) => known === message);
      setError(knownUploadError || (err as { delServidor?: boolean } | null)?.delServidor || message.startsWith("No pudimos") || message.startsWith("We could not") ? message : copy.publishError);
      setSaving(false);
    }
  }

  // El resumen del último paso: lo que se va a publicar, con «Editar» en cada fila.
  const precioDelResumen = (() => {
    if (sinPrecio) return copy.negotiable;
    if (resumen.currentPrice <= 0) return copy.sinIndicar;
    const oferta = { price_now: resumen.currentPrice, price_before: resumen.beforePrice || null, currency: currency as ProfessionalOffer["currency"], price_unit: priceUnit as ProfessionalOffer["price_unit"] };
    const descuento = offerDiscountPercent(oferta);
    const antes = resumen.beforePrice > 0 ? formatOfferBeforePrice(oferta, locale) : "";
    return [formatOfferPrice(oferta, locale), antes ? copy.antes(antes) : "", descuento ? copy.descuento(descuento) : "", resumen.quantityAvailable ? copy.cantidad(resumen.quantityAvailable) : ""].filter(Boolean).join(" · ");
  })();
  const filasDelResumen: FilaDeResumen[] = porPasos && paso === PASO_REVISAR ? [
    { id: "que", label: copy.filaQue, value: resumen.title || copy.sinIndicar, paso: 1 },
    { id: "servicio", label: copy.filaServicio, value: selectedServiceOption?.label ?? copy.sinIndicar, paso: 1 },
    { id: "tipo", label: copy.filaTipo, value: offerTypeLabel(offerType as keyof typeof OFFER_TYPES, locale), paso: 2 },
    { id: "precio", label: copy.filaPrecio, value: precioDelResumen, paso: 3 },
    {
      id: "vigencia",
      label: copy.filaVigencia,
      value: hastaAgotar || !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)
        ? copy.untilSoldOut
        : copy.hasta(new Date(`${validUntil}T12:00:00`).toLocaleDateString(localeCode, { day: "numeric", month: "long", year: "numeric" })),
      paso: PASO_VIGENCIA,
    },
    { id: "fotos", label: copy.filaFotos, value: copy.fotos(existingImageUrls.length + files.length), paso: 5 },
    { id: "descripcion", label: copy.filaDescripcion, value: resumen.description || copy.sinIndicar, paso: 5 },
    { id: "donde", label: copy.filaDonde, value: resumen.locationLabel || copy.sinUbicacion, paso: 6 },
  ] : [];

  return (
    <main className={presentation === "modal" ? "bg-white text-[#162543]" : "min-h-[calc(100vh-72px)] bg-white text-[#162543] lg:px-6 lg:py-8"}>
      <header ref={cabeceraRef} className={presentation === "modal" ? "hidden" : cn("ccr-cabecera-pegada ccr-tope-seguro sticky top-0 z-20 border-b bg-white transition-colors duration-200 lg:hidden", conLinea ? "border-[#e5e7eb]" : "border-transparent")}>
        <div className={CABECERA_FILA_FICHA}>
          {/* On a later step the phone's arrow (and the app's back, which taps it) goes up one step; on the first it leaves. */}
          {porPasos && anterior !== null
            ? <button type="button" onClick={atras} data-native-back="offer-form" aria-label={copy.back} className={cn(CABECERA_BOTON, CABECERA_BOTON_FICHA)}><ArrowLeft className={CABECERA_GLIFO} /></button>
            : <Link href={backHref} data-native-back="offer-form" aria-label={copy.back} className={cn(CABECERA_BOTON, CABECERA_BOTON_FICHA)}><ArrowLeft className={CABECERA_GLIFO} /></Link>}
          <h1 className={CABECERA_TITULO}>{editing ? copy.editTitle : copy.publishTitle}</h1>
          {porPasos && <RayitasDePasos paso={paso} total={PASO_REVISAR} lugar="cabecera" />}
        </div>
      </header>
      <div className={presentation === "modal" ? "mx-auto max-w-3xl px-4 pt-5 pb-5 sm:pb-0" : "mx-auto max-w-3xl px-4 py-5 sm:px-6 lg:px-0 lg:py-0"}>
        {/* La misma cabecera que «Publicar empleo» en computadora: flecha y
            título, sin caja. Antes era una barra con borde y «Volver a
            promociones» escrito, que ninguna otra pantalla de publicar tenía. */}
        <div className={presentation === "modal" ? "hidden" : "mb-4 hidden items-center gap-3 lg:flex"}>
          <Link href={backHref} aria-label={copy.backToOffers} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-[#162543] hover:bg-white"><ArrowLeft className="h-5 w-5" /></Link>
          <div className="min-w-0"><h1 className="break-words text-2xl font-bold">{editing ? copy.editTitle : copy.publishTitle}</h1><p className="break-words text-sm text-[#65758c]">{copy.subtitle}</p>{porPasos && <RayitasDePasos paso={paso} total={PASO_REVISAR} lugar="formulario" className="mt-2" />}</div>
        </div>
        <form
          ref={formRef}
          onSubmit={submit}
          onInput={() => {
            setConCambios(true);
            const datos = formRef.current ? new FormData(formRef.current) : null;
            setTextoEscrito(`${datos?.get("title") ?? ""} ${datos?.get("description") ?? ""}`);
          }}
          onChange={() => setConCambios(true)}
          noValidate
          className="max-sm:pb-2"
        >
          <div className={cn("rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm", porPasos && "flex flex-col gap-5")} data-form-pasos={porPasos ? "promocion" : undefined} data-form-paso={porPasos ? paso : undefined}>
          {porPasos && (
            <div>
              <PasosDelFormulario paso={paso} total={PASO_REVISAR} en={locale === "en"} />
              <p id="promo-paso-titulo" className={TITULO_PASO}>{paso === PASO_REVISAR && editing ? copy.revisarYGuardar : copy.pasos[paso - 1]}</p>
            </div>
          )}
          {porPasos && paso === PASO_REVISAR && (
            <ResumenDePasos en={locale === "en"} onEditar={irA} filas={filasDelResumen} />
          )}
          {/* Columna «minmax(0, 1fr)» en el teléfono: con la implícita (auto) un
              campo con ancho propio —un <select>, cuyo ancho sale de su
              opción más larga y del tipo de letra del sistema— ensanchaba la
              columna y la página entera (397 px en una pantalla de 390). */}
          <div className={porPasos ? "contents" : "grid grid-cols-[minmax(0,1fr)] gap-5 sm:grid-cols-2"}>
            <GrupoDePaso activo={porPasos} paso={1} actual={paso} className={GRUPO}>
            <label className="text-sm font-medium text-[#374151] sm:col-span-2">
              <RequiredLabel>{copy.title}</RequiredLabel>
              <input name="title" maxLength={120} defaultValue={initialOffer?.title ?? ""} placeholder={copy.titlePlaceholder} className={FIELD_CLASS} />
              <FieldError>{fieldErrors.title}</FieldError>
            </label>
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={2} actual={paso} className={GRUPO}>
            {porPasos ? (
              <OptionRows
                labelledBy="promo-paso-titulo"
                dataAttr="data-opcion-promocion"
                selected={offerType}
                options={Object.keys(OFFER_TYPES).map((value) => ({ id: value, label: offerTypeLabel(value as keyof typeof OFFER_TYPES, locale) }))}
                onSelect={(id) => {
                  setOfferType(id);
                  setConCambios(true);
                }}
              />
            ) : (
              <SelectMenu label={<RequiredLabel>{copy.type}</RequiredLabel>} value={offerType} onChange={setOfferType} options={Object.keys(OFFER_TYPES).map((value) => ({ value, label: offerTypeLabel(value as keyof typeof OFFER_TYPES, locale) }))} />
            )}
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={1} actual={paso} className={GRUPO}>
            <div className="relative flex min-w-0 flex-col gap-1.5 text-sm font-medium text-[#374151]">
              <label htmlFor="offer-service"><RequiredLabel>{copy.service}</RequiredLabel></label>
              <div className="relative">
                <button
                  type="button"
                  id="offer-service"
                  aria-haspopup="listbox"
                  aria-expanded={serviceSuggestionsOpen}
                  aria-controls="offer-service-suggestions"
                  onClick={() => { setServiceInput(""); setServiceSuggestionsOpen((open) => !open); }}
                  className={`flex h-11 w-full items-center justify-between gap-3 rounded-xl border bg-white px-3 text-left text-sm font-medium outline-none transition-colors ${serviceSuggestionsOpen ? "border-[#009fd9]" : "border-[#d7e1ea] hover:border-[#b8cad9]"}`}
                >
                  <span className={selectedServiceOption ? "break-words text-[#162543]" : "break-words text-[#68778d]"}>
                    {selectedServiceOption?.label ?? copy.selectService}
                  </span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-[#7b8ba1] transition-transform ${serviceSuggestionsOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
                <input type="hidden" name="service_label" value={selectedServiceOption?.label ?? ""} />
                {serviceSuggestionsOpen && (
                  <div id="offer-service-suggestions" className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-xl border border-[#d7e1ea] bg-white shadow-[0_16px_38px_-24px_rgba(15,23,42,0.8)]">
                    {serviceLabels.length > 6 && (
                    <div className="relative border-b border-[#e5e7eb] p-2">
                      <Search className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7b8ba1]" aria-hidden="true" />
                      <input
                        autoFocus
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded="true"
                        aria-controls="offer-service-options"
                        value={serviceInput}
                        onChange={(event) => setServiceInput(event.target.value)}
                        onBlur={() => window.setTimeout(() => { setServiceInput(""); setServiceSuggestionsOpen(false); }, 120)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && visibleServiceSuggestions[0]) {
                            event.preventDefault();
                            const firstMatch = serviceOptions.find((option) => option.label === visibleServiceSuggestions[0]);
                            if (firstMatch) {
                              setSelectedServiceValue(firstMatch.value);
                              setServiceInput("");
                              setServiceSuggestionsOpen(false);
                              setFieldErrors((current) => ({ ...current, service: undefined }));
                            }
                          }
                          if (event.key === "Escape") {
                            setServiceInput("");
                            setServiceSuggestionsOpen(false);
                          }
                        }}
                        placeholder={copy.servicePlaceholder}
                        autoComplete="off"
                        className="h-10 w-full rounded-lg border border-[#e5e7eb] bg-white pl-10 pr-3 text-sm font-medium text-[#162543] outline-none placeholder:text-[#68778d] focus:bg-white focus:ring-1 focus:ring-[#009fd9]"
                      />
                    </div>
                    )}
                    {(
                      <div id="offer-service-options" role="listbox" className="max-h-64 overflow-y-auto py-1">
                        {visibleServiceSuggestions.length === 0 && <p className="px-3 py-3 text-xs font-medium text-[#68778d]">{copy.serviceNotFound}</p>}
                        {visibleServiceSuggestions.map((label) => (
                          <button
                            key={label}
                            type="button"
                            role="option"
                            aria-selected={selectedServiceOption?.label === label}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                              const option = serviceOptions.find((item) => item.label === label);
                              if (!option) return;
                              setSelectedServiceValue(option.value);
                              setServiceInput("");
                              setServiceSuggestionsOpen(false);
                              setFieldErrors((current) => ({ ...current, service: undefined }));
                            }}
                            className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm font-semibold text-[#162543] transition hover:bg-[#f1f9fc]"
                          >
                            <span>{label}</span>
                            {selectedServiceOption?.label === label && <Check className="h-4 w-4 shrink-0 text-[#009fd9]" aria-hidden="true" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <FieldError>{fieldErrors.service}</FieldError>
            </div>
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={PASO_REVISAR} actual={paso} className={GRUPO}>
            <div className="sm:col-span-2">
              <PhoneInput label={<RequiredLabel>{copy.whatsapp}</RequiredLabel>} value={whatsapp} onChange={(numero) => { setWhatsapp(numero); setFieldErrors((e) => (e.whatsapp ? { ...e, whatsapp: undefined } : e)); }} error={fieldErrors.whatsapp} />
              {porPasos && <p className="mt-1.5 text-[13px] leading-relaxed text-[#52627a]">{copy.notaContacto}</p>}
            </div>
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={5} actual={paso} className={GRUPO}>
            {/* El aviso con su botón va FUERA de la <label>: en Safari del iPhone un
                toque dentro de una etiqueta se reenvía a su campo. */}
            <div className="text-sm font-medium text-[#374151] sm:col-span-2">
              <label className="block">
                <RequiredLabel>{copy.description}</RequiredLabel>
                <textarea name="description" maxLength={3000} defaultValue={initialOffer?.description ?? ""} placeholder={copy.descriptionPlaceholder} className={TEXTAREA_CLASS} />
              </label>
              <FieldError>{fieldErrors.description}</FieldError>
              {pareceVacante(textoEscrito) && (
                <div role="status" className="mt-2.5 flex flex-col gap-2 rounded-xl border border-[#fde68a] bg-[#fffbeb] px-3.5 py-3 text-[13px] font-normal leading-relaxed text-[#92400e]">
                  <p className="font-medium">{copy.pareceEmpleo}</p>
                  <Link
                    href="/empleos/publicar" prefetch={false}
                    className="inline-flex min-h-9 w-fit items-center rounded-full bg-[#b45309] px-3.5 text-[13px] font-bold text-white transition-colors hover:bg-[#92400e]"
                  >
                    {copy.pareceEmpleoCta}
                  </Link>
                </div>
              )}
            </div>
            </GrupoDePaso>
          </div>

          <GrupoDePaso activo={porPasos} paso={5} actual={paso} className={GRUPO}>
          <section className={porPasos ? undefined : "mt-6"}>
            <h2 className="font-bold"><RequiredLabel>{copy.images}</RequiredLabel></h2>
            <p className="text-xs text-[#68778d]">{copy.imageHelp}</p>
            <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
              {existingImageUrls.map((url) => (
                <div key={url} className="relative aspect-square overflow-hidden rounded-lg border border-[#d7e1ea]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}<img src={url} alt="" className="h-full w-full object-cover" />
                  <button type="button" onClick={() => setExistingImageUrls((current) => current.filter((item) => item !== url))} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-white/95 text-[#162543] shadow"><X className="h-4 w-4" /></button>
                </div>
              ))}
              {previews.map(({ file, url }) => (
                <div key={`${file.name}-${file.size}-${file.lastModified}`} className="relative aspect-square overflow-hidden rounded-lg border border-[#d7e1ea]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}<img src={url} alt="" className="h-full w-full object-cover" />
                  <button type="button" onClick={() => setFiles((current) => current.filter((item) => item !== file))} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-white/95 text-[#162543] shadow"><X className="h-4 w-4" /></button>
                </div>
              ))}
              {existingImageUrls.length + files.length < 5 && <label className="grid aspect-square cursor-pointer place-items-center rounded-lg border border-dashed border-[#9bdcf2] bg-[#f2fbfe] text-center text-xs font-bold text-[#008fc3]"><span><ImagePlus className="mx-auto mb-1 h-6 w-6" />{copy.addPhoto}</span><input type="file" accept={IMAGE_ACCEPT} multiple className="sr-only" onChange={(event) => { addFiles(event.target.files); event.currentTarget.value = ""; }} /></label>}
            </div>
            <FieldError>{fieldErrors.images}</FieldError>
          </section>
          </GrupoDePaso>

          {!porPasos && <div className="my-6 border-t border-[#e5e7eb] pt-6"><h2 className="font-bold">{copy.priceAndValidity}</h2></div>}
          <div className={porPasos ? "contents" : "grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2"}>
            <GrupoDePaso activo={porPasos} paso={3} actual={paso} className={GRUPO}>
            {/* 2026-12-21 (Isaac): a promotion without a price doesn't say what the deal is; price is required again. */}
            {!sinPrecio && (<>
            <label className="text-sm font-medium text-[#374151]"><RequiredLabel>{copy.currentPrice}</RequiredLabel><input name="price_now" inputMode="numeric" maxLength={String(MAX_MONEY_AMOUNT).length} defaultValue={initialOffer?.price_now ?? ""} placeholder="25000" className={FIELD_CLASS} /><FieldError>{fieldErrors.price}</FieldError></label>
            <label className="text-sm font-medium text-[#374151]">{copy.previousPrice} <span className="font-normal text-[#68778d]">({copy.optional})</span><input name="price_before" inputMode="numeric" maxLength={String(MAX_MONEY_AMOUNT).length} defaultValue={initialOffer?.price_before ?? ""} placeholder="35000" className={FIELD_CLASS} /><FieldError>{fieldErrors.priceBefore}</FieldError></label>
            </>)}
            {/* Casi toda oferta es en colones, sin unidad especial ni cupo: esos tres
                campos se pliegan para que el formulario se lea en una pasada. */}
            <details className="rounded-lg border border-[#e5e7eb] px-4 py-3 sm:col-span-2" open={Boolean(initialOffer && (initialOffer.currency === "USD" || initialOffer.quantity_available))}>
              <summary className="cursor-pointer text-sm font-semibold text-[#162543]">{copy.moreOptions}</summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <SelectMenu label={copy.currency} value={currency} onChange={setCurrency} options={[{ value: "CRC", label: copy.colones }, { value: "USD", label: copy.dollars }]} />
                <SelectMenu label={copy.unit} value={priceUnit} onChange={setPriceUnit} options={Object.keys(OFFER_PRICE_UNITS).map((value) => ({ value, label: offerPriceUnitLabel(value as keyof typeof OFFER_PRICE_UNITS, locale) }))} />
                <label className="text-sm font-medium text-[#374151]">{copy.quantity} <span className="font-normal text-[#68778d]">({copy.optional})</span><input name="quantity_available" inputMode="numeric" maxLength={7} defaultValue={initialOffer?.quantity_available ?? ""} placeholder="10" className={FIELD_CLASS} /><FieldError>{fieldErrors.quantity}</FieldError></label>
              </div>
            </details>
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={PASO_VIGENCIA} actual={paso} className={GRUPO}>
            <FilaInterruptor
              className="sm:col-span-2"
              testId="promo-hasta-agotar"
              titulo={copy.untilSoldOut}
              ayuda={copy.untilSoldOutHelp}
              checked={hastaAgotar}
              onChange={(valor) => { setHastaAgotar(valor); setError(""); }}
            />
            {!hastaAgotar && (
              <div className="text-sm font-medium text-[#374151]">
                {copy.availableUntil}
                <div className="mt-1.5"><FutureDatePicker value={validUntil} onChange={setValidUntil} /></div>
                <p className="mt-1.5 text-xs font-normal text-[#68778d]">{copy.availabilityHelp}</p>
              </div>
            )}
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={6} actual={paso} className={GRUPO}>
            <div className="sm:col-span-2">
              <span className="text-sm font-medium text-[#374151]">{copy.location} <span className="font-normal text-[#68778d]">({copy.optional})</span></span>
              <input type="hidden" name="location_label_fallback" value={initialOffer?.location_label ?? ""} />
              <div className="mt-1.5 grid gap-3 sm:grid-cols-2">
                <SelectMenu
                  value={locationProvince}
                  onChange={(value) => { setLocationProvince(value); setLocationCanton(""); }}
                  placeholder={copy.province}
                  options={[{ value: "all_cr", label: copy.allCostaRica }, ...PROVINCES.map((province) => ({ value: province.id, label: province.name }))]}
                />
                <SelectMenu
                  value={locationCanton}
                  onChange={setLocationCanton}
                  disabled={!locationProvince || locationProvince === "all_cr"}
                  placeholder={locationProvince === "all_cr" ? copy.allCostaRica : copy.wholeProvince}
                  options={[{ value: "", label: copy.wholeProvince }, ...locationCantons.map((canton) => ({ value: canton.id, label: canton.name }))]}
                />
              </div>
            </div>
            </GrupoDePaso>
          </div>
          <AvisoSinVerificar professionalId={professionalId} que="promocion" />
          {error && <p role="alert" className={cn("rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700", !porPasos && "mt-5")}>{error}</p>}
          </div>
          <div className={cn(
            // El pie es una barra: tiene que llegar a los bordes. Dentro de una
            // ventana hay que descontar DOS rellenos (el del cuerpo y el de la
            // columna del formulario); si solo se descuenta uno queda una franja
            // gris a cada lado.
            presentation === "modal" ? BARRA_ACCION_VENTANA : BARRA_ACCION_FIJA,
            "z-20 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 sm:sticky sm:bottom-0 sm:-mx-4 sm:mt-5 sm:flex sm:justify-end sm:px-6 sm:pb-4",
            // El pie llega a los bordes de la VENTANA: el margen negativo tiene
            // que valer exactamente lo que el envoltorio mete por los lados. Eran
            // 40 px cuando el cuerpo de la ventana ponía 24 y el envoltorio 16;
            // desde que el cuerpo respeta el `px-0` que pide esta pantalla, son
            // los 16 del envoltorio y nada más. Con 40 el pie sobresalía 24 px,
            // la ventana lo recortaba y los botones se veían corridos.
            presentation === "modal" ? "sm:-mx-4" : "sm:-mx-6",
          )}>
            {porPasos ? (
              // Igual que «Publicar solicitud»: «Cancelar» en el primer paso, «Atrás» después; «Siguiente» hasta el
              // resumen, donde aparece el botón que publica. Claves distintas: si React reusara el botón, el clic que
              // llega al resumen lo vería ya como «enviar» y publicaría sin revisar.
              <div className="flex w-full gap-2 sm:justify-end">
                {paso > 1
                  ? <Button key="atras" type="button" variant="outline" size="lg" onClick={atras} className={cn("h-12 flex-1 sm:flex-none sm:px-6", presentation !== "modal" && "max-sm:hidden")} data-pasos-atras>{copy.atras}</Button>
                  : <Button key="cancelar" type="button" variant="outline" size="lg" onClick={salir} className={cn("h-12 flex-1 sm:flex-none sm:px-6", presentation !== "modal" && "max-sm:hidden")} data-pasos-cancelar>{copy.cancel}</Button>}
                {paso < PASO_REVISAR
                  ? <Button key="siguiente" type="button" size="lg" onClick={siguiente} className="h-12 flex-1 sm:flex-none sm:px-8" data-pasos-siguiente>{copy.siguiente}</Button>
                  : <Button key="publicar" type="submit" size="lg" loading={saving} className="h-12 flex-1 sm:flex-none sm:px-8" data-pasos-publicar>{editing ? copy.save : copy.publish}</Button>}
              </div>
            ) : (<>
            {/* En una ventana, la salida acompaña a la acción: cerrar un
                formulario largo sin querer cuesta caro. En la página propia no
                hace falta —la vuelta atrás ya está arriba. */}
            {presentation === "modal" && onCancel && (
              <Button type="button" variant="outline" size="lg" onClick={onCancel} className="hidden sm:inline-flex sm:px-6">
                {copy.cancel}
              </Button>
            )}
            <div>
              <Button type="submit" size="lg" loading={saving} className="w-full sm:w-auto sm:px-8">{editing ? copy.save : copy.publish}</Button>
            </div>
            </>)}
          </div>
        </form>
        <UnsavedChangesGuard dirty={conCambios && !saving} />
      </div>
    </main>
  );
}
