"use client";

import { createContext, useContext } from "react";

/**
 * Lo que el tablero de empleos sabe de quien mira (30-nov-2026), calculado en
 * el servidor para que los botones salgan bien desde la primera pintura:
 * si ya tiene un CV en ContrataCR («Crear mi CV» o «Revisar/actualizar mi
 * CV») y a qué empleos ya se postuló (y en qué estado va cada uno).
 */
export type Candidato = { tieneCv: boolean; postulaciones: Record<string, string> };
const SIN_DATOS: Candidato = { tieneCv: false, postulaciones: {} };
const Contexto = createContext<Candidato>(SIN_DATOS);

export function CandidatoProvider({ value, children }: { value?: Candidato | null; children: React.ReactNode }) {
  return <Contexto.Provider value={value ?? SIN_DATOS}>{children}</Contexto.Provider>;
}

export const useCandidato = () => useContext(Contexto);
