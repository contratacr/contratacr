import {test,expect} from 'playwright/test';
import {crNow,matchesWorkFilter,parseWorkHours,weekSummary,workFilterFromText,workHoursInput,workHoursUseful,workStatus,workStatusLine,type WorkHours} from '../../src/lib/work-hours';

// Horario de atención (2026-11-29, migration 630): pure logic, no database or browser. Times are Costa Rica (UTC-6).
// 2026-11-30 is a Monday. cr('2026-11-30T09:00') = that wall-clock time in Costa Rica.
const cr=(local:string)=>Date.parse(local+':00-06:00');
const weekdays:WorkHours={weekly:[1,2,3,4,5].map(weekday=>({weekday,start:'08:00',end:'17:00'})),closedDates:[]};

test('status lines follow the Costa Rica clock (ES and EN)',()=>{
 expect(crNow(cr('2026-11-30T09:00'))).toEqual({date:'2026-11-30',weekday:1,minute:540});
 expect(workStatusLine(workStatus(weekdays,cr('2026-11-30T09:00'))!,false)).toBe('Atiende ahora · cierra a las 17:00');
 expect(workStatusLine(workStatus(weekdays,cr('2026-11-30T09:00'))!,true)).toBe('Available now · closes at 17:00');
 expect(workStatusLine(workStatus(weekdays,cr('2026-11-30T06:30'))!,false)).toBe('Atiende hoy de 8:00 a 17:00');
 expect(workStatusLine(workStatus(weekdays,cr('2026-11-30T06:30'))!,true)).toBe('Available today from 8:00 to 17:00');
 expect(workStatusLine(workStatus(weekdays,cr('2026-11-30T18:00'))!,false)).toBe('Ya no atiende hoy · vuelve mañana a las 8:00');
 // Saturday 2026-12-05: back on Monday.
 expect(workStatusLine(workStatus(weekdays,cr('2026-12-05T10:00'))!,false)).toBe('No atiende hoy · vuelve el lunes a las 8:00');
 expect(workStatusLine(workStatus(weekdays,cr('2026-12-05T10:00'))!,true)).toBe('Not available today · back Monday at 8:00');
 // Split shift: at 13:00 only the afternoon range is left; contiguous ranges close at the later end.
 const split:WorkHours={weekly:[{weekday:1,start:'08:00',end:'12:00'},{weekday:1,start:'14:00',end:'18:00'}],closedDates:[]};
 expect(workStatusLine(workStatus(split,cr('2026-11-30T13:00'))!,false)).toBe('Atiende hoy de 14:00 a 18:00');
 expect(workStatusLine(workStatus(split,cr('2026-11-30T07:00'))!,false)).toBe('Atiende hoy de 8:00 a 12:00 y de 14:00 a 18:00');
 const joined:WorkHours={weekly:[{weekday:1,start:'08:00',end:'12:00'},{weekday:1,start:'12:00',end:'16:00'}],closedDates:[]};
 expect(workStatus(joined,cr('2026-11-30T09:00'))).toEqual({state:'now',closes:'16:00'});
 // Day off (holiday) on Monday: not today, back Tuesday.
 const holiday={...weekdays,closedDates:['2026-11-30']};
 expect(workStatusLine(workStatus(holiday,cr('2026-11-30T09:00'))!,false)).toBe('No atiende hoy · vuelve mañana a las 8:00');
 // Nothing published: nothing is invented.
 expect(workStatus(null)).toBeNull();expect(workStatus({weekly:[],closedDates:[]})).toBeNull();
});

test('filters: today keeps who still attends today, now only who attends at this minute',()=>{
 const later=workStatus(weekdays,cr('2026-11-30T06:30')),now=workStatus(weekdays,cr('2026-11-30T09:00')),ended=workStatus(weekdays,cr('2026-11-30T18:00'));
 expect([matchesWorkFilter(later,'hoy'),matchesWorkFilter(later,'ahora')]).toEqual([true,false]);
 expect([matchesWorkFilter(now,'hoy'),matchesWorkFilter(now,'ahora')]).toEqual([true,true]);
 expect([matchesWorkFilter(ended,'hoy'),matchesWorkFilter(ended,'ahora')]).toEqual([false,false]);
 expect(matchesWorkFilter(null,'hoy')).toBe(false);
 // Chips only with enough hours in the unfiltered set: >= 30 % and >= 3 professionals.
 expect(workHoursUseful(10,3)).toBe(true);expect(workHoursUseful(10,2)).toBe(false);expect(workHoursUseful(20,5)).toBe(false);expect(workHoursUseful(0,0)).toBe(false);
});

test('week summary, input validation and assistant wording',()=>{
 const week={weekly:[...weekdays.weekly,{weekday:6,start:'08:00',end:'12:00'}],closedDates:[]};
 expect(weekSummary(week,false)).toEqual([{days:'Lunes a viernes',hours:'8:00 a 17:00',closed:false},{days:'Sábado',hours:'8:00 a 12:00',closed:false},{days:'Domingo',hours:'Cerrado',closed:true}]);
 expect(weekSummary(week,true)[0]).toEqual({days:'Monday to Friday',hours:'8:00 to 17:00',closed:false});
 expect(workHoursInput.safeParse({revision:0,weekly:week.weekly,closedDates:['2026-12-24']}).success).toBe(true);
 expect(workHoursInput.safeParse({revision:0,weekly:[{weekday:1,start:'08:00',end:'12:00'},{weekday:1,start:'11:00',end:'13:00'}],closedDates:[]}).success).toBe(false);
 expect(workHoursInput.safeParse({revision:0,weekly:[{weekday:1,start:'08:10',end:'12:00'}],closedDates:[]}).success).toBe(false);
 expect(workHoursInput.safeParse({revision:0,weekly:[{weekday:8,start:'08:00',end:'12:00'}],closedDates:[]}).success).toBe(false);
 expect(workHoursInput.safeParse({revision:0,weekly:[],closedDates:['2026-02-30']}).success).toBe(false);
 expect(parseWorkHours({weekly:[{weekday:1,start:'08:00',end:'17:00'},{weekday:9,start:'x',end:'y'}],closedDates:['2026-12-24','bad']})).toEqual({weekly:[{weekday:1,start:'08:00',end:'17:00'}],closedDates:['2026-12-24']});
 expect(workFilterFromText('Necesito un abogado que trabaje hoy')).toBe('hoy');
 expect(workFilterFromText('plomero disponible ahora en Heredia')).toBe('ahora');
 expect(workFilterFromText('I need a plumber available now')).toBe('ahora');
 expect(workFilterFromText('Hoy en día los abogados cobran mucho')).toBeNull();
 expect(workFilterFromText('Necesito un plomero en Atenas, Alajuela')).toBeNull();
});
