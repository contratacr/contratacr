/**
 * «Atrás» paso a paso en los formularios por pasos (hoy «Publicar solicitud»).
 *
 * Los pasos eran solo estado de React: la flecha del navegador o el gesto de iOS no sabían de ellos y sacaban a la
 * persona de toda la solicitud. Ahora cada paso que se abre es una entrada del historial (misma dirección, sin
 * `?step=`), marcada con el id de ESTE formulario y su posición. Así «atrás» sube un paso, conserva lo escrito
 * (el estado del formulario no se toca) y desde el primer paso sale a la pantalla anterior.
 *
 * Al cerrar o publicar, las entradas de pasos se recogen con un solo `go(-n)` para que el siguiente «atrás» no
 * caiga otra vez en un paso de un formulario que ya no existe (ni salte dos pantallas).
 */

export type HistoriaMinima = {
  readonly state: unknown;
  pushState(state: unknown, unused: string, url?: string | URL | null): void;
  replaceState(state: unknown, unused: string, url?: string | URL | null): void;
  go(delta: number): void;
};

export type EntradaDePaso = { id: string; i: number; n: number };
export const CLAVE_PASO = "ccrPasoFormulario";

/** Marcas de otros guardianes (centinela de cambios sin guardar, paso interno del panel) no se copian a nuestras entradas. */
const CLAVES_AJENAS = ["ccrUnsavedGuard", "ccrPasoInterno"];

function estadoCon(estado: unknown, entrada: EntradaDePaso) {
  const copia: Record<string, unknown> = { ...((estado && typeof estado === "object" ? estado : {}) as Record<string, unknown>) };
  for (const clave of CLAVES_AJENAS) delete copia[clave];
  copia[CLAVE_PASO] = entrada;
  return copia;
}

export function entradaDeEstado(estado: unknown): EntradaDePaso | null {
  const e = (estado as Record<string, unknown> | null | undefined)?.[CLAVE_PASO] as Partial<EntradaDePaso> | undefined;
  return e && typeof e.id === "string" && Number.isInteger(e.i) && Number.isInteger(e.n) ? (e as EntradaDePaso) : null;
}

export function crearControlDePasos(historia: HistoriaMinima, id: string, inicial: number, direccion: () => string) {
  let indice = 0;
  const pila: number[] = [inicial];
  historia.replaceState(estadoCon(historia.state, { id, i: 0, n: inicial }), "", direccion());
  return {
    get indice() { return indice; },
    get paso() { return pila[indice]; },
    /** El paso de la entrada actual cambió sin abrir otra (restaurar un borrador): la misma entrada lo recuerda. */
    reemplazar(n: number) {
      pila[indice] = n;
      historia.replaceState(estadoCon(historia.state, { id, i: indice, n }), "", direccion());
    },
    /** Abre el paso `n` como una entrada nueva. Lo que había por delante (adelante del navegador) se descarta. */
    ir(n: number) {
      if (n === pila[indice]) return;
      pila.length = indice + 1;
      pila.push(n);
      indice += 1;
      historia.pushState(estadoCon(historia.state, { id, i: indice, n }), "", direccion());
    },
    /** «Atrás» hacia `n`: si la entrada anterior ya es ese paso se vuelve por el historial; si no (se llegó saltando desde el resumen) se abre. */
    atras(n: number): "historial" | "abierto" | "nada" {
      if (n === pila[indice]) return "nada";
      if (indice > 0 && pila[indice - 1] === n) { historia.go(-1); return "historial"; }
      this.ir(n);
      return "abierto";
    },
    /** Llamar en `popstate`: el paso que corresponde a la entrada a la que se llegó, o null si ya no es de este formulario. */
    alRecorrerHistorial(): number | null {
      const e = entradaDeEstado(historia.state);
      if (!e || e.id !== id) return null;
      indice = e.i;
      pila[indice] = e.n;
      return e.n;
    },
    /** Recoge todas las entradas de pasos con un solo salto; devuelve cuántas (0: no hay nada que esperar). */
    colapsar(): number {
      const n = indice;
      if (n > 0) { indice = 0; historia.go(-n); }
      return n;
    },
  };
}

export type ControlDePasos = ReturnType<typeof crearControlDePasos>;
