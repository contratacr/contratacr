/** Titles written by the database («Obra — Cuota 4 de 7 · vence 2026-12-21») shown the way a person writes them: short dates, no long dash. */
export function readableTitle(text:string,en=false):string{
 return text.replace(/\s—\s/g,': ').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,(iso)=>{const day=new Date(iso+'T12:00:00Z');return Number.isNaN(day.getTime())?iso:new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'UTC'}).format(day);});
}
