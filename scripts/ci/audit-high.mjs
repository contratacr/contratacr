#!/usr/bin/env node
// npm audit de dependencias de producción: falla con cualquier aviso high o
// critical, salvo los de la lista de abajo. Cada excepción lleva el motivo y
// una fecha de vencimiento: pasada esa fecha deja de valer y el check vuelve a
// fallar hasta que alguien la revise.
import { spawnSync } from "node:child_process";

const excepciones = [
  {
    id: "GHSA-ghv9-86vm-4v8m",
    paquete: "cross-spawn",
    vence: "2026-12-14",
    motivo:
      "Inyección de comandos solo en Windows al lanzar archivos .bat/.cmd. Llega en 7.0.6 por herramientas de " +
      "compilación y de línea de comandos (@capacitor/cli, la compilación de OpenNext vía foreground-child, eslint), " +
      "nunca por el Worker; CI corre en Linux y el desarrollo en macOS. Las versiones arregladas (7.1.0-7.1.2 y 8.0.0, " +
      "del 28 y 29-nov-2026) tienen menos de 2 semanas. Pendiente: override cross-spawn ^7.1.2 desde el 13-dic-2026.",
  },
  {
    id: "GHSA-fc5q-39xc-vjpf",
    paquete: "picomatch",
    vence: "2026-12-15",
    motivo:
      "ReDoS con extglobs. Desde el 17-nov-2026 el aviso marca todas las versiones y no hay arreglo. " +
      "Solo llega por next-intl -> @parcel/watcher, el vigilante de archivos del extractor de mensajes " +
      "en desarrollo; los patrones los fija el proyecto, ninguna entrada de usuarios llega ahí.",
  },
  {
    id: "GHSA-7487-9gcw-9w8w",
    paquete: "websocket-driver",
    vence: "2026-12-10",
    motivo:
      "Consumo de memoria con fragmentos vacíos. " +
      "Solo llega por firebase-admin -> @firebase/database-compat -> @firebase/database -> faye-websocket, el " +
      "cliente de Realtime Database, que la app no usa: el Worker importa solo firebase-admin/app y " +
      "firebase-admin/messaging (push), y desde ahí ninguna cadena de require llega a lib/database ni a @firebase; " +
      "la compilación OpenNext del 30-nov-2026 no contiene @firebase, faye-websocket ni websocket-driver. Además los " +
      "avisos son del lado servidor de WebSocket. Los otros 3 avisos ya se corrigen con el override websocket-driver " +
      "0.8.0 (16-nov-2026). Este necesita 0.8.1, del 26-nov-2026, que tiene menos de 2 semanas. " +
      "Pendiente: override websocket-driver ^0.8.1 desde el 10-dic-2026.",
  },
  {
    id: "GHSA-mxfr-rg9v-vp3c",
    paquete: "websocket-driver",
    vence: "2026-12-15",
    motivo:
      "Caída del servidor si el cliente envía datos en el mismo bloque TCP que las cabeceras (aviso del 4-dic-2026). " +
      "Solo llega por firebase-admin -> @firebase/database-compat -> @firebase/database -> faye-websocket, el " +
      "cliente de Realtime Database, que la app no usa: el Worker importa solo firebase-admin/app y " +
      "firebase-admin/messaging (push), y la compilación OpenNext no contiene @firebase, faye-websocket ni " +
      "websocket-driver. Necesita 0.8.3, del 1-dic-2026, que tiene menos de 2 semanas. " +
      "Pendiente: override websocket-driver ^0.8.3 desde el 15-dic-2026.",
  },
  {
    id: "GHSA-pgmr-8h6h-x8vv",
    paquete: "websocket-driver",
    vence: "2026-12-15",
    motivo:
      "Consumo de memoria si el cliente sigue enviando datos tras el cierre del servidor (aviso del 4-dic-2026). " +
      "Solo llega por firebase-admin -> @firebase/database-compat -> @firebase/database -> faye-websocket, el " +
      "cliente de Realtime Database, que la app no usa: el Worker importa solo firebase-admin/app y " +
      "firebase-admin/messaging (push), y la compilación OpenNext no contiene @firebase, faye-websocket ni " +
      "websocket-driver. Necesita 0.8.3, del 1-dic-2026, que tiene menos de 2 semanas. " +
      "Pendiente: override websocket-driver ^0.8.3 desde el 15-dic-2026.",
  },
  {
    id: "GHSA-j7r2-xppq-m353",
    paquete: "websocket-driver",
    vence: "2026-12-12",
    motivo:
      "Consumo de memoria con fragmentos pequeños que retienen lecturas TCP (aviso del 3-dic-2026). " +
      "Solo llega por firebase-admin -> @firebase/database-compat -> @firebase/database -> faye-websocket, el " +
      "cliente de Realtime Database, que la app no usa: el Worker importa solo firebase-admin/app y " +
      "firebase-admin/messaging (push), y la compilación OpenNext no contiene @firebase, faye-websocket ni " +
      "websocket-driver. Necesita 0.8.2, del 28-nov-2026, que tiene menos de 2 semanas. " +
      "Pendiente: override websocket-driver ^0.8.2 desde el 12-dic-2026.",
  },
  {
    id: "GHSA-v674-7268-hvqh",
    paquete: "websocket-driver",
    vence: "2026-12-10",
    motivo:
      "Consumo de memoria con datos recibidos tras cerrar el socket. " +
      "Solo llega por firebase-admin -> @firebase/database-compat -> @firebase/database -> faye-websocket, el " +
      "cliente de Realtime Database, que la app no usa: el Worker importa solo firebase-admin/app y " +
      "firebase-admin/messaging (push), y desde ahí ninguna cadena de require llega a lib/database ni a @firebase; " +
      "la compilación OpenNext del 30-nov-2026 no contiene @firebase, faye-websocket ni websocket-driver. Además los " +
      "avisos son del lado servidor de WebSocket. Los otros 3 avisos ya se corrigen con el override websocket-driver " +
      "0.8.0 (16-nov-2026). Este necesita 0.8.1, del 26-nov-2026, que tiene menos de 2 semanas. " +
      "Pendiente: override websocket-driver ^0.8.1 desde el 10-dic-2026.",
  },
  {
    id: "GHSA-w3gc-668g-rf8f",
    paquete: "cross-spawn",
    vence: "2026-12-14",
    motivo:
      "Inyección de comandos solo en Windows cuando el comando no es un nombre de programa simple. Mismo origen y " +
      "mismo análisis que GHSA-ghv9-86vm-4v8m: llega por herramientas de compilación y de línea de comandos, nunca " +
      "por el Worker; CI corre en Linux y el desarrollo en macOS. Arreglado en 7.1.1 (28-nov-2026), con menos de 2 " +
      "semanas. Pendiente: override cross-spawn ^7.1.2 desde el 13-dic-2026.",
  },
  {
    id: "GHSA-m6qr-m48x-3xhh",
    paquete: "cross-spawn",
    vence: "2026-12-14",
    motivo:
      "Inyección de argumentos solo en Windows (barras invertidas antes de comillas dobles). Mismo origen y mismo " +
      "análisis que GHSA-ghv9-86vm-4v8m: llega por herramientas de compilación y de línea de comandos, nunca por el " +
      "Worker; CI corre en Linux y el desarrollo en macOS. Arreglado en 7.1.0 (28-nov-2026), con menos de 2 semanas. " +
      "Pendiente: override cross-spawn ^7.1.2 desde el 13-dic-2026.",
  },
  {
    id: "GHSA-hrxw-jjj6-2g2j",
    paquete: "dompurify",
    vence: "2026-12-08",
    motivo:
      "Evasión de SAFE_FOR_TEMPLATES con formularios anidados. Solo llega como dependencia opcional de jspdf; el " +
      "código del proyecto no usa dompurify ni la opción SAFE_FOR_TEMPLATES. Arreglado en 3.5.0 (22-nov-2026), que " +
      "cumple 2 semanas el 6-dic-2026. Pendiente: override dompurify ^3.5.0 desde el 6-dic-2026.",
  },
];

const hoy = new Date().toISOString().slice(0, 10);
const vigentes = new Map(excepciones.filter((e) => e.vence >= hoy).map((e) => [e.id, e]));
for (const e of excepciones) if (e.vence < hoy) console.error(`Excepción vencida (${e.vence}): ${e.id} en ${e.paquete}. Revisala.`);

const r = spawnSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
let informe;
try { informe = JSON.parse(r.stdout); } catch {
  console.error("No se pudo leer la salida de npm audit.");
  console.error(r.stderr || r.stdout);
  process.exit(1);
}
if (informe.error) { console.error("npm audit falló:", JSON.stringify(informe.error)); process.exit(1); }

const graves = new Map();
const ignorados = new Map();
for (const [paquete, v] of Object.entries(informe.vulnerabilities ?? {})) {
  for (const via of v.via ?? []) {
    if (typeof via !== "object" || !["high", "critical"].includes(via.severity)) continue;
    const id = String(via.url ?? "").split("/").pop() || String(via.source);
    const destino = vigentes.has(id) ? ignorados : graves;
    destino.set(`${id} ${paquete}`, `${via.severity} ${paquete} ${via.range ?? ""} ${via.title ?? ""} ${via.url ?? ""}`.trim());
  }
}

for (const [, linea] of ignorados) console.log(`Excepción revisada: ${linea}`);
if (graves.size > 0) {
  console.error(`${graves.size} aviso(s) high/critical en dependencias de producción:`);
  for (const [, linea] of graves) console.error(`- ${linea}`);
  process.exit(1);
}
console.log("Audit high/critical: sin avisos pendientes.");
