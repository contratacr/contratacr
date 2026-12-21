'use client';
import {useEffect,useState} from 'react';
import {Link} from '@/i18n/navigation';
import {placeSectionById} from '@/lib/directory/place-verticals';

// 2026-12-21: «Buscar negocio» in /admin/directorio. Finds a business by name (GET /api/admin/directorio?queue=places)
// and shows its section, status, claim, verification and active managers, with links to the public page
// (/negocios/<slug>) and to the manager's account in the admin. Read only: decisions stay in the review queue below.

type Manager={userId:string;role:string;name:string|null;email:string|null};
type Place={id:string;slug:string;name:string;vertical_id:string;status:string;claim_status:string;verification_level:string;locality:string|null;
 admin_area_1:string|null;admin_area_2:string|null;rating_avg:number|null;rating_count:number;updated_at:string;managers:Manager[]};
const STATUS:Record<string,string>={draft:'Borrador',published:'Publicado',hidden:'Oculto',closed_permanently:'Cerrado definitivamente',removed:'Retirado'};
const CLAIM:Record<string,string>={unclaimed:'Sin reclamar',claim_pending:'Reclamo en trámite',claimed:'Reclamado por su dueño',disputed:'Reclamo en disputa'};
const VERIFICATION:Record<string,string>={unverified:'Sin verificar',imported:'Datos importados',claimed:'Reclamado',verified:'Verificado',license_verified:'Permiso verificado'};
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';

export function AdminPlaceSearch(){
 const [text,setText]=useState(''),[query,setQuery]=useState('');
 const [items,setItems]=useState<Place[]|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(query.length<2)return;
  let alive=true;
  fetch('/api/admin/directorio?'+new URLSearchParams({queue:'places',q:query}),{cache:'no-store'})
   .then(r=>r.json().then(j=>({ok:r.ok,j})))
   .then(({ok,j})=>{if(!alive)return;setLoading(false);if(ok)setItems((j as {items:Place[]}).items);else{setItems(null);setError('No se pudo buscar. Intente de nuevo.');}})
   .catch(()=>{if(alive){setLoading(false);setItems(null);setError('No se pudo buscar. Intente de nuevo.');}});
  return ()=>{alive=false;};
 },[query]);
 const submit=(e:React.FormEvent)=>{e.preventDefault();const q=text.trim();if(q.length<2){setError('Escriba al menos 2 letras del nombre.');return;}setError('');if(q===query)return;setLoading(true);setQuery(q);};
 return <section className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-4 text-[#162543] sm:p-5" data-admin-place-search>
  <div>
   <h2 className="text-base font-bold">Encontrar un negocio</h2>
   <p className="text-sm text-slate-700">Busque una ficha por su nombre para ver su estado, si tiene dueño y quién la administra.</p>
  </div>
  <form onSubmit={submit} className="flex flex-wrap gap-2" role="search">
   <label className="sr-only" htmlFor="admin-place-search">Nombre del negocio</label>
   <input id="admin-place-search" value={text} onChange={e=>setText(e.target.value)} placeholder="Nombre del negocio" maxLength={80}
    className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base text-[#162543]"/>
   <button type="submit" disabled={loading} className={`inline-flex min-h-11 items-center justify-center rounded-full bg-[#162543] px-4 text-sm font-semibold text-white disabled:opacity-50 ${ring}`}>{loading?'Buscando…':'Buscar negocio'}</button>
  </form>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {items&&!loading&&(items.length===0
   ?<p className="text-sm text-slate-700">No hay negocios con ese nombre.</p>
   :<ul className="divide-y divide-[#eef2f6]">{items.map(p=>{
     const where=[p.locality,p.admin_area_2,p.admin_area_1].filter(Boolean).join(', ');
     return <li key={p.id} className="space-y-1 py-3 text-sm" data-admin-place-row>
      <a href={`/negocios/${p.slug}`} target="_blank" rel="noopener noreferrer" className={`break-words font-semibold underline underline-offset-2 ${ring}`}>{p.name}</a>
      <p className="break-words text-slate-700">{[placeSectionById(p.vertical_id)?.nameEs??p.vertical_id,where].filter(Boolean).join(' · ')}</p>
      <p className="break-words text-slate-700">{[STATUS[p.status]??p.status,CLAIM[p.claim_status]??p.claim_status,VERIFICATION[p.verification_level]??p.verification_level,
       p.rating_count>0?`${Number(p.rating_avg).toFixed(1)} ★ (${p.rating_count} ${p.rating_count===1?'reseña':'reseñas'})`:'Sin reseñas'].join(' · ')}</p>
      {p.managers.length>0&&<p className="break-words text-slate-700">Administra: {p.managers.map((m,i)=><span key={m.userId}>{i>0?', ':''}<Link href={`/admin/usuarios/${m.userId}`} className={`underline underline-offset-2 ${ring}`}>{m.name||m.email||'Cuenta sin nombre'}</Link>{m.role==='owner'?' (dueño)':' (encargado)'}</span>)}</p>}
     </li>;})}</ul>)}
 </section>;
}
