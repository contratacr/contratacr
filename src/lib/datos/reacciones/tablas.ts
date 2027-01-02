import {pone} from '../directorio';
import {columnas,type Tabla} from '../tipos';

// The reactions on reviews (migration 720 of Supabase): «Gracias», «Me encanta» and «Uy» on those of businesses ('place') and of professionals ('pro'). One row per review, person and reaction;
// taking one back deletes it. review_id has no key: the reactions of a review that is gone stay, and nobody counts them.

export const REACCIONES=['gracias','me_encanta','uy'] as const;

/** Only the site writes and counts: who reacted is never given. Somebody signed in reads their own rows. */
export const reacciones:Tabla={
 nombre:'review_reactions',en:'datos_review_reactions',clave:['review_kind','review_id','user_id','reaction'],
 columnas:columnas('review_kind:texto review_id:uuid user_id:uuid reaction:texto created_at:hora'),
 pone:pone('created_at'),
 permisos:{authenticated:{select:true},service_role:{select:true,insert:true,delete:true}},
 lee:q=>({user_id:q.persona}),
 revisa:f=>f.review_kind!=='place'&&f.review_kind!=='pro'?'review_reactions_review_kind_check':!(REACCIONES as readonly unknown[]).includes(f.reaction)?'review_reactions_reaction_check':null,
};
