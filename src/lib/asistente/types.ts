import type {Seguimiento} from '@/lib/asistente/seguimientos';
import type {Busqueda} from '@/lib/asistente/memoria';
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
 /** Language of the app where the chat is open: a document starts in it. Without it, `locale`. */
 idiomaApp?:'es'|'en';
 /** null = visitante sin sesión. */
 user:AssistantUser|null;
 /** Fecha de Costa Rica (crToday de src/lib/pro/assistant/core.ts). */
 today:{date:string;weekday:string};
 /** What the person said in the turns before this one: a price is of the job they told, not of another (round 50). */
 contado?:string;
 /** This message as it was written: «by the hour» is asked of the price even when no job is named in it. */
 pregunta?:string;
 /** Petición original (rate limits, cookies) cuando la herramienta corre en una ruta. */
 req?:Request;
 /** One model call with the flow's own instructions, under the daily limit; null = no model, limit reached or an answer that
  *  `validar` refuses. The flow must work without it. */
 ia?:<T>(prompt:{system:string;user:string},maxTokens:number,validar:(json:unknown)=>T|null)=>Promise<T|null>;
 /** Searches have their own limit (route): true = over it. */
 frenoDeBusqueda?:(tool:string)=>Promise<boolean>;
 /** true only the first time a key is used by this account (24 h): a repeated «Confirmar» does not save twice. */
 unaVez?:(clave:string)=>Promise<'nueva'|'repetida'|'sin_respuesta'>;
};

/** Where a guided flow is (src/lib/asistente/flujos). It travels with the conversation, in the browser: the server keeps nothing
 *  and validates everything again on each turn. */
export type EstadoDeFlujo={
 id:string;
 datos:Record<string,string|string[]|Record<string,string>[]>;
 /** The field being asked; null = the summary is on screen. */
 campo:string|null;
 /** The language the person started it in: a short answer («cashier») does not change it. */
 idioma?:'es'|'en';
 /** Optional fields the person skipped. */
 omitidos:string[];
 /** The row being filled when `campo` is a group. */
 fila?:Record<string,string>|null;
 /** The assistant asked «¿Agregar otra?». */
 otra?:boolean;
 /** `fila` corrects this row of the group instead of adding one. */
 indice?:number;
 /** «Cambiar experiencia»: which row, and what of it, is being asked. */
 cual?:boolean;
 /** How many times each question was asked: never more than twice. */
 veces?:Record<string,number>;
 /** Questions left for the end because the person went on with something else. */
 despues?:string[];
 /** Asked twice without an answer: the flow waits and the chat goes on. */
 pausa?:boolean;
 /** One per summary: the server does each one only once (a double tap, a repeated request). */
 clave?:string;
 /** Already done: the data stay so that «cambie el precio» changes that same record. */
 hecho?:boolean;
 /** What preparar() was run with, and the fields it wrote. */
 preparado?:{huella:string;claves:string[]};
 /** The document as it was before the last change made on its summary: «déjelo como estaba». */
 anterior?:Record<string,unknown>;
};
/** What a question of a flow needs on screen besides its text. */
export type PedidoDeFlujo={estado:EstadoDeFlujo;subida?:{campo:string;tipo:'solicitud'|'promocion';max:number};/** What the assistant does with the answer, said only while it is really taking long. */trabajando?:string};
/** A file made by an action: a url, or a generator that runs in the browser (src/components/asistente/archivos.ts). */
export type ArchivoDeRespuesta={name:string;mime:string;url?:string;generar?:{tipo:string;datos:unknown}};
/** A tappable answer: what the button says and the message it sends. */
export type Chip={label:string;text:string};

export type CardField={label:string;value:string};
/** Tarjeta «Confirmar»: lo que la persona revisa. `input` vuelve tal cual a apply() y se valida de nuevo. */
export type ConfirmCard={tool:string;title:string;fields:CardField[];input:Record<string,unknown>;confirmLabel?:string;/** Nothing is missing but the session: the button signs the person in and the draft waits. */pideSesion?:boolean;flujo?:EstadoDeFlujo;trabajando?:string;/** What can be tapped under the summary («En inglés»): each is sent as a message. */chips?:Chip[]};

export type ToolResult=
 |{kind:'answer';/** The need this answer was about, said in one line: the chat sends it back as what the person asked. */hilo?:string;text:string;href?:string|null;ctaLabel?:string|null;items?:{title:string;subtitle?:string;href:string}[];/** 3 at most: what the button says and the whole message it sends. */followUps?:Seguimiento[];/** What this answer covered (seguimientos.ts): it is not offered again. */hecho?:string[];/** The search behind this list and the one it talked about (memoria.ts): the chat sends them back. */busqueda?:Busqueda;foco?:string}
 |{kind:'confirm';card:ConfirmCard}
 |{kind:'question';text:string;chips?:(string|Chip)[];flujo?:PedidoDeFlujo;/** The need it asks about, when the message already gave the area. */busqueda?:Busqueda}
 /** Un borrador para copiar (WhatsApp, reseña, CV) que no se guarda en ningún lado. */
 |{kind:'draft';title:string;text:string;copyLabel?:string;href?:string|null};

/** Un error puede traer una salida («Abrir el formulario») para terminar a mano lo que no se pudo guardar. */
export type ApplyResult={ok:true;text:string;href?:string|null;ctaLabel?:string|null;archivo?:ArchivoDeRespuesta;/** A flow that can be changed after it is done. */flujo?:EstadoDeFlujo}|{ok:false;error:string;href?:string|null;ctaLabel?:string|null;/** What to ask next so it can be done. */siguiente?:ToolResult;/** New key for trying the same summary again. */clave?:string;/** What the normal form needs to open already filled (src/lib/borrador-sin-sesion.ts). */borrador?:{tipo:'proyecto'|'empleo'|'promocion'|'cotizacion';datos:unknown}};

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
 /** Stricter permission to apply than to propose: a guided flow collects first and asks for the session at the end. */
 authParaAplicar?:ToolAuth;
 /** true = guarda algo: propose() devuelve kind:'confirm' y apply() es obligatorio. */
 write:boolean;
 status:ToolStatus;
 /** Dónde vive hoy la lógica que reutiliza (para quien la implemente). */
 backedBy?:string;
 propose(input:I,ctx:ToolContext):Promise<ToolResult>;
 apply?(input:I,ctx:ToolContext):Promise<ApplyResult>;
}
