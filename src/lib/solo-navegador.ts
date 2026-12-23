/**
 * Worker size: a module that only runs after a tap still travels in the server bundle when a client component import()s it.
 *   const cargar = () => (typeof window === "undefined" ? soloNavegador() : import("…"));
 * The build knows `typeof window` in the server layer and drops the import there. Write the condition in place: hidden in a
 * function, the build cannot see it. Not for something the server paints.
 */
// Typed `never` so the expression keeps the type of the import.
export const soloNavegador = () => Promise.reject(new Error("Only runs in the browser.")) as never;
