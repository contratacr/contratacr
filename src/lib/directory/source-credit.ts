/**
 * Open data that asks to be credited on the page of the business that came from it. Overture Maps (businesses loaded on
 * 2026-12-30, source «overture» of dir_data_sources): the citation is the one of docs.overturemaps.org/attribution; the
 * notice and the licence of each contributor are in the Terms («Origen de los datos»). OpenStreetMap is credited on the
 * map and on the hours, and photos one by one.
 */
export const OVERTURE_CREDIT = { name: "Overture Maps Foundation", url: "https://overturemaps.org", site: "overturemaps.org" } as const;

/** The public sources of a place carry no id (dir_place_public): the name of the source is what tells it apart. */
export const hasOvertureData = (sources: readonly { name: string }[]) => sources.some((s) => s.name === OVERTURE_CREDIT.name);
