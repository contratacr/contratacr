import {cn} from '@/lib/utils';
import {profileIdentityAvatarClass} from '@/components/professionals/profile-identity-name';
import {BusinessAvatar} from './business-avatar';

/**
 * Header avatar of a business (owner 2026-12-10): its logo when it has one, else its monogram (<BusinessAvatar>), at the
 * size of the professional avatar. A place with photos and no logo shows its first photo instead (place-page.tsx).
 */
export function PlaceSectionAvatar({verticalId,name,logo,className}:{verticalId:string;name:string;logo?:string|null;className?:string}){
 return <span data-place-avatar={logo?'logo':'monogram'} className={cn('relative grid shrink-0',profileIdentityAvatarClass,className,logo?'!rounded-[22%]':'!rounded-full !bg-transparent')}>
  <BusinessAvatar name={name} verticalId={verticalId} logo={logo} eager className="h-full w-full"/></span>;
}
