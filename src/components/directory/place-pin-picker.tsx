'use client';
import {useEffect,useRef,useState} from 'react';
import type {Map as MapLibreMap,Marker} from 'maplibre-gl';
import {createMap,loadMapLibre,supportsWebGL} from '@/lib/maps/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';

// Map pin for a new place (shared by the team's form in /admin/directorio and «Crear mi negocio»): a click on the map
// sets the point. MapLibre loads only when this component mounts.
const CR_CENTER:[number,number]=[-84.0907,9.9281];
export function PinPicker({lat,lng,onPick,locale,hint,failed}:{lat:number|null;lng:number|null;onPick:(lat:number,lng:number)=>void;locale:string;hint:string;failed:string}){
 const box=useRef<HTMLDivElement>(null),map=useRef<MapLibreMap|null>(null),marker=useRef<Marker|null>(null),lib=useRef<typeof import('maplibre-gl')|null>(null);
 const pick=useRef(onPick);useEffect(()=>{pick.current=onPick;},[onPick]);
 const [error,setError]=useState(false);
 useEffect(()=>{
  let alive=true;
  loadMapLibre().then(m=>{
   if(!alive||!box.current)return;if(!supportsWebGL()){setError(true);return;}
   lib.current=m;
   const inst=createMap(m,box.current,{language:locale,center:CR_CENTER,zoom:8,cooperativeGestures:true});
   inst.addControl(new m.NavigationControl({showCompass:false}),'top-right');
   inst.on('click',e=>pick.current(Math.round(e.lngLat.lat*1e6)/1e6,Math.round(e.lngLat.lng*1e6)/1e6));
   map.current=inst;
  }).catch(()=>{if(alive)setError(true);});
  return ()=>{alive=false;map.current?.remove();map.current=null;};
 },[locale]);
 useEffect(()=>{
  const m=lib.current,inst=map.current;if(!m||!inst)return;
  if(lat==null||lng==null){marker.current?.remove();marker.current=null;return;}
  if(!marker.current)marker.current=new m.Marker({color:'#009FD9'}).setLngLat([lng,lat]).addTo(inst);else marker.current.setLngLat([lng,lat]);
 },[lat,lng]);
 return <div className="space-y-1">
  {error?<p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{failed}</p>
   :<div ref={box} data-admin-place-map className="h-56 w-full overflow-hidden rounded-xl border border-slate-300"/>}
  {!error&&<p className="text-xs text-slate-600">{hint}</p>}
 </div>;
}
export default PinPicker;
