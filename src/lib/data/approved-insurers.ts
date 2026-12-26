/** Insurers approved in the panel, besides the fixed list of insurers.ts. Throws if they cannot be read. */
export async function loadApprovedInsurers(): Promise<{ id: string; label: string }[]> {
  const response = await fetch("/api/aseguradoras", { cache: "no-store" });
  if (!response.ok) throw new Error(`insurers ${response.status}`);
  const { insurers } = (await response.json()) as { insurers?: { id: string; label: string }[] };
  return (insurers ?? []).map(({ id, label }) => ({ id, label }));
}
