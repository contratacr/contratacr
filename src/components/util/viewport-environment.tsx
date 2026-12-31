"use client";
import { APP_RESUME_EVENT } from "@/lib/app-events";

import { useEffect } from "react";
import { noInsistirArriba } from "@/lib/ir-al-inicio";
import { conLaPantallaQuieta } from "@/lib/mobile/quieto-al-cerrar-teclado";

// Keeps CSS aware of the *visual* viewport. Mobile browsers can leave the layout
// viewport unchanged while the keyboard covers the screen, so fixed sheets that
// only use 100vh can end up behind the keyboard. These variables let shared
// modal/dropdown CSS size against the actually visible area without disabling
// user zoom.
/** Lo que tarda el teclado del iPhone en bajar y avisar, con margen. */
const CIERRE_MS = 700;
/** What the fixed top bar (under the clock) and the button take in a form, with a little air. */
const ALTO_DE_CABECERA_Y_PIE = 124 + 76 + 24;
/** The top bar on screen: 64 px, and in the iPhone app also the room of the clock. */
function altoDeCabecera(): number {
  const alto = Math.max(0, ...Array.from(document.querySelectorAll<HTMLElement>(".ccr-app-header, .ccr-tope-seguro.sticky.top-0"), (x) => x.offsetHeight));
  return alto >= 64 && alto <= 140 ? alto : 64;
}
/** The button fixed at the bottom of the form where they are writing. */
function pieDelFormulario(): HTMLElement | null {
  return Array.from(document.querySelectorAll<HTMLElement>(".ccr-barra-fija")).find((x) => x.parentElement?.contains(document.activeElement)) ?? null;
}

export function ViewportEnvironment() {
  useEffect(() => {
    const root = document.documentElement;
    const timers = new Set<number>();
    // Las revisiones pendientes de «dejar ver el campo» van aparte: un gesto
    // de desplazamiento las cancela sin tocar las de remedir al soltar.
    const revisiones = new Set<number>();
    // SE DESPLAZÓ CON EL TECLADO ABIERTO (21-dic-2026, «se devuelve»): en el
    // registro profesional, con el teclado arriba, deslizar la página la hacía
    // volver al campo. El campo se acerca UNA vez al enfocarlo o al subir el
    // teclado; desde que la persona arrastra, la página es suya hasta que
    // enfoque otro campo.
    let desplazoUsuario = false;

    const isEditable = (target: EventTarget | null): target is HTMLElement => {
      if (!(target instanceof HTMLElement)) return false;
      if (target.isContentEditable) return true;
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
      if (!(target instanceof HTMLInputElement)) return false;
      return !["button", "checkbox", "file", "hidden", "image", "radio", "range", "reset", "submit"].includes(target.type);
    };

    const keepFocusedFieldVisible = () => {
      const active = document.activeElement;
      if (desplazoUsuario || !isEditable(active) || window.innerWidth > 768) return;
      const vv = window.visualViewport;
      // Arriba hay una cabecera fija de 64 px en casi todas las pantallas y en
      // las ventanas a pantalla completa: un campo «visible» debajo de ella no
      // se ve. Se deja además sitio para el rótulo del campo, que va encima.
      const visibleTop = (vv?.offsetTop ?? 0) + (active.closest("[data-authentication-screen]") ? 16 : altoDeCabecera() + 36);
      // The button of the form is above the keyboard: a field under it is not seen either.
      const pie = (active.closest("[role=dialog]")?.querySelector<HTMLElement>(".ccr-pie-ventana") ?? pieDelFormulario())?.getBoundingClientRect();
      const fondo = (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight);
      const visibleBottom = Math.min(fondo, pie?.height ? pie.top : fondo) - 24;
      // UN HILO NO SE CENTRA. El chat y el caso de soporte se ajustan solos al
      // área visible (su panel mide lo que el teclado deja), así que el campo
      // de escribir ya queda encima del teclado. Centrarlo además lo arrastraba
      // y lo devolvía: ese es el «desplazamiento» que se veía al abrir el
      // teclado en un caso de soporte. El chequeo corre tres veces —a 0, 90 y
      // 260 ms— y en la primera el teclado todavía no encogió nada, así que la
      // segunda encontraba el campo «fuera» y lo movía.
      // El asistente tampoco (dueño 2026-12-23): su caja también queda pegada al teclado y se movía hasta cinco veces.
      // The search screens neither (owner 2026-12-31: «no se ve todo el campo y hay brinco»): their fields are pinned at the
      // top of a screen that already measures what the keyboard leaves. Judged against the top bar they counted as hidden, and
      // every change of field scrolled them to the middle: cut off and jumping.
      if (active.closest(".ccr-support-thread, .direct-chat-shell--thread, [data-ai-concierge-dialog], [data-assistant-screen], .ccr-native-search-panel, .ccr-hoja-buscador")) return;
      const rect = active.getBoundingClientRect();
      if (rect.top >= visibleTop && rect.bottom <= visibleBottom) return;
      // El campo enfocado manda sobre «estrenar arriba»: si el teclado acaba de
      // abrirse, lo que importa es ver dónde se escribe.
      noInsistirArriba();
      // SIN ANIMACIÓN (18-nov-2026): en iPhone el desplazamiento suave, mientras
      // el teclado todavía sube, dejaba la rayita del cursor dibujada donde
      // estaba el campo antes de moverse: escribías y el cursor quedaba más
      // arriba que las letras. Se mueve de una vez y se vuelve a pintar.
      active.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      repintarCursor(active);
    };

    // WebKit en iOS no recoloca el cursor cuando el campo enfocado se mueve
    // por un desplazamiento o un cambio de alto de la página. Volver a poner
    // la misma selección lo obliga a dibujarlo donde está el campo ahora.
    const repintarCursor = (campo: HTMLElement) => {
      window.requestAnimationFrame(() => {
        if (document.activeElement !== campo) return;
        if (!(campo instanceof HTMLInputElement || campo instanceof HTMLTextAreaElement)) return;
        try {
          const { selectionStart: inicio, selectionEnd: fin, selectionDirection: sentido } = campo;
          if (inicio == null || fin == null) return;
          campo.setSelectionRange(inicio === 0 ? 1 : 0, inicio === 0 ? 1 : 0);
          campo.setSelectionRange(inicio, fin, sentido ?? undefined);
        } catch {
          // email y number no admiten selección: ahí no hay nada que repintar.
        }
      });
    };

    const cancelarRevisiones = () => {
      revisiones.forEach((id) => window.clearTimeout(id));
      revisiones.clear();
    };
    const scheduleFocusedFieldCheck = () => {
      cancelarRevisiones();
      for (const delay of [0, 90, 260, 450]) {
        const id = window.setTimeout(() => {
          revisiones.delete(id);
          keepFocusedFieldVisible();
        }, delay);
        revisiones.add(id);
      }
    };
    const alEnfocar = () => {
      desplazoUsuario = false;
      if (cerrandoHasta && isEditable(document.activeElement)) { cerrandoHasta = 0; update(); }
      scheduleFocusedFieldCheck();
    };
    // Solo los gestos que MUEVEN la página (arrastrar, rueda), no el toque que
    // enfoca el campo.
    const alDesplazarConGesto = () => {
      if (!isEditable(document.activeElement)) return;
      desplazoUsuario = true;
      cancelarRevisiones();
    };

    // En los chats a pantalla completa el WebView encoge también el viewport de
    // maquetación, así que innerHeight ya no sirve de referencia. Se recuerda el
    // alto sin teclado (el que hay cuando no se está escribiendo) y se mide contra él.
    let altoSinTeclado = window.visualViewport?.height ?? window.innerHeight;
    let tecladoAbierto = false;
    // EL TECLADO SE ESTÁ CERRANDO (dueño 2026-12-23: «los botones quedan en el aire y luego brincan»). El iPhone avisa del alto
    // nuevo cuando la animación ya terminó: hasta entonces los pies de las ventanas seguían arriba, sin teclado debajo. Al soltar
    // el campo se usa de una vez el alto que había antes de abrirlo, y el pie espera en su sitio detrás del teclado que baja.
    // Solo donde el teclado TAPA la página (iPhone): donde la encoge (Android) el navegador ya mueve todo junto.
    let altoAntesDelTeclado = altoSinTeclado;
    let cerrandoHasta = 0;
    const elTecladoTapa = () => document.documentElement.clientHeight >= altoAntesDelTeclado - 2;

    const update = () => {
      const vv = window.visualViewport;
      const medido = vv?.height ?? window.innerHeight;
      if (cerrandoHasta && (performance.now() >= cerrandoHasta || medido >= altoAntesDelTeclado - 2)) cerrandoHasta = 0;
      const cerrando = cerrandoHasta > 0;
      const height = cerrando ? altoAntesDelTeclado : medido;
      const width = vv?.width ?? window.innerWidth;
      const top = cerrando ? 0 : vv?.offsetTop ?? 0;
      const left = vv?.offsetLeft ?? 0;
      const scale = vv?.scale ?? 1;
      if (!isEditable(document.activeElement) && height > altoSinTeclado) altoSinTeclado = height;
      // Dos formas de abrir teclado en el WebView: dejando el viewport de
      // maquetación quieto y tapando (se mide con innerHeight − alto − desfase),
      // o encogiéndolo y desplazándolo (se mide contra el alto sin teclado).
      const insetPorAltura = Math.max(0, altoSinTeclado - height);
      const insetPorDesplazamiento = Math.max(0, window.innerHeight - height - top);
      // SIN UN CAMPO ENFOCADO NO HAY TECLADO, midan lo que midan las alturas.
      // En Safari la barra de direcciones crece y encoge el viewport casi 100 px
      // por su cuenta: comparado contra «el alto más grande que se ha visto»,
      // eso pasaba por teclado abierto y la pantalla se quedaba acomodada para
      // un teclado que ya no estaba —el hilo de soporte a media pantalla, con
      // una franja gris arriba—.
      const hayCampoEnfocado = isEditable(document.activeElement);
      const keyboardInset = hayCampoEnfocado ? Math.max(insetPorAltura, insetPorDesplazamiento) : 0;
      if (!cerrando && !tecladoAbierto && !hayCampoEnfocado) altoAntesDelTeclado = height;

      root.style.setProperty("--app-visual-viewport-height", `${height}px`);
      // The tallest the screen has been in this position: what must not shrink with the keyboard uses it (the results sheet).
      root.style.setProperty("--ccr-alto-sin-teclado", `${Math.max(altoSinTeclado, height)}px`);
      root.style.setProperty("--app-visual-viewport-width", `${width}px`);
      root.style.setProperty("--app-visual-viewport-top", `${top}px`);
      root.style.setProperty("--app-visual-viewport-left", `${left}px`);
      root.style.setProperty("--app-visual-viewport-center-y", `${top + height / 2}px`);
      root.style.setProperty("--app-visual-viewport-scale", `${scale}`);
      root.style.setProperty("--app-keyboard-inset-bottom", `${keyboardInset}px`);
      root.toggleAttribute("data-keyboard-open", keyboardInset > 80);
      // Formulario LARGO con el teclado abierto: la franja de botones flotaba
      // encima del teclado y, con la cabecera, dejaba ~350 px para los campos.
      // Se retira mientras se escribe y vuelve al cerrar el teclado, como en
      // los formularios de iOS. En uno corto (un solo campo) se queda: ahí el
      // botón a mano es lo que sirve. «Largo» = lo que se desplaza no cabe en
      // lo que queda visible.
      let largo = false;
      if (keyboardInset > 80 && isEditable(document.activeElement)) {
        let caja: HTMLElement | null = document.activeElement.parentElement;
        while (caja && !(/(auto|scroll)/.test(getComputedStyle(caja).overflowY) && caja.scrollHeight > caja.clientHeight + 1)) caja = caja.parentElement;
        const alto = caja ? caja.scrollHeight : document.documentElement.scrollHeight;
        largo = alto > height + 120;
      }
      // A SHORT FORM, or one step of it, keeps its button in sight (2026-12-27, seen on the iPhone simulator): the page of a step is as tall as the screen even with one field, so it
      // counted as long and «Siguiente» stayed behind the keyboard. What is measured is what the step has, not its page.
      let cabe = false;
      const barra = largo ? pieDelFormulario() : null;
      if (barra) {
        const cajas = Array.from(barra.parentElement?.children ?? []).filter((x) => x !== barra).map((x) => x.getBoundingClientRect()).filter((x) => x.height > 0);
        const contenido = cajas.length ? Math.max(...cajas.map((x) => x.bottom)) - Math.min(...cajas.map((x) => x.top)) : Infinity;
        cabe = contenido + ALTO_DE_CABECERA_Y_PIE <= height;
        if (cabe) largo = false;
      }
      root.toggleAttribute("data-teclado-paso-corto", cabe);
      // Only what the keyboard COVERS: where the page shrinks (Android) the button is already above it.
      root.style.setProperty("--ccr-teclado-tapa", `${cabe ? Math.max(0, root.clientHeight - height - top) : 0}px`);
      root.toggleAttribute("data-teclado-formulario-largo", largo);
      // Cualquier cosa que el sistema abra desde abajo (barra de accesorios o
      // teclado completo) tiene que retirar la barra de pestañas.
      root.toggleAttribute("data-keyboard-visible", keyboardInset > 24);
      // AL CERRAR EL TECLADO, la página vuelve a su sitio. Safari en iPhone
      // desplaza el documento para dejar ver el campo y a veces lo deja así:
      // con un hilo a pantalla completa —soporte o chat— eso se veía como una
      // franja gris arriba y el pie descuadrado. Solo se toca cuando de verdad
      // acaba de cerrarse y hay un hilo abierto.
      const habiaTeclado = tecladoAbierto;
      tecladoAbierto = keyboardInset > 80;
      // EL CAMPO SE ACERCA SOLO CUANDO EL TECLADO ACABA DE SUBIR, no en cada
      // aviso del viewport. Antes corría en cada `resize`/`scroll` del
      // visualViewport con el teclado abierto: en iPhone, deslizar la página
      // mueve el visualViewport, el campo quedaba «fuera» y se volvía a centrar
      // —la página se devolvía y no dejaba bajar a ver la lista ni los demás
      // campos—.
      if (!habiaTeclado && tecladoAbierto) scheduleFocusedFieldCheck();
      // El teclado terminó de subir: la página ya se acomodó y el cursor puede
      // haber quedado donde estaba el campo antes. Se repinta una vez.
      if (!habiaTeclado && tecladoAbierto && isEditable(document.activeElement)) {
        const campo = document.activeElement;
        const id = window.setTimeout(() => { timers.delete(id); repintarCursor(campo); }, 320);
        timers.add(id);
      }
      if (habiaTeclado && !tecladoAbierto && root.classList.contains("contratacr-chat-thread-open")) {
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
        window.setTimeout(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" }), 120);
      }
    };

    const alGirar = () => {
      cerrandoHasta = 0;
      if (!isEditable(document.activeElement)) altoAntesDelTeclado = altoSinTeclado = window.visualViewport?.height ?? window.innerHeight;
      update();
    };

    update();
    const vv = window.visualViewport;
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", alGirar);
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    document.addEventListener("focusin", alEnfocar);
    window.addEventListener("touchmove", alDesplazarConGesto, { passive: true, capture: true });
    window.addEventListener("wheel", alDesplazarConGesto, { passive: true, capture: true });
    // AL SOLTAR EL CAMPO SE VUELVE A MEDIR, varias veces. Safari en iPhone no
    // siempre avisa del tamaño FINAL del viewport al cerrar el teclado —los
    // avisos llegan durante la animación y el último a veces no llega—, así que
    // las variables se quedaban con las medidas de «teclado abierto» hasta el
    // siguiente giro o toque. Se mide al instante y cuando la animación ya
    // terminó.
    const remedirAlSoltar = () => {
      for (const espera of [0, 120, 320, 650, CIERRE_MS + 20, 1000]) {
        const id = window.setTimeout(() => { timers.delete(id); update(); }, espera);
        timers.add(id);
      }
    };
    // Después del toque completo (0 ms), no durante: mover el pie entre el toque y el clic haría fallar el botón. Pasar de un
    // campo a otro no cierra el teclado: para entonces ya hay otro enfocado.
    const alSoltar = () => {
      const habia = tecladoAbierto;
      const id = window.setTimeout(() => {
        timers.delete(id);
        if (!habia || isEditable(document.activeElement) || !elTecladoTapa()) return;
        cerrandoHasta = performance.now() + CIERRE_MS;
        conLaPantallaQuieta(update);
      }, 0);
      timers.add(id);
      remedirAlSoltar();
    };
    document.addEventListener("focusout", alSoltar);
    window.addEventListener(APP_RESUME_EVENT, remedirAlSoltar);

    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", alGirar);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      document.removeEventListener("focusin", alEnfocar);
      window.removeEventListener("touchmove", alDesplazarConGesto, { capture: true });
      window.removeEventListener("wheel", alDesplazarConGesto, { capture: true });
      document.removeEventListener("focusout", alSoltar);
      window.removeEventListener(APP_RESUME_EVENT, remedirAlSoltar);
      timers.forEach((id) => window.clearTimeout(id));
      cancelarRevisiones();
    };
  }, []);

  return null;
}
