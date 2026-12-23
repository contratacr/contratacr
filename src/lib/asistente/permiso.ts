import type {AssistantUser,ToolAuth} from '@/lib/asistente/types';
/** admin_pro = the Pro door (PRO_ACCESS=admins). A normal professional does not see Mi negocio while Pro is for administrators only. */
export function allowsAuth(auth:ToolAuth,user:AssistantUser|null){
 if(auth==='public')return true;
 if(!user)return false;
 if(auth==='signed_in')return true;
 if(auth==='professional')return user.isProfessional||user.isAdminPro;
 return user.isAdminPro;
}
