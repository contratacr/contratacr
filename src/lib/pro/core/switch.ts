/**
 * The switch, off by default (docs/infra/negocio-en-objetos.md, section 5): while it is off nothing of the objects is called and everything goes on as today.
 * With `1` each business is where its own mark says (place-today.ts): one that was not taken to its object stays in the database.
 */
export const coreOn = () => process.env.PRO_NEGOCIO_DO === "1" || coreAll();
/** `todos`: all of them in their objects, without looking at a mark. It is for the tests and for the day that nobody is left in the database: the deploy refuses it (business-binding.mjs). */
export const coreAll = () => process.env.PRO_NEGOCIO_DO === "todos";
/** `pase`: the objects are there and only the transfer reaches them (section 8); for everybody else it is off. */
export const coreThere = () => coreOn() || process.env.PRO_NEGOCIO_DO === "pase";
