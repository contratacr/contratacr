// Yelp parity Y30 (migration 580): the metrics of «Mi negocio › Estadísticas» and how a click on the place page maps to
// one of them. Shared by the beacon (client), the activity route and the owner page.
export const PLACE_ACTIVITY_METRICS=['view','call','whatsapp','website','directions','menu','order','reserve','message','quote'] as const;
export type PlaceActivityMetric=typeof PLACE_ACTIVITY_METRICS[number];
export const PLACE_ACTIVITY_LABELS:Record<PlaceActivityMetric,{es:string;en:string}>={
 view:{es:'Visitas a la ficha',en:'Page visits'},
 call:{es:'Llamadas',en:'Calls'},
 whatsapp:{es:'WhatsApp',en:'WhatsApp'},
 website:{es:'Visitas al sitio web',en:'Website visits'},
 directions:{es:'Cómo llegar',en:'Directions'},
 menu:{es:'Vieron el menú',en:'Menu views'},
 order:{es:'Pedidos (enlace "Pedir")',en:'Orders ("Order" link)'},
 reserve:{es:'Abrieron "Reservar"',en:'Opened "Reserve"'},
 message:{es:'Mensajes nuevos',en:'New messages'},
 quote:{es:'Solicitudes de cotización',en:'Quote requests'},
};
/** The metric of a click on the place page, from the data attributes the buttons already carry; null = not counted. */
export function activityOfElement(el:Element|null):PlaceActivityMetric|null{
 const hit=el?.closest('[data-place-contact],[data-place-action],[data-place-row],[data-directions-app],[data-place-menu-link]');
 if(!hit)return null;
 const contact=hit.getAttribute('data-place-contact');
 if(contact==='call')return 'call';
 if(contact==='whatsapp')return 'whatsapp';
 if(hit.hasAttribute('data-directions-app'))return 'directions';
 if(hit.hasAttribute('data-place-menu-link'))return 'menu';
 const action=hit.getAttribute('data-place-action')??hit.getAttribute('data-place-row');
 switch(action){
  case 'website':return 'website';
  case 'maps':case 'waze':return 'directions';
  case 'menu':return 'menu';
  case 'order':return 'order';
  case 'reserve':return 'reserve';
  case 'whatsapp':return 'whatsapp';
  case 'call':return 'call';
  default:return null;
 }
}
