/**
 * Classes of a filter chip in the results chip rows (place search controls, brand page provinces). A plain module, not
 * 'use client', so server pages get the strings themselves and not client references.
 */
export const FILTER_CHIP='ccr-search-filter-chip inline-flex h-9 w-max shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border bg-white px-3 text-[12px] font-bold shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
export const FILTER_CHIP_IDLE=`${FILTER_CHIP} border-[#d7e1ea] text-[#162543] hover:border-[#009FD9]`;
export const FILTER_CHIP_ON=`${FILTER_CHIP} border-[#009FD9] bg-[#EBF5FB] text-[#007fae]`;
