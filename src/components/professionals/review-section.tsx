"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { alEntrarEnVista, animar, enPantalla, sinMovimiento } from "@/lib/motion/animar";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { Star, ThumbsUp } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { PanelEmptyState } from "@/components/ui/content-loading";
import { StarRating } from "@/components/ui/star-rating";
import { LeaveReviewModal } from "@/components/professionals/leave-review-modal";
import { ReportProfileModal } from "@/components/professionals/report-profile-modal";
import { FotosEnGrande } from "@/components/ui/fotos-en-grande";
import { fotoDeResena, type FotosDeResenas } from "@/lib/reviews/fotos";
import { getInitials, formatRelativeTime } from "@/lib/utils";
import { nombreCorto } from "@/lib/nombre-corto";
import { formatReviewerName } from "@/lib/display-name";
import { ALL_CATEGORIES, getCategoryLabel } from "@/lib/data/categories";
import type { Review } from "@/lib/queries/professionals";
import type { ProReviewVoteState, ReviewVoteResult } from "@/lib/directory/review-votes";
import { ReviewFinder, ReviewReactions, filterReviews, type StarFilter } from "@/components/profile-page/review-extras";
import type { ReviewReactionMap } from "@/lib/directory/review-reactions";

interface ReviewSectionProps {
  professionalId: string;
  professionalName: string;
  reviewCount: number;
  ratingAvg: number;
  reviews: Review[];
  /** Recarga los datos del perfil tras publicar/editar una reseña. */
  onReviewSubmitted?: () => void | Promise<void>;
  isAuthenticated: boolean;
  /** "directory" (directory on, 2026-11-26 redesign): the place page's summary panel (big score + 5→1 bars when every
   *  review is loaded) and each review in its own card. Default: the classic layout, unchanged. */
  variant?: "classic" | "directory";
  /** Movimiento 2026-12-16 (professional profile only): the star bars grow once in view (C26) and the empty state's
   *  icon floats once (C21). The business page shares the summary and the empty state without either. */
  movimiento?: boolean;
  /** The approved photos of each review (940), read by the page with the profile. null or absent: reviews carry no photos here and nothing is offered. */
  fotos?: FotosDeResenas | null;
}

const normalizeReviewTitle = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();

function localizedReviewJobTitle(title: string | null | undefined, locale: string) {
  if (!title) return "";
  const normalizedTitle = normalizeReviewTitle(title);
  const category = ALL_CATEGORIES.find((item) => {
    const esLabel = normalizeReviewTitle(getCategoryLabel(item.id, "es"));
    const enLabel = normalizeReviewTitle(getCategoryLabel(item.id, "en"));
    return normalizedTitle === esLabel || normalizedTitle === enLabel || normalizedTitle === item.id;
  });
  return category ? getCategoryLabel(category.id, locale) : title;
}

export function ReviewSection({
  professionalId,
  professionalName,
  reviewCount,
  ratingAvg,
  reviews,
  onReviewSubmitted,
  isAuthenticated,
  variant = "classic",
  movimiento = false,
  fotos = null,
}: ReviewSectionProps) {
  const directory = variant === "directory";
  const t = useTranslations("profile");
  const tModeration=useTranslations("moderation");
  const locale = useLocale();
  const router = useRouter();
  const [reportedReview,setReportedReview]=useState<string|null>(null);
  // Taken away here by whoever wrote the review: they are gone from the list at once.
  const [quitadas, setQuitadas] = useState<ReadonlySet<string>>(new Set());
  const fotosDe = (id: string) => (fotos?.[id] ?? []).filter((foto) => !quitadas.has(foto));
  const [translatedComments, setTranslatedComments] = useState<Record<string, string>>({});
  const commentsToTranslate = useMemo(
    () => reviews.filter((review) => review.comment.trim()).map((review) => ({ id: review.id, comment: review.comment.trim() })),
    [reviews]
  );

  useEffect(() => {
    let active = true;
    if (locale !== "en" || commentsToTranslate.length === 0) {
      // Do not clear state here. The old synchronous `setState({})` created an
      // endless effect -> render loop in Spanish and starved App Router
      // transitions. Rendering below ignores translations outside English.
      return;
    }

    async function translateComments() {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texts: commentsToTranslate.map((review) => review.comment),
          source: "es",
          target: "en",
        }),
      }).catch(() => null);
      if (!res?.ok) return;

      const data = await res.json().catch(() => null);
      const translations = Array.isArray(data?.translations) ? data.translations : [];
      if (!active) return;

      setTranslatedComments(() => {
        const next: Record<string, string> = {};
        commentsToTranslate.forEach((review, index) => {
          const translated = typeof translations[index] === "string" ? translations[index].trim() : "";
          if (translated) next[review.id] = translated;
        });
        return next;
      });
    }

    translateComments();
    return () => { active = false; };
  }, [commentsToTranslate, locale]);

  // Yelp parity Y12/Y13 (directory on only): «Útil» votes + sort. The review list is the cached public one; the
  // visitor's vote state comes from /api/reviews/votos and the list is sorted here (every review is loaded).
  const [sort, setSort] = useState<ReviewSortKey>("recientes");
  const [votes, setVotes] = useState<ProReviewVoteState | null>(null);
  const reviewIdsKey = reviews.map((r) => r.id).join(",");
  useEffect(() => {
    if (!directory) return;
    let active = true;
    fetch(`/api/reviews/votos?professionalId=${encodeURIComponent(professionalId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ProReviewVoteState | null) => { if (active && data && typeof data.counts === "object") setVotes(data); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [directory, professionalId, reviewIdsKey, isAuthenticated]);
  const toggleHelpful = async (reviewId: string): Promise<"limit" | "error" | "login" | null> => {
    const helpful = !(votes?.voted.includes(reviewId) ?? false);
    try {
      const res = await fetch("/api/reviews/votos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reviewId, helpful }) });
      if (res.status === 401) return "login";
      if (res.status === 429) return "limit";
      const data = (await res.json().catch(() => null)) as ReviewVoteResult | null;
      if (!res.ok || !data) return "error";
      setVotes((prev) => prev && {
        ...prev,
        counts: { ...prev.counts, [reviewId]: data.helpful },
        voted: data.votedByMe ? [...prev.voted.filter((id) => id !== reviewId), reviewId] : prev.voted.filter((id) => id !== reviewId),
      });
      return null;
    } catch { return "error"; }
  };
  // 2026-12-09 (directory on, Yelp pattern): «Gracias / Me encanta / Uy» (migration 720; hidden while it is not applied,
  // read with the «Útil» state), search inside the reviews and a stars filter.
  const [reactions, setReactions] = useState<ReviewReactionMap | null>(null);
  useEffect(() => {
    if (!REVIEW_EXTRAS || !directory || !reviewIdsKey) return;
    let active = true;
    fetch(`/api/review-reactions?kind=pro&ids=${encodeURIComponent(reviewIdsKey.split(",").slice(0, 50).join(","))}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { reactions?: ReviewReactionMap } | null) => { if (active && data?.reactions && typeof data.reactions === "object") setReactions(data.reactions); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [directory, reviewIdsKey, isAuthenticated]);
  const [query, setQuery] = useState("");
  const [stars, setStars] = useState<StarFilter>(0);
  const sortedReviews = directory ? sortReviews(reviews, sort, (id) => votes?.counts[id] ?? 0) : reviews;
  const shownReviews = directory ? filterReviews(sortedReviews, query, stars) : sortedReviews;

  const reviewRedirectPath =
    typeof window === "undefined"
      ? `${prefijoDeIdioma(locale)}/profesionales`
      : `${window.location.pathname}?tab=resenas&pendingReview=1#resenas`;

  const distribution = directory && reviews.length > 0 && reviews.length === reviewCount
    ? [1, 2, 3, 4, 5].map((s) => reviews.filter((r) => Math.round(r.rating) === s).length)
    : null;
  return (
    <>
      {directory ? (
        <ReviewsSummary reviewCount={reviewCount} ratingAvg={ratingAvg} distribution={distribution} crecer={movimiento} />
      ) : (
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[#162543]">
            {t("reviewsHeading", { count: reviewCount })}
          </h2>
          <div className="mt-1 flex items-center gap-1 text-sm text-[#374151]">
            <Star className="h-4 w-4 text-[#ff9b32] fill-[#ff9b32]" />
            <span className="font-bold text-[#162543]">{ratingAvg.toFixed(1)}</span>
          </div>
        </div>
      </div>
      )}

      {/* Dejar o corregir la reseña va ARRIBA: quien entra a esta pestaña con algo
          que decir no debería recorrer toda la lista para encontrar dónde decirlo. */}
      <div className="mb-6" {...(directory ? { id: "escribir-resena", "data-review-form-anchor": "" } : {})}>
        <LeaveReviewModal
          professionalId={professionalId}
          professionalName={professionalName}
          embedded
          isAuthenticated={isAuthenticated}
          loginRedirectPath={reviewRedirectPath}
          // Directory on (2026-12-10): signed out, the card confirms the e-mail with a code instead of sending to the login.
          verificarCorreo={directory}
          onClose={() => undefined}
          onSuccess={() => { void onReviewSubmitted?.(); router.refresh(); }}
          conFotos={!!fotos}
          onFotoQuitada={(id) => setQuitadas((antes) => new Set(antes).add(id))}
        />
      </div>

      {REVIEW_EXTRAS && directory && reviews.length > 1 && <ReviewSortControl value={sort} onChange={setSort} />}
      {REVIEW_EXTRAS && directory && reviews.length > 1 && <ReviewFinder en={locale === "en"} query={query} onQuery={setQuery} stars={stars} onStars={setStars} shown={shownReviews.length} total={reviews.length} />}
      <div className={directory ? "flex flex-col lg:max-w-3xl" : "flex flex-col gap-5"} data-review-list={directory ? sort : undefined}>
        {shownReviews.map((review) => {
          const rawName = review.clientName === "Cliente" && locale === "en" ? "Client" : review.clientName;
          // Directory on (owner 2026-12-10, Yelp style): «María R.», never the full surname.
          const clientName = directory ? formatReviewerName(rawName) : nombreCorto(rawName);
          const jobTitle = localizedReviewJobTitle(review.jobTitle, locale);
          const susFotos = fotosDe(review.id);
          return (
            <ReviewCard
              key={review.id}
              directory={directory}
              name={clientName}
              avatarUrl={review.clientAvatarUrl}
              rating={review.rating}
              createdAt={review.createdAt}
              subtitle={jobTitle ? t("reviewOf", { title: jobTitle }) : null}
              comment={locale === "en" ? translatedComments[review.id] ?? review.comment : review.comment}
              report={votes?.own.includes(review.id) ? null : <button type="button" className="mt-2 min-h-10 text-xs text-slate-600 underline" onClick={()=>setReportedReview(review.id)}>{tModeration(susFotos.length ? "reportReviewOrPhotos" : "reportReview")}</button>}
              helpful={REVIEW_EXTRAS && directory ? (
                <div className="flex flex-wrap items-start gap-2" data-review-actions>
                <ReviewHelpfulButton
                  reviewId={review.id}
                  count={votes ? votes.counts[review.id] ?? 0 : null}
                  voted={votes?.voted.includes(review.id) ?? false}
                  signedIn={isAuthenticated}
                  blocked={!!votes && (votes.self || votes.own.includes(review.id))}
                  onToggle={() => toggleHelpful(review.id)}
                  loginReturn={() => `${window.location.pathname}?tab=resenas#resenas`}
                />
                <ReviewReactions kind="pro" reviewId={review.id} en={locale === "en"} signedIn={isAuthenticated}
                  counts={reactions?.[review.id] ?? null}
                  blocked={!!votes && (votes.self || votes.own.includes(review.id))}
                  onChange={(next) => setReactions((prev) => prev && { ...prev, [review.id]: next })} />
                </div>
              ) : undefined}
            >
              {/* Tiles of a fixed size, so nothing moves when each photo arrives; they open in the viewer of the app. */}
              {susFotos.length > 0 && (
                <div data-review-photo-list={susFotos.length}>
                  <FotosEnGrande className="mt-3 flex flex-wrap gap-2" tileClassName="h-20 w-20 shrink-0 rounded-xl bg-[#eef2f6]"
                    fotos={susFotos.map((foto, i) => ({ url: fotoDeResena(foto, 1600), mini: fotoDeResena(foto, 320), alt: t("reviewPhotoAlt", { n: i + 1, name: clientName }) }))} />
                </div>
              )}
            </ReviewCard>
          );
        })}

        {reviews.length === 0 && <ReviewsEmpty flotar={movimiento} />}
      </div>

      {reportedReview&&<ReportProfileModal professionalName={professionalName} professionalSlug={professionalId} targetType="review" targetId={reportedReview} {...(fotosDe(reportedReview).length ? { contexto: `Reseña con ${fotosDe(reportedReview).length} ${fotosDe(reportedReview).length === 1 ? "foto" : "fotos"}` } : {})} titulo={tModeration(fotosDe(reportedReview).length ? "reportReviewOrPhotos" : "reportReview")} onClose={()=>setReportedReview(null)}/>}
    </>
  );
}

/**
 * Owner 2026-12-10 («demasiada cosa»): the reviews are as in production plus the star chart. Sort, search, the star
 * filter, «Útil» and the reactions are off on profiles and business pages; their code stays for later.
 */
export const REVIEW_EXTRAS = false as boolean;

/**
 * The pieces of the Reseñas tab, shared with the place page (/negocios, owner 2026-11-27: «la reseña debe de ser igual a la
 * de los profesionales»). Same markup as before; the professional profile renders exactly what it rendered.
 */
export function ReviewsSummary({ reviewCount, ratingAvg, distribution, note, hooks = false, crecer = false }: { reviewCount: number; ratingAvg: number; distribution: number[] | null; note?: React.ReactNode; /** data-rating-summary (place page tests). */ hooks?: boolean; /** C26: the bars grow by scaleX once, when they first come into view (only if they were off screen). */ crecer?: boolean }) {
  const t = useTranslations("profile");
  const maxBand = Math.max(1, ...(distribution ?? []));
  const barras = useRef<HTMLUListElement>(null);
  const hayBarras = !!distribution;
  useEffect(() => {
    const ul = barras.current;
    if (!crecer || !hayBarras || !ul || sinMovimiento()) return;
    // Painted full by the server; only bars still off screen wait for their one growth (a transform, from the left).
    if (enPantalla(ul)) return;
    const lista = Array.from(ul.querySelectorAll<HTMLElement>("[data-barra-estrellas]"));
    // Off screen, they wait empty (nobody sees the switch), so they never show full and then jump back to zero.
    for (const barra of lista) barra.style.transform = "scaleX(0)";
    const soltar = alEntrarEnVista(ul, () => {
      lista.forEach((barra, i) => {
        animar(barra, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 600, delay: i * 40, fill: "backwards" });
        barra.style.transform = "";
      });
    }, "0px");
    return () => { soltar(); for (const barra of lista) barra.style.transform = ""; };
  }, [crecer, hayBarras]);
  return (
    <div className="mb-6 space-y-4">
      <h2 className="text-xl font-extrabold tracking-tight text-[#162543]">{t("reviewsHeading", { count: reviewCount })}</h2>
      {note}
      {reviewCount > 0 && (
        <div data-rating-summary={hooks ? reviewCount : undefined} className="grid gap-5 sm:grid-cols-[170px_1fr] sm:items-center sm:gap-8 lg:max-w-3xl">
          <div className="flex items-center gap-4 sm:block sm:space-y-2">
            <p className="text-[52px] font-extrabold leading-none tracking-tight text-[#162543]">{ratingAvg.toFixed(1)}</p>
            <div className="space-y-1"><StarRating rating={ratingAvg} size="md" />
              <p className="text-sm font-medium text-[#526277]">{t("reviewCountLabel", { count: reviewCount })}</p></div>
          </div>
          {distribution && (
            <ul ref={barras} className="space-y-2" aria-label={t("ratingsByStars")}>
              {[5, 4, 3, 2, 1].map((st) => {
                const n = distribution[st - 1] ?? 0;
                return (
                  <li key={st} className="grid grid-cols-[64px_1fr_28px] items-center gap-3 text-[13px]">
                    <span className="whitespace-nowrap font-semibold text-[#334155]">{t("starsCount", { count: st })}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-[#e3eaf0]" aria-hidden="true"><span data-barra-estrellas="" className="block h-full origin-left rounded-full bg-[#f5a623]" style={{ width: `${(n / maxBand) * 100}%` }} /></span>
                    <span className="text-right tabular-nums text-[#526277]">{n}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function ReviewCard({ directory, name, avatarUrl, rating, createdAt, subtitle, comment, report, children, helpful, wrap = false }: {
  directory: boolean; name: string; avatarUrl?: string | null; rating: number; createdAt: string; subtitle?: React.ReactNode;
  comment: string; report?: React.ReactNode; children?: React.ReactNode;
  /** «Útil» button (directory on only, ReviewHelpfulButton); absent = the card renders exactly as before. */
  helpful?: React.ReactNode;
  /** Place page (owner 2026-11-27, «los textos nunca se deben cortar»): the name wraps instead of being cut. The
   *  professional profile keeps its one-line name, unchanged. */
  wrap?: boolean;
}) {
  const locale = useLocale();
  return (
    <div className={directory ? "flex gap-3 py-4" : "flex gap-3"}>
      <Avatar className={directory ? "h-11 w-11 shrink-0" : "h-9 w-9 shrink-0"}>
        <AvatarImage src={avatarUrl ?? undefined} />
        <AvatarFallback>{getInitials(name)}</AvatarFallback>
      </Avatar>
      <div className={wrap ? "min-w-0 flex-1" : "flex-1"}>
        {/* Nombre en UNA línea y la fecha junto a las estrellas: la fecha en
            su propia columna apretaba el nombre y lo partía en dos. */}
        <span className={wrap ? "block break-words text-sm font-medium text-[#162543]" : "block break-words text-sm font-medium text-[#162543]"}>{name}</span>
        <div className="my-1 flex items-center gap-2">
          <StarRating rating={rating} size="sm" />
          {/* "editada" is intentionally NOT shown publicly (item 4). */}
          <span className="text-xs text-[#68778d]" suppressHydrationWarning>· {formatRelativeTime(createdAt, locale)}</span>
        </div>
        {subtitle && <p className="text-xs text-[#68778d] mt-0.5">{subtitle}</p>}
        <p className={wrap ? "break-words text-sm text-[#374151] leading-relaxed mt-1" : "text-sm text-[#374151] leading-relaxed mt-1"}>{comment}</p>
        {children}
        {helpful && <div className="mt-3">{helpful}</div>}
        {report}
      </div>
    </div>
  );
}

/** Sort keys of the Reseñas tab (Yelp parity Y13, migration 604). "recientes" keeps the list order unchanged. */
export type ReviewSortKey = "recientes" | "mejor" | "peor" | "utiles";
const REVIEW_SORT_KEYS: ReviewSortKey[] = ["recientes", "mejor", "peor", "utiles"];

/** Sort control shared by the place page and the professional profile (directory on only). */
export function ReviewSortControl({ value, onChange, busy = false }: { value: ReviewSortKey; onChange: (value: ReviewSortKey) => void; busy?: boolean }) {
  const t = useTranslations("profile");
  return (
    <label className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-semibold text-[#334155]" data-review-sort={value} data-busy={busy || undefined}>
      <span>{t("reviewSortLabel")}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as ReviewSortKey)}
        className="min-h-11 rounded-xl border border-[#d7e0e8] bg-white px-3 text-sm font-medium text-[#162543] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]"
      >
        {REVIEW_SORT_KEYS.map((key) => <option key={key} value={key}>{t(`reviewSort.${key}`)}</option>)}
      </select>
    </label>
  );
}

/**
 * «Útil» button under a review (Yelp parity Y12), shared by the place page and the professional profile. count null =
 * still loading. Signed out: the button leads to sign in and back to the reviews. blocked: own review, or the
 * business/professional itself (shown, not clickable). onToggle answers an error code or null.
 */
export function ReviewHelpfulButton({ reviewId, count, voted, signedIn, blocked = false, onToggle, loginReturn }: {
  reviewId: string; count: number | null; voted: boolean; signedIn: boolean; blocked?: boolean;
  onToggle: () => Promise<"limit" | "error" | "login" | null>; loginReturn?: () => string;
}) {
  const t = useTranslations("profile");
  const locale = useLocale();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"limit" | "error" | null>(null);
  const goLogin = () => {
    const back = loginReturn?.() ?? `${window.location.pathname}${window.location.search}#resenas`;
    router.push(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(back)}`);
  };
  const click = async () => {
    if (!signedIn) { goLogin(); return; }
    setBusy(true); setError(null);
    const result = await onToggle();
    setBusy(false);
    if (result === "login") goLogin();
    else setError(result);
  };
  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        data-review-helpful={reviewId}
        data-helpful-count={count ?? undefined}
        data-ready={count !== null || undefined}
        aria-pressed={signedIn && !blocked ? voted : undefined}
        aria-label={count === null ? t("helpful") : t("helpfulAria", { count })}
        disabled={busy || count === null || blocked}
        onClick={() => void click()}
        className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9] disabled:cursor-default ${voted ? "border-[#009FD9] bg-[#e6f6fc] text-[#0b5f86]" : "border-[#d7e0e8] bg-white text-[#334155] hover:bg-[#f3f9fc]"} ${blocked ? "opacity-70" : ""}`}
      >
        <ThumbsUp aria-hidden="true" className={`h-4 w-4 shrink-0 ${voted ? "fill-[#009FD9] text-[#0b5f86]" : ""}`} />
        <span>{t("helpful")}</span>
        {count !== null && <span className="tabular-nums">{count}</span>}
      </button>
      {error && <p role="alert" className="text-xs font-semibold text-red-800">{t(error === "limit" ? "helpfulLimit" : "helpfulError")}</p>}
    </div>
  );
}

/** Sorts loaded reviews on the client; "recientes" returns the list as it came. */
export function sortReviews<T extends { id: string; rating: number; createdAt: string }>(items: T[], sort: ReviewSortKey, helpful: (id: string) => number): T[] {
  if (sort === "recientes") return items;
  const newest = (a: T, b: T) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
  return [...items].sort((a, b) =>
    sort === "mejor" ? b.rating - a.rating || newest(a, b)
    : sort === "peor" ? a.rating - b.rating || newest(a, b)
    : helpful(b.id) - helpful(a.id) || newest(a, b));
}

export function ReviewsEmpty({ flotar = false }: { /** C21 (professional profile): the icon floats once, 6 px up and back, when it first comes into view. */ flotar?: boolean }) {
  const t = useTranslations("profile");
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = caja.current;
    if (!flotar || !el || sinMovimiento()) return;
    return alEntrarEnVista(el, () => {
      // The icon's circle (the first child of the empty state): starts and ends at rest, so nothing differs from the paint.
      animar(el.querySelector(".ccr-empty-state > :first-child"), [
        { transform: "translateY(0)" }, { transform: "translateY(-6px)", offset: 0.45 }, { transform: "translateY(0)" },
      ], { duration: 700, delay: 150 });
    });
  }, [flotar]);
  // El MISMO vacío del resto del app. El círculo naranja de antes era
  // el único de su color en toda la ficha y se leía como un aviso.
  const vacio = <PanelEmptyState plano tamano="compacto" icon={Star} title={t("noReviews")} className="min-h-[10rem]" />;
  return flotar ? <div ref={caja} data-vacio-flota="">{vacio}</div> : vacio;
}
