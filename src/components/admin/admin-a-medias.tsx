"use client";
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { BTN_PRIMARY, FIELD } from "@/components/admin/admin-report-ui";
import { HISTORY_ACTION_LABEL, KIND_LABEL, fullDate } from "@/lib/moderation/report-cases";
import type { AMedias } from "@/lib/moderation/decision-d1";

/** Decisions that were cut before the end (docs/infra/moderacion-en-d1.md). Without any, nothing is drawn. The reason is for the ones that had not reached the history. */
export function AdminAMedias({ onChanged, version }: { onChanged: () => void | Promise<void>; version: unknown }) {
  const [rows, setRows] = useState<AMedias[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/moderacion?aMedias=1", { cache: "no-store" }), d = await r.json();
      if (!r.ok) throw Error(d.error);
      setRows(d.rows ?? []);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo comprobar si quedaron decisiones a medias.");
    }
  }, []);
  useEffect(() => { let alive = true; queueMicrotask(() => { if (alive) void load(); }); return () => { alive = false; }; }, [load, version]);

  async function finish(row: AMedias) {
    const key = `${row.kind}:${row.id}`, reason = (reasons[key] ?? "").trim(), [action, value] = row.que.split(":");
    setBusy(key); setError("");
    try {
      const r = action === "state"
        ? await fetch("/api/admin/marketplace", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: row.kind === "job" ? "jobs" : "offers", id: row.id, status: value, reason }) })
        : await fetch("/api/admin/moderacion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: row.kind, id: row.id, action, reason, ...(value ? { days: Number(value) } : {}) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.error || "No se pudo terminar.");
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo terminar.");
    } finally {
      await load();
      setBusy(null);
    }
  }

  if (!rows.length && !error) return null;
  return (
    <section aria-label="Decisiones a medias" className="space-y-3 rounded-2xl border border-[#fed7aa] bg-[#fff7ed] p-4">
      {rows.length > 0 && (
        <div>
          <h2 className="text-sm font-bold text-[#7c2d12]">Decisiones a medias</h2>
          <p className="mt-1 text-sm leading-relaxed text-[#7c2d12]">Se interrumpieron antes de terminar. Mientras tanto, el contenido sigue oculto y la cuenta sigue restringida.</p>
        </div>
      )}
      {rows.map((row) => {
        const key = `${row.kind}:${row.id}`, ok = (reasons[key] ?? "").trim().length >= 5;
        return (
          <div key={key} className="rounded-xl border border-[#fed7aa] bg-white p-3">
            <p className="text-sm font-semibold text-[#162543]">{row.que.startsWith("state:") ? "Cambio de estado" : HISTORY_ACTION_LABEL[row.que.split(":")[0]!] ?? row.que} · {KIND_LABEL[row.kind] ?? row.kind}</p>
            <p className="mt-0.5 break-all text-xs text-[#64748b]">{row.id} · {fullDate(row.at)}</p>
            <label className="mt-2 block text-xs font-semibold text-[#475569]">Motivo
              <textarea className={cn(FIELD, "mt-1 min-h-20")} minLength={5} maxLength={1000} value={reasons[key] ?? ""} onChange={(e) => setReasons((all) => ({ ...all, [key]: e.target.value }))} />
            </label>
            <button type="button" className={cn(BTN_PRIMARY, "mt-2")} disabled={!ok || busy !== null} onClick={() => void finish(row)}>
              {busy === key && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Terminar la decisión
            </button>
          </div>
        );
      })}
      {error && <p role="alert" className="text-sm text-[#991b1b]">{error}</p>}
    </section>
  );
}
