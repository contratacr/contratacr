import type { CampaignAds } from "@/lib/admin/campaign-ads";
import type { AdRow } from "@/lib/admin/campaign-ads-summary";

const COLUMNS = ["Llegadas", "Visitas con permiso", "Clientes", "Profesionales", "Perfiles publicados", "Contactos", "Volvieron"] as const;
const cells = (r: AdRow) => [r.arrivals, r.visits, r.clients, r.pros, r.published, r.contacts, r.returned];

export function AdminCampaignAds({ data }: { data: CampaignAds }) {
  const rows = [...data.rows, data.unknown];
  return (
    <div data-testid="campaign-ads">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr>
              <th className="pb-2 text-left text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Campaña y anuncio</th>
              {COLUMNS.map((c) => <th key={c} className="pb-2 pl-3 text-right text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">{c}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef2f6]">
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="max-w-[240px] break-words py-2 pr-3">
                  {r.key === "none" ? <span className="text-[#64748b]">Sin dato</span> : <>
                    <span className="font-semibold text-[#0f172a]">{r.content || "Sin nombre de anuncio"}</span>
                    <span className="block text-xs text-[#64748b]">{r.campaign}{r.source && ` · ${r.source}`}</span>
                  </>}
                </td>
                {cells(r).map((value, i) => <td key={COLUMNS[i]} className="py-2 pl-3 text-right tabular-nums text-[#0f172a]">{value === null ? <span className="text-[#94a3b8]">sin dato</span> : value.toLocaleString("es-CR")}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 space-y-1 text-xs leading-relaxed text-[#64748b]">
        <p><strong>Llegadas:</strong> todas las personas, sin identificarlas; cuenta veces que se abrió el enlace, no personas. {!data.counted ? "El conteo no está disponible en esta base." : data.countedSince ? `Se cuenta desde el ${data.countedSince}.` : "Todavía no hay llegadas contadas."}</p>
        <p><strong>Solo con permiso de estadísticas:</strong> visitas con permiso, contactos, volvieron y saber de qué anuncio vino cada cuenta. Las visitas y los contactos de quien no dio ningún permiso no se cuentan; sus cuentas salen en &quot;Sin dato&quot;.</p>
        <p>Clientes y profesionales son cuentas creadas en el periodo. Perfiles publicados: de esas cuentas, las que hoy tienen un perfil completo y visible. Contactos: a profesionales, uno por persona, profesional y día; no incluye negocios. Volvieron: usaron el sitio otro día después de registrarse. El gasto se ve en Meta.</p>
      </div>
    </div>
  );
}
