'use client';
import {useLocale} from 'next-intl';
import {Boxes,CalendarDays,ChevronRight,ClipboardList,Clock,FileSignature,Inbox,ListChecks,NotebookPen,Receipt,ReceiptText,UserRound,Wallet,type LucideIcon} from 'lucide-react';
import {navigatePro} from '@/lib/pro/navigation';
import {ROW_ICON_SM} from '@/lib/visuals/row-icon';
import {IconBadge} from '@/lib/visuals/icon-badge';

type Option={key:string;label:string;icon:LucideIcon;write:string;tab:string;extra?:()=>Record<string,string>};

/** What can be created from anywhere (phones, 2026-12-10). Each one opens the existing form or section. */
function options(en:boolean):Option[]{
 const l=(es:string,english:string)=>en?english:es;
 return [
  {key:'quote',label:l('Cotización','Quote'),icon:FileSignature,write:'sales.write',tab:'quotes',extra:()=>({nuevaEstimacion:crypto.randomUUID()})},
  {key:'appointment',label:l('Cita','Appointment'),icon:CalendarDays,write:'work.write',tab:'pro_agenda',extra:()=>({nueva:'1'})},
  {key:'lead',label:l('Solicitud','Lead'),icon:Inbox,write:'lead.write',tab:'pro_leads',extra:()=>({nuevaSolicitud:crypto.randomUUID()})},
  {key:'client',label:l('Cliente','Customer'),icon:UserRound,write:'sales.write',tab:'pro_clients',extra:()=>({nueva:'1'})},
  {key:'project',label:l('Proyecto','Project'),icon:ClipboardList,write:'work.write',tab:'pro_projects',extra:()=>({crearProyecto:'1'})},
  {key:'task',label:l('Tarea','Task'),icon:ListChecks,write:'work.write',tab:'pro_tasks',extra:()=>({nuevaTarea:'1'})},
  {key:'expense',label:l('Gasto','Expense'),icon:Receipt,write:'finance.write',tab:'pro_expenses',extra:()=>({gastoNuevo:'1'})},
  {key:'hours',label:l('Horas','Hours'),icon:Clock,write:'work.write',tab:'pro_hours'},
  {key:'invoice',label:l('Factura (borrador)','Invoice draft'),icon:ReceiptText,write:'finance.write',tab:'pro_billing',extra:()=>({factura:'nueva',detalleFactura:'1'})},
  {key:'payment',label:l('Pago','Payment'),icon:Wallet,write:'finance.write',tab:'pro_payments'},
  {key:'daily',label:l('Resumen del día (elija el proyecto)','Daily log (choose the project)'),icon:NotebookPen,write:'work.write',tab:'pro_projects'},
  {key:'product',label:l('Producto o servicio','Product or service'),icon:Boxes,write:'sales.write',tab:'pro_inventory',extra:()=>({nueva:'1'})},
 ];
}

/** The eight most frequent as a 4×2 grid; with `all`, the rest follow as rows (the «Crear» sheet). */
export function ProCreate({all=false,onPick}:{all?:boolean;onPick?:()=>void}){
 const en=useLocale()==='en',list=options(en);
 const open=(item:Option)=>{onPick?.();navigatePro(item.tab,item.extra?.());};
 return <div data-pro-create className="space-y-3">
  <div className="grid grid-cols-4 gap-x-1 gap-y-3">{list.slice(0,8).map(item=><button key={item.key} type="button" data-pro-create-option={item.key} data-pro-write={item.write} onClick={()=>open(item)} className="flex min-w-0 flex-col items-center gap-1.5 text-center text-[12px] font-semibold leading-tight text-[#162543]">
   <IconBadge icon={item.icon} size="xl" className="!shadow-none" glyphClassName="h-6 w-6"/><span className="max-w-full break-words">{item.label}</span>
  </button>)}</div>
  {all&&<ul className="border-t border-[#e8edf3]">{list.slice(8).map(item=><li key={item.key} data-pro-write={item.write}><button type="button" data-pro-create-option={item.key} onClick={()=>open(item)} className="flex min-h-[52px] w-full items-center gap-3 border-b border-[#e8edf3] py-2 text-left text-[15px] font-semibold text-[#162543]"><span aria-hidden className={ROW_ICON_SM}><item.icon/></span><span className="min-w-0 flex-1">{item.label}</span><ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-[#94a3b8]"/></button></li>)}</ul>}
 </div>;
}
