// "Usando la app ahora" (/admin). Cuenta personas distintas en los últimos 5 y 30 minutos SOLO en memoria. Vive en el
// Durable Object de cloudflare-worker-en-vivo.js; aquí está la cuenta, sin nada de Cloudflare, para poder probarla.
// Privacidad: de cada visita queda un hash con una sal al azar que nunca sale de esta memoria y se bota cada 30 minutos
// (la anterior dura una ventana más, solo para reconocer a quien sigue aquí). Hacia afuera salen únicamente totales.

export const VENTANA_CORTA_MS = 5 * 60_000;
export const VENTANA_LARGA_MS = 30 * 60_000;
/** Tope de memoria ante una avalancha: a partir de aquí no se anotan personas nuevas. */
const MAX_PERSONAS = 200_000;

/** `clave` (red y navegador) solo existe en memoria mientras se calcula el hash. */
export type Visita = { clave: string; telefono: boolean };
/** `total` es null cuando no se sabe: el contador acaba de arrancar y todavía no vio a nadie. Nunca un 0 inventado. */
export type VentanaEnVivo = { total: number | null; telefono: number | null; computadora: number | null; completa: boolean };
export type ResumenEnVivo = { disponible: true; revisadoEn: string; contandoDesde: string | null; ultimos5: VentanaEnVivo; ultimos30: VentanaEnVivo };
export type EnVivo = { disponible: false } | ResumenEnVivo;

function salNueva(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashConSal(sal: string, clave: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${sal}|${clave}`));
  return Array.from(new Uint8Array(digest).subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

export class ContadorDeVisitas {
  private personas = new Map<string, { visto: number; telefono: boolean }>();
  private sal = salNueva();
  private salAnterior: string | null = null;
  private salDesde: number;
  private desde: number;

  /** `desde`: a partir de cuándo se cuenta sin huecos (0 = siempre, el objeto se durmió sin nadie en la ventana). */
  constructor(desde: number, ahora: number) {
    this.desde = desde;
    this.salDesde = ahora;
  }

  private podar(ahora: number) {
    for (const [hash, persona] of this.personas) if (ahora - persona.visto >= VENTANA_LARGA_MS) this.personas.delete(hash);
    const edad = ahora - this.salDesde;
    if (edad < VENTANA_LARGA_MS) return;
    this.salAnterior = edad < 2 * VENTANA_LARGA_MS ? this.sal : null;
    this.sal = salNueva();
    this.salDesde = ahora;
  }

  async registrar(visitas: Visita[], ahora: number): Promise<void> {
    this.podar(ahora);
    const { sal, salAnterior } = this;
    const listas = await Promise.all(visitas.map(async ({ clave, telefono }) => ({
      telefono,
      hash: await hashConSal(sal, clave),
      anterior: salAnterior ? await hashConSal(salAnterior, clave) : null,
    })));
    for (const { hash, anterior, telefono } of listas) {
      // La misma persona, anotada antes del cambio de sal: pasa a su hash nuevo en vez de contar dos veces.
      if (anterior) this.personas.delete(anterior);
      if (!this.personas.has(hash) && this.personas.size >= MAX_PERSONAS) continue;
      this.personas.set(hash, { visto: ahora, telefono });
    }
  }

  /** Nadie en la ventana y ventana completa: el objeto puede dormirse sin perder nada. */
  puedeDormir(ahora: number): boolean {
    this.podar(ahora);
    return this.personas.size === 0 && ahora - this.desde >= VENTANA_LARGA_MS;
  }

  resumen(ahora: number): ResumenEnVivo {
    this.podar(ahora);
    const ventana = (ms: number): VentanaEnVivo => {
      let telefono = 0;
      let computadora = 0;
      for (const persona of this.personas.values()) {
        if (ahora - persona.visto >= ms) continue;
        if (persona.telefono) telefono += 1; else computadora += 1;
      }
      const completa = ahora - this.desde >= ms;
      const total = telefono + computadora;
      return !completa && total === 0
        ? { total: null, telefono: null, computadora: null, completa }
        : { total, telefono, computadora, completa };
    };
    const ultimos30 = ventana(VENTANA_LARGA_MS);
    return {
      disponible: true,
      revisadoEn: new Date(ahora).toISOString(),
      contandoDesde: ultimos30.completa ? null : new Date(this.desde).toISOString(),
      ultimos5: ventana(VENTANA_CORTA_MS),
      ultimos30,
    };
  }
}
