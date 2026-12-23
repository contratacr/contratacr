// Talks to a guided flow like the chat does: keeps the state of the last question or summary and sends it back.
export function conversar(motor,flujo,ctx,opciones={}){
 let estado=null,ultima=null;
 const tomar=r=>{ultima=r;estado=r?.kind==='confirm'?r.card.flujo:r?.flujo?.estado??estado;return r;};
 return {
  get estado(){return estado;},get ultima(){return ultima;},ctx,
  async abre(texto,datos){return tomar(await motor.iniciar(flujo,texto,ctx,{...opciones,datos}));},
  async dice(texto,extra={}){
   const t=await motor.turno(flujo,JSON.parse(JSON.stringify(estado)),texto,ctx,{...opciones,...extra});
   if(t.via==='flujo'||t.via==='cancelado')tomar(t.result);
   if(t.via==='duda')ultima=t.pregunta;
   return t;
  },
  async confirma(registry){
   const r=await registry.applyConfirmed({tool:ultima.card.tool,input:JSON.parse(JSON.stringify(ultima.card.input))},ctx);
   if(r.siguiente)tomar(r.siguiente);else if(r.flujo)estado=r.flujo;
   return r;
  },
 };
}
export const hoy={date:'2026-12-22',weekday:'martes'};
export const valorDe=(r,etiqueta)=>r.card.fields.find(f=>f.label===etiqueta)?.value;
