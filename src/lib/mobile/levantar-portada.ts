"use client";

import { applyAppStatusBar } from "@/lib/native-status-bar";

const cuadro = () => new Promise<void>((listo) => {
  // rAF can be paused behind the opaque opening image on a real phone.
  const tope = window.setTimeout(listo, 120);
  window.requestAnimationFrame(() => { window.clearTimeout(tope); listo(); });
});

/** The web view already has its final size: under the status bar it is as tall as the screen. */
const medidaFinal = () => !document.documentElement.classList.contains("ccr-ios-app") || Math.abs(window.innerHeight - window.screen.height) < 2;
const tapada = () => document.documentElement.classList.contains("ccr-app-link-pending");

/**
 * Lifts the opening image of the app, only over a screen that is ALREADY PAINTED as it will stay (owner 2026-12-27: «entra a home y
 * parpadea»). Going under the status bar changes the height of the web view, and the web's own waiting logo had just been taken
 * away: lifted at once, the phone showed for a tenth of a second the last picture it had, that logo in another place and a page
 * 59 px shorter. Never waits more than ~1 s: the logo cannot stay on.
 */
export async function levantarPortada(fadeOutDuration: number): Promise<void> {
  await applyAppStatusBar();
  const tope = performance.now() + 700;
  while ((tapada() || !medidaFinal()) && performance.now() < tope) await cuadro();
  // One frame to draw it and another to hand it over to the phone.
  for (let i = 0; i < 3; i++) await cuadro();
  const { SplashScreen } = await import("@capacitor/splash-screen");
  await SplashScreen.hide({ fadeOutDuration });
}
