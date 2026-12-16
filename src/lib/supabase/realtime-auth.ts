import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Tiempo real con la sesión de la persona, no como anónimo (2026-12-16).
 *
 * Al cargar una página, la cabecera se suscribe antes de que el SDK termine de leer la sesión de las cookies: el
 * `phx_join` salía sin `access_token`, el servidor de tiempo real lo aceptaba como anónimo y, con RLS, no entregaba
 * NINGÚN cambio (`direct_conversations`, `notifications`). Antes de suscribirse se pone el token de la sesión; las
 * renovaciones posteriores las pasa el propio SDK. Devuelve false si no hay sesión de esa cuenta: no se suscribe.
 */
export async function prepararTiempoReal(supabase: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (error || !token || data.session?.user.id !== userId) return false;
    await supabase.realtime.setAuth(token);
    return true;
  } catch {
    return false;
  }
}
