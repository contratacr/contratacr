'use client';
import {useEffect,useRef,type ComponentProps} from 'react';
import {Button} from '@/components/ui/button';

/** «Comprobar guardado»: the answer to a save was lost, and the section waits until it is known whether it was saved. The person can press it,
 * and it also presses itself when the connection comes back or the person returns to the page, so nobody stays blocked. */
export function CheckSavedButton(props:ComponentProps<typeof Button>){
 const ref=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  let last=0;
  const check=()=>{const button=ref.current;if(!button||button.disabled||!navigator.onLine||document.visibilityState!=='visible'||Date.now()-last<5000)return;last=Date.now();button.click();};
  window.addEventListener('online',check);document.addEventListener('visibilitychange',check);
  return()=>{window.removeEventListener('online',check);document.removeEventListener('visibilitychange',check);};
 },[]);
 return <Button {...props} ref={ref}/>;
}
