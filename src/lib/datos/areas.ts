// Which area each table and function belongs to (docs/infra/puerta-de-datos.md). The only part of the engine that the site always carries: small, without imports. A test compares it with registro.ts.
// Whatever is not here goes to Supabase without asking anything.
export type Clase='lee'|'escribe';
export const AREAS:Record<string,{tablas:readonly string[];funciones:Readonly<Record<string,Clase>>}>={
 listas:{tablas:['dir_saved_lists','dir_saved_list_items','dir_saved_list_changes'],funciones:{dir_saved_list_mutate:'escribe',dir_saved_lists_mine:'lee',dir_saved_list_public:'lee'}},
 preguntas:{tablas:['dir_questions','dir_answers','dir_qa_flags'],funciones:{dir_question_ask:'escribe',dir_answer_post:'escribe',dir_qa_flag_create:'escribe',dir_admin_qa_moderate:'escribe',dir_place_questions_public:'lee',dir_admin_qa_queue:'lee'}},
 atributos:{tablas:['dir_place_attribute_answers'],funciones:{dir_place_attribute_answer:'escribe',dir_place_attribute_state:'lee'}},
 resenas:{tablas:['dir_reviews','dir_review_flags','dir_review_helpful_votes','dir_review_reply_history'],funciones:{dir_review_submit:'escribe',dir_review_moderate:'escribe',dir_admin_review_moderate:'escribe',dir_review_reply:'escribe',dir_review_reply_write:'escribe',dir_review_flag_create:'escribe',dir_review_helpful_vote:'escribe',
  dir_place_reviews_public:'lee',dir_place_reviews_sorted:'lee',dir_review_mine:'lee',dir_review_admin_list:'lee',dir_review_reply_targets:'lee',dir_admin_review_queue:'lee'}},
};
/** What follows `/rest/v1/`: its area and whether it writes. Null: Supabase. */
export function areaDe(ruta:string,metodo:string):{area:string;escribe:boolean}|null{
 const f=/^rpc\/(\w+)$/.exec(ruta)?.[1];
 for(const [area,{tablas,funciones}] of Object.entries(AREAS)){
  if(f){if(Object.hasOwn(funciones,f))return {area,escribe:funciones[f]==='escribe'};}
  else if(tablas.includes(ruta))return {area,escribe:!/^(GET|HEAD)$/i.test(metodo)};
 }
 return null;
}
