#!/usr/bin/env node
// Counts, by reading the code, what each Pro screen and each /api/pro route asks of Supabase.
// It reads no database and opens no connection. docs/infra/pro-en-supabase.md is written from its output.
//   node scripts/pro/count-supabase.mjs            summary tables (markdown)
//   node scripts/pro/count-supabase.mjs --json     everything, as JSON
//   node scripts/pro/count-supabase.mjs --route=work-messages   one route in detail
//   node scripts/pro/count-supabase.mjs --one-question    the same, with the permission in one question on (docs/infra/pro-permiso-una-pregunta.md)
//   node scripts/pro/count-supabase.mjs --permission      only the questions of the permission, by method
// What a number means:
//   - a route's "min" counts the calls every request of that method makes; "max" counts every call written in it
//     (branches by `view` or `action` make a single request land in between);
//   - a screen's "open" counts the GET requests made from effects of the screen and of the parts it always draws;
//     "all" adds the parts drawn on a condition (dialogs, tabs, panels).
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const ts=createRequire(import.meta.url)('typescript');
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'../..'),src=path.join(root,'src');
const args=process.argv.slice(2),flag=name=>args.find(a=>a===`--${name}`||a.startsWith(`--${name}=`))?.split('=')[1]??(args.includes(`--${name}`)?'1':null);

// ---------- files ----------
const files=new Map();
(function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else if(/\.(ts|tsx)$/.test(e.name)&&!e.name.endsWith('.d.ts'))files.set(p,null);}})(src);
const resolveFile=(from,spec)=>{
 if(!spec.startsWith('.')&&!spec.startsWith('@/'))return null;
 const base=spec.startsWith('@/')?path.join(src,spec.slice(2)):path.resolve(path.dirname(from),spec);
 for(const c of [base,base+'.ts',base+'.tsx',path.join(base,'index.ts'),path.join(base,'index.tsx')])if(files.has(c))return c;
 return null;
};
const NOT_DB=new Set(['Array','Buffer','Object','Uint8Array','Uint16Array','Float32Array','Set','Map','URLSearchParams','Promise']);
const ACCESS_FILE=/src\/lib\/(auth|supabase|session)\/|src\/lib\/pro\/(api-access|api-access-module|access|permission|route-common|workspace-user|workspace-gate|server-access|admin-gate)\.ts$|src\/lib\/rate-limit/;
const str=n=>n&&(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))?n.text:null;

function parse(file){
 let info=files.get(file);if(info)return info;
 const text=fs.readFileSync(file,'utf8'),sf=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,file.endsWith('x')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 info={file,text,sf,imports:new Map(),decls:new Map(),consts:new Map(),cache:new Map(),exportsFrom:[]};files.set(file,info);
 for(const st of sf.statements){
  if(ts.isImportDeclaration(st)&&!st.importClause?.isTypeOnly){
   const target=resolveFile(file,st.moduleSpecifier.text);if(!target||!st.importClause)continue;
   if(st.importClause.name)info.imports.set(st.importClause.name.text,{file:target,name:'default'});
   const nb=st.importClause.namedBindings;
   if(nb&&ts.isNamedImports(nb))for(const el of nb.elements)if(!el.isTypeOnly)info.imports.set(el.name.text,{file:target,name:(el.propertyName??el.name).text});
  }else if(ts.isExportDeclaration(st)&&st.moduleSpecifier&&!st.isTypeOnly){
   const target=resolveFile(file,st.moduleSpecifier.text);if(!target)continue;
   if(st.exportClause&&ts.isNamedExports(st.exportClause))for(const el of st.exportClause.elements)info.imports.set(el.name.text,{file:target,name:(el.propertyName??el.name).text}),info.decls.set(el.name.text,null);
   else info.exportsFrom.push(target);
  }else if(ts.isFunctionDeclaration(st)&&st.name){info.decls.set(st.name.text,st);if(st.modifiers?.some(m=>m.kind===ts.SyntaxKind.DefaultKeyword))info.decls.set('default',st);}
  else if(ts.isVariableStatement(st))for(const d of st.declarationList.declarations){if(!ts.isIdentifier(d.name)||!d.initializer)continue;info.decls.set(d.name.text,d.initializer);const s=str(d.initializer);if(s!==null)info.consts.set(d.name.text,s);}
  else if(ts.isExportAssignment(st))info.decls.set('default',st.expression);
  else if(ts.isClassDeclaration(st)&&st.name)info.decls.set(st.name.text,st);
 }
 return info;
}
function find(file,name,seen=new Set()){
 const info=parse(file);if(seen.has(file+'#'+name))return null;seen.add(file+'#'+name);
 if(info.decls.get(name))return {file,name};
 if(info.imports.has(name)&&info.decls.has(name)){const i=info.imports.get(name);return find(i.file,i.name,seen);}
 for(const f of info.exportsFrom){const hit=find(f,name,seen);if(hit)return hit;}
 return null;
}

// ---------- one declaration ----------
// `known ? the one answer : the questions of always` (src/lib/pro/api-access.ts): the second branch is what every request does today.
const ONE_OR_ALWAYS=/^(known|typeof ask\.has==='boolean')$/;
const API=/\/api\/pro\/([a-z0-9-]+(?:\/[a-z0-9-]+)*)/;
function analyse(file,name){
 const info=parse(file),key=name;if(info.cache.has(key))return info.cache.get(key);
 const out={file,name,db:[],fetches:[],refs:[],timers:[],listeners:[]};info.cache.set(key,out);
 const node=info.decls.get(name);if(!node)return out;
 const nested=new Map();// local functions of a component: name -> {fetches, refs(names)}
 const localStrings=new Map(info.consts);
 const TRIVIAL=/^!{0,2}\(?(user|user\?\.id|ready|loaded|actor|accountId|account|mounted|data|page|state|rows|items|list)\)?$/,gate=c=>TRIVIAL.test(c.getText(info.sf));// drawn as soon as the session or the first load is there
 const conditional=n=>{for(let p=n.parent;p&&p!==node.parent;p=p.parent){if(ts.isConditionalExpression(p)&&ONE_OR_ALWAYS.test(p.condition.getText(info.sf))&&p.whenFalse.pos<=n.pos&&n.end<=p.whenFalse.end)continue;if(ts.isConditionalExpression(p)&&gate(p.condition)&&p.whenTrue.pos<=n.pos&&n.end<=p.whenTrue.end)continue;if(ts.isBinaryExpression(p)&&p.operatorToken.kind===ts.SyntaxKind.AmpersandAmpersandToken&&gate(p.left))continue;if(ts.isConditionalExpression(p)||ts.isIfStatement(p)||ts.isSwitchStatement(p)||ts.isCatchClause(p)||ts.isForStatement(p)||ts.isForOfStatement(p)||ts.isWhileStatement(p))return true;if(ts.isBinaryExpression(p)&&[ts.SyntaxKind.AmpersandAmpersandToken,ts.SyntaxKind.BarBarToken,ts.SyntaxKind.QuestionQuestionToken].includes(p.operatorToken.kind)&&p.right.pos<=n.pos&&n.end<=p.right.end)return true;}return false;};
 const context=n=>{// 'effect' | nested function name | null
  for(let p=n.parent;p&&p!==node.parent;p=p.parent){
   if(ts.isCallExpression(p)&&ts.isIdentifier(p.expression)&&/^use(Layout)?Effect$/.test(p.expression.text)&&p.arguments[0]&&p.arguments[0].pos<=n.pos&&n.end<=p.arguments[0].end)return 'effect';
   if(ts.isVariableDeclaration(p)&&ts.isIdentifier(p.name)&&p.initializer&&p!==node&&p.initializer!==node&&/=>|function/.test(p.initializer.getText(info.sf).slice(0,400))&&isInsideFunctionOf(p.initializer,n))return p.name.text;
   if(ts.isFunctionDeclaration(p)&&p.name&&p!==node)return p.name.text;
  }
  return null;
 };
 const isInsideFunctionOf=(init,n)=>{for(let p=n.parent;p;p=p.parent){if((ts.isArrowFunction(p)||ts.isFunctionExpression(p))&&init.pos<=p.pos&&p.end<=init.end)return true;if(p===init)return false;}return false;};
 const routeOf=arg=>{
  if(!arg)return null;const text=arg.getText(info.sf);let m=API.exec(text);if(m)return m[1];
  for(const id of text.match(/[A-Za-z_$][\w$]*/g)??[]){const v=localStrings.get(id);if(v&&(m=API.exec(v)))return m[1];}
  return null;
 };
 const bucket=ctx=>{if(!nested.has(ctx))nested.set(ctx,{fetches:[],refs:new Set(),ext:[]});return nested.get(ctx);};
 // names that stand for a Pro address: a constant, or a local helper that builds the address from one
 (function collect(n){if((ts.isVariableDeclaration(n)&&n.initializer||ts.isFunctionDeclaration(n)&&n!==node)&&n.name&&ts.isIdentifier(n.name)){const text=(n.initializer??n).getText(info.sf).slice(0,600);let m=API.exec(text);if(!m&&text.length<400&&!/fetch\(/.test(text))for(const id of text.match(/[A-Za-z_$][\w$]*/g)??[]){const v=localStrings.get(id);if(v&&id!==n.name.text){m=API.exec(v);break;}}if(m&&!/fetch\(/.test(text))localStrings.set(n.name.text,m[0]);
   const ref=ts.isVariableDeclaration(n)&&/^useRef\(\s*([A-Za-z_$][\w$]*)\s*\)$/.exec(n.initializer.getText(info.sf));if(ref)bucket(n.name.text).refs.add(ref[1]);}
  ts.forEachChild(n,collect);})(node);
 (function visit(n){
  if(ts.isCallExpression(n)){
   const callee=n.expression;
   if(ts.isPropertyAccessExpression(callee)&&['rpc','from'].includes(callee.name.text)){
    const first=str(n.arguments[0]),target=callee.expression.getText(info.sf);
    if(first!==null&&!NOT_DB.has(target)){
     const storage=callee.name.text==='from'&&/\.storage$/.test(target);
     out.db.push({kind:storage?'storage':callee.name.text==='rpc'?'rpc':'table',name:first,always:!conditional(n),access:ACCESS_FILE.test(file)||/^(actor|proActor|access|gate)$/i.test(name)&&first==='profiles'});
    }
   }
   if(ts.isPropertyAccessExpression(callee)&&/^(getUser|getClaims|getSession)$/.test(callee.name.text)&&/auth$/.test(callee.expression.getText(info.sf)))out.db.push({kind:'auth',name:callee.name.text,always:!conditional(n),access:true});
   const restRpc=n.arguments[0]&&/\/rest\/v1\/rpc\/([a-z0-9_]+)/.exec(n.arguments[0].getText(info.sf));
   if(restRpc)out.db.push({kind:'rpc',name:restRpc[1],always:!conditional(n),access:ACCESS_FILE.test(file)});
   if(ts.isIdentifier(callee)&&callee.text==='fetch'){
    const route=routeOf(n.arguments[0]);
    if(route){
     const opts=n.arguments[1]?.getText(info.sf)??'',m=/method\s*:\s*['"`]([A-Z]+)['"`]/.exec(opts),method=m?m[1]:/method\s*[:,}]/.test(opts)?'VAR':'GET';
     const view=/view['"]?\s*[:=]\s*['"]([a-z_-]+)['"]|[?&]view=([a-z_-]+)/.exec(n.arguments[0].getText(info.sf));
     const f={route,method,view:view?.[1]??view?.[2]??null,ctx:context(n),line:info.sf.getLineAndCharacterOfPosition(n.getStart(info.sf)).line+1};
     out.fetches.push(f);if(f.ctx&&f.ctx!=='effect')bucket(f.ctx).fetches.push(f);
    }
   }
   if(ts.isIdentifier(callee)&&callee.text==='setInterval'){const ms=n.arguments[1]?.getText(info.sf)??'?';out.timers.push({ms,text:n.arguments[0]?.getText(info.sf).slice(0,160)??'',line:info.sf.getLineAndCharacterOfPosition(n.getStart(info.sf)).line+1});}
   if(ts.isPropertyAccessExpression(callee)&&callee.name.text==='addEventListener'){const ev=str(n.arguments[0]);if(ev&&/^(focus|visibilitychange|online|pageshow)$/.test(ev))out.listeners.push({event:ev,handler:n.arguments[1]?.getText(info.sf).slice(0,60)??''});}
   if(ts.isIdentifier(callee)&&callee.text==='import'||callee.kind===ts.SyntaxKind.ImportKeyword){
    const target=str(n.arguments[0])&&resolveFile(file,str(n.arguments[0]));
    if(target){// dynamic(() => import('./x').then(m => m.Name)): find the member named after it
     let top=n;while(top.parent&&!ts.isVariableDeclaration(top.parent)&&top.parent!==node)top=top.parent;
     const m=/\.then\(\s*\(?\s*(\w+)\s*\)?\s*=>\s*(?:\(\s*\{\s*default\s*:\s*)?\1\.(\w+)/.exec(node.getText(info.sf))||/\.then\(\s*\(?\s*(\w+)\s*\)?\s*=>\s*\1\.(\w+)/.exec(info.text.slice(n.pos,n.pos+400));
     out.refs.push({file:target,name:m?m[2]:'default',jsx:true,conditional:false,ctx:null,lazy:true});
    }
   }
  }
  if(ts.isIdentifier(n)&&!(ts.isPropertyAccessExpression(n.parent)&&n.parent.name===n)&&!(ts.isPropertyAssignment(n.parent)&&n.parent.name===n)&&!(ts.isVariableDeclaration(n.parent)&&n.parent.name===n)&&!ts.isTypeReferenceNode(n.parent)&&!(ts.isJsxClosingElement(n.parent))&&!(ts.isJsxAttribute(n.parent)&&n.parent.name===n)&&!ts.isBindingElement(n.parent)&&!ts.isParameter(n.parent)){
   const id=n.text,ctx=context(n);
   if(id!==name&&(info.imports.has(id)||info.decls.get(id))){
    const target=info.imports.has(id)?info.imports.get(id):{file,name:id},hit=find(target.file,target.name);
    if(hit){const jsx=ts.isJsxOpeningElement(n.parent)||ts.isJsxSelfClosingElement(n.parent);const ref={...hit,jsx,conditional:conditional(n),ctx,lazy:false};out.refs.push(ref);if(ctx&&ctx!=='effect')bucket(ctx).ext.push(ref);}
   }else if(ctx&&ctx!==id)bucket(ctx).refs.add(id);
   if(ctx==='effect')(out.effectNames??=new Set()).add(id);
  }
  ts.forEachChild(n,visit);
 })(node);
 // fetches that run from an effect: written in it, or in a local function an effect calls (transitively)
 const reached=new Set(),queue=[...(out.effectNames??[])];
 while(queue.length){const id=queue.pop();if(reached.has(id)||!nested.has(id))continue;reached.add(id);for(const r of nested.get(id).refs)queue.push(r);}
 const plain=!/^[A-Z]|^use[A-Z]/.test(name);// a helper, not a component or a hook: it runs when its caller does
 for(const f of out.fetches)f.onOpen=f.ctx==='effect'||reached.has(f.ctx)||plain;
 for(const r of out.refs)r.onOpen=r.jsx||r.ctx===null||r.ctx==='effect'||reached.has(r.ctx)||plain;
 delete out.effectNames;
 return out;
}

// ---------- server: what a route method asks ----------
// The permission in one question (migration 851) is written beside the questions it replaces: a request makes one or the others, never both.
// Without --one-question the count is of today (the variable off); with it, of the one question answering.
const ONE_QUESTION=flag('one-question')!==null;
const replacedByOne=c=>c.access&&(c.kind==='table'&&['profiles','professionals','pro_memberships'].includes(c.name)&&/src\/lib\/(pro\/(api-access|access|permission)\.ts|auth\/admin\.ts)#/.test(c.in)||c.kind==='rpc'&&c.name==='pro_has_module'&&/src\/lib\/pro\/api-access-module\.ts#/.test(c.in));
function serverCost(file,name){
 const seen=new Set(),all=[];
 (function go(f,n,always){const k=f+'#'+n;if(seen.has(k))return;seen.add(k);const a=analyse(f,n);for(const d of a.db)all.push({...d,always:always&&d.always,in:path.relative(root,f)+'#'+n});for(const r of a.refs){if(ACCESS_FILE.test(f)&&!ACCESS_FILE.test(r.file)&&!/lib\/session\//.test(r.file))continue;if(/lib\/(data|data-d1|cache|edge-cache)\//.test(r.file))continue;go(r.file,r.name,always&&!r.conditional);}})(file,name,true);
 return all.filter(c=>ONE_QUESTION?!replacedByOne(c):c.name!=='pro_request_permission');
}
const routes=new Map();
for(const file of files.keys()){
 const rel=path.relative(src,file);if(!/^app\/api\/pro\/.*\/route\.ts$/.test(rel))continue;
 const route=rel.replace(/^app\/api\/pro\//,'').replace(/\/route\.ts$/,''),info=parse(file),methods={};
 for(const m of ['GET','POST','PUT','PATCH','DELETE'])if(info.decls.has(m)){const hit=find(file,m);if(!hit)continue;const calls=serverCost(hit.file,hit.name);
  const data=calls.filter(c=>!c.access&&c.name!=='app_rate_limit_take'),access=calls.filter(c=>c.access),limit=calls.filter(c=>c.name==='app_rate_limit_take');
  methods[m]={admin:access.filter(c=>!['getSession','getClaims','pro_memberships'].includes(c.name)).length,min:data.filter(c=>c.always).length,max:data.length,accessMin:access.filter(c=>c.always).length,accessMax:access.length,limit:limit.length,rpc:[...new Set(data.filter(c=>c.kind==='rpc').map(c=>c.name))],tables:[...new Set(data.filter(c=>c.kind==='table').map(c=>c.name))],storage:[...new Set(calls.filter(c=>c.kind==='storage').map(c=>c.name))],calls};}
 const imports=new Set();(function deps(f,depth){if(imports.has(f)||depth>4)return;imports.add(f);for(const i of parse(f).imports.values())deps(i.file,depth+1);})(file,0);
 const list=[...imports].map(f=>path.relative(src,f));
 routes.set(route,{route,file:path.relative(root,file),methods,r2:list.some(f=>/r2-storage|lib\/storage\/|lib\/files\//.test(f)),cloudinary:list.some(f=>/cloudinary/.test(f)),email:list.some(f=>/lib\/email\/|transactional-email/.test(f)),push:list.some(f=>/lib\/push\//.test(f))});
}

// ---------- SQL: tables behind each function ----------
const sqlDir=path.join(root,'supabase/migrations'),tables=new Set(),fnBody=new Map();
for(const f of fs.readdirSync(sqlDir).filter(f=>f.endsWith('.sql')).sort()){
 const sql=fs.readFileSync(path.join(sqlDir,f),'utf8');
 for(const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-z0-9_]+)/gi))tables.add(m[1].toLowerCase());
 for(const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?([a-z0-9_]+)\s*\(/gi)){
  const rest=sql.slice(m.index,m.index+200000),tag=/\$[a-z_]*\$/i.exec(rest);if(!tag)continue;
  const start=tag.index+tag[0].length,end=rest.indexOf(tag[0],start);if(end<0)continue;
  fnBody.set(m[1].toLowerCase(),rest.slice(start,end).toLowerCase());
 }
}
const fnTables=new Map();
function tablesOf(fn,seen=new Set()){
 if(fnTables.has(fn))return fnTables.get(fn);if(seen.has(fn))return {read:new Set(),write:new Set(),uid:false};seen.add(fn);
 const body=fnBody.get(fn),out={read:new Set(),write:new Set(),uid:false};if(!body)return out;
 out.uid=/auth\.(uid|users|jwt)/.test(body);
 for(const m of body.matchAll(/(?:insert\s+into|update|delete\s+from)\s+(?:only\s+)?(?:public\.)?([a-z0-9_]+)/g))if(tables.has(m[1]))out.write.add(m[1]);
 for(const id of new Set(body.match(/[a-z_][a-z0-9_]*/g))){if(tables.has(id))out.read.add(id);else if(id!==fn&&fnBody.has(id)){const inner=tablesOf(id,seen);for(const t of inner.read)out.read.add(t);for(const t of inner.write)out.write.add(t);out.uid||=inner.uid;}}
 if(seen.size===1)fnTables.set(fn,out);return out;
}
const MONEY=/invoice|payment|pay_|payable|credit|retainer|einvoice|billing|receipt|refund|deposit|expense|purchase_order|financ|cash/;
const FILES=/file|photo|attachment|document_|_media|upload|image|scan|plan_sheets|signature/;
const ACCOUNT=new Set(['profiles','professionals','pro_memberships','user_blocks','user_push_tokens']);
function routeTables(r){
 const read=new Set(),write=new Set();let uid=false;
 for(const m of Object.values(r.methods)){for(const t of m.tables)read.add(t);for(const fn of m.rpc){const t=tablesOf(fn);for(const x of t.read)read.add(x);for(const x of t.write)write.add(x);uid||=t.uid;}}
 return {read,write,uid};
}
for(const r of routes.values()){
 const t=routeTables(r);r.tables=[...t.read].sort();r.writes=[...t.write].sort();
 r.outside=r.tables.filter(x=>!x.startsWith('pro_'));
 r.accounts=r.tables.some(x=>ACCOUNT.has(x))||t.uid;r.money=r.tables.some(x=>MONEY.test(x));r.filesDb=r.tables.some(x=>FILES.test(x));
 r.files=r.r2||r.cloudinary||Object.values(r.methods).some(m=>m.storage.length);// what keeps or serves a file, not what only names one
}

// ---------- client: what a screen requests ----------
function screen(file,name){
 const seen=new Map(),open=[],all=[],actions=[],timers=[],listeners=[];
 // state of a part: 2 = always drawn and run on opening, 1 = run on opening of a part drawn on a condition, 0 = only from an action
 (function go(f,n,state){const k=f+'#'+n,before=seen.get(k);if(before!==undefined&&before>=state)return;const first=before===undefined;seen.set(k,state);const a=analyse(f,n);
  if(/src\/app\/api\//.test(f))return;
  for(const x of a.fetches){const item={...x,in:path.relative(src,f)};if(x.method==='GET'&&x.onOpen&&state>0){if(state===2&&before!==2)open.push(item);if(!(before>0))all.push(item);}else if(first&&!(x.method==='GET'&&x.onOpen))actions.push(item);else if(first)actions.push(item);}
  if(first){for(const t of a.timers)timers.push({...t,in:path.relative(src,f)});if(a.listeners.length&&a.fetches.some(x=>x.onOpen))listeners.push({in:path.relative(src,f),events:[...new Set(a.listeners.map(l=>l.event))]});}
  for(const r of a.refs)go(r.file,r.name,!r.onOpen?0:state===2&&!r.conditional?2:Math.min(state,1));
 })(file,name,2);
 return {open,all,actions,timers,listeners,parts:seen.size};
}
const routeCost=(route,method,bound)=>{const r=routes.get(route)??routes.get(route.split('/')[0]),m=r?.methods[method==='VAR'?'POST':method]??r?.methods.POST;return m?m[bound]+m.admin:null;};
const sum=(list,bound)=>list.reduce((n,f)=>n+(routeCost(f.route,f.method,bound)??0),0);

// A screen is one or more components, looked up by name among the Pro components.
const where=new Map();for(const f of files.keys())if(/src\/components\/(pro|directory|dashboard)\//.test(f)||/src\/app\/\[locale\]\//.test(f))for(const[n,d]of parse(f).decls)if(d&&/^[A-Z]/.test(n)&&!where.has(n))where.set(n,f);
const S=(group,label,...names)=>({group,label,names});
const SCREENS=[
 S('panel','Inicio de Pro','ProTools'),S('panel','Lo que acompaña a toda sección','PanelProExtras'),
 S('panel','Solicitudes','LeadsWorkspace'),S('panel','Clientes y Productos (lista)','CatalogWorkspace'),S('panel','Citas','AgendaWorkspace'),
 S('panel','Cotizaciones','PrivateEstimatesWorkspace'),S('panel','Facturación','InvoiceWorkspace'),S('panel','Pagos','PaymentOverview','PaymentReceiptsWorkspace'),
 S('panel','Proyectos (lista)','ProjectsWorkspace'),S('panel','Tareas','TaskCenter'),S('panel','Horas','TimeReportView'),S('panel','Gastos','ExpensesWorkspace'),
 S('panel','Avisos y mensajes de clientes','NotificationCenter'),S('panel','Archivos','CompanyFiles'),S('panel','Equipo','ProTeamSection'),S('panel','Edición de Pro','EditionSettings'),
 S('panel','Estadísticas de mi negocio','ProReports','LeadOriginMetrics'),
 S('negocio','Proveedores','CompanyVendors'),S('negocio','Plantillas','FieldFlowSettings','CompanyTemplates'),S('negocio','Categorías','CompanyCategories'),S('negocio','Importar listas','CompanyCatalogs'),
 S('negocio','Perfil público','CompanyProfile'),S('negocio','Formulario de contacto','CompanyContactForm'),S('negocio','Sitio web','CompanySite'),S('negocio','Resultados de marketing','CompanyInsights'),
 S('negocio','Contabilidad','CompanyAccounting'),S('negocio','Documentos con su marca','DocumentBrandingSettings'),S('negocio','Factura electrónica','CompanyEinvoice'),S('negocio','Trabajos realizados','CompanyPortfolio'),
 S('negocio','Reuniones','MeetingTypes','CompanyMeetings'),S('negocio','Ayuda, formación y soporte','ProHelpCenter','ProTraining','ProSupport'),
 S('negocio','Próximamente (correo, anuncios, integraciones, conectores, automatización)','CompanyMarketing','CompanyAdBuilder','CompanyIntegrations','CompanyConnectors','CompanyAutomation'),
 S('trabajo','Resumen y marco del trabajo','WorkOverview','WorkHeader','WorkSidebar','WorkFlowSteps','WorkQuoteNextStep','WorkTracking','WorkClientInvite','WorkAcceptedEstimate'),
 S('trabajo','Tareas','WorkTasks'),S('trabajo','Cronograma','ProjectSchedule','ScheduleLinksPanel'),S('trabajo','Presupuestos','ProjectEstimates'),S('trabajo','Facturas','WorkInvoices'),S('trabajo','Créditos','WorkCredits'),
 S('trabajo','Costos y presupuesto','WorkBudgetForecast'),S('trabajo','Órdenes de compra','WorkPurchaseOrders'),S('trabajo','Archivos','WorkFiles','WorkFileOrganizer'),S('trabajo','Bitácora y avances','WorkUpdates'),
 S('trabajo','Mensajes con el cliente','WorkMessages'),S('trabajo','Horas','TimeTracking'),S('trabajo','Contratos','WorkContracts'),S('trabajo','Asignaciones','WorkAllowances'),
 S('trabajo','Selecciones','WorkSelections','SelectionTrackingPanel','SelectionVisibilityPanel'),S('trabajo','Tableros de ideas','WorkMoodBoards'),S('trabajo','Planos y mediciones','WorkTakeoffs','WorkFloorPlans'),
 S('trabajo','Licitaciones','WorkBids'),S('trabajo','Subcontratistas','WorkSubcontractors'),S('trabajo','Cambios','WorkChanges'),S('trabajo','Entrega','WorkDelivery'),
 S('trabajo','Vista del cliente','ClientDashboardEditor','ClientWorkSections'),S('trabajo','Notas, reuniones, correo y detalles','ProjectNotes','WorkMeetings','WorkProjectEmail','ProjectDetails'),
];
function merge(parts){const k=f=>f.method+' '+f.route+' '+(f.view??'')+' '+f.in+':'+f.line,uniq=l=>[...new Map(l.map(f=>[k(f),f])).values()];
 return {open:uniq(parts.flatMap(p=>p.open)),all:uniq(parts.flatMap(p=>p.all)),actions:uniq(parts.flatMap(p=>p.actions)),timers:uniq(parts.flatMap(p=>p.timers).map(t=>({...t,method:'T',route:t.ms}))),listeners:[...new Map(parts.flatMap(p=>p.listeners).map(l=>[l.in,l])).values()],parts:Math.max(...parts.map(p=>p.parts))};}
const screens=SCREENS.map(s=>{const found=s.names.filter(n=>where.has(n));return {...s,missing:s.names.filter(n=>!where.has(n)),...merge(found.map(n=>screen(where.get(n),n)))};});
// Pages of Pro drawn by the server: what the page itself asks, and what its parts request once in the browser.
const PAGE=/^app\/\[locale\]\/(dashboard\/pro|admin\/pro|contratacr-pro|pagar|sitio|baja-pro|confirmar-pro|licitacion-proveedor|orden-proveedor|formulario-contacto|dashboard\/cotizaciones|dashboard\/subcontratista|dashboard\/unirse-proyecto|dashboard\/mi-proyecto)(\/.*)?\/page\.tsx$/;
const pages=[...files.keys()].filter(f=>PAGE.test(path.relative(src,f))).map(f=>{const calls=serverCost(f,'default'),s=screen(f,'default');
 return {page:'/'+path.relative(src,f).replace(/^app\/\[locale\]\//,'').replace(/\/page\.tsx$/,''),min:calls.filter(c=>c.always&&c.kind!=='auth'||c.name==='getUser'&&c.always).length,max:calls.filter(c=>c.kind!=='auth'||c.name==='getUser').length,rpc:[...new Set(calls.filter(c=>c.kind==='rpc').map(c=>c.name))],tables:[...new Set(calls.filter(c=>c.kind==='table').map(c=>c.name))],open:s.open,all:s.all,actions:s.actions};});

// ---------- output ----------
const routeList=[...routes.values()];
const one=flag('route');
if(one){const r=routes.get(one);if(!r){console.error('no such route');process.exit(1);}for(const[m,v]of Object.entries(r.methods)){console.log(`\n${m}: data ${v.min}-${v.max}, access ${v.accessMin}-${v.accessMax}, limit ${v.limit}`);for(const c of v.calls)console.log(`  ${c.always?'always':'branch'} ${c.access?'access':'data  '} ${c.kind} ${c.name}  (${c.in})`);}console.log('\ntables',r.tables.join(', '));process.exit(0);}
const sc=flag('screen');
if(sc){const s=screens.find(s=>s.names.includes(sc)||s.label===sc);if(!s){console.error('no such screen');process.exit(1);}const show=(title,list)=>{console.log(`\n${title}`);const seen=new Map();for(const f of list){const k=`${f.method} ${f.route}${f.view?' view='+f.view:''}`;seen.set(k,[...(seen.get(k)??[]),f.in.replace('components/pro/','')+':'+f.line]);}for(const[k,v]of seen)console.log(`  ${k}  ×${v.length}  [${routeCost(k.split(' ')[1],k.split(' ')[0],'min')}-${routeCost(k.split(' ')[1],k.split(' ')[0],'max')}]  ${v.slice(0,3).join(' ')}`);};
 show('OPEN (always drawn)',s.open);show('OPEN (every part)',s.all);show('ACTIONS',s.actions);console.log('\nTIMERS',s.timers);console.log('LISTENERS',s.listeners);process.exit(0);}
if(flag('json')){console.log(JSON.stringify({pages,routes:routeList.map(r=>({...r,methods:Object.fromEntries(Object.entries(r.methods).map(([m,v])=>[m,{...v,calls:undefined}]))})),screens},null,1));process.exit(0);}

if(flag('permission')){// questions to the database for the permission (the calls to the accounts server are counted apart)
 const rows=routeList.flatMap(r=>Object.entries(r.methods).map(([m,v])=>{const db=v.calls.filter(c=>c.access&&c.kind!=='auth'&&c.name!=='app_rate_limit_take');return {route:r.route,m,min:db.filter(c=>c.always).length,max:db.length,auth:v.calls.filter(c=>c.kind==='auth').length};}));
 const hist={};for(const x of rows){const k=`${x.min} a ${x.max}`;hist[k]=(hist[k]??0)+1;}
 console.log(`permission, ${ONE_QUESTION?'one question on':'as today'}: methods ${rows.length} · questions to the database written ${rows.reduce((n,x)=>n+x.min,0)} a ${rows.reduce((n,x)=>n+x.max,0)} · calls to the accounts server written ${rows.reduce((n,x)=>n+x.auth,0)}`);
 console.log('| Consultas del permiso (siempre a todas las escritas) | Métodos |\n|---|---|');for(const[k,n]of Object.entries(hist).sort())console.log(`| ${k} | ${n} |`);
 process.exit(0);}
const proTables=[...tables].filter(t=>t.startsWith('pro_'));
const usedTables=new Set(routeList.flatMap(r=>r.tables)),usedFns=new Set(routeList.flatMap(r=>Object.values(r.methods).flatMap(m=>m.rpc)));
console.log(`routes ${routeList.length} · methods ${routeList.reduce((n,r)=>n+Object.keys(r.methods).length,0)} · functions named ${usedFns.size} · pro tables in SQL ${proTables.length} · tables reached from routes ${usedTables.size}`);
console.log(`routes touching accounts ${routeList.filter(r=>r.accounts).length} · money ${routeList.filter(r=>r.money).length} · files ${routeList.filter(r=>r.files).length} · e-mail ${routeList.filter(r=>r.email).length} · push ${routeList.filter(r=>r.push).length}`);
const uniq=l=>new Set(l.map(f=>f.method+' '+f.route+(f.view??''))).size;
for(const group of ['panel','negocio','trabajo']){
 console.log(`\n### ${group}\n\n| Pantalla | Al abrir: pedidos | consultas | Con todas sus partes: pedidos | consultas | Acciones distintas | Relojes | Vuelve a pedir al regresar |\n|---|---|---|---|---|---|---|---|`);
 for(const s of screens.filter(s=>s.group===group).sort((a,b)=>sum(b.open,'min')-sum(a.open,'min')))
  console.log(`| ${s.label}${s.missing.length?' (sin '+s.missing.join(', ')+')':''} | ${s.open.length} | ${sum(s.open,'min')} a ${sum(s.open,'max')} | ${s.all.length} | ${sum(s.all,'min')} a ${sum(s.all,'max')} | ${uniq(s.actions)} | ${s.timers.map(t=>t.ms).join(', ')} | ${s.listeners.length} |`);}
console.log('\n### páginas\n\n| Página | Consultas al dibujarla | Luego, en el navegador: pedidos | consultas | Funciones y tablas |\n|---|---|---|---|---|');
for(const p of pages)console.log(`| ${p.page} | ${p.min} a ${p.max} | ${p.open.length} | ${sum(p.open,'min')} a ${sum(p.open,'max')} | ${[...p.rpc,...p.tables].slice(0,8).join(', ')} |`);
// Modules, by the name of the route (approximate: the name decides).
const MODULES=[['Resumen y preferencias',/^(overview-layout|getting-started|home-guide|editions|access|app-manifest|brand-info|demo|saved-reports|task-views|selection-tracker-views|expense-meta|discount-presets|document-branding|cost-codes|service-packages)$/],
 ['Avisos',/^notification/],['Asistente e IA',/^(ai|assistant|visit-preparation)/],['Equipo y permisos',/^(team|team-roles|workspace|company-folder-access)$/],
 ['Tareas',/^(task-|team-task-|work-tasks|work-punchlist)/],['Horas',/^(time-|person-workdays|work-timers)/],['Agenda y citas',/^(appointment-|agenda|meeting-types|company-meetings|schedule-|estimate-schedule|work-calendar|work-schedule|project-schedule)/],
 ['Catálogo e inventario',/^catalog/],['Clientes',/^(client-|identity-lookup)/],['Solicitudes',/^(lead-|request-|manual-lead-)/],
 ['Cotizaciones, contratos y firma',/^(quote|private-estimate|esign|contract)/],['Facturas, pagos y gastos',/^(invoice-|payment-|credit|pay$|payables|cash-flow|income-statement|finance-reports|accounting|einvoice|expense|allowance|work-billing|work-invoices|work-costs|work-budget|work-profitability|reports)/],
 ['Compras, licitaciones y subcontratos',/^(bid|po-portal|purchase-order|subcontractors|sub-portal|company-vendors)/],['Selecciones, tableros y planos',/^(selection|mood-board|floor-|takeoffs|file-annotations)/],
 ['Bitácora diaria',/^daily-log/],['Archivos',/^(company-file|company-daily-log-files|file-|work-file|work-message-files)/],
 ['Trabajos y proyectos',/^(work-|project|projects|field-flow)/],['Marketing, sitio y formulario',/^(marketing|social|site|company-ad|ads-tracking|promotions|contact-form|company-portfolio|company-site|company-email|correos-prueba)/],
 ['Negocio en el directorio',/^(dir-listing|menu|place-|reservations|table-reservations|review-replies)/],['Integraciones',/^(integrations|connectors|oauth|company-automation|company-support|company-training)/]];
const moduleOf=r=>MODULES.find(([,re])=>re.test(r.route))?.[0]??'Otros';
if(flag('modules')){
 console.log('| Módulo | Rutas | Métodos | Tablas que toca | Tablas que escribe | De fuera de Pro | Rutas con pagos | Rutas con archivos | Correo |\n|---|---|---|---|---|---|---|---|---|');
 const groups=new Map();for(const r of routeList){const m=moduleOf(r);groups.set(m,[...(groups.get(m)??[]),r]);}
 for(const[m,list]of[...groups].sort((a,b)=>a[1].length-b[1].length)){const u=k=>new Set(list.flatMap(r=>r[k]));
  console.log(`| ${m} | ${list.length} | ${list.reduce((n,r)=>n+Object.keys(r.methods).length,0)} | ${u('tables').size} | ${u('writes').size} | ${[...u('outside')].filter(t=>!['profiles','professionals'].includes(t)).slice(0,6).join(', ')} | ${list.filter(r=>r.money).length} | ${list.filter(r=>r.files).length} | ${list.filter(r=>r.email).length} |`);}
 const shared=new Map();for(const r of routeList)for(const t of r.tables)shared.set(t,(shared.get(t)??new Set()).add(moduleOf(r)));
 console.log('\nTables reached from most modules:',[...shared].sort((a,b)=>b[1].size-a[1].size).slice(0,14).map(([t,m])=>`${t} ${m.size}`).join(', '));
 if(flag('list'))for(const[m,list]of groups)console.log(`\n${m}: ${list.map(r=>r.route).join(' ')}`);
 process.exit(0);}
console.log('\n| Ruta | Métodos | Lectura (GET) | Escritura | Tablas | Cuentas | Pagos | Archivos |\n|---|---|---|---|---|---|---|---|');
for(const r of routeList.sort((a,b)=>b.tables.length-a.tables.length)){const g=r.methods.GET,w=Object.entries(r.methods).filter(([m])=>m!=='GET').map(([m,v])=>`${m} ${v.min}-${v.max}`).join(', ');
 console.log(`| ${r.route} | ${Object.keys(r.methods).join(' ')} | ${g?g.min+'-'+g.max:''} | ${w} | ${r.tables.length} | ${r.accounts?'sí':''} | ${r.money?'sí':''} | ${r.files?'sí':''} |`);}
