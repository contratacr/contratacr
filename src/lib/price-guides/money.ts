/** "₡15 000" / "$1 200": digits grouped with a non-breaking space, so an amount never splits across lines. */
export function money(n: number, currency: "CRC" | "USD"): string {
  return `${currency === "USD" ? "$" : "₡"}${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0")}`;
}
