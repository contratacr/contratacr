/** Review snippet of a computer card: cut at a word boundary (never mid-word, no ellipsis); `cut` says whether «más» goes after it. */
export function snippetCut(text:string,max=150){
 const clean=text.replace(/\s+/g,' ').trim();
 if(clean.length<=max)return {text:clean,cut:false};
 const head=clean.slice(0,max+1),at=head.lastIndexOf(' ');
 return {text:(at>40?head.slice(0,at):clean.slice(0,max)).replace(/[\s,;:.\-–—]+$/,''),cut:true};
}
