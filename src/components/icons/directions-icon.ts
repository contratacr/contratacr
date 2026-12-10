import { createLucideIcon } from "lucide-react";

/**
 * «Cómo llegar» (owner 2026-12-10, «el ícono sigue sin gustarme»): the road-sign diamond with a right-turn arrow that
 * Google Maps, Waze and Yelp use for directions, so it reads at a glance. Drawn like a lucide icon (24 px grid,
 * currentColor stroke), so it drops in wherever a lucide icon goes.
 */
export const DirectionsIcon = createLucideIcon("directions", [
  ["path", { d: "M10.6 2.6a2 2 0 0 1 2.8 0l8 8a2 2 0 0 1 0 2.8l-8 8a2 2 0 0 1-2.8 0l-8-8a2 2 0 0 1 0-2.8z", key: "diamond" }],
  ["path", { d: "M9 15.5V13a1 1 0 0 1 1-1h5", key: "stem" }],
  ["path", { d: "m13 9.5 2.5 2.5-2.5 2.5", key: "head" }],
]);
