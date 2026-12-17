import {z} from 'zod';
import {defineTool,params,pendiente,texto,textoObligatorio} from '@/lib/asistente/define';

// Esqueleto (status 'planned'): no se ofrece al modelo hasta implementarlo. Reutilice: src/lib/directory/assistant-tools.ts (DIRECTORY_TOOLS).
// Al implementarlo: propose() no guarda nada. Ver docs/asistente/plan.md.
export default defineTool({
 name:'buscar_negocios',
 group:'buscar',
 description:"Buscar negocios y lugares del directorio (restaurantes, farmacias, supermercados, talleres…) por sección y zona, o comparar precios de un producto.",
 parameters:params({"seccion":"Tipo de negocio, por ejemplo «farmacia» o «restaurante».","lugar":"Provincia o cantón; texto vacío si no lo dijo.","abierto_ahora":"«sí» si pidió abierto ahora; si no, texto vacío.","producto":"Producto cuyo precio quiere comparar; texto vacío si no aplica."},["lugar","abierto_ahora","producto"]),
 input:z.object({
 seccion:textoObligatorio(200),
 lugar:texto(200),
 abierto_ahora:texto(200),
 producto:texto(200),
 }),
 auth:'public',
 write:false,
 status:'planned',
 backedBy:"src/lib/directory/assistant-tools.ts (DIRECTORY_TOOLS)",
 propose:pendiente,
});
