'use client';
import {useEffect,useState} from 'react';
import {useAuth} from '@/hooks/use-auth';

// Launch without Pro (2026-11-18): true when the signed-in account manages at least one claimed place, so the account
// menu can offer «Mi negocio» (/dashboard/negocio) to business owners who are not professionals. One GET /api/negocio
// per page load and account (shared promise); any error, 401 or 404 (directory off) → false, so the entry stays hidden.
// The answer, once known, is the first state of every later mount for the SAME account (the header remounts per
// screen): «Mi negocio» does not disappear and reappear on each navigation (docs/diseno/reglas.md §12.1).
let pending:{userId:string;promise:Promise<boolean>}|null=null;
let known:{userId:string;value:boolean}|null=null;
export function useManagesBusiness(signedIn:boolean){
 const userId=useAuth().user?.id??null;
 const [manages,setManages]=useState(()=>known!==null&&known.userId===userId?known.value:false);
 useEffect(()=>{
  if(!signedIn||!userId){pending=null;known=null;return;}
  let alive=true;
  if(pending?.userId!==userId){
   const promise=fetch('/api/negocio',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>Array.isArray(j?.places)&&j.places.length>0).catch(()=>false).then(v=>{known={userId,value:v};return v;});
   pending={userId,promise};
  }
  void pending.promise.then(v=>{if(alive)setManages(v);});
  return ()=>{alive=false;};
 },[signedIn,userId]);
 return signedIn&&manages;
}
