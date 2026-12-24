"use client";

import { useEffect, useRef, useState } from "react";
import { BriefcaseBusiness, ClipboardList, Search, Store, Tag, ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import "./guia-de-la-app.css";

export type PasoDeLaGuia = {
  clave: "profesionales" | "empresas" | "proyectos" | "empleos" | "promociones";
  titulo: string;
  pestana: string;
  texto: string;
  cta: string;
  href: string;
  video: string;
  poster: string;
  alt: string;
};

// El azul del paso elegido va EN LÍNEA: no depende de que la hoja de estilos esté al día.
const CAJA_ACTIVA = { background: "linear-gradient(135deg, #33b8ea 0%, #0089c2 100%)", boxShadow: "0 10px 22px -10px rgba(0, 137, 194, 0.8)" } as const;
const ICONOS = { profesionales: Search, empresas: Store, proyectos: ClipboardList, empleos: BriefcaseBusiness, promociones: Tag } as const;

// LA GUÍA DE LA APP: cuatro cosas que se hacen en ContrataCR y, al lado, el
// teléfono con la pantalla REAL de cada una. Avanza sola; en cuanto la persona
// toca un paso, se queda en ese (y con «reducir movimiento» no avanza nunca).
// Las cuatro pantallas viven montadas una sobre otra y se funden: cambiar de
// paso no espera a que baje una imagen.
export function GuiaDeLaApp({ pasos }: { pasos: PasoDeLaGuia[] }) {
  const [activo, setActivo] = useState(0);
  const [cerca, setCerca] = useState(false);
  // La barra no se mueve con «timeupdate» (salta ~4 veces por segundo): es una
  // animación lineal de CSS que dura lo mismo que el video, como las historias
  // de Instagram. Se pausa si el video se pausa.
  const [duracion, setDuracion] = useState(0);
  const [corriendo, setCorriendo] = useState(false);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const caja = useRef<HTMLDivElement | null>(null);
  // Índice del video que ya está pintando cuadros: hasta entonces la imagen fija lo tapa.
  const [pintando, setPintando] = useState(-1);
  // El video ANTERIOR sigue a la vista debajo hasta que el nuevo ya corre: así el
  // cambio es un fundido limpio (imagen del nuevo encima) y nunca se ve blanco.
  const [previo, setPrevio] = useState<number | null>(null);
  const activoAnterior = useRef(0);
  useEffect(() => {
    if (activoAnterior.current !== activo) { setPrevio(activoAnterior.current); activoAnterior.current = activo; }
  }, [activo]);


  // El video del paso elegido arranca desde el inicio; los demás se pausan.
  useEffect(() => {
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    videos.current.forEach((v, i) => {
      if (!v) return;
      // Solo un CAMBIO de paso vuelve al inicio. Salir y volver a la pantalla
      // continúa donde iba (antes reiniciaba y el video parecía repetirse).
      if (i !== activo) { v.pause(); v.currentTime = 0; }
      // El activo se pide reproducir SIEMPRE (no solo a la vista): Safari ya
      // pausa por su cuenta un video silenciado que está fuera de pantalla y lo
      // reanuda solo al aparecer. Antes lo pausábamos nosotros al salir y en el
      // iPhone el aviso de «ya se ve» llegaba tarde: no arrancaba hasta centrarlo.
      else if (!quieto && document.visibilityState === "visible") v.play().catch(() => {});
    });
  }, [activo, cerca]);

  // SIEMPRE CORRIENDO: si el navegador lo pausa por su cuenta (al volver a la
  // pestaña, al ahorrar batería, al terminar de cargar), se reanuda.
  useEffect(() => {
    const id = window.setInterval(() => {
      const v = videos.current[activo];
      const r = caja.current?.getBoundingClientRect();
      const aLaVista = !!r && r.bottom > 0 && r.top < window.innerHeight;
      if (document.visibilityState === "visible" && aLaVista && v && v.paused && !v.ended && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) v.play().catch(() => {});
    }, 1000);
    return () => window.clearInterval(id);
  }, [activo]);

  // ARRANCAR EN LOS MOMENTOS JUSTOS, además del vigilante de cada segundo: en
  // cuanto el teléfono asoma en pantalla y cuando el dedo suelta el scroll (iOS
  // retiene la reproducción mientras la página se desliza con inercia). Así no
  // hay que esperar al siguiente segundo ni volver a deslizar.
  useEffect(() => {
    const el = caja.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const reproducir = () => {
      const v = videos.current[activo];
      const r = el.getBoundingClientRect();
      if (document.visibilityState === "visible" && v && v.paused && !v.ended && r.bottom > 0 && r.top < window.innerHeight) v.play().catch(() => {});
    };
    const io = new IntersectionObserver((entradas) => { if (entradas.some((e) => e.isIntersecting)) reproducir(); }, { threshold: [0, 0.15] });
    io.observe(el);
    const opciones = { capture: true, passive: true } as const;
    const pausar = () => videos.current.forEach((v) => v?.pause());
    const visibilidad = () => {
      if (document.visibilityState === "hidden") pausar();
      else reproducir();
    };
    document.addEventListener("visibilitychange", visibilidad);
    window.addEventListener("pagehide", pausar);
    window.addEventListener("pageshow", reproducir);
    window.addEventListener("scrollend", reproducir, opciones);
    window.addEventListener("touchend", reproducir, opciones);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", visibilidad);
      window.removeEventListener("pagehide", pausar);
      window.removeEventListener("pageshow", reproducir);
      window.removeEventListener("scrollend", reproducir, opciones);
      window.removeEventListener("touchend", reproducir, opciones);
    };
  }, [activo]);

  // Use the media element on every engine. MP4-in-img reached WebKit's
  // synchronous RemoteImageDecoderAVF path during a physical iOS freeze.
  // Keep the poster visible until video playback paints its first frame.
  useEffect(() => {
    const el = caja.current;
    if (!el || cerca) return;
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setCerca(true); io.disconnect(); } }, { rootMargin: "150px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [cerca]);
  // Al terminar un video pasa al siguiente paso; si la persona eligió uno, se repite ese.
  const alTerminar = (i: number) => {
    if (i !== activo) return;
    // Aunque la persona haya tocado una opción, al terminar pasa a la siguiente.
    setActivo((activo + 1) % pasos.length);
  };

  // B6: the step marker fills only once the guide is on screen (owner motion brief 2026-12-16).
  const raiz = useRef<HTMLDivElement | null>(null);
  const [enVista, setEnVista] = useState(false);
  useEffect(() => {
    const el = raiz.current;
    if (!el || enVista) return;
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setEnVista(true); io.disconnect(); } }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [enVista]);

  const pestanasRef = useRef<HTMLDivElement | null>(null);
  const elegir = (i: number) => {
    setActivo(i);
    // En el teléfono, al tocar una pestaña se encuadra la guía: pestañas arriba
    // (bajo la cabecera) y el video a la vista, sin que la persona tenga que bajar.
    const t = pestanasRef.current;
    if (t && window.matchMedia("(max-width: 1023px)").matches) {
      const cabecera = document.querySelector("header")?.getBoundingClientRect().bottom ?? 64;
      const delta = t.getBoundingClientRect().top - cabecera - 12;
      const scroller = document.documentElement.classList.contains("ccr-native-app") ? document.querySelector("main") : null;
      if (Math.abs(delta) > 8) (scroller ?? window).scrollBy({ top: delta, behavior: "smooth" });
    }
  };

  const paso = pasos[activo];

  return (
    <div ref={raiz} data-guia-en-vista={enVista || undefined} className="ccr-guia-panel grid grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-12 lg:rounded-[32px] lg:py-10 lg:pl-10 lg:pr-12 xl:gap-20 xl:pl-14 xl:pr-20">
      {/* Pasos: en computadora, lista a la izquierda. */}
      <ol data-b3 style={{ ["--b3" as string]: 1 }} className="hidden space-y-2 lg:block">
        {pasos.map((p, i) => {
          const Icono = ICONOS[p.clave];
          const elegido = i === activo;
          return (
            <li key={p.clave} data-guia-paso data-activo={elegido || undefined} className={cn(
              "relative flex items-center gap-3 overflow-hidden rounded-2xl border transition-colors duration-300",
              elegido ? "border-white bg-white shadow-[0_14px_30px_-20px_rgba(15,60,90,0.45)]" : "border-transparent bg-transparent hover:bg-white/60",
            )}>
              <button
                type="button"
                onClick={() => elegir(i)}
                aria-pressed={elegido}
                className="group flex min-w-0 flex-1 items-center gap-4 py-4 pl-5 text-left"
              >
                <span data-guia-caja className="ccr-caja-icono relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl">
                  <span data-guia-relleno aria-hidden className="absolute inset-0 rounded-2xl" style={CAJA_ACTIVA} />
                  <Icono className="relative h-[22px] w-[22px]" strokeWidth={1.8} />
                </span>
                <span className="min-w-0 flex-1 self-center">
                  <span className="block text-[18px] font-extrabold leading-snug text-[#1a2744]">{p.titulo}</span>
                  <span className="mt-0.5 block text-[14.5px] leading-snug text-[#52627a]">{p.texto}</span>
                </span>
              </button>
              <Link href={p.href} className="mr-5 inline-flex shrink-0 items-center gap-1.5 py-3 text-[14px] font-bold text-[#009FD9] hover:underline">
                {p.cta}<ArrowRight className="h-4 w-4" />
              </Link>
              {/* The action stays beside its title; the timer does not move rows. */}
              {elegido && (
                <span aria-hidden className="absolute inset-x-5 bottom-0 h-[3px] overflow-hidden rounded-full bg-[#e3f2fa]">
                  <span key={activo} className="ccr-guia-progreso block h-full w-full origin-left rounded-full bg-[#009FD9]" style={{ animationDuration: `${duracion}s`, animationPlayState: corriendo && duracion ? "running" : "paused" }} />
                </span>
              )}
            </li>
          );
        })}
      </ol>

      {/* En el teléfono y la tableta: pestañas con ícono ENCIMA del aparato, como
          las de «Los servicios más buscados». La raya de abajo se llena con el video. */}
      <div ref={pestanasRef} role="tablist" data-b3 style={{ ["--b3" as string]: 1 }} className={cn("-mx-4 grid border-b border-[#e3e9ef] px-2 lg:hidden", pasos.length > 4 ? "grid-cols-5 px-1" : "grid-cols-4")}>
        {pasos.map((p, i) => {
          const Icono = ICONOS[p.clave];
          const elegido = i === activo;
          return (
            <button
              key={p.clave}
              type="button"
              role="tab"
              aria-selected={elegido}
              data-guia-paso
              data-activo={elegido || undefined}
              onClick={() => elegir(i)}
              className={cn("relative flex min-w-0 flex-col items-center gap-1.5 pb-3 pt-1 font-semibold transition-colors", pasos.length > 4 ? "text-[11.5px] tracking-[-0.01em]" : "text-[13px]", elegido ? "text-[#009FD9]" : "text-[#6b7686]")}
            >
              <span data-guia-caja className="ccr-caja-icono relative grid h-11 w-11 place-items-center rounded-2xl">
                <span data-guia-relleno aria-hidden className="absolute inset-0 rounded-2xl" style={CAJA_ACTIVA} />
                <Icono className="relative h-[22px] w-[22px]" strokeWidth={1.8} />
              </span>
              <span className="max-w-full break-words">{p.pestana}</span>
              <span aria-hidden className={cn("absolute inset-x-2 bottom-0 h-[3px] overflow-hidden rounded-full", elegido ? "bg-[#cfeaf7]" : "bg-transparent")}>
                {elegido && <span key={activo} className="ccr-guia-progreso block h-full w-full origin-left rounded-full bg-[#009FD9]" style={{ animationDuration: `${duracion}s`, animationPlayState: corriendo && duracion ? "running" : "paused" }} />}
              </span>
            </button>
          );
        })}
      </div>

      {/* En el teléfono: qué se ve en el video y el enlace, JUSTO debajo de las
          pestañas (antes iba bajo el aparato, fuera de la pantalla). */}
      <div data-b3 style={{ ["--b3" as string]: 2 }} className="-mt-2 text-center lg:hidden">
        {/* Solo el enlace (4-oct-2026): la descripción repetía lo que ya enseña el video. */}
        <Link href={paso.href} className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#009FD9]">
          {paso.cta}<ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {/* El teléfono, con las cuatro pantallas fundiéndose. */}
      <div ref={caja} data-b3 style={{ ["--b3" as string]: 3 }} className="relative flex flex-col items-center">
        <div aria-hidden className="pointer-events-none absolute bottom-24 left-1/2 h-5 w-44 -translate-x-1/2 rounded-[50%] bg-[#1a2744]/10 blur-xl lg:bottom-2" />
        <div className="relative w-[262px] sm:w-[290px] lg:w-[296px]">
          <div aria-hidden className="absolute -left-[2px] top-[108px] h-8 w-[3px] rounded-l-sm bg-[#2b2f36]" />
          <div aria-hidden className="absolute -left-[2px] top-[152px] h-12 w-[3px] rounded-l-sm bg-[#2b2f36]" />
          <div aria-hidden className="absolute -right-[2px] top-[140px] h-16 w-[3px] rounded-r-sm bg-[#2b2f36]" />
          <div
            className="relative"
            style={{
              background: "#009FD9",
              borderRadius: 54,
              padding: 3,
              // Sombra corta: se desvanece antes de que empiece la sección siguiente (si
              // pasa de largo, el fondo blanco de abajo la corta y se ve una línea).
              boxShadow: "0 26px 48px -22px rgba(15,23,42,0.42), 0 12px 24px -16px rgba(15,23,42,0.30), inset 0 0 0 0.5px rgba(255,255,255,0.45)",
            }}
          >
            <div className="relative" style={{ background: "#141418", borderRadius: 51, padding: 8 }}>
              <div className="relative overflow-hidden bg-white" style={{ borderRadius: 44, aspectRatio: "588 / 1280" }}>
                {cerca && pasos.map((p, i) => (
                  <video
                    key={p.clave}
                    ref={(el) => {
                      videos.current[i] = el;
                      // React no escribe el atributo «muted» en el HTML: Safari ve un
                      // video con sonido y BLOQUEA la reproducción automática (sale
                      // el botón de play). Se fuerza aquí, antes de cargar.
                      if (el) { el.muted = true; el.defaultMuted = true; el.setAttribute("muted", ""); el.setAttribute("playsinline", ""); }
                    }}
                    src={p.video}
                    muted
                    playsInline
                    // Solo el que se ve se baja entero; los demás, lo mínimo para estar
                    // listos. Mientras carga, la imagen fija del paso lo tapa.
                    preload={i === activo ? "auto" : "metadata"}
                    aria-label={i === activo ? p.alt : undefined}
                    aria-hidden={i !== activo || undefined}
                    onPlaying={(e) => { if (i === activo) { setPintando(i); setPrevio(null); setDuracion(e.currentTarget.duration || 0); setCorriendo(true); } }}
                    // El primer «playing» puede llegar ANTES de que React enganche los
                    // manejadores (el video arranca solo con el HTML del servidor, en la
                    // app y en Safari): la imagen fija se quedaba encima y el video corría
                    // tapado —se veía congelado en el primer cuadro hasta el paso siguiente—.
                    // «timeupdate» se repite mientras corre, así que no se puede perder.
                    onTimeUpdate={(e) => { const v = e.currentTarget; if (i === activo && pintando !== i && !v.paused && v.currentTime > 0) { setPintando(i); setPrevio(null); setDuracion(v.duration || 0); setCorriendo(true); } }}
                    onPause={() => { if (i === activo) setCorriendo(false); }}
                    onEnded={() => alTerminar(i)}
                    // Safari a veces rechaza el primer play() si el video aún no
                    // cargó: al estar listo se vuelve a intentar.
                    onCanPlay={(e) => { if (i === activo && e.currentTarget.paused) e.currentTarget.play().catch(() => {}); }}
                    className={cn("ccr-guia-video absolute inset-0 h-full w-full object-cover object-top", i === activo ? "z-[2] opacity-100" : i === previo ? "z-[1] opacity-100" : "opacity-0")}
                  />
                ))}
                {/* La primera imagen va APARTE y ENCIMA del video: el «poster» nativo
                    pintaba el botón de play de iOS. El video activo queda SIEMPRE con
                    opacidad 1 debajo: WebKit no deja arrancar un video que no «se ve». */}
                {pasos.map((p, i) => (
                  // eslint-disable-next-line @next/next/no-img-element -- imagen fija del tamaño justo
                  <img key={p.clave} src={cerca || i === activo ? p.poster : undefined} loading="lazy" alt="" aria-hidden data-guia-poster className={cn("pointer-events-none absolute inset-0 z-10 h-full w-full object-cover object-top transition-opacity duration-200 ease-out", i === activo && pintando !== activo ? "opacity-100" : "opacity-0")} />
                ))}
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-20 h-16 bg-gradient-to-b from-white/14 to-transparent" />
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
