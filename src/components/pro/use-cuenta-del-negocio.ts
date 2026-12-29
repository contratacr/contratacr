'use client';
import {createContext,useContext,useMemo} from 'react';
import {useAuth} from '@/hooks/use-auth';
/** The business a team member is working in: the account the server let into this panel (requirePro). Undefined for whoever works in
 * their own business. */
export const NegocioDelMiembro=createContext<string|undefined>(undefined);
/**
 * The session, with the id of the BUSINESS whose data is on screen. The server answers a member with the owner's records, signed by the
 * owner's id (workspace-user.ts), so a screen that compared them with the person's own id took them for another account's.
 * It grants nothing: every request is still authorized with the person's session and role (workspace-gate.ts), and the id travels in
 * X-Pro-Expected-Actor, so a request of a business that is no longer the active one is refused. Drafts and unconfirmed saves
 * are kept per business too. Screens about the person (the team, its discussions, the account) keep useAuth.
 */
export function useCuentaDelNegocio(){
 const auth=useAuth(),negocio=useContext(NegocioDelMiembro),user=auth.user;
 return {loading:auth.loading,user:useMemo(()=>user&&negocio&&negocio!==user.id?{...user,id:negocio}:user,[user,negocio])};
}
