import { ANSWER_KEY, NOTICE_SHEET_VAR, NOTICE_STRIP_VAR } from "@/lib/privacy/cookie-notice-early";
import { consentKey, OPTIONAL_CONSENT_MAX_AGE, OPTIONAL_CONSENT_VERSION } from "@/lib/privacy/optional-consent";

/**
 * THE COOKIE NOTICE FROM THE FIRST FRAME (web, 2026-12-23). It was drawn only after hydration: about 1.5 s on a good
 * connection and 11 s on a slow phone, over a list the person was already reading. Now the server sends it (hidden) and
 * this small inline script (root layout) shows it before the first paint only to whoever has not answered yet, with the
 * same validity rules as readOptionalConsent. The answer is still saved only by the component: a tap made before React
 * answers is remembered here and applied once, as the same button, when it does. Nothing is accepted in this file.
 *
 * On phones it also makes room before the first paint: the results sheet rests high enough for the first card's contact
 * button to stay above the notice (--ccr-hoja-con-aviso), and the notice sits above a page's fixed contact strip
 * (--ccr-aviso-franja-antes). The native app keeps its own order (welcome first): nothing here runs there.
 */
const UNDECIDED_CLASS = "ccr-cookies-por-decidir";

export const COOKIE_NOTICE_PREPAINT_CSS = `.ccr-aviso-cookies[data-antes]{display:none}html.${UNDECIDED_CLASS} .ccr-aviso-cookies[data-antes]{display:block}`;

export const COOKIE_NOTICE_PREPAINT = `(function(w,d){try{
var h=d.documentElement;if(h.classList.contains("ccr-native-app"))return;
var open=function(k){try{var r=JSON.parse(w.localStorage.getItem(k)||"null"),a=Date.now()-Date.parse(r&&r.at);return!(r&&r.version===${JSON.stringify(OPTIONAL_CONSENT_VERSION)}&&a>=0&&a<=${OPTIONAL_CONSENT_MAX_AGE * 1000}&&(r.choice==="accepted"||r.choice==="declined"))}catch(e){return true}};
if(!open(${JSON.stringify(consentKey("analytics"))})&&!open(${JSON.stringify(consentKey("advertising"))}))return;
try{if(w.sessionStorage.getItem("${ANSWER_KEY}"))return}catch(e){}
h.classList.add("${UNDECIDED_CLASS}");
d.addEventListener("click",function(e){if(w.__ccrCookieNoticeReady)return;var b=e.target&&e.target.closest&&e.target.closest("[data-cookie-continue],[data-cookie-close]");if(!b)return;var v=b.hasAttribute("data-cookie-close")?"close":"continue";w.__ccrCookieAnswer=v;try{w.sessionStorage.setItem("${ANSWER_KEY}",v)}catch(x){}h.classList.remove("${UNDECIDED_CLASS}")},true);
if(!w.matchMedia("(max-width:639px)").matches)return;
var cards=d.getElementsByClassName("ccr-search-card-slot"),strips=d.getElementsByClassName("ccr-barra-fija"),sheetDone=false,stripDone=false;
/* The stylesheet may still be loading: measure only once the notice is laid out. */
var room=function(end){var n=d.querySelector("[data-cookie-banner]");if(!n||w.getComputedStyle(n).position!=="fixed")return;
if(!stripDone&&strips.length){var t=0;for(var i=0;i<strips.length;i++)if(w.getComputedStyle(strips[i]).position==="fixed")t=Math.max(t,strips[i].getBoundingClientRect().height);if(t>0){stripDone=true;h.style.setProperty("${NOTICE_STRIP_VAR}",Math.ceil(t)+"px")}}
if(!sheetDone&&(cards.length>1||end&&cards.length)){var s=d.querySelector(".ccr-search-bottom-sheet"),c=cards[0].getBoundingClientRect(),r=n.getBoundingClientRect();if(s&&c.height&&r.height){sheetDone=true;h.style.setProperty("${NOTICE_SHEET_VAR}",Math.ceil(c.bottom-s.getBoundingClientRect().top+w.innerHeight-r.top)+"px")}}};
var m=new MutationObserver(function(){room(false)});m.observe(h,{childList:true,subtree:true});
d.addEventListener("DOMContentLoaded",function(){m.disconnect();room(true)});
}catch(e){}})(window,document)`;
