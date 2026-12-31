import type { Page } from "playwright/test";

/**
 * Fields that cannot be seen until they are touched (owner 2026-12-31). Measures what is painted, never class names: a field, or a
 * wrapper that hugs it, needs a border on its four sides (or a ring, or a fill) that stands out from what is behind it.
 */
export const CONTRASTE_MINIMO = 1.45;

export async function camposSinBorde(page: Page, raiz = "body"): Promise<{ revisados: number; fallas: string[] }> {
  return page.evaluate(({ raiz, minimo }) => {
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = 1;
    const ctx = lienzo.getContext("2d", { willReadFrequently: true })!;
    const rgba = (color: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255] as const;
    };
    const sobre = (arriba: readonly number[], abajo: readonly number[]) => [0, 1, 2].map((i) => arriba[i] * arriba[3] + abajo[i] * (1 - arriba[3]));
    const fondoDetras = (el: Element): number[] => {
      const capas: (readonly number[])[] = [];
      for (let n = el.parentElement; n; n = n.parentElement) {
        const c = rgba(getComputedStyle(n).backgroundColor);
        if (c[3] > 0) capas.push(c);
        if (c[3] >= 1) break;
      }
      return capas.reverse().reduce<number[]>((base, capa) => sobre(capa, base), [255, 255, 255]);
    };
    const luz = (c: number[]) => {
      const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contraste = (a: number[], b: number[]) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const seDistingue = (color: string, detras: number[]) => { const c = rgba(color); return c[3] > 0 && contraste(sobre(c, detras), detras) >= minimo; };
    const dibujaCaja = (el: Element) => {
      const s = getComputedStyle(el), detras = fondoDetras(el);
      const lados = (["Top", "Right", "Bottom", "Left"] as const).every((l) => parseFloat(s[`border${l}Width`]) >= 1 && s[`border${l}Style`] !== "none" && seDistingue(s[`border${l}Color`], detras));
      if (lados) return true;
      if (seDistingue(s.backgroundColor, detras)) return true;
      // A ring: a shadow without blur and with spread.
      return s.boxShadow.split(/,(?![^(]*\))/).some((sombra) => {
        const color = sombra.match(/(rgba?\([^)]*\)|oklab\([^)]*\)|oklch\([^)]*\)|#[0-9a-f]+)/i)?.[0];
        const medidas = sombra.replace(color ?? "", "").match(/-?[\d.]+px/g)?.map(parseFloat) ?? [];
        return !!color && medidas.length === 4 && medidas[2] === 0 && medidas[3] >= 1 && seDistingue(color, detras);
      });
    };
    const aLaVista = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.right <= 0 || r.left >= window.innerWidth) return false;
      return (el as HTMLElement).checkVisibility({ visibilityProperty: true });
    };
    const transparente = (el: Element) => !(el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const seleccion = 'input:not([type="hidden"],[type="submit"],[type="button"],[type="reset"],[type="image"],[type="range"],[type="color"]), select, textarea, [contenteditable="true"], [role="switch"], [role="combobox"], [role="radio"], button[aria-haspopup="listbox"], button[class*="rounded-"]:has(> svg.lucide-chevron-down), button[class*="rounded-"]:has(> svg[class*="lucide-calendar"]), label:has(input[type="file"])';
    const fallas = new Set<string>();
    let revisados = 0;
    for (const el of document.querySelector(raiz)?.querySelectorAll(seleccion) ?? []) {
      if (el.closest("nextjs-portal, [data-nextjs-toast], [data-sin-borde]")) continue;
      const tipo = el instanceof HTMLInputElement ? el.type : "";
      // The copy of a date that only a screen reader reaches: the button beside it is the field people see.
      if (el.matches('.sr-only[tabindex="-1"]')) continue;
      // The menus of the top bar are links with an arrow, not fields.
      if (el.matches("header button, header a")) continue;
      let objetivo: Element = el;
      // A native control drawn on top of its own picture: judge the picture.
      if (!aLaVista(el) || transparente(el) || el.matches(".sr-only")) {
        const dibujo = el.parentElement;
        if (tipo === "file" || !dibujo || !aLaVista(dibujo) || transparente(dibujo)) continue;
        objetivo = dibujo;
      }
      revisados += 1;
      // The browser draws its own box for a checkbox or a radio that keeps its appearance.
      if ((tipo === "checkbox" || tipo === "radio") && objetivo === el && getComputedStyle(el).appearance !== "none") continue;
      // A label around a file picker the browser draws: the picker itself is measured.
      if (el.matches('label') && [...el.querySelectorAll('input[type="file"]')].some((campo) => aLaVista(campo) && !transparente(campo))) continue;
      const alto = objetivo.getBoundingClientRect().height;
      let visible = false;
      for (let n: Element | null = objetivo, i = 0; n && i < 4 && n.getBoundingClientRect().height <= Math.max(alto + 20, 48); n = n.parentElement, i += 1) {
        if (dibujaCaja(n)) { visible = true; break; }
      }
      // A switch row, an option, an upload row or a hidden box whose picture is inside it (a pill, a dot, a drawn square).
      if (!visible && (objetivo !== el || el.matches('[role="switch"], [role="radio"], label'))) visible = [...objetivo.querySelectorAll("span, div")].some((n) => aLaVista(n) && dibujaCaja(n));
      if (!visible) {
        const nombre = el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("name") || el.closest("label")?.textContent?.trim().slice(0, 40) || el.textContent?.trim().slice(0, 40) || "";
        const caja = el.parentElement?.getAttribute("class")?.slice(0, 90) ?? "";
        fallas.add(`${el.tagName.toLowerCase()}${tipo ? `[${tipo}]` : ""} "${nombre}" class="${(el.getAttribute("class") ?? "").slice(0, 110)}" parent="${caja}"`);
      }
    }
    return { revisados, fallas: [...fallas] };
  }, { raiz, minimo: CONTRASTE_MINIMO });
}
