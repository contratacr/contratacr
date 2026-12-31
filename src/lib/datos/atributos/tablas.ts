import {pone} from '../directorio';
import {columnas,type Tabla} from '../tipos';

// What people say of a business (migration 548 of Supabase): one answer of each person for each question. RLS without a policy: only the site, which may also delete.
export const respuestas:Tabla={permisos:{service_role:{select:true,insert:true,update:true,delete:true}},
 nombre:'dir_place_attribute_answers',en:'datos_dir_place_attribute_answers',clave:['place_id','key','user_id'],columnas:columnas('place_id:uuid key:texto user_id:uuid answer:texto created_at:hora updated_at:hora'),pone:pone('created_at','updated_at'),
 revisa:f=>!['yes','no','unsure'].includes(String(f.answer))?'dir_place_attribute_answers_answer_check':!/^[a-zA-Z]{2,40}$/.test(String(f.key))?'dir_place_attribute_answers_key_check':null,
 relaciones:[{tabla:'dir_places',aqui:'place_id',alla:'id',uno:true,llave:'dir_place_attribute_answers_place_id_fkey'}],
};
