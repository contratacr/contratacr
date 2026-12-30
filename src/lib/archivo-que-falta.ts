/**
 * A page opened while a new version was being published can ask for a script that is not there yet (404). React then never
 * starts: the sign-in form stayed disabled with no message (seen on test, 2026-12-23). First script of the <head>: when one
 * of the page's own scripts fails while the page is still opening, load the page again ONCE. The guard needs no storage: a
 * page that is already a reload is left alone. Safari keeps the failed answer in memory and its reload does not ask for the
 * file again (iPhone stayed with the form disabled, 2026-12-30): the file is asked for again first, past every copy. After opening nothing reloads by itself, so nobody loses what they typed.
 */
export const ARCHIVO_QUE_FALTA = `(function(){var n=0;addEventListener("error",function(e){var t=e.target;if(n||!t||t.tagName!=="SCRIPT"||String(t.src).indexOf("/_next/static/")<0||document.readyState==="complete"||navigator.onLine===false)return;var v=performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];if(!v||v.type==="reload")return;n=1;setTimeout(function(){var h=0,r=function(){if(!h){h=1;location.reload()}};setTimeout(r,4000);fetch(t.src,{cache:"reload"}).then(r,r)},1200)},true)})()`;
