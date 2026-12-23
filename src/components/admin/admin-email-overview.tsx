"use client";

import { ExternalLink } from "lucide-react";

export type ResultadoDeCampana = { enviados: number; abiertos: number; clics: number; ultimo: string | null };
export type ServiciosDeCorreo = { brevo: { hoy: number; tope: number; mes: number }; resend: { hoy: number; topeDia: number; mes: number; topeMes: number } };
export type CorreoAutomatico = { key: string; nombre: string; publico: string; cuando: string; activo: boolean };

const n = (v: number) => v.toLocaleString("es-CR");
const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CR", { timeZone: "America/Costa_Rica", day: "numeric", month: "short" });

function Cupo({ titulo, usados, tope, aproximado }: { titulo: string; usados: number; tope: number; aproximado?: boolean }) {
  const quedan = Math.max(0, tope - usados);
  return (
    <div>
      <p className="text-[12px] font-semibold text-[#68778d]">{titulo}</p>
      <p className="text-[19px] font-extrabold tabular-nums text-[#162543]">{aproximado ? "Unos " : ""}{n(quedan)} disponibles</p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#eef2f6]"><div className={`h-full rounded-full ${quedan < tope * 0.2 ? "bg-amber-500" : "bg-[#009FD9]"}`} style={{ width: `${Math.min(100, (usados / tope) * 100)}%` }} /></div>
      <p className="mt-1 text-[12px] text-[#68778d]">{n(usados)} de {n(tope)} usados</p>
    </div>
  );
}

function Servicio({ nombre, uso, enlace, children }: { nombre: string; uso: string; enlace: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#d7e1ea] bg-white p-4" data-servicio-correo={nombre}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold text-[#162543]">{nombre}</h3>
        <a href={enlace} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 text-[13px] font-bold text-[#007fae]">Abrir <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>
      </div>
      <p className="mt-1 text-[13px] leading-snug text-[#52627a]">{uso}</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/** Para qué se usa cada servicio de correo y cuánto queda (dueño, 2026-12-23). */
export function AdminEmailServices({ servicios }: { servicios: ServiciosDeCorreo }) {
  const { brevo, resend } = servicios;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Servicio nombre="Brevo" uso="Envía las campañas, los avisos de mensajes y solicitudes, y las respuestas de soporte." enlace="https://app.brevo.com">
        <Cupo titulo="Hoy" usados={brevo.hoy} tope={brevo.tope} />
        <div><p className="text-[12px] font-semibold text-[#68778d]">Este mes</p><p className="text-[19px] font-extrabold tabular-nums text-[#162543]">{n(brevo.mes)} enviados</p><p className="mt-1 text-[12px] text-[#68778d]">No hay tope por mes. El cupo del día se renueva a las 6:00 p. m.</p></div>
      </Servicio>
      <Servicio nombre="Resend" uso="Envía solo los códigos para crear la cuenta y recuperar la contraseña. Ninguna campaña sale por aquí." enlace="https://resend.com/emails">
        <Cupo titulo="Hoy" usados={resend.hoy} tope={resend.topeDia} aproximado />
        <Cupo titulo="Este mes" usados={resend.mes} tope={resend.topeMes} aproximado />
        <p className="text-[12px] leading-snug text-[#68778d] sm:col-span-2">Se calcula con las cuentas nuevas: un código por cada una. No incluye los códigos pedidos de nuevo ni las contraseñas recuperadas; el número exacto está en Resend.</p>
      </Servicio>
    </div>
  );
}

/** Todos los correos automáticos en una sola lista: cuándo salen, a quién y qué resultado han dado. */
export function AdminAutomaticEmails({ correos, resultados }: { correos: CorreoAutomatico[]; resultados: Record<string, ResultadoDeCampana> }) {
  const grupos = [{ titulo: "Activos", lista: correos.filter((c) => c.activo) }, { titulo: "Apagados", lista: correos.filter((c) => !c.activo) }];
  return (
    <section className="rounded-2xl border border-[#d7e1ea] bg-white p-4" data-correos-automaticos>
      <h2 className="font-bold text-[#162543]">Correos automáticos</h2>
      <p className="mt-1 text-[13px] leading-snug text-[#52627a]">Se revisan todos los días a las 9:00 a. m. y salen solos por Brevo a quien le corresponde. Cada persona recibe cada campaña una sola vez, con 14 días o más entre una y otra.</p>
      {grupos.filter((g) => g.lista.length > 0).map((g) => (
        <div key={g.titulo} className="mt-4">
          <h3 className="text-[13px] font-bold text-[#68778d]">{g.titulo} ({g.lista.length})</h3>
          <ul className="divide-y divide-[#eef2f6]">
            {g.lista.map((c) => {
              const r = resultados[c.key];
              return (
                <li key={c.key} data-correo-automatico={c.key} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,220px)] sm:gap-4">
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold leading-snug text-[#162543]">{c.nombre}</p>
                    <p className="text-[13px] leading-snug text-[#52627a]">{c.publico} · {c.cuando}</p>
                  </div>
                  <p className="text-[13px] leading-snug text-[#52627a] sm:text-right">
                    {r?.enviados ? <><strong className="text-[#162543]">{n(r.enviados)} enviados</strong> · {n(r.abiertos)} lo abrieron · {n(r.clics)} tocaron el botón{r.ultimo ? ` · último: ${fecha(r.ultimo)}` : ""}</> : "Todavía no se ha enviado"}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
