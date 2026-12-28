/** One switch for all of it, off by default (docs/infra/negocio-en-objetos.md): while it is off nothing of the object is called and everything goes on as today. */
export const coreOn = () => process.env.PRO_NEGOCIO_DO === "1";
/** `pase`: the objects are there and only the transfer reaches them (section 8); for everybody else it is off. */
export const coreThere = () => coreOn() || process.env.PRO_NEGOCIO_DO === "pase";
