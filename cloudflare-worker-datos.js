import { WorkerEntrypoint } from "cloudflare:workers";
import { avisados, avisos, envia, estado, minuto, olvida, pide } from "./src/lib/datos/trabajador";

// Data Worker (docs/infra/puerta-de-datos.md): what the site asks of the areas that are saved in D1. Its own Worker, so that the main one only carries the door (src/lib/datos/puerta.ts).
// No public URL: only who has the DATOS binding reaches it, and it says who is asking, already checked. It is deployed only in test, and only with DATA_DOOR_D1=1 (wrangler.datos.jsonc).
export default class Datos extends WorkerEntrypoint {
  fetch() { return new Response(null, { status: 404 }); }
  pide(peticion, quien) { return pide(this.env, this.ctx, peticion, quien); }
  estado(area) { return estado(this.env, area); }
  avisos() { return avisos(this.env); }
  envia(area) { return envia(this.env, area); }
  avisados(ids, fallaron) { return avisados(this.env, ids, fallaron); }
  olvida(persona) { return olvida(this.env, persona); }
  async scheduled() { await minuto(this.env); }
}
