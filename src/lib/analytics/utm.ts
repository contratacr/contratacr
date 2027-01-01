// One spelling for the utm_* values: the anonymous arrival count and the panel must group them alike
// (the database repeats the rule in record_arrival, migration 965).
export function utmValue(value: unknown, max = 60): string {
  return typeof value === "string" ? value.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "_").slice(0, max) : "";
}
const SAME_SOURCE: Record<string, string> = { fb: "facebook", ig: "instagram", tt: "tiktok", wa: "whatsapp" };
export function utmSourceValue(value: unknown): string {
  const source = utmValue(value, 40);
  return SAME_SOURCE[source] ?? source;
}
