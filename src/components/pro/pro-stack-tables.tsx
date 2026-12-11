'use client';
import {useEffect} from 'react';

/**
 * Phones never scroll sideways in Pro (owner 2026-12-10): every table of a Pro screen or dialog is marked so
 * pro-mobile.css can show it as stacked rows, each cell with its column name. Only attributes are added.
 * A table that needs its grid (for example a drawing) opts out with data-pro-grid.
 */
export function ProStackTables(){
 useEffect(()=>{
  let frame=0;
  const mark=()=>{frame=0;
   for(const table of document.querySelectorAll<HTMLTableElement>('table:not([data-pro-grid])')){
    const head=table.tHead?.rows[table.tHead.rows.length-1];
    if(!head)continue;
    const labels=Array.from(head.cells).flatMap(cell=>Array<string>(cell.colSpan).fill(cell.querySelector('.sr-only')&&cell.children.length===1?'':(cell.textContent??'').replace(/\s*[↑↓▲▼]\s*$/,'').trim()));
    table.setAttribute('data-pro-stack','');
    for(const section of [...table.tBodies,...(table.tFoot?[table.tFoot]:[])])for(const row of section.rows){
     let column=0;
     for(const cell of row.cells){
      const label=column>0&&cell.colSpan===1?labels[column]:'';
      if(label){if(cell.getAttribute('data-label')!==label)cell.setAttribute('data-label',label);}
      else if(cell.hasAttribute('data-label'))cell.removeAttribute('data-label');
      column+=cell.colSpan;
     }
    }
   }
  };
  const observer=new MutationObserver(()=>{if(!frame)frame=requestAnimationFrame(mark);});
  observer.observe(document.body,{childList:true,subtree:true,characterData:true});
  mark();
  return()=>{observer.disconnect();if(frame)cancelAnimationFrame(frame);};
 },[]);
 return null;
}
