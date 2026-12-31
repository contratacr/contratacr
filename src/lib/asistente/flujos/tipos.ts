import type {ArchivoDeRespuesta,CardField,EstadoDeFlujo,ToolContext,ToolParameters,ToolResult} from '@/lib/asistente/types';

/**
 * A guided flow: the assistant asks for what a form would ask, one question at a time, shows a summary and, after «Confirmar»,
 * does it. A flow is ONLY this definition; motor.ts asks, reads, corrects and validates, and herramientaDeFlujo() turns it into
 * a normal tool of the registry (same card, same «Confirmar», same server checks).
 *
 * How to add one (docs/asistente/plan.md, "Hacer cosas en la conversación"):
 *  1. src/lib/asistente/flujos/<name>.ts exporting `definirFlujo({...})`; heavy imports inside the functions (`await import()`).
 *  2. Add it to FLUJOS in flujos/registro.ts, with `empieza` (the phrases that start it).
 *  3. A test with scripts/asistente/_flujos.mjs (`conversar`).
 */
export type Texto2={es:string;en:string};
/** One row of a repeated group: the lines of a quote, the jobs of a CV. */
export type Fila=Record<string,string>;
/** Everything is text (ids, ISO dates, plain digits), a list of texts (files, lists) or rows. */
export type Valor=string|string[]|Fila[];
export type Datos=Record<string,Valor>;
export type Opcion={id:string;es:string;en:string;/** Other ways to say it, without accents. */alias?:string[]};

export type TipoDeCampo=
 |'texto'      // free text, kept as written
 |'opcion'     // one of `opciones` → its id
 |'categoria'  // a service of the catalogue → its id
 |'zona'       // «canton:sj-es» or «provincia:sj» (see `precision`)
 |'fecha'      // AAAA-MM-DD, today or later
 |'monto'      // colones, digits only
 |'numero'     // digits only
 |'telefono'|'correo'
 |'lista'      // several short texts, separated by commas or lines → string[]
 |'archivo'    // urls already uploaded by the chat (`subida`) → string[]
 |'grupo';     // rows with their own `campos`, asked one by one until the person says there are no more → Fila[]

export type Campo={
 clave:string;
 tipo:TipoDeCampo;
 /** Short name: the summary line and «Cambiar <etiqueta>». */
 etiqueta:Texto2;
 pregunta:Texto2|((datos:Datos,ctx:ToolContext)=>Texto2);
 opciones?:readonly Opcion[]|((datos:Datos,ctx:ToolContext)=>readonly Opcion[]|Promise<readonly Opcion[]>);
 /** opcion: several can be chosen; the value is their ids joined by commas. `solas`: the ones that do not combine. */
 varias?:boolean;solas?:readonly string[];
 /** Other names a correction uses for it («cambiar el precio»). */
 alias?:readonly string[];
 /** Tappable examples for an open answer; each is sent as written. */
 sugerencias?:readonly Texto2[]|((datos:Datos)=>readonly Texto2[]);
 /** Default true. Optional ones are asked once and can be skipped («Omitir»). */
 obligatorio?:boolean;
 /** false = this question does not apply with what is known so far (its answer is dropped if there was one). */
 aplica?:(datos:Datos,ctx:ToolContext)=>boolean;
 /** Asked only once there is a session (a photo upload); a visitor is asked for it after signing in. */
 conSesion?:boolean;
 /** Value from the account (name, WhatsApp). Not asked when it exists; it is in the summary and can be changed. */
 /** `deLaCuenta` also works without an account (it comes from the open page, not from the person). */
 deLaPagina?:boolean;
 deLaCuenta?:(ctx:ToolContext,datos:Datos)=>Promise<Valor|null>;
 /** Own reader for a direct answer; null = not understood. Without it, the reader of the type. */
 leer?:(texto:string,ctx:ToolContext,datos:Datos)=>Valor|null|Promise<Valor|null>;
 /** Finds this fact inside a longer message, with high precision; false = never look for it there. */
 extraer?:false|((texto:string,ctx:ToolContext,datos:Datos)=>Valor|null|Promise<Valor|null>);
 /** Never asked: preparar() or corregir() writes it (the text of a letter). It is in the summary and can be changed. */
 generado?:boolean;
 /** Not asked: it has a usual value. It is taken when the person says it, and «cambiar <etiqueta>» still works. */
 callado?:boolean;
 /** The same rule as the form. Runs when answered and again before saving. Returns what is wrong, or null. */
 validar?:(valor:Valor,datos:Datos,ctx:ToolContext)=>Texto2|null;
 mostrar?:(valor:Valor,ctx:ToolContext,datos:Datos)=>string;
 /** What to say when the answer was not understood. Default: the one of the type. */
 noEntendi?:Texto2;
 /** Required and left waiting: what it takes, said with it («mínimo ₡100»). */
 alPausar?:Texto2;
 /** The answer may carry others («45 mil, mañana»): the rest of the message is read too, however short. */
 conOtros?:boolean;
 /** Required, but asked twice without an answer: what the rest of the answers already say. It is in the summary and can be changed. */
 porDefecto?:(datos:Datos,ctx:ToolContext)=>Valor|null;
 /** false = never filled by the model from the first message: a note or a message to a client is only what the person says for it. */
 delModelo?:boolean;
 /** The answer talks about something else that the flow also needs: where it goes, and if this question is then done. */
 desvio?:(texto:string,ctx:ToolContext,datos:Datos)=>{datos:Datos;omitir?:boolean}|null;
 /** grupo: the whole row said while one part of it was asked («chofer en Dos Pinos de 2018 a 2023» at «¿en qué lugar?»). */
 filaEntera?:(texto:string,fila:Fila,ctx:ToolContext)=>Fila|null;
 /** grupo: the answer to the part being asked, when the rules are sure of it: the model does not read it. */
 seguro?:(texto:string,fila:Fila,ctx:ToolContext)=>Fila|null;
 /** With `entero`: `desvio` (or the reader of a phone or an e-mail) is enough for this answer; the model does not read it. */
 sinModelo?:boolean;
 max?:number;min?:number;
 /** zona: the smallest detail needed. Default 'provincia'. */
 precision?:'provincia'|'canton';
 /** archivo: which existing upload the chat uses. */
 subida?:'solicitud'|'promocion';
 maxArchivos?:number;
 /** texto: the model may write it from what the person said (a description). Without it, the words must be theirs. */
 redactar?:boolean;
 /** What the button that skips it says; without it, «Omitir». */
 saltar?:Texto2;
 /** What to say when the person asks what the question means. */
 ayuda?:Texto2;
 /** grupo: true = these rows still miss something the next question asks for; «¿agrega otra?» waits. */
 sigue?:(filas:Fila[])=>boolean;
 /** grupo: what has to be said about the rows just read («the quote is in colones»). */
 aviso?:(texto:string)=>Texto2|null;
 /** grupo: the fields of a row, and the question after each complete one. */
 campos?:readonly Campo[];
 otra?:Texto2;
 /** For the model: what this is, in Spanish. Default: the question. */
 paraElModelo?:string;
};

export type Hecho=
 |{ok:true;text:string;href?:string|null;ctaLabel?:string|null;archivo?:ArchivoDeRespuesta;/** What changed in the data on saving: the id of the document (see `documento`). */datos?:Datos}
 |{ok:false;error:string;href?:string|null;ctaLabel?:string|null;/** Fields to ask again. */campos?:string[];/** The normal form, already filled, for what cannot be finished here. */borrador?:{tipo:'proyecto'|'empleo'|'promocion'|'cotizacion';datos:unknown}};

/** What an answer said, read knowing the question and everything already noted (see `lector`). */
export type Lectura={datos:Datos;/** Questions the person has nothing for. */omitidos?:readonly string[];/** Does not know what was asked. */noSabe?:boolean;/** Has finished. */listo?:boolean;/** It is not about this. */otra?:boolean;/** grupo: straight to what is next, without asking for another row. */avanza?:boolean;aviso?:Texto2};
/** The document as it is after reading everything the person wrote (see `entero`). */
export type Entero={datos:Datos;/** The last message calls it off. */cancelar?:boolean;/** The last message is about something else. */otra?:boolean;/** The model did not answer: `datos` only remembers the message. */sinLeer?:boolean;aviso?:Texto2};
export type Reglas={datos:Datos;aviso?:Texto2;/** Next: the same open question, «another one?» of this list, or whatever is missing. */sigue?:'igual'|{otra:string};/** Skipped before, and asked again. */reabre?:string;/** Said that they have none («sin estudios»): not asked. */omite?:string[]};
export type Flujo={
 /** snake_case, unique: also the name of the tool. */
 id:string;
 titulo:Texto2;
 /** For the model, in Spanish: what it does and when to use it. */
 description:string;
 /** Who can finish it. Anyone can answer the questions; the session is asked for at the end. */
 auth:'public'|'signed_in'|'professional';
 campos:readonly Campo[]|((datos:Datos,ctx:ToolContext)=>readonly Campo[]|Promise<readonly Campo[]>);
 /** On the summary, or after it is done: a change said in free words («las tomas a 18 mil»). null = it was not a change. */
 corregir?:(texto:string,datos:Datos,ctx:ToolContext)=>Datos|null|Promise<Datos|null>;
 /** Facts of the person said at any question («me llamo…», «vivo en…»): where they go. null = the message is the answer. `clave` is
  *  the field being asked. */
 siempre?:(texto:string,datos:Datos,ctx:ToolContext,clave:string)=>{datos:Datos;/** What to say instead of «Anotado». */aviso?:Texto2}|null|Promise<{datos:Datos;aviso?:Texto2}|null>;
 /** Reads an open answer with the model, with the question and what is noted. null = the rules read it. */
 lector?:(texto:string,donde:{datos:Datos;pregunta:string;clave?:string},ctx:ToolContext)=>Promise<Lectura|null>;
 /** Reads the WHOLE conversation at each message and returns every answer of the document. null = the rest of the engine reads the message. */
 entero?:(texto:string,donde:{datos:Datos;pregunta:string},ctx:ToolContext)=>Promise<Entero|null>;
 /** Said at any moment, also after it is done, and read by the rules alone («en inglés», «no, es la Latina» on the summary). `campo` is the
  *  field being asked. `texto`: the message says more, and this is what the rest of the engine reads instead of it. */
 directa?:(texto:string,datos:Datos,ctx:ToolContext,donde:{campo:string|null;hecho:boolean})=>{datos:Datos;aviso?:Texto2;texto?:string}|null;
 /** What can be tapped under the summary. */
 chipsDeResumen?:(datos:Datos,ctx:ToolContext)=>readonly Texto2[];
 /** With `entero`: an answer the model did not read, added to the conversation it will read next time. */
 apunta?:(texto:string,datos:Datos,pregunta:string)=>Datos;
 /** The person said it is ready with something still open: what is theirs stands, and what is missing is said in the document. Nothing is invented. */
 alCerrar?:(datos:Datos,ctx:ToolContext)=>Datos;
 /** With `entero`: optional fields still worth asking, once each. The others are left out in silence. */
 pide?:readonly string[];
 /** A message the rest of the engine would read wrong: if `entero` does not answer, it stays noted and nothing else reads it. */
 soloEntero?:(texto:string,datos:Datos)=>boolean;
 /** With `entero`: what the rules alone are sure of when the model does not answer (dollars, a name next to a position, «the phone is
  *  wrong»). null = the rest of the engine reads the message. */
 reglas?:(texto:string,datos:Datos,ctx:ToolContext,donde:{clave:string|null;fila:Fila|null;/** The row of the list that `fila` completes. */indice?:number;otra:boolean;inicio:boolean})=>Reglas|null|Promise<Reglas|null>;
 /** Hidden answers of `reglas` that wait for a clarification: once the model reads the conversation they are not needed. */
 deReglas?:readonly string[];
 /** Which messages `lector` reads, when it is not every open answer. */
 lectorPara?:(texto:string,clave:string,datos:Datos)=>boolean;
 /** After every turn: what must not be lost from the data of before. null = the new data is fine. */
 conserva?:(antes:Datos,despues:Datos,texto:string)=>Datos|null;
 /** The text field that keeps details that answer no question («son 3 cuartos y la sala»). */
 notas?:string;
 /** Once nothing is missing, before the summary (writes the letter). Runs again only if the answers changed; the fields it
  *  writes are `generado`. Without a model it returns the plain version or the same data. */
 preparar?:(datos:Datos,ctx:ToolContext)=>Promise<Datos>;
 /** The record this conversation already saved: `datos[campo]` is its id. With it, a later change saves on the same record.
  *  The id comes from the browser: `esSuyo` checks it belongs to the account, on every turn and before saving. */
 documento?:{campo:string;esSuyo:(id:string,ctx:ToolContext)=>Promise<boolean>};
 /** First lines of the summary (who it is for). */
 encabezado?:(datos:Datos,ctx:ToolContext)=>CardField[]|Promise<CardField[]>;
 /** What the screen where the chat is open already says (this profile, this job). `campos` must have those keys. */
 contexto?:(donde:{path:string;slug:string|null})=>Datos|null;
 /** Lines of the summary after the answers (what happens on «Confirmar»). */
 review?:(datos:Datos,ctx:ToolContext)=>CardField[]|Promise<CardField[]>;
 confirmar:Texto2|((datos:Datos,ctx:ToolContext)=>Texto2);
 /** Something that stops it before asking anything («this category does not take requests»). */
 impide?:(datos:Datos,ctx:ToolContext)=>Promise<{text:string;href?:string;ctaLabel?:string}|null>;
 /** Does it, through the same endpoint or function as the form. Data arrives already validated. */
 execute(datos:Datos,ctx:ToolContext):Promise<Hecho>;
 /** The same «Confirmar» arrived again (the first answer was lost): what it already made, if it can be found. Flows with
  *  `documento` do not need it: they save on the same record. */
 yaHecho?:(datos:Datos,ctx:ToolContext)=>Promise<Hecho|null>;
 /** With it there is no summary and nothing is saved: once nothing is missing, this is the answer and the flow ends. */
 resultado?:(datos:Datos,ctx:ToolContext)=>Promise<ToolResult>;
 /** What `preparar` is doing, while the person waits: «Redactando su carta...». */
 trabajando?:Texto2;
 /** Phrases that start it (folded: no accents, lower case, single spaces). */
 empieza:RegExp;
 /** false = its phrases («cambiar el precio») are also a correction inside another flow: it only starts outside one. */
 interrumpe?:boolean;
 /** The screen of abrir_herramienta.ts this flow replaces («cv», «cotizacion»): what opened it now starts the flow. */
 pantalla?:string;
 parameters?:ToolParameters;
};
export const definirFlujo=(f:Flujo):Flujo=>{
 if(!/^[a-z][a-z0-9_]{2,40}$/.test(f.id))throw Error('nombre de flujo inválido: '+f.id);
 return f;
};
export type {ArchivoDeRespuesta,EstadoDeFlujo};
