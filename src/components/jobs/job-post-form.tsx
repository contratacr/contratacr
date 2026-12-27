"use client";

import { withBar } from "@/components/layout/tap-feedback";
import { trackMetaConversion } from "@/lib/analytics/meta-pixel";

import { flushSync } from "react-dom";

import { rutaEmpleo } from "@/lib/marketplace-url";
import { useEffect, useMemo, useRef, useState } from "react";
import { AvisoSinVerificar } from "@/components/ui/aviso-sin-verificar";
import { PhoneInput, isPhoneComplete } from "@/components/ui/phone-input";
import { UnsavedChangesGuard } from "@/components/dashboard/unsaved-changes-guard";
import { usePasosDeFormulario } from "@/hooks/use-pasos-de-formulario";
import { cn } from "@/lib/utils";
import { BARRA_ACCION_FIJA, BARRA_ACCION_VENTANA, useBarraAccionFija } from "@/components/ui/acciones-al-pie";
import { useHairlineOnScroll } from "@/components/util/use-hairline-on-scroll";
import { ArrowLeft, Award, Briefcase, Clock, ClipboardCheck, FileText, MapPin, MessageCircleQuestion, Plus, Trash2, Wallet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { PreguntasEditor } from "@/components/jobs/preguntas-editor";
import { normalizarPreguntas, type PreguntaFiltro } from "@/lib/jobs/postulacion";
import {
  COMMON_JOB_TITLES,
  EMPLOYMENT_TYPES,
  formatJobSalary,
  EXPERIENCE_LEVELS,
  SALARY_PERIODS,
  WORKPLACE_TYPES,
  type EmploymentType,
  type ExperienceLevel,
  type JobPost,
  type SalaryPeriod,
  type WorkplaceType,
} from "@/lib/jobs";
import { CategorySearch } from "@/components/ui/category-search";
import { SelectMenu } from "@/components/ui/select-menu";
import { getCategoryLabel } from "@/lib/data/categories";
import { SugerenciaDeServicio } from "@/components/ui/sugerencia-de-servicio";
import { FutureDatePicker } from "@/components/ui/future-date-picker";
import { FilaInterruptor } from "@/components/ui/fila-interruptor";
import { PROVINCES, getCantonById, getCantonsByProvince, getProvinceById } from "@/lib/data/cr-geography";
import { MAX_MONEY_AMOUNT, formatNumberForMessage, isWholeNumberInRange, parseOptionalWholeNumber } from "@/lib/forms/numeric-validation";
import { employmentTypeLabel, experienceLevelLabel, marketplaceLocale, salaryPeriodLabel, workplaceTypeLabel } from "@/lib/marketplace-copy";
import { invalidateAppData } from "@/lib/app-data-invalidation";
import { Button } from "@/components/ui/button";
import { CABECERA_BOTON, CABECERA_BOTON_FICHA, CABECERA_FILA_FICHA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { borrarBorrador, guardarBorrador, rutaParaEntrar } from "@/lib/borrador-sin-sesion";
import { useSiteFeatures } from "@/components/site-features";
import { OptionRows } from "@/components/projects/guided-request-fields";
import { GrupoDePaso, ProgresoDePasos, ResumenDePasos, TITULO_PASO, type FilaDeResumen } from "@/components/ui/formulario-por-pasos";
import { iniciarSeccionArriba, noInsistirArriba } from "@/lib/ir-al-inicio";
import { readMyProfessional } from "@/lib/session/my-account";

type FieldErrors = Partial<Record<"title" | "service" | "location" | "description" | "responsibilities" | "requirements" | "salary" | "openings" | "deadline" | "whatsapp" | "employerName", string>>;

// Publicar empleo por pasos (2026-12-10, con el directorio encendido = test): una pantalla por paso, como «Publicar
// solicitud». Producción sigue con el formulario de una sola página. Cada campo con error sabe en qué paso vive:
// al publicar, la vista vuelve a ese paso.
const PASO_REVISAR = 8;
const ICONOS_DE_PASO = [Briefcase, Clock, Award, MapPin, Wallet, FileText, MessageCircleQuestion, ClipboardCheck];
const PASO_DE_CAMPO: Record<keyof FieldErrors, number> = { title: 1, service: 1, location: 4, description: 6, responsibilities: 6, requirements: 6, salary: 5, openings: 5, deadline: 5, whatsapp: 8, employerName: 8 };
/** Un paso visible: sus campos uno debajo del otro. */
const GRUPO = "flex flex-col gap-5";
type ResumenDeCampos = { title: string; description: string; durationLabel: string; salaryMin: number | null; salaryMax: number | null; openings: number };

const TODAY = new Date().toISOString().slice(0, 10);
const FIELD_CLASS = "mt-1.5 h-11 w-full rounded-xl border border-[#d7e1ea] bg-white px-3 text-sm outline-none transition-colors focus:border-[#009fd9]";
const TEXTAREA_CLASS = "mt-1.5 min-h-28 w-full resize-y rounded-xl border border-[#d7e1ea] bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-[#009fd9]";

const JOB_POST_COPY = {
  es: {
    optional: "opcional",
    position: "Puesto",
    service: "Servicio del empleo",
    avisaremos: (n: number, servicio: string) => `Se le avisará a ${n} ${n === 1 ? "profesional" : "profesionales"} de ${servicio}.`,
    selectService: "Ej.: fontanería",
    searchService: "Buscar servicio",
    noService: "Ningún servicio coincide",
    serviceError: "Elija el servicio al que pertenece la vacante.",
    positionPlaceholder: "Ej. Asistente contable",
    remove: "Quitar",
    titleShort: "Escriba un puesto de al menos 3 caracteres.",
    locationRequired: "Indique dónde se encuentra el empleo.",
    descriptionShort: "Describe el empleo con al menos 30 caracteres.",
    responsibilityRequired: "Agregue al menos una responsabilidad.",
    requirementRequired: "Agregue al menos un requisito.",
    salaryOrder: "El salario máximo debe ser mayor o igual al mínimo.",
    deadlinePast: "La fecha límite no puede estar en el pasado.",
    salaryRange: (maximum: string) => `Ingrese un salario entre 0 y ${maximum}.`,
    openingsRange: "Ingrese entre 1 y 100 vacantes.",
    reviewFields: "Revise los campos marcados antes de publicar.",
    schemaCache: "La base de datos de empleos necesita actualizarse con la última migración. Inténtelo nuevamente después de recargar el esquema.",
    numericTooHigh: "Uno de los montos o cantidades es demasiado alto. Revise el salario y las vacantes.",
    saveFailed: "No pudimos guardar el empleo. Revise la información e inténtelo nuevamente.",
    back: "Volver",
    backToJobs: "Volver a empleos",
    editJob: "Editar empleo",
    publishJob: "Publicar empleo",
    subtitle: "Describa la oportunidad con información clara y verificable.",
    jobInformation: "Información del puesto",
    employmentType: "Tipo de empleo",
    workplaceType: "Modalidad",
    experience: "Experiencia mínima",
    duration: "Duración estimada",
    durationPlaceholder: "Ej. 3 meses, por proyecto o temporada alta",
    location: "Ubicación",
    province: "Provincia",
    canton: "Cantón",
    description: "Descripción",
    descriptionPlaceholder: "Explique el puesto, el equipo y qué hará la persona.",
    responsibilities: "Responsabilidades",
    responsibilityPlaceholder: "Ej. Atender clientes",
    addResponsibility: "Agregar responsabilidad",
    requirements: "Requisitos",
    requirementPlaceholder: "Ej. Excel intermedio",
    addRequirement: "Agregar requisito",
    benefits: "Beneficios",
    benefitPlaceholder: "Ej. Horario flexible",
    addBenefit: "Agregar beneficio",
    salaryAndValidity: "Salario y vigencia",
    optionalInformation: "Esta información es opcional.",
    salaryType: "Tipo de salario",
    salaryFixed: "Salario fijo",
    salaryRangeOption: "Rango",
    salaryFromOption: "Desde",
    salaryUpToOption: "Hasta",
    salaryUpTo: "Salario hasta",
    salaryAmount: "Salario",
    salaryFrom: "Salario desde",
    salaryTo: "Salario hasta",
    currency: "Moneda",
    colones: "Colones (CRC)",
    dollars: "Dólares (USD)",
    salaryPeriod: "Periodo salarial",
    openings: "Vacantes",
    deadline: "Fecha límite de postulaciones",
    deadlineHelp: "Después de esta fecha ya no se recibirán postulaciones.",
    showSalary: "Mostrar el salario en la publicación",
    saving: "Guardando...",
    publishing: "Publicando...",
    saveChanges: "Guardar cambios",
    cancel: "Cancelar",
    whatsapp: "WhatsApp", whatsappRequired: "Escriba un número de WhatsApp válido.",
    siguiente: "Siguiente",
    atras: "Atrás",
    pasos: ["Puesto y servicio", "¿Qué tipo de empleo es?", "¿Cuánta experiencia pide?", "¿Dónde se trabaja?", "Salario y vigencia", "Descripción y requisitos", "Preguntas para postulantes", "Revisar y publicar"],
    revisarYGuardar: "Revisar y guardar",
    filaPuesto: "Puesto",
    filaServicio: "Servicio",
    filaTipo: "Tipo de empleo",
    filaExperiencia: "Experiencia mínima",
    filaLugar: "Lugar y modalidad",
    filaSalario: "Salario",
    filaVacantes: "Vacantes y fecha límite",
    filaDescripcion: "Descripción",
    filaListas: "Responsabilidades, requisitos y beneficios",
    filaPreguntas: "Preguntas para postulantes",
    sinIndicar: "Sin indicar",
    sinSalario: "Sin salario indicado",
    salarioOculto: "no se muestra en la publicación",
    sinFecha: "sin fecha límite",
    hasta: (fecha: string) => `postulaciones hasta el ${fecha}`,
    vacantes: (n: number) => `${n} ${n === 1 ? "vacante" : "vacantes"}`,
    listas: (r: number, q: number, b: number) => [r ? `${r} ${r === 1 ? "responsabilidad" : "responsabilidades"}` : "", q ? `${q} ${q === 1 ? "requisito" : "requisitos"}` : "", b ? `${b} ${b === 1 ? "beneficio" : "beneficios"}` : ""].filter(Boolean).join(" · ") || "Ninguno agregado",
    preguntasN: (n: number) => n ? `${n} ${n === 1 ? "pregunta" : "preguntas"}` : "Ninguna",
    notaContacto: "A este WhatsApp le escriben si tienen preguntas. Las postulaciones con el currículum le llegan en ContrataCR.", notaContactoVacio: "Si lo deja vacío, se usa el de su cuenta.",
  },
  en: {
    optional: "optional",
    position: "Job title",
    service: "Service for this job",
    avisaremos: (n: number, servicio: string) => `${n} ${n === 1 ? "professional" : "professionals"} in ${servicio} will be notified.`,
    selectService: "E.g. plumbing",
    searchService: "Search service",
    noService: "No service matches",
    serviceError: "Choose the service this job belongs to.",
    positionPlaceholder: "E.g. Accounting assistant",
    remove: "Remove",
    titleShort: "Enter a job title with at least 3 characters.",
    locationRequired: "Specify where the job is located.",
    descriptionShort: "Describe the job using at least 30 characters.",
    responsibilityRequired: "Add at least one responsibility.",
    requirementRequired: "Add at least one requirement.",
    salaryOrder: "The maximum salary must be greater than or equal to the minimum.",
    deadlinePast: "The application deadline cannot be in the past.",
    salaryRange: (maximum: string) => `Enter a salary between 0 and ${maximum}.`,
    openingsRange: "Enter between 1 and 100 openings.",
    reviewFields: "Review the highlighted fields before publishing.",
    schemaCache: "The jobs database needs the latest migration. Try again after the schema is reloaded.",
    numericTooHigh: "One of the amounts is too high. Review the salary and number of openings.",
    saveFailed: "We couldn't save the job. Review the information and try again.",
    back: "Back",
    backToJobs: "Back to jobs",
    editJob: "Edit job",
    publishJob: "Post a job",
    subtitle: "Describe the opportunity with clear, verifiable information.",
    jobInformation: "Job information",
    employmentType: "Employment type",
    workplaceType: "Workplace type",
    experience: "Minimum experience",
    duration: "Estimated duration",
    durationPlaceholder: "E.g. 3 months, a project, or peak season",
    location: "Location",
    province: "Province",
    canton: "Canton",
    description: "Description",
    descriptionPlaceholder: "Explain the role, the team, and what the person will do.",
    responsibilities: "Responsibilities",
    responsibilityPlaceholder: "E.g. Assist customers",
    addResponsibility: "Add responsibility",
    requirements: "Requirements",
    requirementPlaceholder: "E.g. Intermediate Excel",
    addRequirement: "Add requirement",
    benefits: "Benefits",
    benefitPlaceholder: "E.g. Flexible schedule",
    addBenefit: "Add benefit",
    salaryAndValidity: "Salary and availability",
    optionalInformation: "This information is optional.",
    salaryType: "Salary type",
    salaryFixed: "Fixed salary",
    salaryRangeOption: "Range",
    salaryFromOption: "From",
    salaryUpToOption: "Up to",
    salaryUpTo: "Salary up to",
    salaryAmount: "Salary",
    salaryFrom: "Salary from",
    salaryTo: "Salary to",
    currency: "Currency",
    colones: "Costa Rican colones (CRC)",
    dollars: "US dollars (USD)",
    salaryPeriod: "Salary period",
    openings: "Openings",
    deadline: "Application deadline",
    deadlineHelp: "Applications will no longer be accepted after this date.",
    showSalary: "Show salary in the job post",
    saving: "Saving...",
    publishing: "Publishing...",
    saveChanges: "Save changes",
    cancel: "Cancel",
    whatsapp: "WhatsApp", whatsappRequired: "Write a valid WhatsApp number.",
    siguiente: "Next",
    atras: "Back",
    pasos: ["Job title and service", "What type of job is it?", "How much experience is required?", "Where is the work done?", "Salary and availability", "Description and requirements", "Questions for applicants", "Review and post"],
    revisarYGuardar: "Review and save",
    filaPuesto: "Job title",
    filaServicio: "Service",
    filaTipo: "Employment type",
    filaExperiencia: "Minimum experience",
    filaLugar: "Location and workplace",
    filaSalario: "Salary",
    filaVacantes: "Openings and deadline",
    filaDescripcion: "Description",
    filaListas: "Responsibilities, requirements and benefits",
    filaPreguntas: "Questions for applicants",
    sinIndicar: "Not specified",
    sinSalario: "No salary given",
    salarioOculto: "hidden in the job post",
    sinFecha: "no deadline",
    hasta: (fecha: string) => `applications until ${fecha}`,
    vacantes: (n: number) => `${n} ${n === 1 ? "opening" : "openings"}`,
    listas: (r: number, q: number, b: number) => [r ? `${r} ${r === 1 ? "responsibility" : "responsibilities"}` : "", q ? `${q} ${q === 1 ? "requirement" : "requirements"}` : "", b ? `${b} ${b === 1 ? "benefit" : "benefits"}` : ""].filter(Boolean).join(" · ") || "None added",
    preguntasN: (n: number) => n ? `${n} ${n === 1 ? "question" : "questions"}` : "None",
    notaContacto: "People write to this WhatsApp with questions. Applications with the resume reach you in ContrataCR.", notaContactoVacio: "If you leave it empty, your account's number is used.",
  },
} as const;

type JobPostCopy = (typeof JOB_POST_COPY)[keyof typeof JOB_POST_COPY];

// Con el directorio encendido (test), lo que clasifica una vacante se llama «Categoría», no «Servicio» (10-dic-2026).
const CATEGORY_COPY = {
  es: { step: "Puesto y categoría", service: "Categoría del empleo", filaServicio: "Categoría", serviceError: "Elija la categoría de la vacante." },
  en: { step: "Job title and category", service: "Job category", filaServicio: "Category", serviceError: "Choose the category for this job." },
} as const;

function initialLocation(locationLabel?: string | null) {
  if (!locationLabel) return { province: "", canton: "" };
  const normalized = locationLabel.toLocaleLowerCase("es-CR");
  const province = PROVINCES.find((item) => normalized.includes(item.name.toLocaleLowerCase("es-CR")));
  if (!province) return { province: "", canton: "" };
  const canton = getCantonsByProvince(province.id).find((item) => normalized.includes(item.name.toLocaleLowerCase("es-CR")));
  return { province: province.id, canton: canton?.id ?? "" };
}

function RequiredLabel({ children }: { children: React.ReactNode }) {
  return <>{children} <span className="text-red-500">*</span></>;
}

function FieldError({ children }: { children?: string }) {
  // `data-campo-con-error` deja que el formulario encuentre el primero y se
  // desplace hasta él: un error fuera de pantalla es un error invisible.
  return children ? <p data-campo-con-error="" role="alert" className="mt-1.5 text-xs font-medium text-red-600">{children}</p> : null;
}

function JobTitleInput({ defaultValue, error, locale, copy, alCambiar }: { defaultValue?: string; error?: string; locale: "es" | "en"; copy: JobPostCopy; alCambiar?: (valor: string) => void }) {
  const [value, setValue] = useState(defaultValue ?? "");
  // El formulario lee el puesto para sugerir el servicio de la vacante.
  useEffect(() => { alCambiar?.(value); }, [alCambiar, value]);
  const suggestion = useMemo(() => {
    if (locale === "en") return "";
    const query = value.trim().toLocaleLowerCase("es-CR");
    if (query.length < 2) return "";
    const match = COMMON_JOB_TITLES.find((title) => title.toLocaleLowerCase("es-CR").startsWith(query));
    if (!match || match.toLocaleLowerCase("es-CR") === query) return "";
    return match;
  }, [locale, value]);
  const completion = suggestion ? suggestion.slice(value.length) : "";

  function acceptSuggestion() {
    if (!suggestion) return;
    setValue(suggestion);
  }

  return (
    <label className="text-sm font-medium text-[#374151] sm:col-span-2">
      <RequiredLabel>{copy.position}</RequiredLabel>
      <div className="relative mt-1.5">
        {completion && (
          <div aria-hidden data-autocompletado-puesto className="ccr-calca-campo pointer-events-none absolute inset-0 flex min-h-11 items-center overflow-hidden rounded-xl border border-transparent px-3 text-sm text-[#a8b4c4]">
            <span className="invisible whitespace-pre">{value}</span>
            <span className="whitespace-pre">{completion}</span>
          </div>
        )}
        <input
          name="title"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Tab" && suggestion) {
              event.preventDefault();
              acceptSuggestion();
            }
          }}
          maxLength={120}
          autoComplete="organization-title"
          placeholder={copy.positionPlaceholder}
          className={FIELD_CLASS.replace("mt-1.5 ", "")}
        />
      </div>
      <FieldError>{error}</FieldError>
    </label>
  );
}

function EditableList({
  title,
  optional = false,
  values,
  onChange,
  placeholder,
  addLabel,
  optionalLabel,
  removeLabel,
  error,
}: {
  title: string;
  optional?: boolean;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
  addLabel: string;
  optionalLabel: string;
  removeLabel: string;
  error?: string;
}) {
  function update(index: number, value: string) {
    onChange(values.map((item, itemIndex) => itemIndex === index ? value : item));
  }

  function remove(index: number) {
    const next = values.filter((_, itemIndex) => itemIndex !== index);
    onChange(next.length || optional ? next : [""]);
  }

  return (
    <div className="sm:col-span-2">
      <p className="text-sm font-semibold">
        {title} {optional ? <span className="font-normal text-[#68778d]">({optionalLabel})</span> : <span className="text-red-500">*</span>}
      </p>
      <div className="mt-2 space-y-2">
        {values.map((value, index) => (
          <div key={index} className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#eef7fb] text-xs font-extrabold text-[#008fc3]">
              {index + 1}
            </span>
            <input
              value={value}
              onChange={(event) => update(index, event.target.value)}
              maxLength={180}
              placeholder={placeholder}
              aria-label={`${title} ${index + 1}`}
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#d7e1ea] bg-white px-3 text-sm outline-none transition-colors focus:border-[#009fd9]"
            />
            <button type="button" onClick={() => remove(index)} aria-label={`${removeLabel} ${title.toLowerCase()}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#64748b] transition-colors hover:bg-red-50 hover:text-red-600">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => onChange([...values, ""])} className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-full px-2 text-sm font-bold text-[#008fc3] hover:bg-[#f2fbfe]">
        <Plus className="h-4 w-4" /> {addLabel}
      </button>
      <FieldError>{error}</FieldError>
    </div>
  );
}

type JobPostFormInitial = Partial<Pick<JobPost, "service_category_id" | "id" | "title" | "description" | "responsibilities" | "requirements" | "benefits" | "duration_label" | "employment_type" | "experience_level" | "workplace_type" | "location_label" | "salary_min" | "salary_max" | "salary_period" | "currency" | "show_salary" | "openings" | "application_deadline" | "contact_whatsapp" | "status" | "screening_questions">>;

export function JobPostForm({ professionalId, clientEmployer = null, backHref = "/empleos", initialJob = null, presentation = "page", onSaved, onCancel }: { professionalId: string | null; /** Un cliente publica sin perfil profesional: se le pide el nombre de quien contrata (migración 775). */ clientEmployer?: { displayName: string; whatsapp: string } | null; backHref?: string; initialJob?: JobPostFormInitial | null; presentation?: "page" | "modal"; onSaved?: (id: string, title: string) => void; onCancel?: () => void }) {
  const { cabeceraRef, conLinea } = useHairlineOnScroll();
  const tCliente = useTranslations("empleosClientes");
  const [employerName, setEmployerName] = useState(clientEmployer?.displayName ?? "");
  const editing = Boolean(initialJob?.id);
  const router = useRouter();
  useBarraAccionFija();
  const locale = marketplaceLocale(useLocale());
  const base = JOB_POST_COPY[locale];
  const { step, ...categoryCopy } = CATEGORY_COPY[locale];
  const copy = useSiteFeatures().directorySections.length > 0
    ? { ...base, ...categoryCopy, pasos: [step, ...base.pasos.slice(1)] } as unknown as JobPostCopy
    : base;
  const savedLocation = initialLocation(initialJob?.location_label);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  // El servicio del catálogo: es lo que decide a quién se le avisa.
  const [servicio, setServicio] = useState(initialJob?.service_category_id ?? "");
  // A cuántos les llega el aviso, visible ANTES de publicar: el 6-oct una vacante
  // de asistente administrativa salió como «Desarrollo web» y le avisó a 18
  // desarrolladores. Al editar no se muestra, porque editar no vuelve a avisar.
  const [destinatarios, setDestinatarios] = useState(0);
  const creando = !initialJob?.id;
  const [puesto, setPuesto] = useState(initialJob?.title ?? "");
  useEffect(() => {
    if (!creando || !servicio) return;
    let vivo = true;
    fetch(`/api/jobs/posts?destinatarios=${encodeURIComponent(servicio)}`)
      .then((r) => r.json())
      .then((d) => { if (vivo) setDestinatarios(Number(d?.total) || 0); })
      .catch(() => undefined);
    return () => { vivo = false; };
  }, [creando, servicio]);
  // El formulario se referencia para llevar la vista al primer campo señalado,
  // y recuerda si hay algo escrito para avisar antes de salir sin publicar.
  const formRef = useRef<HTMLFormElement>(null);
  const [conCambios, setConCambios] = useState(false);
  const [workplaceType, setWorkplaceType] = useState<string>(initialJob?.workplace_type ?? "onsite");
  const [locationProvince, setLocationProvince] = useState(savedLocation.province);
  const [locationCanton, setLocationCanton] = useState(savedLocation.canton);
  const [employmentType, setEmploymentType] = useState<string>(initialJob?.employment_type ?? "full_time");
  const [experienceLevel, setExperienceLevel] = useState<string>(initialJob?.experience_level ?? "any");
  // El WhatsApp al que se responde esta vacante. Se llena con el de la cuenta y
  // se puede cambiar: un empleo suele contestarlo otra persona.
  const [whatsapp, setWhatsapp] = useState<string>(initialJob?.contact_whatsapp ?? clientEmployer?.whatsapp ?? "");
  useEffect(() => {
    if (initialJob?.contact_whatsapp || !professionalId) return;
    let vivo = true;
    void readMyProfessional().then(({ data }) => {
      const guardado = String((data as { whatsapp?: string | null } | null)?.whatsapp ?? "").trim();
      if (vivo && guardado) queueMicrotask(() => setWhatsapp(guardado));
    });
    return () => { vivo = false; };
  }, [initialJob?.contact_whatsapp, professionalId]);
  const [currency, setCurrency] = useState<string>(initialJob?.currency ?? "CRC");
  const [salaryPeriod, setSalaryPeriod] = useState<string>(initialJob?.salary_period ?? "monthly");
  // Cuatro formas de decir el salario: fijo (dos montos iguales), rango (dos
  // distintos), "desde" (solo el mínimo) y "hasta" (solo el máximo).
  const [salaryMode, setSalaryMode] = useState<"fixed" | "range" | "from" | "upto">(
    initialJob?.salary_min != null && initialJob?.salary_max != null ? (initialJob.salary_min === initialJob.salary_max ? "fixed" : "range") : initialJob?.salary_min != null ? "from" : initialJob?.salary_max != null ? "upto" : "range",
  );
  const [deadline, setDeadline] = useState(initialJob?.application_deadline ?? "");
  const [responsibilities, setResponsibilities] = useState<string[]>(Array.isArray(initialJob?.responsibilities) && initialJob.responsibilities.length ? initialJob.responsibilities : [""]);
  const [requirements, setRequirements] = useState<string[]>(Array.isArray(initialJob?.requirements) && initialJob.requirements.length ? initialJob.requirements : [""]);

  const [benefits, setBenefits] = useState<string[]>(Array.isArray(initialJob?.benefits) ? initialJob.benefits : []);
  const [showSalary, setShowSalary] = useState(initialJob?.show_salary ?? true);
  const [preguntas, setPreguntas] = useState<PreguntaFiltro[]>(() => normalizarPreguntas(initialJob?.screening_questions));
  // Sin salario escrito no hay nada que mostrar ni que esconder: el interruptor
  // se queda encendido pero apagado al tacto, y despierta al escribir un monto.
  const [haySalario, setHaySalario] = useState(Boolean(initialJob?.salary_min != null || initialJob?.salary_max != null));
  const locationCantons = getCantonsByProvince(locationProvince);
  const showsDurationField = employmentType === "contract" || employmentType === "temporary" || employmentType === "internship";

  // Pasos: con el directorio encendido (test), el mismo criterio de «Publicar solicitud». Editar un empleo, o volver
  // con un borrador guardado antes de entrar, abre en el resumen: solo falta revisar y tocar el botón.
  const porPasos = useSiteFeatures().directorySections.length > 0;
  // Each step is one entry of the history: the browser's back and the phone's gesture go up one step, like «Atrás», and
  // from the step the form opened on they leave it (asking first when something was written).
  const { paso, anterior, ponerPaso: setPaso, salir, soltar } = usePasosDeFormulario({
    inicio: initialJob ? PASO_REVISAR : 1,
    irA: (n) => irA(n),
    cerrarVentana: presentation === "modal" ? (onCancel ?? (() => {})) : undefined,
    reemplazar: () => router.replace(backHref),
  });
  const atras = () => irA(anterior ?? paso - 1);
  const [resumen, setResumen] = useState<ResumenDeCampos>(() => ({
    title: initialJob?.title ?? "",
    description: initialJob?.description ?? "",
    durationLabel: initialJob?.duration_label ?? "",
    salaryMin: initialJob?.salary_min ?? null,
    salaryMax: initialJob?.salary_max ?? null,
    openings: initialJob?.openings ?? 1,
  }));

  // Las mismas reglas de siempre, en un solo lugar: «Siguiente» revisa las del paso que se ve y «Publicar» todas.
  function validar(form: FormData) {
    const title = String(form.get("title") || "").trim();
    const description = String(form.get("description") || "").trim();
    const durationLabel = String(form.get("duration_label") || "").trim().slice(0, 80);
    const selectedLocationProvince = getProvinceById(locationProvince);
    const selectedLocationCanton = getCantonById(locationCanton);
    const location = selectedLocationProvince && selectedLocationCanton ? `${selectedLocationCanton.name}, ${selectedLocationProvince.name}` : "";
    const cleanResponsibilities = responsibilities.map((item) => item.trim()).filter(Boolean);
    const cleanRequirements = requirements.map((item) => item.trim()).filter(Boolean);
    const cleanBenefits = benefits.map((item) => item.trim()).filter(Boolean);
    const salaryFirst = parseOptionalWholeNumber(form.get("salary_min"));
    const salarySecond = salaryMode === "range" ? parseOptionalWholeNumber(form.get("salary_max")) : null;
    // Fijo, "desde" y "hasta" usan un solo campo; el modo decide dónde se guarda.
    const salaryMin = salaryMode === "upto" ? null : salaryFirst;
    const salaryMax = salaryMode === "upto" || salaryMode === "fixed" ? salaryFirst : salarySecond;
    const openings = Number(form.get("openings") || 1);
    const nextErrors: FieldErrors = {};
    if (title.length < 3) nextErrors.title = copy.titleShort;
    // Vacío NO es un error: quiere decir «el de mi cuenta», que es lo que dice
    // la ayuda del campo y lo que hace el servidor al guardar nulo. Exigirlo
    // lleno peleaba con el relleno automático, que llega de la base un instante
    // después de abrir: quien editaba rápido y guardaba se topaba con un error
    // por un campo que estaba por llenarse solo. Solo se reclama lo escrito a
    // medias.
    if (whatsapp.trim() && !isPhoneComplete(whatsapp)) nextErrors.whatsapp = copy.whatsappRequired;
    // Un cliente no tiene «el WhatsApp de mi cuenta profesional»: el de la vacante es obligatorio.
    if (clientEmployer && !whatsapp.trim()) nextErrors.whatsapp = copy.whatsappRequired;
    if (clientEmployer && employerName.replace(/\s+/g, " ").trim().length < 2) nextErrors.employerName = tCliente("employerNameRequired");
    if (workplaceType !== "remote" && !location) nextErrors.location = copy.locationRequired;
    if (description.length < 30) nextErrors.description = copy.descriptionShort;
    // Responsabilidades y requisitos dejan de ser obligatorios: viven dentro de
    // «más detalles» y la descripción ya dice de qué se trata. Exigirlos era
    // pedirle a un taller que redactara un anuncio de recursos humanos.
    if (salaryMin != null && salaryMax != null && salaryMax < salaryMin) nextErrors.salary = copy.salaryOrder;
    if (deadline && /^\d{4}-\d{2}-\d{2}$/.test(deadline) && deadline < TODAY) nextErrors.deadline = copy.deadlinePast;
    if (!isWholeNumberInRange(salaryMin, 0, MAX_MONEY_AMOUNT) || !isWholeNumberInRange(salaryMax, 0, MAX_MONEY_AMOUNT)) nextErrors.salary = copy.salaryRange(formatNumberForMessage(MAX_MONEY_AMOUNT));
    if (!Number.isInteger(openings) || openings < 1 || openings > 100) nextErrors.openings = copy.openingsRange;
    if (!servicio) nextErrors.service = copy.serviceError;
    return { title, description, durationLabel, location, cleanResponsibilities, cleanRequirements, cleanBenefits, salaryMin, salaryMax, openings, nextErrors };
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
      setResumen({ title: v.title, description: v.description, durationLabel: v.durationLabel, salaryMin: v.salaryMin, salaryMax: v.salaryMax, openings: v.openings });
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
    const { nextErrors } = validar(new FormData(formRef.current));
    const deEstePaso = Object.fromEntries(Object.entries(nextErrors).filter(([campo]) => PASO_DE_CAMPO[campo as keyof FieldErrors] === paso)) as FieldErrors;
    setFieldErrors(deEstePaso);
    if (Object.keys(deEstePaso).length) { llevarAlError(); return; }
    irA(paso + 1);
  }

  // Tocar una opción solo la marca; se avanza con «Siguiente» (2026-12-22).
  function elegir(aplicar: () => void) {
    aplicar();
    setConCambios(true);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Enter en un paso anterior avanza; solo el resumen publica.
    if (porPasos && paso !== PASO_REVISAR) { siguiente(); return; }
    const form = new FormData(event.currentTarget);
    const { title, description, durationLabel, location, cleanResponsibilities, cleanRequirements, cleanBenefits, salaryMin, salaryMax, openings, nextErrors } = validar(form);
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      // Por pasos, primero al paso que tiene el problema.
      if (porPasos) setPaso(Math.min(...Object.keys(nextErrors).map((campo) => PASO_DE_CAMPO[campo as keyof FieldErrors])));
      // Llevar la vista al primer campo señalado.
      llevarAlError();
    }
    if (Object.keys(nextErrors).length) {
      setError(copy.reviewFields);
      return;
    }

    setSaving(true);
    setError("");
    const payload = {
      id: editing ? initialJob?.id : null,
      employer_id: professionalId,
      ...(clientEmployer ? { employer_name: employerName } : {}),
      service_category_id: servicio || null,
      title,
      description,
      responsibilities: cleanResponsibilities,
      requirements: cleanRequirements,
      benefits: cleanBenefits,
      duration_label: showsDurationField && durationLabel ? durationLabel : null,
      employment_type: employmentType,
      experience_level: experienceLevel,
      workplace_type: workplaceType,
      location_label: workplaceType === "remote" ? null : location,
      salary_min: salaryMin,
      salary_max: salaryMax,
      salary_period: salaryPeriod,
      currency,
      show_salary: Boolean(showSalary && (salaryMin != null || salaryMax != null)),
      openings,
      application_deadline: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
      contact_whatsapp: whatsapp.trim() || null,
      screening_questions: normalizarPreguntas(preguntas),
      status: editing ? (initialJob?.status ?? "published") : "published",
    };
    // Sin sesión (o sin perfil profesional): se guarda todo y se pide entrar.
    // Al volver, el formulario se abre lleno y solo falta tocar «Publicar».
    if (!professionalId && !clientEmployer) {
      const { employer_id: _sinDueño, id: _sinId, status: _sinEstado, ...borrador } = payload;
      void _sinDueño; void _sinId; void _sinEstado;
      await guardarBorrador("empleo", borrador);
      // El guardián de «cambios sin guardar» se apaga ANTES de salir: con un
      // setState normal seguía puesto y el navegador frenaba la salida.
      flushSync(() => setConCambios(false));
      window.location.assign(rutaParaEntrar(prefijoDeIdioma(locale), "/empleos/publicar"));
      return;
    }
    try {
      const response = await fetch("/api/jobs/posts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.id) {
        // Lo que dice el servidor es lo que hay que corregir («Indica la
        // ubicación…»): se muestra tal cual. Antes se tapaba con un mensaje
        // genérico si no empezaba con «No pudimos».
        const delServidor = new Error(typeof data?.error === "string" ? data.error : copy.saveFailed);
        (delServidor as Error & { delServidor?: boolean }).delServidor = typeof data?.error === "string";
        throw delServidor;
      }
      trackMetaConversion(data.metaConversion);
      invalidateAppData("jobs");
      if (!editing) borrarBorrador("empleo");
      if (presentation === "modal") {
        onSaved?.(data.id, title);
        setSaving(false);
        return;
      }
      setConCambios(false);
      const returnToPanel = backHref.includes("/dashboard/profesional");
      // The entries of the steps leave first: replacing the one on top would leave the form underneath, and «atrás» from
      // what was just published would open it again.
      const destino = withBar(`${rutaEmpleo({ id: data.id, title })}${returnToPanel ? "?from=panel" : ""}`);
      soltar(() => { router.replace(destino); router.refresh(); });
    } catch (submitError) {
      const message = submitError instanceof Error ? submitError.message : "";
      // Se muestra el mensaje del servidor solo cuando VIENE marcado como tal.
      // Antes, además, se miraba si empezaba con «No pudimos» / «We couldn't»:
      // un prefijo. Traducir esos textos —que es justo lo que hacía falta para
      // el usuario en inglés— habría roto la comprobación sin que nadie se
      // enterara, y todo habría caído en el mensaje genérico.
      const delServidor = (submitError as { delServidor?: boolean } | null)?.delServidor === true;
      setError(delServidor && message ? message : copy.saveFailed);
      setSaving(false);
    }
  }

  // El resumen del último paso: lo que se va a publicar, con «Editar» en cada fila.
  const lugarElegido = (() => {
    const provincia = getProvinceById(locationProvince);
    const canton = getCantonById(locationCanton);
    return provincia && canton ? `${canton.name}, ${provincia.name}` : "";
  })();
  const fechaLimite = /^\d{4}-\d{2}-\d{2}$/.test(deadline)
    ? new Date(`${deadline}T12:00:00`).toLocaleDateString(locale === "en" ? "en-US" : "es-CR", { day: "numeric", month: "long", year: "numeric" })
    : "";
  const hayMonto = resumen.salaryMin != null || resumen.salaryMax != null;
  const filasDelResumen: FilaDeResumen[] = porPasos && paso === PASO_REVISAR ? [
    { id: "puesto", label: copy.filaPuesto, value: resumen.title || copy.sinIndicar, paso: 1 },
    { id: "servicio", label: copy.filaServicio, value: servicio ? getCategoryLabel(servicio, locale) : copy.sinIndicar, paso: 1 },
    { id: "tipo", label: copy.filaTipo, value: [employmentTypeLabel(employmentType as EmploymentType, locale), showsDurationField ? resumen.durationLabel : ""].filter(Boolean).join(" · "), paso: 2 },
    { id: "experiencia", label: copy.filaExperiencia, value: experienceLevelLabel(experienceLevel as ExperienceLevel, locale), paso: 3 },
    { id: "lugar", label: copy.filaLugar, value: [workplaceTypeLabel(workplaceType as WorkplaceType, locale), workplaceType === "remote" ? "" : lugarElegido || copy.sinIndicar].filter(Boolean).join(" · "), paso: 4 },
    {
      id: "salario",
      label: copy.filaSalario,
      value: hayMonto
        ? `${formatJobSalary({ salary_min: resumen.salaryMin, salary_max: resumen.salaryMax, salary_period: salaryPeriod as SalaryPeriod, currency: currency as JobPost["currency"], show_salary: true }, locale)}${showSalary ? "" : ` (${copy.salarioOculto})`}`
        : copy.sinSalario,
      paso: 5,
    },
    { id: "vacantes", label: copy.filaVacantes, value: `${copy.vacantes(resumen.openings)} · ${fechaLimite ? copy.hasta(fechaLimite) : copy.sinFecha}`, paso: 5 },
    { id: "descripcion", label: copy.filaDescripcion, value: resumen.description || copy.sinIndicar, paso: 6 },
    {
      id: "listas",
      label: copy.filaListas,
      value: copy.listas(responsibilities.filter((x) => x.trim()).length, requirements.filter((x) => x.trim()).length, benefits.filter((x) => x.trim()).length),
      paso: 6,
    },
    { id: "preguntas", label: copy.filaPreguntas, value: copy.preguntasN(normalizarPreguntas(preguntas).length), paso: 7 },
  ] : [];

  return (
    <main className={presentation === "modal" ? "bg-white text-[#162543]" : "min-h-[calc(100vh-72px)] bg-white text-[#162543] lg:px-6 lg:py-8"}>
      <header ref={cabeceraRef} className={presentation === "modal" ? "hidden" : cn("ccr-cabecera-pegada ccr-tope-seguro sticky top-0 z-20 border-b bg-white transition-colors duration-200 lg:hidden", conLinea ? "border-[#e5e7eb]" : "border-transparent")}>
        <div className={CABECERA_FILA_FICHA}>
          {/* On a later step the phone's arrow (and the app's back, which taps it) goes up one step; on the first it leaves. */}
          {porPasos && anterior !== null
            ? <button type="button" onClick={atras} data-native-back="job-form" aria-label={copy.back} className={cn(CABECERA_BOTON, CABECERA_BOTON_FICHA)}><ArrowLeft className={CABECERA_GLIFO} /></button>
            : <Link href={backHref} data-native-back="job-form" aria-label={copy.back} className={cn(CABECERA_BOTON, CABECERA_BOTON_FICHA)}><ArrowLeft className={CABECERA_GLIFO} /></Link>}
          <h1 className={CABECERA_TITULO}>{editing ? copy.editJob : copy.publishJob}</h1>
        </div>
      </header>
      <div className={presentation === "modal" ? "mx-auto max-w-3xl px-4 pt-5 pb-5 sm:pb-0" : "mx-auto max-w-3xl px-4 py-5 sm:px-6 lg:px-0 lg:py-0"}>
        <div className={presentation === "modal" ? "hidden" : "mb-4 hidden items-center gap-3 lg:flex"}>
          <Link href={backHref} aria-label={copy.backToJobs} className="grid h-10 w-10 place-items-center rounded-lg text-[#162543] hover:bg-white"><ArrowLeft className="h-5 w-5" /></Link>
          <div><h1 className="text-2xl font-bold">{editing ? copy.editJob : copy.publishJob}</h1><p className="text-sm text-[#65758c]">{copy.subtitle}</p></div>
        </div>
        <form ref={formRef} onSubmit={submit} onInput={(event) => {
          setConCambios(true);
          const campos = new FormData(event.currentTarget);
          setHaySalario(Boolean(String(campos.get("salary_min") ?? "").trim() || String(campos.get("salary_max") ?? "").trim()));
        }} onChange={() => setConCambios(true)} noValidate className="max-sm:pb-2">
          <div className={cn("rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm", porPasos && "flex flex-col gap-5")} data-form-pasos={porPasos ? "empleo" : undefined} data-form-paso={porPasos ? paso : undefined}>
          {porPasos && (
            <div className="flex flex-col gap-3">
              <ProgresoDePasos paso={paso} pasos={ICONOS_DE_PASO.map((icono, i) => ({ icono, nombre: copy.pasos[i] }))} en={locale === "en"} />
              <div>
                <p id="empleo-paso-titulo" className={TITULO_PASO}>{paso === PASO_REVISAR && editing ? copy.revisarYGuardar : copy.pasos[paso - 1]}</p>
                {paso === 5 && <p className="mt-1 text-[13px] text-[#68778d]">{copy.optionalInformation}</p>}
              </div>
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
            <JobTitleInput defaultValue={initialJob?.title ?? ""} error={fieldErrors.title} locale={locale} copy={copy} alCambiar={setPuesto} />
            {/* EL SERVICIO, ELEGIDO DE LA LISTA. De aquí sale a qué
                profesionales se les avisa de la vacante: deducirlo del título
                mandaría «Mecánico Diésel» también a los mecánicos industriales. */}
            {/* Un <div> y no un <label>: en Safari del iPhone tocar cualquier botón
                dentro de una etiqueta (la X, «Usar») se reenvía al primero, que
                abre el selector de servicios. */}
            <div className="block" data-campo-con-error={fieldErrors.service ? "" : undefined}>
              <span className="text-sm font-medium text-[#374151]"><RequiredLabel>{copy.service}</RequiredLabel></span>
              <div className="mt-1.5">
                <CategorySearch
                  value={servicio}
                  onChange={(id) => { setServicio(id); setDestinatarios(0); setFieldErrors((actuales) => ({ ...actuales, service: undefined })); setConCambios(true); }}
                  placeholder={copy.selectService}
                  error={fieldErrors.service}
                />
              </div>
              <SugerenciaDeServicio
                texto={puesto}
                servicioActual={servicio}
                locale={locale}
                fuente="puesto"
                onUsar={(id) => { setServicio(id); setDestinatarios(0); setFieldErrors((actuales) => ({ ...actuales, service: undefined })); setConCambios(true); }}
              />
              {creando && servicio && (
                <p className="mt-1 min-h-4 text-xs font-semibold text-[#0f7a4a]" data-destinatarios-vacante>{destinatarios > 0 ? copy.avisaremos(destinatarios, getCategoryLabel(servicio, locale)) : null}</p>
              )}
            </div>
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={2} actual={paso} className={GRUPO}>
            {porPasos ? (
              <OptionRows
                labelledBy="empleo-paso-titulo"
                dataAttr="data-opcion-empleo"
                selected={employmentType}
                options={(Object.keys(EMPLOYMENT_TYPES) as EmploymentType[]).map((value) => ({ id: value, label: employmentTypeLabel(value, locale) }))}
                onSelect={(id) => elegir(() => setEmploymentType(id))}
              />
            ) : (
              <SelectMenu label={<RequiredLabel>{copy.employmentType}</RequiredLabel>} value={employmentType} onChange={setEmploymentType} options={(Object.keys(EMPLOYMENT_TYPES) as EmploymentType[]).map((value) => ({ value, label: employmentTypeLabel(value, locale) }))} />
            )}
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={4} actual={paso} className={GRUPO}>
            {porPasos ? (
              <OptionRows
                labelledBy="empleo-paso-titulo"
                dataAttr="data-opcion-modalidad"
                selected={workplaceType}
                options={(Object.keys(WORKPLACE_TYPES) as WorkplaceType[]).map((value) => ({ id: value, label: workplaceTypeLabel(value, locale) }))}
                // Presencial e híbrido piden provincia y cantón debajo.
                onSelect={(id) => elegir(() => setWorkplaceType(id))}
              />
            ) : (
              <SelectMenu label={<RequiredLabel>{copy.workplaceType}</RequiredLabel>} value={workplaceType} onChange={setWorkplaceType} options={(Object.keys(WORKPLACE_TYPES) as WorkplaceType[]).map((value) => ({ value, label: workplaceTypeLabel(value, locale) }))} />
            )}
            {workplaceType !== "remote" && (
              <div className="sm:col-span-2">
                <span className="text-sm font-medium text-[#374151]"><RequiredLabel>{copy.location}</RequiredLabel></span>
                <div className="mt-1.5 grid gap-3 sm:grid-cols-2">
                  <SelectMenu
                    value={locationProvince}
                    onChange={(value) => { setLocationProvince(value); setLocationCanton(""); }}
                    placeholder={copy.province}
                    options={PROVINCES.map((province) => ({ value: province.id, label: province.name }))}
                  />
                  <SelectMenu
                    value={locationCanton}
                    onChange={setLocationCanton}
                    disabled={!locationProvince}
                    placeholder={copy.canton}
                    options={locationCantons.map((canton) => ({ value: canton.id, label: canton.name }))}
                  />
                </div>
                <FieldError>{fieldErrors.location}</FieldError>
              </div>
            )}
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={PASO_REVISAR} actual={paso} className={GRUPO}>
            {clientEmployer && (
              <label className="text-sm font-medium text-[#374151] sm:col-span-2">
                <RequiredLabel>{tCliente("employerName")}</RequiredLabel>
                <input name="employer_name" value={employerName} onChange={(event) => { setEmployerName(event.target.value); setFieldErrors((e) => (e.employerName ? { ...e, employerName: undefined } : e)); }} maxLength={120} autoComplete="organization" className="mt-1 block w-full rounded-lg border border-[#d1d5db] px-3 py-2.5 text-base font-normal text-[#111827] outline-none focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/20" />
                <span className="mt-1.5 block text-[13px] font-normal leading-relaxed text-[#52627a]">{tCliente("employerNameHelp")}</span>
                <FieldError>{fieldErrors.employerName}</FieldError>
              </label>
            )}
            <div className="sm:col-span-2">
              <PhoneInput
                // Obligatorio solo para un cliente; con perfil profesional, vacío significa «el de mi cuenta» (ver validar).
                label={clientEmployer ? <RequiredLabel>{copy.whatsapp}</RequiredLabel> : copy.whatsapp}
                value={whatsapp}
                onChange={(numero) => { setWhatsapp(numero); setFieldErrors((e) => (e.whatsapp ? { ...e, whatsapp: undefined } : e)); }}
                error={fieldErrors.whatsapp}
              />
              {porPasos && <p className="mt-1.5 text-[13px] leading-relaxed text-[#52627a]">{clientEmployer ? copy.notaContacto : `${copy.notaContacto} ${copy.notaContactoVacio}`}</p>}
            </div>
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={6} actual={paso} className={GRUPO}>
            <label className="text-sm font-medium text-[#374151] sm:col-span-2"><RequiredLabel>{copy.description}</RequiredLabel><textarea name="description" maxLength={5000} defaultValue={initialJob?.description ?? ""} placeholder={copy.descriptionPlaceholder} className={TEXTAREA_CLASS} /><FieldError>{fieldErrors.description}</FieldError></label>
            </GrupoDePaso>
          </div>

            <GrupoDePaso activo={porPasos} paso={3} actual={paso} className={GRUPO}>
            {porPasos ? (
              <OptionRows
                labelledBy="empleo-paso-titulo"
                dataAttr="data-opcion-experiencia"
                selected={experienceLevel}
                options={(Object.keys(EXPERIENCE_LEVELS) as ExperienceLevel[]).map((value) => ({ id: value, label: experienceLevelLabel(value, locale) }))}
                onSelect={(id) => elegir(() => setExperienceLevel(id))}
              />
            ) : (
              <SelectMenu label={<RequiredLabel>{copy.experience}</RequiredLabel>} value={experienceLevel} onChange={setExperienceLevel} options={(Object.keys(EXPERIENCE_LEVELS) as ExperienceLevel[]).map((value) => ({ value, label: experienceLevelLabel(value, locale) }))} />
            )}
            </GrupoDePaso>
            {showsDurationField && (<GrupoDePaso activo={porPasos} paso={2} actual={paso} className={GRUPO}>
            {(
              <label className="text-sm font-medium text-[#374151] sm:col-span-2">
                {copy.duration} <span className="font-normal text-[#68778d]">({copy.optional})</span>
                <input name="duration_label" maxLength={80} defaultValue={initialJob?.duration_label ?? ""} placeholder={copy.durationPlaceholder} className={FIELD_CLASS} />
              </label>
            )}
            </GrupoDePaso>)}
            <GrupoDePaso activo={porPasos} paso={6} actual={paso} className={GRUPO}>
            <EditableList title={copy.responsibilities} optional values={responsibilities} onChange={setResponsibilities} placeholder={copy.responsibilityPlaceholder} addLabel={copy.addResponsibility} optionalLabel={copy.optional} removeLabel={copy.remove} error={fieldErrors.responsibilities} />
            <EditableList title={copy.requirements} optional values={requirements} onChange={setRequirements} placeholder={copy.requirementPlaceholder} addLabel={copy.addRequirement} optionalLabel={copy.optional} removeLabel={copy.remove} error={fieldErrors.requirements} />
            <EditableList title={copy.benefits} optional values={benefits} onChange={setBenefits} placeholder={copy.benefitPlaceholder} addLabel={copy.addBenefit} optionalLabel={copy.optional} removeLabel={copy.remove} />
            </GrupoDePaso>
            <GrupoDePaso activo={porPasos} paso={7} actual={paso} className={GRUPO}>
            <PreguntasEditor value={preguntas} onChange={(v) => { setPreguntas(v); setConCambios(true); }} en={locale === "en"} />
            </GrupoDePaso>
          <GrupoDePaso activo={porPasos} paso={5} actual={paso} className={GRUPO}>
          {!porPasos && <div className="my-6 pt-6"><h2 className="font-bold">{copy.salaryAndValidity}</h2><p className="mt-1 text-xs text-[#68778d]">{copy.optionalInformation}</p></div>}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <SelectMenu id="salary-mode" campo="salary-mode" label={copy.salaryType} value={salaryMode} onChange={(mode) => { setSalaryMode(mode as typeof salaryMode); setConCambios(true); }}
                options={[{ value: "fixed", label: copy.salaryFixed }, { value: "range", label: copy.salaryRangeOption }, { value: "from", label: copy.salaryFromOption }, { value: "upto", label: copy.salaryUpToOption }]} />
            </div>
            <label className="text-sm font-medium text-[#374151]">{salaryMode === "fixed" ? copy.salaryAmount : salaryMode === "upto" ? copy.salaryUpTo : copy.salaryFrom} <span className="font-normal text-[#68778d]">({copy.optional})</span><input name="salary_min" inputMode="numeric" maxLength={String(MAX_MONEY_AMOUNT).length} defaultValue={initialJob?.salary_min ?? initialJob?.salary_max ?? ""} placeholder={salaryMode === "fixed" ? "500000" : salaryMode === "upto" ? "650000" : "450000"} className={FIELD_CLASS} />{salaryMode !== "range" ? <FieldError>{fieldErrors.salary}</FieldError> : null}</label>
            {salaryMode === "range" ? (
              <label className="text-sm font-medium text-[#374151]">{copy.salaryTo} <span className="font-normal text-[#68778d]">({copy.optional})</span><input name="salary_max" inputMode="numeric" maxLength={String(MAX_MONEY_AMOUNT).length} defaultValue={initialJob?.salary_min != null ? (initialJob?.salary_max ?? "") : ""} placeholder="650000" className={FIELD_CLASS} /><FieldError>{fieldErrors.salary}</FieldError></label>
            ) : null}
            <SelectMenu label={copy.currency} value={currency} onChange={setCurrency} options={[{ value: "CRC", label: copy.colones }, { value: "USD", label: copy.dollars }]} />
            <SelectMenu label={copy.salaryPeriod} value={salaryPeriod} onChange={setSalaryPeriod} options={(Object.keys(SALARY_PERIODS) as SalaryPeriod[]).map((value) => ({ value, label: salaryPeriodLabel(value, locale) }))} />
            <label className="text-sm font-medium text-[#374151]">{copy.openings} <span className="font-normal text-[#68778d]">({copy.optional})</span><input name="openings" type="number" min={1} max={100} defaultValue={initialJob?.openings ?? 1} className={FIELD_CLASS} /><FieldError>{fieldErrors.openings}</FieldError></label>
            <div className="text-sm font-semibold">
              {copy.deadline} <span className="font-normal text-[#68778d]">({copy.optional})</span>
              <div className="mt-1.5"><FutureDatePicker value={deadline} onChange={setDeadline} /></div>
              <p className="mt-1.5 text-xs font-normal text-[#68778d]">{copy.deadlineHelp}</p>
              <FieldError>{fieldErrors.deadline}</FieldError>
            </div>
          </div>
          <FilaInterruptor
            className={porPasos ? undefined : "mt-5"}
            titulo={copy.showSalary}
            checked={showSalary}
            disabled={!haySalario}
            onChange={(valor) => setShowSalary(valor)}
          />
          </GrupoDePaso>
          {/* Said when starting and before publishing, not in each of the eight steps. */}
          {clientEmployer
            ? (!porPasos || paso === 1 || paso === PASO_REVISAR) && <p data-empleo-cliente-revision className="mt-5 rounded-lg border border-[#cfe3ee] bg-[#f4f9fc] px-4 py-3 text-[13px] leading-relaxed text-[#32465f]">{tCliente("reviewNotice")}</p>
            : <AvisoSinVerificar professionalId={professionalId} que="empleo" />}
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
                  : <Button key="publicar" type="submit" size="lg" loading={saving} className="h-12 flex-1 sm:flex-none sm:px-8" data-pasos-publicar>{editing ? copy.saveChanges : copy.publishJob}</Button>}
              </div>
            ) : (<>
            {/* En una ventana, la salida acompaña a la acción; en la página
                propia la vuelta atrás ya está arriba. */}
            {presentation === "modal" && onCancel && (
              <Button type="button" variant="outline" size="lg" onClick={onCancel} className="hidden sm:inline-flex sm:px-6">
                {copy.cancel}
              </Button>
            )}
            <div>
              <Button type="submit" size="lg" loading={saving} className="w-full sm:w-auto sm:px-8">{editing ? copy.saveChanges : copy.publishJob}</Button>
            </div>
            </>)}
          </div>
        </form>
        <UnsavedChangesGuard dirty={conCambios && !saving} />
      </div>
    </main>
  );
}
