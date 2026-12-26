// Browser side of docs/infra/mensajes-relectura.md. A quiet read of the open conversation (a signal, coming back, the safety poll) says
// `fila=0` when its row is in the list on screen: the list brings that row, so the thread does not have to bring it again.
// The server may ignore it (switch off, older Worker) and answer whole, as always. No timer and no signal is decided here.

/** `enLista`: the conversation is one of the rows of the list shown now. */
export const rutaDeRelectura = (url: string, quiet: boolean, enLista: boolean) => (quiet && enLista ? `${url}${url.includes("?") ? "&" : "?"}fila=0` : url);

/**
 * True when the open conversation has to be asked whole now: its last answer came without the row, and the list no longer has it
 * (archived or blocked from another device). Until then the row of the list is the one on screen.
 */
export const faltaLaFila = (ids: readonly string[], abierta: string | null, sinFila: string | null) => !!abierta && sinFila === abierta && !ids.includes(abierta);
