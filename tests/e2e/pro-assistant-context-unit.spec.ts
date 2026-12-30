import {test,expect} from 'playwright/test';
import {proAssistantContext} from '../../src/lib/pro/assistant/section-context';

// Asistente flotante de Pro: el contexto por sección (lógica pura, sin navegador ni red).
const TABS=['pro_tools','pro_agenda','pro_clients','quotes','pro_estimates','pro_billing','pro_payments','pro_expenses','pro_inventory','pro_projects','pro_tasks','pro_hours','pro_leads','pro_files','pro_team','pro_notifications','pro_reports','pro_company','pro_editions'];
test('cada sección ofrece de 2 a 4 frases, sin «empresa» y con título',()=>{
 for(const en of [false,true])for(const tab of TABS){
  const c=proAssistantContext(tab,en);
  expect(c.title.length,tab).toBeGreaterThan(0);expect(c.explain.length,tab).toBeGreaterThan(10);
  expect(c.prompts.length,tab).toBeGreaterThanOrEqual(2);expect(c.prompts.length,tab).toBeLessThanOrEqual(4);
  expect(c.actions.length,tab).toBeGreaterThan(0);
  if(!en)expect([c.title,c.explain,...c.prompts,...c.actions.map(a=>a.label)].join(' ').toLowerCase(),tab).not.toMatch(/empresa/);
  expect(c.prompts.every(p=>!p.includes('…')&&p.length<=140),tab).toBe(true);
 }
});
test('Citas ofrece «Crear una cita» y Cotizaciones «Crear una cotización»',()=>{
 expect(proAssistantContext('pro_agenda',false).actions[0]).toEqual({label:'Crear una cita',tab:'pro_agenda',params:{nueva:'1'}});
 expect(proAssistantContext('quotes',false).actions[0]).toEqual({label:'Crear una cotización',tab:'quotes',params:{nueva:'1'}});
 expect(proAssistantContext('pro_estimates',false).key).toBe('quotes');
});
test('una pestaña desconocida usa el contexto general',()=>{
 expect(proAssistantContext('algo_raro',false).key).toBe('home');
});
