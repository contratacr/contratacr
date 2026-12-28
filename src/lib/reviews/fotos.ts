import { photoReasonText } from "@/lib/directory/place-photos";

// Photos in the review of a professional (migration 940). What the browser and the server share.
/** Up to these in a review; the database has the same number of places (review_photos.slot). */
export const FOTOS_POR_RESENA = 5;
export type FotoPropia = { id: string; status: "pending" | "approved" };
/** What the page shows to anybody: the photos of each review, by its identifier. */
export type FotosDeResenas = Record<string, string[]>;
export const fotoDeResena = (id: string, size: 320 | 800 | 1600 = 800) => `/api/reviews/fotos/${id}?s=${size}`;

const TEXTOS: Record<string, [string, string]> = {
  duplicate: ["Esa foto ya está en su reseña.", "That photo is already in your review."],
  forbidden: ["No puede agregar fotos a esta reseña.", "You cannot add photos to this review."],
};
export const motivoDeFoto = (reason: string | undefined, en: boolean) => TEXTOS[reason ?? ""]?.[en ? 1 : 0] ?? photoReasonText(reason, en);
