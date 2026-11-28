// Reports: saved report filters (Estadísticas › Reportes › «Guardar reporte»: POST /api/pro/saved-reports →
// pro_saved_reports_mutate, an upsert by id). A saved report stores only the report type and period, never figures:
// one per report type (every key of reportKeys), with periods that cover the seeded finance history.
import {must,uuid,crDate,appModules} from '../lib.mjs';

const S='reports';
const REPORTS=a=>[
 ['financiero','Resumen financiero del mes','financial','this_month'],
 ['ingresos','Estado de resultados del año','income','this_year'],
 ['flujo','Flujo de caja, últimos 90 días','cashflow','last_90'],
 ['cobros','Pagos recibidos el mes pasado','payments','last_month'],
 ['cobros-semestre','Pagos recibidos del semestre','payments','fixed',crDate(a,-180),crDate(a,0)],
 ['iva','IVA del trimestre','vat','fixed',crDate(a,-91),crDate(a,-1)],
 ['cxp','Cuentas por pagar pendientes','payables','all'],
 ['clientes','Clientes con saldo pendiente','customers','all'],
 ['trabajos','Rentabilidad de proyectos del año','jobs','this_year'],
 ['horas-proyecto','Horas por proyecto, últimos 30 días','timeProject','last_30'],
 ['horas-persona','Horas por persona del mes','timeMember','this_month'],
 ['selecciones','Selecciones pendientes de los proyectos','selections','all'],
];

export async function seed(ctx){
 const {db,apply,anchor,owner,log}=ctx;
 const app=appModules("export {savedReportMutationSchema,reportKeys} from './src/lib/pro/saved-reports';");
 const list=REPORTS(anchor),ids=list.map(([k])=>uuid(`${S}:saved:${k}`));
 const missing=app.reportKeys.filter(k=>!list.some(r=>r[2]===k));if(missing.length)log(S,`report types without a saved report: ${missing.join(', ')}`);
 const existing=new Set((await must('saved reports',db.from('pro_saved_reports').select('id').eq('owner_id',owner))).map(r=>r.id));
 let writes=0;
 for(const [k,name,report,range,from=null,to=null] of list){
  const id=uuid(`${S}:saved:${k}`);if(existing.has(id))continue;writes++;if(!apply)continue;
  await must('pro_saved_reports_mutate',db.rpc('pro_saved_reports_mutate',{p_actor:owner,p_input:app.savedReportMutationSchema.parse({action:'save',id,name,report,range,from,to})}));
 }
 const {count,error}=await db.from('pro_saved_reports').select('*',{count:'exact',head:true}).eq('owner_id',owner).in('id',ids);if(error)throw new Error(error.message);
 ctx.counts[`${S}.savedReports`]=apply?count:ids.length;
 log(S,apply?`${writes} writes`:`dry run: ${writes} writes pending`);
}
