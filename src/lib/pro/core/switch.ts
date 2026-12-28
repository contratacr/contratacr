/** One switch for all of it, off by default (docs/infra/negocio-en-objetos.md): while it is off nothing of the object is called and everything goes on as today. */
export const coreOn = () => process.env.PRO_NEGOCIO_DO === "1";
