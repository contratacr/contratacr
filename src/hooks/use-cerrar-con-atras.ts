"use client";

import { useEffect, useRef } from "react";
import { abrirCapaConAtras } from "@/lib/cerrar-con-atras";

/** While `abierto`, the phone's back gesture (or the browser's arrow) calls `cerrar` instead of leaving the page. */
export function useCerrarConAtras(abierto: boolean, cerrar: () => void) {
  const ultima = useRef(cerrar);
  useEffect(() => { ultima.current = cerrar; });
  useEffect(() => (abierto ? abrirCapaConAtras(() => ultima.current()) : undefined), [abierto]);
}
