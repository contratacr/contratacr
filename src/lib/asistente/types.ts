import type {z} from 'zod';

/**
 * «Super IA» de ContrataCR: UN solo asistente con un registro compartido de herramientas (docs/asistente/plan.md).
 * Este archivo solo define tipos: no importa nada del servidor, así los tests de node lo cargan sin red.
 *
 * Reglas fijas para toda herramienta:
 * - El modelo solo EXTRAE argumentos (texto); nunca recibe ids de la base ni escribe nada.
 * - write=true → propose() devuelve una tarjeta «Confirmar» y NO guarda; solo apply() guarda, después de que la persona
 *   tocó «Confirmar». apply() vuelve a validar la entrada con el mismo esquema zod y vuelve a revisar el permiso.
 * - Español de Costa Rica tratando de «usted».
 */

/** Quién puede usar la herramienta. admin_pro = la misma puerta de Pro (PRO_ACCESS=admins: rol admin + TOTP). */
export type ToolAuth='public'|'signed_in'|'professional'|'admin_pro';
/** Grupo de intención: decide qué herramientas se ofrecen al modelo y qué modelo se usa (router.ts). */
export type ToolGroup='buscar'|'crear'|'negocio'|'general';
/** live = implementada; planned = esqueleto (no se ofrece al modelo). */
export type ToolStatus='live'|'planned';

/** Esquema JSON estilo OpenAI (lo que reciben los modelos de Workers AI). Use propiedades string: varios modelos abiertos fallan con uniones o null. */
export type ToolParameters={type:'object';properties:Record<string,{type:'string';description:string;enum?:readonly string[]}>;required:readonly string[]};

export type AssistantUser={id:string;isProfessional:boolean;isAdminPro:boolean};
export type ToolContext={
 locale:'es'|'en';
 /** null = visitante sin sesión. */
 user:AssistantUser|null;
 /** Fecha de Costa Rica (crToday de src/lib/pro/assistant/core.ts). */
 today:{date:string;weekday:string};
 /** Petición original (rate limits, cookies) cuando la herramienta corre en una ruta. */
 req?:Request;
};

export type CardField={label:string;value:string};
/** Tarjeta «Confirmar»: lo que la persona revisa. `input` vuelve tal cual a apply() y se valida de nuevo. */
export type ConfirmCard={tool:string;title:string;fields:CardField[];input:Record<string,unknown>;confirmLabel?:string};

export type ToolResult=
 |{kind:'answer';text:string;href?:string|null;ctaLabel?:string|null;items?:{title:string;subtitle?:string;href:string}[];/** 3 at most: what the button says and the whole message it sends. */followUps?:{label:string;text:string}[]}
 |{kind:'confirm';card:ConfirmCard}
 |{kind:'question';text:string}
 /** Un borrador para copiar (WhatsApp, reseña, CV) que no se guarda en ningún lado. */
 |{kind:'draft';title:string;text:string;copyLabel?:string;href?:string|null};

/** Un error puede traer una salida («Abrir el formulario») para terminar a mano lo que no se pudo guardar. */
export type ApplyResult={ok:true;text:string;href?:string|null;ctaLabel?:string|null}|{ok:false;error:string;href?:string|null;ctaLabel?:string|null};

export interface AssistantTool<I extends Record<string,unknown>=Record<string,unknown>>{
 /** snake_case en español, único: es el nombre que ve el modelo. */
 name:string;
 group:ToolGroup;
 /** Descripción en español para el modelo: qué hace y cuándo usarla, en una o dos oraciones. */
 description:string;
 parameters:ToolParameters;
 /** Validación del lado del servidor de lo que mandó el modelo (y de lo que vuelve en la tarjeta). */
 input:z.ZodType<I>;
 auth:ToolAuth;
 /** true = guarda algo: propose() devuelve kind:'confirm' y apply() es obligatorio. */
 write:boolean;
 status:ToolStatus;
 /** Dónde vive hoy la lógica que reutiliza (para quien la implemente). */
 backedBy?:string;
 propose(input:I,ctx:ToolContext):Promise<ToolResult>;
 apply?(input:I,ctx:ToolContext):Promise<ApplyResult>;
}
