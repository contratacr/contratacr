// A profile that is deleted outside the deletion of an account (a signup that is undone, a row whose account no longer exists). What it has in the areas of D1 goes first, as in process.ts: with its
// table closed, the foreign key of Postgres could not let go of it (datos_cerrada) and the profile would stay. Only for an account that is really going away: it takes away all it has there.

/** False: it could not, and whoever can wait does not delete. Off, nothing is asked. */
export async function antesDeBorrarPerfil(persona: string): Promise<boolean> {
  if (process.env.DATA_DOOR_D1 !== "1") return true;
  try {
    await (await import("@/lib/datos/puerta")).olvidaEnDatos(persona);
    return true;
  } catch (e) {
    console.error("[datos] baja de perfil", e instanceof Error ? e.message.slice(0, 160) : "failed");
    return false;
  }
}
