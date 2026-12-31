'use client';
import {useHasRoute} from './use-has-route';
import {TeamSpace} from './team-space';
import {CompanyTeamPanel} from './company-team';

/** Gaps round (2026-11-17): «Equipo» as a section of the Pro space (?tab=pro_team) and of the team page.
 * Company roles (members, roles, invitations, join) above the per-job collaborators, as before. */
export function ProTeamSection({accountId}:{accountId:string}){
 const has=useHasRoute();
 return <div data-pro-team-shell className="space-y-6"><CompanyTeamPanel proShell/>{has('team')&&<TeamSpace accountId={accountId} embedded/>}</div>;
}
