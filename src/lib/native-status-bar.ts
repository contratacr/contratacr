"use client";

// iPhone app status bar (owner, 2026-12-09): the clock area continues whatever is right under it (the home header,
// a child screen's header, a profile cover, the results map) instead of a fixed white band from capacitor.config.ts.
// The web view is drawn under the status bar for the whole app, so env(safe-area-inset-top) becomes the real inset and
// every top bar pads itself with it on its own background (globals.css: --ccr-app-safe-top). Dark text by default;
// dark full-screen layers switch to light text while mounted (useDarkStatusBar).
//
// iOS only: on Android the top inset does not reach env() with the overlay on, so Android keeps its configured bar.
// The app loads the production site: none of this reaches it until the website is promoted.

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";

type StatusBarModule = typeof import("@capacitor/status-bar");

// Calls run one after another, so a quick open/close never lands in the wrong order.
let queue: Promise<unknown> = Promise.resolve();
function run(task: (mod: StatusBarModule) => Promise<unknown>): Promise<unknown> {
  queue = queue.then(() => import("@capacitor/status-bar")).then(task).catch(() => undefined);
  return queue;
}

export function isIosApp(): boolean {
  return typeof window !== "undefined" && Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";
}

let applied: Promise<unknown> | null = null;

/** Puts the iOS app web view under the status bar with dark text. Resolves when done (or at once off iOS). */
export function applyAppStatusBar(): Promise<unknown> {
  if (!isIosApp()) return Promise.resolve();
  // Normally already set by the head script in layout.tsx; scopes --ccr-app-safe-top to iOS (globals.css).
  document.documentElement.classList.add("ccr-ios-app");
  document.body.classList.add("ccr-ios-app");
  applied ??= run(async ({ StatusBar, Style }) => {
    await StatusBar.setOverlaysWebView({ overlay: true });
    await StatusBar.setStyle({ style: Style.Light });
  });
  return applied;
}

// Nested dark layers (a photo viewer over a dark admin header) keep light text until the last one closes.
let darkLayers = 0;

/** Light status-bar text while a dark surface covers the top of the screen (iOS app only). */
export function useDarkStatusBar(active: boolean, phoneOnly = false) {
  useEffect(() => {
    if (!active || !isIosApp()) return;
    if (phoneOnly && !window.matchMedia("(max-width: 1023px)").matches) return;
    darkLayers += 1;
    if (darkLayers === 1) void run(({ StatusBar, Style }) => StatusBar.setStyle({ style: Style.Dark }));
    return () => {
      darkLayers -= 1;
      if (darkLayers === 0) void run(({ StatusBar, Style }) => StatusBar.setStyle({ style: Style.Light }));
    };
  }, [active, phoneOnly]);
}

/** Same as useDarkStatusBar(true), for layers that mount only while open (a Radix portal). */
export function DarkStatusBar(): null {
  useDarkStatusBar(true);
  return null;
}
