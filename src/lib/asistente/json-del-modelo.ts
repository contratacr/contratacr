/** The JSON of the model, also when it closed one bracket too many or left a word loose between two of them («}] ways}», seen in round 69 with two offers): without it, the rules added the offers up. Its numbers are checked all the same. */
export function jsonDe(t:string):unknown{
 const desde=t.indexOf('{');if(desde<0)return null;
 try{return JSON.parse(/\{[\s\S]*\}/.exec(t)?.[0]??'null');}catch{/* It is put right below. */}
 let y='';const abiertos:string[]=[];
 for(let i=desde;i<t.length;i++){
  const c=t[i]!;
  if(c==='"'){const m=/^"(?:[^"\\]|\\.)*"/.exec(t.slice(i));if(!m)return null;y+=m[0];i+=m[0].length-1;}
  else if(c==='{'||c==='['){abiertos.push(c==='{'?'}':']');y+=c;}
  else if(c==='}'||c===']'){/* «[{"precio":21000]»: the inner one was not closed. */if(c===']'&&abiertos.at(-1)==='}'&&abiertos.at(-2)===']'){abiertos.pop();y+='}';}if(abiertos.at(-1)!==c)continue;abiertos.pop();y+=c;if(!abiertos.length)break;}
  else{const m=/^[a-z]+/i.exec(t.slice(i));if(!m)y+=c;else{if(/^(?:true|false|null)$/.test(m[0]))y+=m[0];i+=m[0].length-1;}}
 }
 try{return JSON.parse(y);}catch{return null;}
}
