import {chainHref,chainLine,type ChainCounts,type Folded} from '@/lib/directory/chains';
import {dirNormalize} from '@/lib/directory/d1/encode';
import type {CardExtra} from '@/lib/directory/card-extras';
import {openStatus,openStatusText} from '@/lib/directory/open-status';
import {reviewsOn} from '@/lib/directory/place-verticals';
import type {PlaceSearchItem} from '@/lib/directory/search-schemas';
import {RatingLine} from './biz-ui';
import {ChainBranches} from './chain-branches';
import {DAYS_EN,DAYS_ES,PlaceStatusLine,formatDistance} from './place-card';
import {PlaceLink} from './place-link';

/** One branch under the card of its chain: only what its own record says that tells it apart (its name when it has one of its
 * own, address, area, distance, open or closed, rating). The whole row opens its page. */
export function ChainRow({item,word,extra,locale}:{item:PlaceSearchItem;word:string;extra:CardExtra|null;locale:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const line=item.address.line?.trim()||null,area=[item.address.adminArea3,item.address.adminArea2].filter(Boolean).join(', ')||item.address.adminArea1||null;
 const own=dirNormalize(item.name)!==dirNormalize(word)?item.name:null;
 const [title,...rest]=[own,line,area].filter((x):x is string=>!!x),distance=formatDistance(item.distanceKm,en);
 const where=[...rest,distance].filter(Boolean).join(' · ');
 const status=extra?.hours?.length?openStatus(extra.hours):null;
 const text=status?openStatusText(status,en,en?DAYS_EN:DAYS_ES):item.open24h?{label:t('Abierto 24 horas','Open 24 hours'),detail:null,open:true}
  :item.openNow===true?{label:t('Abierto','Open'),detail:null,open:true}:item.openNow===false?{label:t('Cerrado','Closed'),detail:null,open:false}:null;
 const rated=reviewsOn(item.vertical.id,item.attributes.kind)&&item.rating.count>0&&item.rating.average!=null;
 return <li data-branch-slug={item.slug} className="relative flex min-h-11 flex-col justify-center gap-0.5 py-2.5">
  <PlaceLink href={`${en?'/en':''}/negocios/${item.slug}`} className="break-words text-[14px] font-bold leading-snug text-[#111827] after:absolute after:inset-0 after:content-[''] hover:text-[#009FD9] focus-visible:underline">{title??item.name}</PlaceLink>
  {where&&<p data-branch-where className="break-words text-[12.5px] font-medium leading-snug text-[#68778d]">{where}</p>}
  {text&&<PlaceStatusLine status={text} className="text-[12.5px]"/>}
  {rated&&<RatingLine average={Number(item.rating.average)} count={item.rating.count} en={en} compact/>}
 </li>;
}

/** The line of a folded chain for its card, or null. `href`: this same list (its place and filters). `list`: see chain-store.ts. */
export function chainNode<R>(f:Folded<R,PlaceSearchItem>,o:{counts:ChainCounts;complete:boolean;href:string;list:string|null;locale:string;extras:Record<string,CardExtra>}){
 const line=chainLine(f,o.counts,o.complete),chain=f.chain;
 if(!line||!chain)return undefined;
 return <ChainBranches id={chain.key} list={o.list} loaded={f.branches.length+1} total={line.total} atm={chain.atm} word={chain.word} en={o.locale==='en'} href={chainHref(o.href,chain.word)}>
  {f.branches.map(p=><ChainRow key={p.slug} item={p} word={chain.word} extra={o.extras[p.slug]??null} locale={o.locale}/>)}
 </ChainBranches>;
}
