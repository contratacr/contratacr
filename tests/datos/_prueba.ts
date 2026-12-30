import {argumentos,columnas,type Area,type Fila,type Tabla} from '../../src/lib/datos/tipos';
import {Falla} from '../../src/lib/datos/errores';
import {misFichas,retirados} from '../../src/lib/datos/fuera';

// An area that only the tests have (its tables in Postgres and in D1: _prueba.sql.mjs): every kind of column, rules by person, a parent with children, something encrypted and a quota.
const mia=(q:{persona:string|null})=>({owner_id:q.persona});
// As the grants of _prueba.sql.mjs.
const todo={select:true,insert:true,update:true,delete:true} as const,abierta={anon:todo,authenticated:todo,service_role:todo};
export const padre:Tabla={permisos:abierta,
 nombre:'zz_padre',en:'datos_zz_padre',clave:['id'],
 columnas:columnas('id:uuid owner_id:uuid nombre:texto? estado:texto activo:si cuota:entero usados:entero monto:numero? datos:json etiquetas:lista dia:dia? visto:hora? correo:texto? codigo:texto? created_at:hora'),
 unicas:{zz_padre_codigo_key:['codigo']},selladas:['correo','codigo'],huellas:['codigo'],
 pone:{estado:()=>'abierto',activo:()=>true,cuota:()=>5,usados:()=>0,datos:()=>({}),etiquetas:()=>[],created_at:x=>x.ahora},
 relaciones:[{tabla:'zz_hija',aqui:'id',alla:'padre_id',uno:false,llave:'zz_hija_padre_id_fkey',alBorrar:'borra'},{tabla:'zz_nota',aqui:'id',alla:'padre_id',uno:false,llave:'zz_nota_padre_id_fkey',alBorrar:'borra'},{tabla:'zz_clave',aqui:'id',alla:'padre_id',uno:false,llave:'zz_clave_padre_id_fkey',alBorrar:'borra'}],
 lee:mia,escribe:mia,revisa:f=>Number(f.usados)>Number(f.cuota)?'zz_padre_cupo':null,
};
export const hija:Tabla={permisos:abierta,
 nombre:'zz_hija',en:'datos_zz_hija',clave:['id'],auto:'id',columnas:columnas('id:grande padre_id:uuid texto:texto orden:entero?'),unicas:{zz_hija_padre_id_texto_key:['padre_id','texto']},
 relaciones:[{tabla:'zz_padre',aqui:'padre_id',alla:'id',uno:true,llave:'zz_hija_padre_id_fkey'}],lee:()=>true,
};
const VE=['id','padre_id','owner_id','texto','visible','orden','ficha_id'] as const;
/** Some columns are only of the site, and its rules look at another table. */
export const nota:Tabla={
 nombre:'zz_nota',en:'datos_zz_nota',clave:['id'],columnas:columnas('id:entero padre_id:uuid owner_id:uuid texto:texto(12) visible:si orden:corto? precio:numero(6,2)? secreto:texto? grande:grande? ficha_id:entero?'),pone:{visible:()=>false},
 permisos:{anon:{select:['id','texto','visible']},authenticated:{select:VE,insert:VE,update:['texto','visible','orden']},service_role:todo},
 lee:q=>q.rol==='anon'?{$y:[{visible:true},{$es:['orden','llena']}]}:{$o:[{visible:true},{owner_id:q.persona},{$hay:{tabla:'zz_padre',une:{id:'padre_id'},y:{owner_id:q.persona}}}]},
 escribe:(q,que)=>q.rol!=='authenticated'?false:que==='insert'?{$y:[mia(q),{$hay:{tabla:'zz_padre',une:{id:'padre_id'},y:{owner_id:q.persona}}}]}:{$y:[mia(q),{$o:[{$es:['orden','nula']},{$es:['orden','<',100]}]},{$no:{$es:['texto','=','no']}}]},
 relaciones:[{tabla:'zz_padre',aqui:'padre_id',alla:'id',uno:true,llave:'zz_nota_padre_id_fkey'},{tabla:'zz_ficha',aqui:'ficha_id',alla:'id',uno:true,llave:'zz_nota_ficha_id_fkey'}],
};
export const ficha:Tabla={permisos:abierta,
 nombre:'zz_ficha',en:'datos_zz_ficha',clave:['id'],columnas:columnas('id:entero professional_id:uuid client_id:uuid? employer_id:uuid?'),
 // "It is not taken down" and "it is of my public profile": both are asked of Supabase.
 sabe:async(x,q)=>({retiradas:await retirados(x,'professional'),mias:await misFichas(x,q)}),lee:(_,s)=>({$no:{$es:['professional_id','en',s.retiradas]}}),escribe:(q,que,s)=>q.rol==='authenticated'&&que!=='delete'&&{$es:['professional_id','en',s.mias]},
 relaciones:[{tabla:'professionals',aqui:'professional_id',alla:'id',uno:true,llave:'zz_ficha_professional_id_fkey'},{tabla:'profiles',aqui:'client_id',alla:'id',uno:true,llave:'zz_ficha_client_id_fkey'},{tabla:'employer_profiles',aqui:'employer_id',alla:'id',uno:true,llave:'zz_ficha_employer_id_fkey'}],
};
/** Something encrypted in a row whose key is of two columns. */
export const clave:Tabla={permisos:{service_role:{select:true,insert:true,update:true,delete:true}},
 nombre:'zz_clave',en:'datos_zz_clave',clave:['padre_id','cual'],columnas:columnas('padre_id:uuid cual:texto nota:texto? respuestas:json?'),selladas:['nota','respuestas'],
 relaciones:[{tabla:'zz_padre',aqui:'padre_id',alla:'id',uno:true,llave:'zz_clave_padre_id_fkey'}],
};
export const prueba:Area={nombre:'prueba',tablas:[padre,hija,ficha,nota,clave],funciones:{
 zz_lista:{args:argumentos('p_min:entero'),pueden:['service_role'],filas:columnas('id:grande texto:texto orden:entero?'),lee:async(x,{p_min})=>(await x.db.prepare('select id,texto,orden from datos_zz_hija where id>=?1 order by id').bind(p_min).all<Fila>()).results},
 // As a function with `for update`: takes `p_n` of the quota, or says that it is full; it gives a notice.
 zz_toma:{args:argumentos('p_id:uuid p_n:entero p_quien:texto?'),pueden:['service_role','authenticated'],escribe:async(c,{p_id,p_n,p_quien})=>{
  const p=await c.una(padre,{id:p_id});if(!p)throw new Falla('P0002','not found');
  if(Number(p.usados)+Number(p_n)>Number(p.cuota))throw new Falla('54000','full',{hint:'zz_full'});
  const n=await c.cambia(padre,p,{usados:Number(p.usados)+Number(p_n)});await c.inserta(hija,{padre_id:p_id,texto:String(p_quien),orden:n.usados});
  c.avisa({user_id:String(p.owner_id),type:'prueba',title:'Cupo tomado',message:`Quedan ${Number(n.cuota)-Number(n.usados)}`,llave:`prueba:${String(p_quien)}`});
  return {usados:n.usados};
 }},
}};
