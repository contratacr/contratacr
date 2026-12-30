import {readFileSync} from 'node:fs';
import {test,expect} from 'playwright/test';
import {placeMapPoints} from '../../src/lib/directory/place-map-points';
import type {PlaceSearchItem} from '../../src/lib/directory/search-schemas';

// Results maps: numbered pins match the card order; mixed-category maps (numbered=false) carry the vertical for a glyph pin.
const place=(slug:string,vertical:string)=>({slug,name:`Local ${slug}`,location:{lat:9.9,lng:-84.1},vertical:{id:vertical,nameEs:vertical,nameEn:vertical},attributes:{},rating:{average:null,count:0},phone:null,openNow:null}) as unknown as PlaceSearchItem;
test('pins: numbered list keeps rank and numbered label; mixed map drops rank and keeps vertical',()=>{
 const items=[place('a','vet_pets'),place('b','pharmacy')];
 const numbered=placeMapPoints(items,'es',3);
 expect(numbered.map(p=>p.rank)).toEqual([3,4]);expect(numbered[0].label).toBe('Local a');
 // The number is put in front of the name where the pin is drawn, once, for every map of results (2026-12-21).
 expect(readFileSync('src/components/maps/places-map.tsx','utf8')).toContain('roundPinEl({ label: p.rank != null ? `${p.rank}. ${name}` : name,');
 const mixed=placeMapPoints(items,'es',1,false);
 expect(mixed.map(p=>p.rank)).toEqual([undefined,undefined]);expect(mixed[1].label).toBe('Local b');expect(mixed.map(p=>p.verticalId)).toEqual(['vet_pets','pharmacy']);
});
