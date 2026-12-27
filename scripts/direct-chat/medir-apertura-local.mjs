// LOCAL ONLY, no database and no account: what Mensajes asks for when it opens, and that no message is lost while its channel opens
// (docs/infra/mensajes-relectura.md, section 8). The real inbox, its real channel and the real recovery on coming back, in a real browser; the server
// is a small one made here, with made-up people, that reads its messages at the moment the request arrives and signals each message to the open channels.
//   node scripts/direct-chat/medir-apertura-local.mjs [--antes=<commit>] [--ver] [--solo]
// --antes: the inbox and the hook as they were in that commit, to compare. --ver: each request with its moment. --solo: only the opening.
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { build } from "esbuild";
import { chromium, devices, webkit } from "playwright";
import { WebSocketServer } from "ws";

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true]; }));
const YO = "00000001-0000-4000-8000-000000000000", OTRA = "00000002-0000-4000-8000-000000000000", CHAT = "00000003-0000-4000-8000-000000000000";
const FALSOS = {
  "next-intl": "export const useLocale=()=>'es',useTranslations=()=>Object.assign((k)=>k,{rich:(k)=>k,has:()=>true,raw:(k)=>k});export const NextIntlClientProvider=({children})=>children;",
  "next/navigation": "const p=new URLSearchParams(location.search),r={push(){},replace(){},back(){},refresh(){},prefetch(){}};export const useSearchParams=()=>p,useRouter=()=>r,usePathname=()=>'/mensajes',useParams=()=>({}),redirect=()=>{},notFound=()=>{};",
  "@/i18n/navigation": "import React from 'react';const r={push(){},replace(){},back(){},refresh(){},prefetch(){}};export const useRouter=()=>r,usePathname=()=>'/mensajes',redirect=()=>{},Link=({href,children,...x})=>React.createElement('a',{href:String(href),...x},children);",
  "next/link": "import React from 'react';export default ({href,children,prefetch,...x})=>React.createElement('a',{href:String(href),...x},children);",
  "next/image": "import React from 'react';export default ({src,alt})=>React.createElement('img',{alt});", "next/dynamic": "export default ()=>()=>null;",
  "@/hooks/use-auth": `const a={user:{id:'${YO}'},loading:false,profile:{id:'${YO}',role:'client'}};export const useAuth=()=>a;`,
  "@/components/site-features": "const f={directorySections:[]};export const useSiteFeatures=()=>f;",
  "@/lib/supabase/client": `const chs=[];const c={auth:{getSession:async()=>({data:{session:{access_token:'x',user:{id:'${YO}'}}},error:null}),refreshSession:async()=>({}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},realtime:{setAuth:async()=>{},getChannels:()=>chs,connect(){},sendHeartbeat:async()=>{}},channel:()=>{const h={on:()=>h,subscribe(){return h;}};return h;},removeChannel:async()=>{}};export const createClient=()=>c;`,
};
const CAMBIADOS = ["src/components/dashboard/direct-chat-inbox.tsx", "src/hooks/use-mensajes-por-canal.ts", "src/lib/direct-chat/copia-cliente.ts"];
const raiz = process.cwd();
const js = (await build({
  stdin: { resolveDir: raiz, loader: "tsx", contents: `import {createRoot} from "react-dom/client";import {DirectChatInbox} from "@/components/dashboard/direct-chat-inbox";import {installAppResumeRecovery} from "@/lib/app-resume-recovery";installAppResumeRecovery(()=>{});createRoot(document.getElementById("app")!).render(<DirectChatInbox/>);` },
  bundle: true, write: false, format: "iife", platform: "browser", tsconfig: "tsconfig.json", jsx: "automatic", minify: true, logLevel: "error", define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" }, loader: { ".svg": "empty", ".png": "empty", ".webp": "empty", ".css": "empty" },
  plugins: [{ name: "falsos", setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(FALSOS, a.path) ? { path: a.path, namespace: "falso" } : undefined));
    b.onLoad({ filter: /.*/, namespace: "falso" }, (a) => ({ contents: FALSOS[a.path], resolveDir: raiz }));
    if (args.antes) b.onLoad({ filter: /\.tsx?$/ }, (a) => { const f = CAMBIADOS.find((x) => a.path === `${raiz}/${x}`); return f ? { contents: execFileSync("git", ["show", `${args.antes}:${f}`], { encoding: "utf8", maxBuffer: 1 << 25 }), loader: f.endsWith("x") ? "tsx" : "ts" } : undefined; });
  } }],
})).outputFiles[0].text;

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
/** One server for each visit: `lista`, `hilo` and `canal` are how long each takes to answer. */
async function servidor({ lista = 700, hilo = 300, canal = 780, areas = "chat" } = {}) {
  const t0 = { t: 0 }, pedidos = [], mensajes = [{ id: "00000000-0000-4000-8000-000000000100", sender_id: OTRA, body: "primero", created_at: new Date(Date.now() - 60_000).toISOString() }], abiertos = new Set(); let caido = false;
  const fila = () => ({ id: CHAT, client_id: YO, professional_id: OTRA, professional_profile_id: OTRA, status: "open", professionals: { profiles: { full_name: "Persona de prueba" } }, client_profile: { full_name: "Yo" }, last_message: mensajes.at(-1).body, last_message_at: mensajes.at(-1).created_at, client_unread_count: 0, professional_unread_count: 0 });
  const http = createServer(async (q, r) => {
    const u = new URL(q.url, "http://x");
    if (u.pathname === "/app.js") { r.setHeader("content-type", "text/javascript; charset=utf-8"); r.end(js); return; }
    if (!u.pathname.startsWith("/api/")) { r.setHeader("content-type", "text/html; charset=utf-8"); r.end(`<!doctype html><meta name="viewport" content="width=device-width"><meta name="ccr-tiempo-real" content="${areas}"><div id="app"></div><script src="/app.js"></script>`); return; }
    if (u.pathname !== "/api/direct-chat" || q.method !== "GET") { r.setHeader("content-type", "application/json"); r.end("{}"); return; }
    const id = u.searchParams.get("id"), status = u.searchParams.get("status"); pedidos.push({ a: Date.now() - t0.t, que: id ? "hilo" : status ?? "lista", url: u.search });
    // Read when it arrives: whatever comes later is not in the answer.
    const cuerpo = JSON.stringify(id ? { ...(u.searchParams.get("fila") === "0" ? {} : { conversation: fila() }), messages: [...mensajes] } : { conversations: status ? [] : [fila()] });
    await espera(id ? hilo : lista); r.setHeader("content-type", "application/json"); r.end(cuerpo);
  });
  const ws = new WebSocketServer({ noServer: true });
  http.on("upgrade", async (q, s, cabeza) => { if (caido) { s.destroy(); return; } await espera(canal); ws.handleUpgrade(q, s, cabeza, (c) => { abiertos.add(c); c.on("close", () => abiertos.delete(c)); c.on("message", (m) => { if (String(m) === "ping") c.send("pong"); }); c.send(JSON.stringify({ tema: "canal", que: "listo", persona: YO })); }); });
  await new Promise((r) => http.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${http.address().port}/mensajes`, pedidos, t0, caer: (v) => { caido = v; if (v) for (const c of abiertos) c.terminate(); }, abiertos,
    llega: (texto) => { mensajes.push({ id: `00000000-0000-4000-8000-${String(200 + mensajes.length).padStart(12, "0")}`, sender_id: OTRA, body: texto, created_at: new Date().toISOString() }); for (const c of abiertos) c.send(JSON.stringify({ tema: "chat", que: "mensaje", c: CHAT })); },
    cerrar: async () => { for (const c of abiertos) c.terminate(); http.closeAllConnections(); await new Promise((r) => http.close(r)); } };
}
const EQUIPOS = { "computadora (Chromium)": [chromium, { viewport: { width: 1280, height: 800 } }, ""], "teléfono (WebKit, iPhone)": [webkit, devices["iPhone 13"], `?conversation=${CHAT}`] };
const veces = (s) => { const n = {}; for (const p of s.pedidos) n[p.que] = (n[p.que] ?? 0) + 1; return `lista ${n.lista ?? 0}, archivadas ${n.archived ?? 0}, bloqueadas ${n.blocked ?? 0}, conversación ${n.hilo ?? 0}`; };
const ver = (s) => { if (args.ver) console.log(s.pedidos.map((p) => `    ${(p.a / 1000).toFixed(2)} s ${p.que} ${p.url}`).join("\n")); };
let perdidos = 0;
for (const [nombre, [motor, opciones, busca]] of Object.entries(EQUIPOS)) {
  const b = await motor.launch(); console.log(`\n${nombre}`);
  /** Opens Mensajes; `mientras` acts from the first request on. */
  const visita = async (tiempos, mientras) => {
    const s = await servidor(tiempos), c = await b.newContext(opciones), p = await c.newPage(); const errores = []; p.on("pageerror", (e) => errores.push(e.message));
    s.t0.t = Date.now(); await p.goto(s.url + busca); while (!s.pedidos.length) { if (errores.length) throw new Error(errores[0]); await espera(2); }
    // In the conversation, not in the preview of its row.
    const seVe = async (t, ms = 5_000) => { const ok = await p.waitForFunction((x) => [...document.querySelectorAll("p,span,div")].some((n) => !n.childElementCount && n.textContent.trim() === x && !n.closest(".ccr-fila-chat")), t, { timeout: ms, polling: 25 }).then(() => true, () => false); if (!ok) { perdidos++; console.log(`  PERDIDO: ${t}`); } return ok; };
    try { return await mientras(s, p, seVe); } finally { if (errores.length) console.log(`  errores: ${errores[0].slice(0, 200)}`); await c.close(); await s.cerrar(); }
  };
  const vista = (p, v) => p.evaluate((x) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => x }); document.dispatchEvent(new Event("visibilitychange")); }, v);
  // 1. Opening, with the channel ready before, at the same time and after what is asked.
  for (const [cuando, canal] of [["el canal abre antes que la lista", 60], ["el canal abre mientras se pinta la lista", 690], ["el canal abre después", 900]]) await visita({ canal }, async (s, _p, seVe) => { await seVe("primero"); await espera(2_200); console.log(`  abrir, ${cuando}: ${veces(s)}`); ver(s); });
  // The channel ready around the instant in which the list is painted and the conversation is asked for.
  const juntos = {}; for (let canal = 680; canal <= 760; canal += 5) await visita({ canal }, async (s, _p, seVe) => { await seVe("primero"); await espera(400); const n = s.pedidos.filter((p) => p.que === "hilo").length; juntos[n] = (juntos[n] ?? 0) + 1; });
  console.log(`  el canal abre entre 80 ms antes y después de pintar: ${Object.entries(juntos).map(([n, v]) => `${v} con la conversación pedida ${n} ${n === "1" ? "vez" : "veces"}`).join(", ")}`);
  if (args.solo) { await b.close(); continue; }
  // 2. A message in each moment of the opening: it must be on screen without waiting for the reading of every two minutes.
  const casos = [60, 690, 900].flatMap((canal) => Array.from({ length: 16 }, (_, i) => [canal, i * 100])); let bien = 0;
  const una = async () => { for (let c; (c = casos.shift());) { const [canal, ms] = c; if (await visita({ canal }, async (s, _p, seVe) => { await espera(ms); s.llega(`entre ${ms}`); return seVe(`entre ${ms}`); })) bien++; } };
  const todas = casos.length; await Promise.all([una(), una(), una(), una()]);
  console.log(`  un mensaje en cada momento de la apertura: ${bien} de ${todas} en pantalla`);
  // 3. Back from another app, with the channel alive.
  await visita({}, async (s, p, seVe) => { await seVe("primero"); await espera(2_500); await vista(p, "hidden"); await espera(31_000); s.pedidos.length = 0; s.t0.t = Date.now(); await vista(p, "visible"); s.llega("al volver"); await seVe("al volver"); await espera(2_000); console.log(`  volver tras 31 s, con un mensaje: ${veces(s)}`); ver(s); });
  await visita({}, async (s, p, seVe) => { await seVe("primero"); await espera(2_500); await vista(p, "hidden"); await espera(31_000); s.pedidos.length = 0; s.t0.t = Date.now(); await vista(p, "visible"); await espera(2_500); console.log(`  volver tras 31 s, sin nada nuevo: ${veces(s)}`); ver(s); });
  // 4. The connection falls, a message comes meanwhile, and it is back.
  await visita({}, async (s, _p, seVe) => { await seVe("primero"); await espera(2_500); s.pedidos.length = 0; s.t0.t = Date.now(); s.caer(true); await espera(300); s.llega("sin conexión"); s.caer(false); await seVe("sin conexión", 9_000); await espera(1_500); console.log(`  perder la conexión y volver: ${veces(s)}`); ver(s); });
  await b.close();
}
console.log(perdidos ? `\n${perdidos} mensajes sin llegar` : "\nNingún mensaje perdido"); process.exitCode = perdidos ? 1 : 0;
