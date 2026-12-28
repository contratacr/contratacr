import type { DeUnaFrase } from "@/lib/solicitudes/de-una-frase";

/** Espera a que la persona haga una pausa y pide la propuesta. Devuelve cómo cancelarla. Si falla, se escoge a mano. */
export function pedirPropuesta(texto: string, locale: "es" | "en", recibir: (propuesta: DeUnaFrase) => void): () => void {
  const control = new AbortController();
  const espera = window.setTimeout(() => {
    fetch("/api/asistente/frase", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto, locale }), signal: control.signal })
      .then(async (res) => { if (res.ok) recibir((await res.json()) as DeUnaFrase); })
      .catch(() => {});
  }, 500);
  return () => { control.abort(); window.clearTimeout(espera); };
}
