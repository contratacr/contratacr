import {floorPlanObj} from './floor-walk';
import type {FloorPlanContent} from './floor-plan';

/**
 * Row 64 (2026-11-29): binary glTF 2.0 (.glb) of the extruded floor plan — the standard format of web and mobile 3D and
 * AR viewers (Android Scene Viewer, Windows 3D Viewer, Blender, any glTF viewer). Built from the same geometry as the
 * OBJ export (metres, Y up), without dependencies: one mesh, one neutral material, triangle indices (uint32).
 * Faces are written double-sided so the walls read correctly from inside a room.
 */
export function floorPlanGlb(plan:{name:string;unit:'m'|'ft';content:FloorPlanContent}):Uint8Array{
 const positions:number[]=[],indices:number[]=[];
 for(const line of floorPlanObj(plan).split('\n')){
  if(line.startsWith('v ')){const [,x,y,z]=line.split(' ');positions.push(Number(x),Number(y),Number(z));}
  else if(line.startsWith('f ')){const ids=line.slice(2).trim().split(/\s+/).map(v=>Number(v)-1);for(let i=1;i<ids.length-1;i++)indices.push(ids[0]!,ids[i]!,ids[i+1]!);}
 }
 const count=positions.length/3,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<count;i++)for(let a=0;a<3;a++){const v=positions[i*3+a]!;if(v<min[a]!)min[a]=v;if(v>max[a]!)max[a]=v;}
 if(!count){min.fill(0);max.fill(0);}
 const posBytes=count*12,idxBytes=indices.length*4,bin=new ArrayBuffer(posBytes+idxBytes),view=new DataView(bin);
 positions.forEach((v,i)=>view.setFloat32(i*4,v,true));indices.forEach((v,i)=>view.setUint32(posBytes+i*4,v,true));
 const json={asset:{version:'2.0',generator:'ContrataCR floor plan'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:plan.name.slice(0,80)||'Plano'}],
  meshes:[{name:'plan',primitives:[{attributes:{POSITION:0},indices:1,material:0,mode:4}]}],
  materials:[{name:'neutral',doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[0.86,0.88,0.9,1],metallicFactor:0,roughnessFactor:0.9}}],
  buffers:[{byteLength:bin.byteLength}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:posBytes,target:34962},{buffer:0,byteOffset:posBytes,byteLength:idxBytes,target:34963}],
  accessors:[{bufferView:0,componentType:5126,count,type:'VEC3',min,max},{bufferView:1,componentType:5125,count:indices.length,type:'SCALAR'}]};
 const pad=(n:number)=>(4-n%4)%4;
 const jsonRaw=new TextEncoder().encode(JSON.stringify(json)),jsonLen=jsonRaw.length+pad(jsonRaw.length),binLen=bin.byteLength+pad(bin.byteLength);
 const total=12+8+jsonLen+8+binLen,out=new Uint8Array(total),dv=new DataView(out.buffer);
 dv.setUint32(0,0x46546c67,true);dv.setUint32(4,2,true);dv.setUint32(8,total,true);
 dv.setUint32(12,jsonLen,true);dv.setUint32(16,0x4e4f534a,true);out.set(jsonRaw,20);out.fill(0x20,20+jsonRaw.length,20+jsonLen);
 const b=20+jsonLen;dv.setUint32(b,binLen,true);dv.setUint32(b+4,0x004e4942,true);out.set(new Uint8Array(bin),b+8);
 return out;
}
