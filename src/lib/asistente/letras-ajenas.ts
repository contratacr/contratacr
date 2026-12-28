/**
 * LETTERS OF ANOTHER ALPHABET (27-Dec-2026, round 94). A model left a Korean syllable stuck to the end of a Spanish word. A letter that is not Latin goes out
 * of what the assistant says, unless the person writes with that alphabet; one that only looks Latin («tеléfono», with a Cyrillic e) is written with ours. Pure.
 */
const AJENA=/(?![\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}])[\p{L}\p{M}\p{N}]/u,AJENAS=new RegExp(`(?:${AJENA.source})+`,'gu');
const PARECIDA:Record<string,string>=Object.fromEntries([...'аaеeоoрpсcуyхxіiѕsјjАAВBЕEКKМMНHОOРPСCТTХXІIοoαaνvΑAΒBΕEΗHΙIΚKΜMΝNΟOΡPΤTΧXΖZ'].reduce<[string,string][]>((o,x,i,a)=>i%2?[...o,[a[i-1]!,x]]:o,[]));
const alfabetos=[/\p{Script=Cyrillic}/u,/\p{Script=Greek}/u,/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,/\p{Script=Hangul}/u,/\p{Script=Arabic}/u,/\p{Script=Hebrew}/u,/\p{Script=Thai}/u,/\p{Script=Devanagari}/u];
export function sinLetrasAjenas(texto:string,dichos:string):string{
 if(!AJENA.test(texto))return texto;
 const suyos=alfabetos.filter(a=>a.test(dichos));
 return texto.replace(AJENAS,(x,i:number)=>{
  if(suyos.some(a=>a.test(x))||AJENA.test(dichos)&&dichos.includes(x))return x;
  const igual=[...x].map(c=>PARECIDA[c]??'').join('');return igual.length===[...x].length&&(/\p{Script=Latin}/u.test(texto[i-1]??'')||/\p{Script=Latin}/u.test(texto[i+x.length]??''))?igual:'';
 }).replace(/[ \t]{2,}/g,' ').replace(/ +(?=[.,;:!?)](?:\s|$))/gm,'').replace(/[ \t]+$/gm,'');
}
