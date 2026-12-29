import { CookiePreferences } from "@/components/privacy/cookie-preferences";
import { SmartAppBanner } from "@/components/mobile/smart-app-banner";
import { smartAppBannerContent, prefersNativeIosAppBanner } from "@/lib/mobile/smart-app-banner";
import { puedeAbrirMiNegocio } from "@/lib/pro/puede-abrir-mi-negocio";
import { pageSessionMfa, sessionClosed } from "@/lib/auth/session-mfa";
import { barAccount } from "@/lib/session/bar-copy";
import { clavesGuardadas, favoritosEnCopia } from "@/lib/saved/copia";
import { SessionMfaGate } from "@/components/auth/session-mfa-gate";
import { PWA_STARTUP_IMAGES } from "@/lib/pwa-startup";
import { headers, cookies } from "next/headers";
import { mobileDownloadPlatform, DOWNLOAD_DISMISS_COOKIE } from "@/lib/mobile-download-platform";
import { MobileAppDownloadBanner } from "@/components/landing/app-download";
import { UsageCapture } from "@/components/analytics/usage-capture";
import type { Metadata } from "next";
import { Suspense } from "react";
import { getMessages } from "next-intl/server";
import { notFound } from "next/navigation";
import { ensureServerCategoryCatalog } from "@/lib/data/server-category-catalog";
import { routing } from "@/i18n/routing";
import { EmojiBlocker } from "@/components/util/emoji-blocker";
import { NotificationLiveToast } from "@/components/notifications/notification-live-toast";
import { ResenaInvitacion } from "@/components/notifications/resena-invitacion";
import { CustomCategoriesLoader } from "@/lib/data/use-custom-categories";
import { ViewportEnvironment } from "@/components/util/viewport-environment";
import { DocumentLocale } from "@/components/util/document-locale";
import { OperationalStatusBanner } from "@/components/status/operational-status-banner";
import { getOperationalStatusBanner } from "@/lib/status/runtime-status";
import { AuthProvider } from "@/hooks/use-auth";
import { MetaPixel } from "@/components/analytics/meta-pixel";
import { AttributionCapture } from "@/components/analytics/attribution-capture";
import { createClient, hasSupabaseServerConfig } from "@/lib/supabase/server";
import { pageUser } from "@/lib/session/gateway";
import { sessionCopyOn } from "@/lib/session/session-copy";
import { hasAuthCookie } from "@/lib/session/cookie";
import { notificationContext } from "@/lib/notification-link";
import { leerPrimero } from "@/lib/notifications/primero";
import { WhatsAppReviewFollowUp } from "@/components/reviews/whatsapp-review-followup";
import { PushTokenManager } from "@/components/push/push-token-manager";
import { AppResumeRecovery } from "@/components/util/app-resume-recovery";
import { NativeBottomNav } from "@/components/mobile/native-bottom-nav";
import { CampaignAppLinks } from "@/components/mobile/campaign-app-links";
import { MobileAppBridge } from "@/components/mobile/mobile-app-bridge";
import { NativeFirstRunOnboarding } from "@/components/mobile/native-first-run-onboarding";
import { AppIntlProvider } from "@/components/app-intl-provider";
import { ProApiErrorLocalizer } from "@/components/pro/api-error-localizer";
import { SiteFeaturesProvider } from "@/components/site-features";
import { REQUEST_SENTENCE_ENABLED } from "@/lib/directory/feature-flags";
import { noResponseRulesOn } from "@/lib/contact/no-response";
import { areasParaElNavegador } from "@/lib/realtime/areas-server";
import { MARCA_DE_REPASO, repasoDeRespaldoEnServidor } from "@/lib/direct-chat/repaso-de-respaldo";
import { pricesComparable } from "@/lib/directory/price-availability-server";
import { TapFeedback } from "@/components/layout/tap-feedback";
import { TransicionDePagina } from "@/components/util/transicion-de-pagina";
import { ProDemoAutoExit } from "@/components/pro/pro-demo-auto-exit";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import { createAdminClient } from "@/lib/supabase/admin";
import { contarMensajesDirectosSinLeer } from "@/lib/direct-chat/unread-count";
import { contarSinLeerParaElDiseno } from "@/lib/directory/place-unread-count";
import { SombrasAlDesplazar } from "@/components/util/sombras-al-desplazar";
import { GlobalActionLoading } from "@/components/global-action-loading";
import { OptionalChoiceRecorder } from "@/components/privacy/optional-choice-recorder";
import { GlobalDataRefresh } from "@/components/util/global-data-refresh";
import { EnlacesSinRecarga } from "@/components/util/enlaces-sin-recarga";
import { RouteScrollReset } from "@/components/util/route-scroll-reset";
import { RegresoEnCamino } from "@/components/util/regreso-en-camino";
import { SearchPendingScreen } from "@/components/search/search-pending-screen";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { AsistenteGlobal } from "@/components/asistente/lanzador";
import { FreezeMonitor } from "@/components/perf/freeze-monitor";
import { rutaImagenSocial } from "@/lib/seo/imagen-social";

type LocaleParams = {
  params: Promise<{ locale: string }>;
};

const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || "1980721055914350";

function buildMetadata(locale: string): Metadata {
  const isEn = locale === "en";
  const title = isEn
    ? "ContrataCR: Professionals and businesses in Costa Rica"
    : "ContrataCR: Profesionales y negocios en Costa Rica";
  const description = isEn
    ? "Find electricians, plumbers, tutors, restaurants, auto shops and more professionals and businesses in your canton."
    : "Encuentre electricistas, fontaneros, tutores, restaurantes, talleres y más profesionales y negocios en su cantón.";
  const socialDescription = isEn
    ? "Search by service and location and contact directly on WhatsApp."
    : "Busque por servicio y ubicación y contacte directamente por WhatsApp.";
  const tituloSocialGeneral = title.replace("ContrataCR: ", "");
  // Con `prefijoDeIdioma` quedaba /opengraph-image a secas, que no era una imagen.
  const socialImage = rutaImagenSocial(locale);

  return {
    metadataBase: new URL("https://contratacr.com"),
    title,
    description,
    applicationName: "ContrataCR",
    manifest: "/site.webmanifest?v=20261021",
    appleWebApp: {
      capable: true,
      title: "ContrataCR",
      statusBarStyle: "default",
      startupImage: ["/pwa/startup/402x874@3-portrait.png", ...PWA_STARTUP_IMAGES],
    },
    icons: {
      icon: [
        { url: "/favicon.ico?v=tab-tile-20260727", sizes: "any" },
        { url: "/favicon-96x96.png?v=tab-tile-20260727", type: "image/png", sizes: "96x96" },
      ],
      apple: [{ url: "/apple-touch-icon.png?v=apple-safe-color-20260727", sizes: "180x180" }],
      other: [
        {
          rel: "apple-touch-icon-precomposed",
          url: "/apple-touch-icon-precomposed.png?v=apple-safe-color-20260727",
          sizes: "180x180",
        },
      ],
    },
    openGraph: {
      type: "website",
      siteName: "ContrataCR",
      title: tituloSocialGeneral,
      description: socialDescription,
      url: "https://contratacr.com",
      locale: isEn ? "en_US" : "es_CR",
      images: [{ url: socialImage, width: 1200, height: 630, alt: tituloSocialGeneral }],
    },
    twitter: {
      card: "summary_large_image",
      title: tituloSocialGeneral,
      description: socialDescription,
      images: [socialImage],
    },
  };
}

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { locale } = await params;
  return buildMetadata(locale);
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as "es" | "en")) {
    notFound();
  }

  const messages = await getMessages();
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) await ensureServerCategoryCatalog();
  const operationalStatus = getOperationalStatusBanner(locale);
  // Instant load (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the layout waits for all of this before the first
  // byte of every page. Without a Supabase session cookie there is nobody to look up, so anonymous visitors skip auth
  // entirely; with one, the check and the navbar seed below are bounded and the browser provider reconciles afterwards.
  const tieneSesion = hasAuthCookie((await cookies()).getAll());
  const supabase = hasSupabaseServerConfig() && tieneSesion ? await createClient() : null;
  const initialUser = supabase ? await pageUser(supabase, (await cookies()).getAll(), 3_000) : null;
  const initialMfa = initialUser ? await pageSessionMfa() : { userId: null, authenticated: false, isAdmin: false, enrolled: false, required: false };
  let initialAvatarUrl: string | null | undefined;
  // El nombre que va en la barra: si es profesional, el de su negocio. Se pide
  // aquí, junto a la foto, para que la barra se pinte UNA vez con el nombre
  // definitivo; pedirlo desde el navegador hacía aparecer el nombre de la
  // persona y cambiarlo medio segundo después.
  let initialAccountName: string | null | undefined;
  const initialNotificationUnread = { offer: 0, use: 0, neutral: 0 };
  // `null` = no se pudo saber. La barra necesita distinguirlo de «no es
  // profesional»: con un `false` inventado pintaría «Ofrecer mis servicios» a
  // quien sí tiene ficha, y tendría que quitarlo después.
  let initialHasProfessionalProfile: boolean | null = null;
  // The photo and the business were read without a failure: the browser does not ask for them again (use-auth.ts).
  let initialAccountRead = false;
  const initialSavedKeys: string[] = [];
  // Mensajes sin leer (chat directo + conversaciones con negocios cuando el directorio está encendido), para que el
  // globo de Mensajes salga ya con su número y no aparezca medio segundo después («Carga una vez por sesión, sin
  // parpadeos», docs/diseno/reglas.md §12). `null` = no se pudo saber; el navegador lo pregunta como siempre.
  let initialDirectMessageUnread: number | null = null;
  if (supabase && initialUser && !initialMfa.required) {
    try {
      const conDirectorio = sitemapSections().length > 0;
      // Una cuenta cerrada con la sesión abierta no lleva número. Es la respuesta de getSessionMfa: no consulta otra vez.
      const cerrada = await sessionClosed();
      const guardadosDeLaBase = async () => {
        const [items, pros] = await Promise.all([
          supabase.from("saved_items").select("item_type, item_id").eq("user_id", initialUser.id).limit(500),
          supabase.from("saved_professionals").select("professional_id").eq("client_id", initialUser.id).limit(500),
        ]);
        return [
          ...((items.data ?? []) as Array<{ item_type?: string; item_id?: string }>).flatMap((f) => f.item_type && f.item_id ? [`${f.item_type}:${f.item_id}`] : []),
          ...((pros.data ?? []) as Array<{ professional_id?: string }>).flatMap((f) => f.professional_id ? [`pro:${f.professional_id}`] : []),
        ];
      };
      // La copia (docs/infra/favoritos-d1.md) no revisa permisos: una cuenta cerrada no lleva guardados. Apagada, atrasada o lenta, contesta la base.
      const leerGuardados = async () => !favoritosEnCopia() ? guardadosDeLaBase() : cerrada ? []
        : await withPromiseTimeout(clavesGuardadas(initialUser.id), 500, "layout-saved-copy-timeout").catch(() => null) ?? guardadosDeLaBase();
      const sinLeer = (db: Pick<typeof supabase, "from">) => db.from("notifications").select("type").eq("user_id", initialUser.id).eq("read", false);
      // Para quien tiene sus avisos primero en D1 (docs/infra/avisos-primero-d1.md); si no contesta pronto, la base.
      const leerSinLeer = async () => {
        const r = await withPromiseTimeout(leerPrimero(initialUser.id, sinLeer), 500, "layout-notices-d1-timeout").catch(() => null);
        return r && r !== "espera" ? { data: r.data as { type: string }[] } : sinLeer(supabase);
      };
      // La foto y el negocio, de su copia (docs/infra/barra-d1.md); si no los tiene o no contesta pronto, la base.
      const leerBarra = async () => {
        const copia = cerrada ? null : await withPromiseTimeout(barAccount(initialUser.id), 500, "layout-bar-copy-timeout").catch(() => null);
        if (copia) return [{ data: { avatar_url: copia.avatar_url }, error: null }, { data: copia.professional, error: null }] as const;
        return Promise.all([
          supabase.from("profiles").select("avatar_url").eq("id", initialUser.id).maybeSingle(),
          supabase.from("professionals").select("business_name").eq("profile_id", initialUser.id).maybeSingle(),
        ]);
      };
      const [[{ data, error: fotoError }, { data: professionalRow, error: fichaError }], { data: unreadNotifications }, guardados, mensajesDirectos, mensajesNegocios] = await withPromiseTimeout(Promise.all([
        leerBarra(),
        leerSinLeer(),
        // Lo que esta cuenta tiene guardado, para que los botones de guardar
        // nazcan en su estado de verdad (ver `savedKeys` en use-auth).
        leerGuardados(),
        // Cada conteo con su propio plazo corto: si tarda, el globo lo pide el navegador como antes, sin arrastrar
        // la foto, el nombre ni los guardados de arriba.
        cerrada ? Promise.resolve(0) : withPromiseTimeout(contarMensajesDirectosSinLeer(supabase, initialUser.id), 700, "layout-dm-unread-timeout").catch(() => null),
        conDirectorio && !cerrada ? withPromiseTimeout(contarSinLeerParaElDiseno(createAdminClient(), initialUser.id), 700, "layout-place-unread-timeout").catch(() => null) : Promise.resolve(0),
      ]), 2_500, "layout-account-bootstrap-timeout");
      if (mensajesDirectos !== null && mensajesNegocios !== null) initialDirectMessageUnread = mensajesDirectos + mensajesNegocios;
      initialAvatarUrl = (data?.avatar_url as string | null | undefined) ?? null;
      initialAccountName = String((professionalRow as { business_name?: string } | null)?.business_name ?? "").trim() || null;
      initialHasProfessionalProfile = !!professionalRow;
      // Every account has its row: without it the session could not read yet, and that is not an answer.
      initialAccountRead = !fotoError && !fichaError && !!data;
      initialSavedKeys.push(...guardados);
      for (const notification of unreadNotifications ?? []) {
        const context = notificationContext(notification.type as string);
        if (context === "professional") initialNotificationUnread.offer++;
        else if (context === "client") initialNotificationUnread.use++;
        else initialNotificationUnread.neutral++;
      }
    } catch (error) {
      // Rendering the destination is more important than optional navbar seed
      // data. The client provider reconciles avatar and counters afterwards.
      console.error("[locale-layout] account bootstrap timed out or failed", error);
    }
  }

  const initialDownloadPlatform = mobileDownloadPlatform((await headers()).get("user-agent") ?? "");
  // Request-bound server render: compare the dismissal cookie with the current time.
  // eslint-disable-next-line react-hooks/purity
  const initialDownloadDismissed = Number((await cookies()).get(DOWNLOAD_DISMISS_COOKIE)?.value ?? 0) > Date.now();
  const prices = await pricesComparable();
  // Realtime in Durable Objects (docs/infra/tiempo-real-do.md). Off: nothing is written in the page.
  const enTiempoReal = await areasParaElNavegador();
  return (
    <AppIntlProvider messages={messages} locale={locale}>
      {/* Launch flags (server) for client navigation: directory sections that are on (DIR_ENABLED / DIR_HEALTH_ENABLED). */}
      <SiteFeaturesProvider value={{ directorySections: sitemapSections().map((s) => s.section), prices, ...(noResponseRulesOn() ? { noResponseRules: true } : {}), ...(REQUEST_SENTENCE_ENABLED ? { requestSentence: true } : {}) }}>
      {enTiempoReal.length > 0 && <meta name="ccr-tiempo-real" content={enTiempoReal.join(" ")} />}
      {repasoDeRespaldoEnServidor() && <meta name={MARCA_DE_REPASO} content="1" />}
      {/* Sessions in D1 (docs/infra/sesion-en-d1.md): closing a session tells the server first. Also without a person:
          a recovery link or a sign-in without a reload opens the session after this. Off: nothing is written in the page. */}
      {sessionCopyOn() && <meta name="ccr-sesion-d1" content="1" />}
      <GlobalActionLoading />
      <TapFeedback />
      <TransicionDePagina />
      <ProDemoAutoExit />
      <GlobalDataRefresh />
      <RouteScrollReset />
      <EnlacesSinRecarga />
      <AuthProvider initialUser={initialUser} initialAvatarUrl={initialAvatarUrl} initialAccountName={initialAccountName} initialNotificationUnread={initialNotificationUnread} initialHasProfessionalProfile={initialHasProfessionalProfile} initialSavedKeys={initialSavedKeys} initialDirectMessageUnread={initialDirectMessageUnread} initialAccountRead={initialAccountRead} initialIsAdmin={initialMfa.isAdmin} initialAbreMiNegocio={puedeAbrirMiNegocio(initialMfa, initialHasProfessionalProfile)}>
        <DocumentLocale locale={locale} />
        <ProApiErrorLocalizer locale={locale} />
        <OptionalChoiceRecorder />
        <CookiePreferences />
        <ViewportEnvironment />
        <MobileAppBridge />
        <NativeFirstRunOnboarding />
        {/* Resolve native entry even when MFA replaces the protected page. */}
        <CampaignAppLinks />
        <SessionMfaGate initialState={initialMfa}>
          <EmojiBlocker />
          <SombrasAlDesplazar />
          <AppResumeRecovery />
          <Suspense fallback={null}><SmartAppBanner initialContent={(await cookies()).get("ccr_platform")?.value !== "native" && prefersNativeIosAppBanner((await headers()).get("user-agent") ?? "") ? smartAppBannerContent((await headers()).get("x-ccr-app-path") ?? "/") : null} /></Suspense>
          <CustomCategoriesLoader />
          <NotificationLiveToast scope="all" />
          <ResenaInvitacion />
          <OperationalStatusBanner locale={locale} status={operationalStatus} />
          <Suspense fallback={null}>
            <MetaPixel pixelId={META_PIXEL_ID} />
            <AttributionCapture />
            <UsageCapture />
          </Suspense>
          <PushTokenManager />
          <MobileAppDownloadBanner initialNativeIosBanner={prefersNativeIosAppBanner((await headers()).get("user-agent") ?? "")} initialPlatform={initialDownloadPlatform} initialDismissed={initialDownloadDismissed} initialHostname={(await headers()).get("x-ccr-app-host") ?? "contratacr.com"} initialPath={(await headers()).get("x-ccr-app-path") ?? undefined} />
          {initialMfa.required ? null : children}
          <NativeBottomNav />
          {/* A search's loading frame from the tap itself, never the old results meanwhile (owner 2026-12-21). */}
          <Suspense fallback={null}><SearchPendingScreen /></Suspense>
          <Suspense fallback={null}><RegresoEnCamino /></Suspense>
          <WhatsAppReviewFollowUp />
          <AsistenteGlobal />
          <FreezeMonitor />
        </SessionMfaGate>
      </AuthProvider>
      </SiteFeaturesProvider>
    </AppIntlProvider>
  );
}
