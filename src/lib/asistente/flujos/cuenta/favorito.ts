import {definirFlujo,type Datos,type Opcion} from '@/lib/asistente/flujos/tipos';
import {fold} from '@/lib/asistente/flujos/leer';
import {cuenta,NO_GUARDO,PIDE,type Cosa} from '@/lib/asistente/flujos/cuenta/servidor';
import {l,prefijo} from '@/lib/asistente/tools/crear/_comun';

/** Save or remove what is open (a profile, a business, a promotion, a job, a request), like its «Guardar» button. */
const RUTAS:[RegExp,Cosa][]=[[/\/profesionales\/([a-z0-9-]+)$/,'perfil'],[/\/negocios\/([a-z0-9-]+)$/,'negocio'],[/\/promociones\/([a-z0-9-]*[0-9a-f]{8})$/,'promocion'],[/\/empleos\/([a-z0-9-]*[0-9a-f]{8})$/,'empleo'],[/\/solicitudes\/([a-z0-9-]*[0-9a-f]{8})$/,'solicitud']];
const ACCION:Opcion[]=[{id:'guardar',es:'Guardar',en:'Save'},{id:'quitar',es:'Quitar',en:'Remove'}];
const cosaDe=(d:Datos):[Cosa,string]|null=>{const m=/^(perfil|negocio|promocion|empleo|solicitud):([a-z0-9-]{2,130})$/.exec(String(d.cosa??''));return m?[m[1] as Cosa,m[2]!]:null;};
export default definirFlujo({
 id:'favorito',interrumpe:false,
 titulo:{es:'Favoritos',en:'Favorites'},
 description:'Guardar en favoritos, o quitar de favoritos, el perfil, negocio, promoción, empleo o solicitud que la persona tiene abierto.',
 auth:'signed_in',
 empieza:new RegExp(PIDE+'(?:guard(?:ar|e|a|elo|arlo|arla|ame)|agreg\\w*|poner\\w*|ponga|quit\\w*|sac\\w*|elimin\\w*|borr\\w*|save|add|remove|delete)\\b.{0,30}\\b(?:favoritos?|fav(?:o|ou)rites?)\\b|'+PIDE+'(?:guardar|guarde|save) (?:a )?(?:este|esta|this)(?: (?:perfil|profesional|negocio|lugar|promocion|empleo|trabajo|solicitud|profile|professional|business|place|promotion|job|request))?$'),
 contexto:({path})=>{for(const [r,cosa] of RUTAS){const m=r.exec(path);if(m)return {cosa:`${cosa}:${m[1]}`};}return null;},
 campos:[
  {clave:'cosa',tipo:'texto',generado:true,etiqueta:{es:'',en:''},pregunta:{es:'',en:''},mostrar:()=>'',extraer:false},
  {clave:'accion',tipo:'opcion',etiqueta:{es:'Acción',en:'Action'},opciones:ACCION,pregunta:{es:'¿Lo guarda o lo quita?',en:'Save it or remove it?'},extraer:t=>/\b(quit\w*|sac\w*|elimin\w*|borr\w*|remove|delete)\b/.test(fold(t))?'quitar':'guardar',mostrar:()=>''},
 ],
 parameters:{type:'object',properties:{},required:[]},
 confirmar:d=>d.accion==='quitar'?{es:'Quitar de favoritos',en:'Remove from favorites'}:{es:'Guardar en favoritos',en:'Save to favorites'},
 async encabezado(d,ctx){const c=cosaDe(d),f=c?await cuenta.favorito(...c,ctx):null;return f?[{label:d.accion==='quitar'?l(ctx,'Quitar de favoritos','Remove from favorites'):l(ctx,'Guardar en favoritos','Save to favorites'),value:f.nombre}]:[];},
 async impide(d,ctx){
  const c=cosaDe(d),f=c?await cuenta.favorito(...c,ctx).catch(()=>null):null,p=prefijo(ctx),ver={href:`${p}/dashboard/profesional?tab=saved`,ctaLabel:l(ctx,'Ver mis favoritos','See my favorites')};
  if(!f)return {text:l(ctx,'Abra lo que quiere guardar (un perfil, un negocio, una promoción, un empleo o una solicitud) y dígame ahí "guardar en favoritos". Para quitar algo también puede hacerlo en Mis favoritos.','Open what you want to save (a profile, a business, a promotion, a job or a request) and tell me there "save to favorites". To remove something you can also do it in My favorites.'),...ver};
  if(f.suyo)return {text:l(ctx,'Este es su propio perfil.','This is your own profile.')};
  if(ctx.user&&d.accion&&(d.accion==='guardar')===f.guardado)return {text:f.guardado?l(ctx,`Ya tiene "${f.nombre}" en favoritos.`,`"${f.nombre}" is already in your favorites.`):l(ctx,`"${f.nombre}" no está en sus favoritos.`,`"${f.nombre}" is not in your favorites.`),...ver};
  return null;
 },
 async execute(d,ctx){
  const c=cosaDe(d)!,f=await cuenta.favorito(...c,ctx);
  if(!f||!await cuenta.guardarFavorito(c[0],f,d.accion==='guardar',ctx))return {ok:false,error:NO_GUARDO(ctx)};
  return {ok:true,text:d.accion==='guardar'?l(ctx,`Listo: "${f.nombre}" quedó en sus favoritos.`,`Done: "${f.nombre}" is in your favorites.`):l(ctx,`Listo: quitamos "${f.nombre}" de sus favoritos.`,`Done: "${f.nombre}" was removed from your favorites.`),href:`${prefijo(ctx)}/dashboard/profesional?tab=saved`,ctaLabel:l(ctx,'Ver mis favoritos','See my favorites')};
 },
 yaHecho(d,ctx){return this.execute(d,ctx);},
});
