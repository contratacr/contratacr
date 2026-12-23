import 'server-only';
import {sectionHasProductPrices} from './price-availability-server';
import {loadSectionAccounts} from './section-accounts';
import {loadSectionFilterStats} from './section-filters-server';
import {loadDirectorySearch,sectionValues,type SearchPageParams} from './search-server';
import {OPEN_LIST,sectionSearchText} from './full-list-link';
import type {SearchSort,SearchVertical} from './search-schemas';

/** A text that only names the section («restaurante» in Restaurantes) filters nothing: the accounts are listed as without it. */
export const accountValues=(section:SearchVertical,values:Record<string,string|undefined>)=>
 values.q&&!sectionSearchText(section,values.q)?{...values,q:undefined}:values;

/**
 * Every read of a section page that only needs its address, started together (2026-12-22). They went one after another (the
 * search, then the fuel price, then the filter data, then the accounts and prices): on a cold database each wait was added to
 * the previous one. The page's list and counts are the same; only the card extras still wait for the list.
 * Create it in the page component and pass it down: pending work of one request, never kept in a module.
 */
export function startSectionPage(section:SearchVertical,sp:SearchPageParams,opts:{defaultSort:SearchSort}){
 return {
  page:loadDirectorySearch(section,sp,{...opts,lastGood:true}),
  stats:loadSectionFilterStats(section),
  accounts:loadSectionAccounts(section,accountValues(section,sectionValues(section,sp,opts))),
  openList:sp.vista===OPEN_LIST.vista,
  productPrices:sectionHasProductPrices(section),
 };
}
export type SectionPageData=ReturnType<typeof startSectionPage>;
