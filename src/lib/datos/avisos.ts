/** The identifier of a notice, as avisar() works it out (notifications/avisar.ts; a test compares both): here without the rest of that file, which the engine does not carry. */
export async function idDeAviso(texto:string):Promise<string>{
 const h=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(texto))).slice(0,16);h[6]=(h[6]!&0x0f)|0x50;h[8]=(h[8]!&0x3f)|0x80;
 const x=Array.from(h,b=>b.toString(16).padStart(2,'0')).join('');return `${x.slice(0,8)}-${x.slice(8,12)}-${x.slice(12,16)}-${x.slice(16,20)}-${x.slice(20)}`;
}
