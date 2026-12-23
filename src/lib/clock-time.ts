/** "08:00" → "8 am", "17:30" → "5:30 pm" (owner 2026-12-11: 24-hour times are not how people here read hours). */
export function clockTime(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  const hour = h % 24;
  return `${hour % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${hour < 12 ? "am" : "pm"}`;
}

/** Spanish says «a la 1 pm», not «a las 1 pm». */
export const aLas = (hhmm: string) => `${/^(1|13):/.test(hhmm) ? "a la" : "a las"} ${clockTime(hhmm)}`;

/** «cierra a las 10 pm» on screen: the number and its «pm» never split in two lines. */
export const horaJunta = (texto: string) => texto.replace(/(\d) (am|pm)\b/g, "$1\u00a0$2");
