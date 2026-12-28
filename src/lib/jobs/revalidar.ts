import { revalidatePath } from "next/cache";
import { rutasDeCache } from "@/lib/prefijo-de-idioma";

/** A job changed: its board, the panel and its page are drawn again. */
export function revalidateJobViews(id?: string | null) {
  for (const locale of ["es", "en"]) {
    for (const r of rutasDeCache(locale, `/empleos`)) revalidatePath(r);
    for (const r of rutasDeCache(locale, `/dashboard/profesional`)) revalidatePath(r);
    if (id) for (const r of rutasDeCache(locale, `/empleos/${id}`)) revalidatePath(r);
  }
}
