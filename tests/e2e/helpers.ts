import { completeAdminMfa } from "./admin-mfa-helper";
import { expect, type APIRequestContext, type Locator, type Page, type TestInfo } from "playwright/test";

const runtimeIssues = new WeakMap<Page, string[]>();
const guardedPages = new WeakSet<Page>();

function isLoopbackPage(page: Page) {
  try {
    const hostname = new URL(page.url()).hostname;
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return false;
  }
}

function isLocalGoogleMapsKeyRestriction(page: Page, diagnostic: string) {
  if (!isLoopbackPage(page)) return false;
  return /maps\.googleapis\.com\/(?:maps\/api\/mapsjs\/gen_204|\$rpc\/google\.internal\.maps\.mapsjs\.v1\.MapsJsInternalService\/GetViewportInfo)/i.test(diagnostic)
    || /Google Maps JavaScript API error:\s*RefererNotAllowedMapError/i.test(diagnostic);
}

function isLocalDevServerNoise(page: Page, diagnostic: string) {
  return isLoopbackPage(page)
    && /WebSocket connection to ['"]ws:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/_next\/webpack-hmr[^'"]*['"] failed:/i.test(diagnostic);
}

/** Chromium, Firefox and WebKit wording for a request the browser cancelled itself. */
export function isNavigationCancellation(errorText: string) {
  return /net::ERR_ABORTED|NS_BINDING_ABORTED|^Load request cancelled$|^cancelled$/i.test(errorText.trim());
}

const WEBKIT_CANCELLED_FETCH = /^(?:Fetch API cannot load )?(?:(https?):)?\/{0,2}([^\s/]+)(\/\S*)? due to access control checks\.?$/;
/** Playwright splits WebKit console errors at the first ":" into name/message
 * (`name="Fetch API cannot load http"`, `message="/host:port/path due to …"`),
 * and the name is not always kept. Rebuild the URL from the message alone; the
 * scheme defaults to the page's. */
function cancelledFetchUrl(error: { name: string; message: string }, pageUrl: string) {
  const match = WEBKIT_CANCELLED_FETCH.exec(error.message.trim());
  if (!match) return null;
  try {
    const scheme = match[1] ?? /^Fetch API cannot load (https?)$/.exec(error.name)?.[1] ?? new URL(pageUrl).protocol.replace(":", "");
    return new URL(`${scheme}://${match[2]}${match[3] ?? ""}`).href;
  } catch {
    return null;
  }
}
/** How long after a main-frame navigation starts WebKit may still report the
 * requests of the replaced document. */
const NAVIGATION_CANCEL_WINDOW_MS = 5_000;

const navigationTrackers = new WeakMap<Page, { navigations: number[]; cancelledUrls: Set<string> }>();
function trackNavigation(page: Page) {
  let tracker = navigationTrackers.get(page);
  if (tracker) return tracker;
  const created = { navigations: [] as number[], cancelledUrls: new Set<string>() };
  navigationTrackers.set(page, created);
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) created.navigations.push(Date.now());
  });
  page.on("requestfailed", (request) => {
    if (isNavigationCancellation(request.failure()?.errorText ?? "")) created.cancelledUrls.add(request.url());
  });
  tracker = created;
  return tracker;
}

function isFetchCancelledByNavigation(page: Page, error: { name: string; message: string }, at: number, pageUrl: string) {
  const url = cancelledFetchUrl(error, pageUrl);
  if (!url) return false;
  const tracker = trackNavigation(page);
  // Round 9: the app's own loopback Supabase (NEXT_PUBLIC_SUPABASE_URL = http://127.0.0.1:54321 in the
  // local suite) is the app's backend, not a third-party origin; its requests cancelled by a document
  // navigation are the same benign WebKit report. Any other cross-origin error is kept.
  let ownBackend = false;
  try {
    const target = new URL(url), local = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL) : null;
    ownBackend = !!local && local.hostname === "127.0.0.1" && target.origin === local.origin;
    if (target.origin !== new URL(pageUrl).origin && !ownBackend) return false;
  } catch {
    return false;
  }
  if (tracker.cancelledUrls.has(url)) return true;
  // WebKit may deliver the message just before or after the navigation event.
  return tracker.navigations.some((started) => at - started <= NAVIGATION_CANCEL_WINDOW_MS && started - at <= 1_000);
}

/**
 * Collect `pageerror` events without counting requests that the browser itself
 * cancelled because the page navigated or reloaded. WebKit reports such a
 * same-origin fetch as a JavaScript console error («Fetch API cannot load … due
 * to access control checks.»), which Playwright surfaces as `pageerror` even
 * when the application caught the rejection. Only that exact message is
 * ignored, and only when (a) the URL is same-origin with the page (a real
 * access-control failure is cross-origin) and (b) a main-frame navigation began
 * shortly before it or the same request failed with a cancellation error. Every
 * other page error, including a cross-origin access-control error, is kept.
 */
/**
 * Round 9: React's development-only performance tracks call `performance.measure()` while flushing the
 * first render; WebKit sometimes rejects those measures with «TypeError: Type error» from
 * `flushComponentPerformance` / `flushInitialRenderPerformance` (React internals, never in production
 * builds, no app frame in the stack). Only an error whose stack is exactly that React profiling path is
 * ignored; every other TypeError is kept. Chromium rejects the same dev-only measure with
 * «Failed to execute 'measure' on 'Performance': '<Component>' cannot have a negative time stamp.»; same
 * stack rule.
 */
export function isReactDevPerformanceTrackError(error: { name: string; message: string; stack?: string }) {
  const stack = error.stack ?? "";
  return error.name === "TypeError" && (/^Type error$/.test(error.message) || /^Failed to execute 'measure' on 'Performance': '[^']*' cannot have a negative time stamp\.$/.test(error.message)) && /\bat (?:measure \(.*\)\s+at )?flushComponentPerformance\b/.test(stack) && /flush(?:Initial)?\w*Performance/.test(stack) && !/\/src\/|webpack-internal:\/\/\/\.\/src\//.test(stack);
}
/** Round 9: per-spec page-error collectors share the same narrow noise rules as collectPageErrors
 * (navigation-cancelled fetches of the app or its loopback Supabase, React dev performance tracks). */
export function onAppPageError(page: Page, record: (message: string) => void) {
  trackNavigation(page);
  hideNextDevOverlay(page);
  page.on("pageerror", (error) => {
    if (isReactDevPerformanceTrackError(error) || isFetchCancelledByNavigation(page, error, Date.now(), page.url())) return;
    record(error.message);
  });
}
export function collectPageErrors(page: Page) {
  trackNavigation(page);
  const errors: { error: { name: string; message: string }; at: number; pageUrl: string }[] = [];
  page.on("pageerror", (error) => { if (!isReactDevPerformanceTrackError(error)) errors.push({ error: { name: error.name, message: error.message }, at: Date.now(), pageUrl: page.url() }); });
  return () => errors.filter((entry) => !isFetchCancelledByNavigation(page, entry.error, entry.at, entry.pageUrl)).map((entry) => entry.error.message);
}

/**
 * Keep render checks honest: a page can look fine while React, an API request,
 * or a server component failed in the background. The guard is installed on
 * the first navigation and `expectHealthyPage` reports everything collected.
 */
/** Closing round: the Next.js dev overlay (<nextjs-portal>, development only) can float over a phone-width footer and
 * intercept clicks (WebKit's dev-only React profiling «Type error» opens its issue toast). It is not app UI: hide it
 * from layout only; its DOM stays readable and page errors are still collected. Applies to later navigations. */
const overlayHidden = new WeakSet<Page>();
export function hideNextDevOverlay(page: Page) {
  if (overlayHidden.has(page)) return;
  overlayHidden.add(page);
  void page.addInitScript(() => {
    const hide = () => { if (document.getElementById("e2e-hide-next-dev-overlay")) return; const style = document.createElement("style"); style.id = "e2e-hide-next-dev-overlay"; style.textContent = "nextjs-portal{display:none!important}"; (document.head ?? document.documentElement).appendChild(style); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hide, { once: true }); else hide();
  }).catch(() => undefined);
}
/** Closing round: WebKit can deliver a late navigation of the previous document (dev-server reload or a client redirect)
 * that interrupts the next page.goto. Same single retry as gotoOK, for specs that navigate with page.goto directly. */
const gotoRetried = new WeakSet<Page>();
export function retryInterruptedNavigation(page: Page) {
  if (gotoRetried.has(page)) return page;
  gotoRetried.add(page);
  const goto = page.goto.bind(page);
  page.goto = (async (url: string, options?: Parameters<Page["goto"]>[1]) => {
    try { return await goto(url, options); }
    catch (error) {
      if (!(error instanceof Error) || !/interrupted by another navigation/i.test(error.message)) throw error;
      await page.waitForLoadState("load").catch(() => undefined);
      return goto(url, options);
    }
  }) as Page["goto"];
  return page;
}
/**
 * Pro on phones (2026-12-10): a project's section menu and the «…» of a list are closed until tapped. A spec that is
 * about what is inside them gets them opened before its next step, the way a person would. The list filters are a
 * modal sheet at every width (2026-12-31): a spec opens and closes them itself with openProFilters/closeProFilters.
 */
function openProPhonePanels(page: Page) {
  for (const selector of ["[data-job-sections-toggle]", "[data-pro-more-toggle]", "[data-pro-row-more]"]) {
    const closed = page.locator(`${selector}[aria-expanded="false"]:visible`).first();
    // Every toggle is pressed from the DOM: the row «…» and «Más opciones» all at once (a list has many), and a
    // full-screen dialog opened over the list (phones) must not block the press — a pointer click there waits behind
    // the dialog until the action times out.
    const many = selector === "[data-pro-more-toggle]" || selector === "[data-pro-row-more]";
    void page.addLocatorHandler(closed, async (toggle) => {
      if (!many) return toggle.evaluate((el) => (el as HTMLElement).click());
      await page.locator(`${selector}[aria-expanded="false"]`).evaluateAll((elements) => elements.forEach((el) => (el as HTMLElement).click()));
    }, { noWaitAfter: true }).catch(() => undefined);
  }
}

export function installRuntimeGuards(page: Page) {
  if (guardedPages.has(page)) return;
  guardedPages.add(page);
  const issues: string[] = [];
  runtimeIssues.set(page, issues);

  trackNavigation(page);
  openProPhonePanels(page);
  page.on("pageerror", (error) => {
    if (isFetchCancelledByNavigation(page, error, Date.now(), page.url()) || isReactDevPerformanceTrackError(error)) return;
    issues.push(`pageerror: ${error.message}`);
  });
  hideNextDevOverlay(page);
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const value = message.text();
    // Browser extensions and cancelled navigations are outside the app.
    if (/chrome-extension:|ResizeObserver loop limit exceeded/i.test(value)) return;
    if (isLocalDevServerNoise(page, value)) return;
    // The shared test key is intentionally restricted to deployed domains.
    // Ignore only its two known Google probes on loopback; the same failure on
    // test.contratacr.com remains a regression failure.
    if (isLocalGoogleMapsKeyRestriction(page, `${value} ${message.location().url}`)) return;
    issues.push(`console.error: ${value}`);
  });
  page.on("response", (response) => {
    if (response.status() < 500) return;
    issues.push(`HTTP ${response.status()}: ${response.url()}`);
  });
  page.on("requestfailed", (request) => {
    const failure = request.failure()?.errorText ?? "request failed";
    if (isNavigationCancellation(failure)) return;
    if (isLocalGoogleMapsKeyRestriction(page, request.url())) return;
    issues.push(`requestfailed: ${request.method()} ${request.url()} (${failure})`);
  });
}

// Third-party scripts and stock imagery (Meta pixel, Unsplash, analytics
// collectors) are not part of the product contract and make `load`-based waits
// depend on someone else's latency. Keep them off the wire during regression.
const THIRD_PARTY_HOSTS = /^(?:connect\.facebook\.net|www\.facebook\.com|images\.unsplash\.com|[a-z0-9.-]+\.on\.aws)$/i;
const thirdPartyBlocked = new WeakSet<Page>();
export async function blockThirdParty(page: Page) {
  if (process.env.E2E_ALLOW_THIRD_PARTY === "1" || thirdPartyBlocked.has(page)) return;
  thirdPartyBlocked.add(page);
  await page.route((url) => THIRD_PARTY_HOSTS.test(url.hostname), (route) => route.abort("blockedbyclient"));
}

export async function gotoOK(page: Page, path: string) {
  installRuntimeGuards(page);
  await blockThirdParty(page);
  // A full navigation aborts requests from the document being replaced. Reset
  // at the new document's commit so those expected aborts cannot contaminate
  // the health contract for the page we are actually asserting.
  runtimeIssues.set(page, []);
  // Safari (WebKit) puede recibir TARDE una navegación de la página anterior
  // —p. ej. la portada que vuelve a «/» al notar que se cerró la sesión— y
  // cortar la nueva («interrupted by another navigation»). En Chrome esa
  // vuelta termina antes. Se reintenta una vez, ya sin nada pendiente.
  let response = await page.goto(path, { waitUntil: "commit" }).catch(async (error: Error) => {
    if (!/interrupted by another navigation/i.test(error.message)) throw error;
    await page.waitForLoadState("load").catch(() => undefined);
    return page.goto(path, { waitUntil: "commit" });
  });
  if (response === null && page.url().endsWith(path)) response = await page.goto(path, { waitUntil: "commit" });
  runtimeIssues.set(page, []);
  await page.waitForLoadState("domcontentloaded");
  expect(response, `Expected a response for ${path}`).not.toBeNull();
  expect(response!.status(), `Expected ${path} to return < 400`).toBeLessThan(400);
  await page.locator("body").waitFor({ state: "visible", timeout: 5_000 });
  await expectNotVercelProtection(page, path);
  // Next.js can commit a streamed document before its route is ready. Require
  // either meaningful content or the intentional full-page loading mark; a
  // merely visible <body> can still be a completely white frame.
  await expectVisibleRouteShell(page, path);
}

export async function expectNotVercelProtection(page: Page, path = page.url()) {
  const bodyText = await page.locator("body").innerText({ timeout: 3_000 }).catch(() => "");
  const isVercelLogin = /Log in to Vercel|Continue with GitHub|Continue with SAML SSO/i.test(bodyText);
  expect(
    isVercelLogin,
    `${path} opened Vercel's protected login page instead of ContrataCR. Check VERCEL_AUTOMATION_BYPASS_SECRET and redeploy the test branch after rotating it.`,
  ).toBe(false);
}

async function pageShellState(page: Page) {
  return page.evaluate(() => {
    const bodyText = document.body?.innerText.trim() ?? "";
    const mainText = Array.from(document.querySelectorAll("main"))
      .filter((main) => {
        const style = window.getComputedStyle(main);
        const box = main.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
      })
      .map((main) => (main as HTMLElement).innerText)
      .join(" ")
      .trim();
    // El esqueleto de una sección del panel (PanelSkeleton) también es un
    // estado de carga visible: anuncia aria-busy y role=status.
    const routeLoading = Array.from(document.querySelectorAll<HTMLElement>(".ccr-page-route-loading[aria-busy='true'], [role='status'][aria-busy='true']"))
      .some((node) => {
        const style = window.getComputedStyle(node);
        const box = node.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
      });

    return {
      // The server shell can paint the persistent native/header chrome before
      // a client-only route hydrates its <main>. That is a visible, non-blank
      // response and the route-specific assertions below still wait for the
      // interactive main content. Do not mistake that valid shell for a blank
      // document merely because <main> has not hydrated yet.
      ready: mainText.length > 20 || bodyText.length > 40,
      loading: routeLoading,
    };
  });
}

async function expectVisibleRouteShell(page: Page, path: string) {
  await expect
    .poll(
      async () => {
        try {
          const state = await pageShellState(page);
          return state.ready || state.loading;
        } catch {
          return false;
        }
      },
      {
        timeout: 5_000,
        message: `${path} should render content or a visible loading state instead of a blank page`,
      },
    )
    .toBe(true);
}

export async function expectPageShell(
  page: Page,
  { timeout = 8_000, label = page.url() }: { timeout?: number; label?: string } = {},
) {
  const body = page.locator("body");
  await expect
    .poll(
      async () => {
        try {
          return (await pageShellState(page)).ready;
        } catch {
          // A streamed redirect can replace the execution context between
          // polls. Retry the complete, atomic snapshot on the new document.
          return false;
        }
      },
      {
        timeout,
        message: `${label} should replace the visible loading state with meaningful main content`,
      },
    )
    .toBe(true);
  await expect(body).not.toContainText(/Application error|Internal Server Error/i);
}

export async function expectHealthyPage(page: Page) {
  await expectNotVercelProtection(page);
  await expect(page.locator("body")).not.toContainText(/Application error|Internal Server Error|Log in to Vercel/i);
  await expectNoRawI18nKeys(page);
  await expectNoHorizontalOverflow(page);
  const issues = runtimeIssues.get(page) ?? [];
  expect(issues, `The page reported silent runtime failures:\n${issues.join("\n")}`).toEqual([]);
}

export async function expectNoRawI18nKeys(page: Page) {
  const bodyText = await page.locator("body").innerText({ timeout: 3_000 }).catch(() => "");
  const rawKey = bodyText.match(
    /\b(?:servicesPage|categoriesPage|clientActivity|schedule|categories|dashboard|card|proPanel|selfAction|unsavedGuard|search|verificationPanel|notifications|comoFunciona|ayuda|atraerClientes|supportTickets|savedPros|clientPage)\.[A-Za-z0-9_.-]+/i,
  )?.[0] ?? "";
  expect(rawKey, `UI should not expose raw translation key "${rawKey}"`).toBe("");
}

export async function expectVisibleText(scope: Locator, matcher: string | RegExp, timeout = 12_000) {
  const matches = scope.getByText(matcher);
  await expect
    .poll(
      async () => {
        const count = await matches.count();
        for (let i = 0; i < count; i += 1) {
          if (await matches.nth(i).isVisible()) return true;
        }
        return false;
      },
      { timeout, message: `Expected visible text matching ${String(matcher)}` },
    )
    .toBe(true);
}

export async function waitForInteractivePage(page: Page) {
  const navbar = page.getByTestId("landing-navbar").first();
  if (await navbar.count()) await expect(navbar).toHaveAttribute("data-hydrated", "true");
  await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => undefined);
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

async function expectAuthCookie(page: Page) {
  await expect
    .poll(
      async () => {
        const cookies = await page.context().cookies();
        return cookies.some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token"));
      },
      { timeout: 8_000, message: "Expected Supabase auth cookie after login" },
    )
    .toBe(true);
}

export async function expectNoHorizontalOverflow(page: Page) {
  const size = await page.evaluate(() => {
    const clientWidth = document.documentElement.clientWidth;
    // Qué se sale, para no adivinar desde el CI: los elementos más anchos que la pantalla.
    // Lo que vive dentro de un carril con desplazamiento propio (overflow-x
    // auto/hidden/scroll) no ensancha el documento: se descarta.
    const dentroDeCarril = (el: HTMLElement) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (/(auto|scroll|hidden)/.test(getComputedStyle(p).overflowX)) return true;
      }
      return false;
    };
    const seSale = (el: Element) => el.getBoundingClientRect().right > clientWidth + 1 && el.getBoundingClientRect().width > 0;
    // Solo los culpables RAÍZ: los que se salen sin que su padre se salga. Un
    // formulario entero a 397 px señala a su contenedor, no a cada campo.
    const culpables = Array.from(document.querySelectorAll<HTMLElement>("body *"))
      .filter((el) => seSale(el) && !dentroDeCarril(el) && !(el.parentElement && el.parentElement !== document.body && seSale(el.parentElement)))
      .slice(0, 5)
      .map((el) => {
        const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
        return `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 4).join(".")} x=${Math.round(r.x)} w=${Math.round(r.width)} css(w=${cs.width} pad=${cs.paddingLeft}/${cs.paddingRight} mar=${cs.marginLeft}/${cs.marginRight} pos=${cs.position}) «${(el.textContent ?? "").trim().slice(0, 30)}»`;
      });
    const medidas = `innerWidth=${window.innerWidth} html=${document.documentElement.getBoundingClientRect().width} body=${document.body.getBoundingClientRect().width} main=${document.querySelector("main")?.getBoundingClientRect().width ?? "-"}`;
    return { clientWidth, scrollWidth: document.documentElement.scrollWidth, culpables: [medidas, ...culpables] };
  });
  expect(size.scrollWidth, `Page should not overflow horizontally (${page.url()}): ${size.culpables.join(" | ")}`).toBeLessThanOrEqual(size.clientWidth + 4);
}

export async function openLoginForm(page: Page) {
  const portada = page.locator(".ccr-login-portada");
  if (!(await portada.isVisible().catch(() => false))) return;
  await portada.getByRole("button", { name: /Inicie sesión|Log in/i }).first().click();
  await page.locator("main form").first().waitFor({ state: "visible", timeout: 10_000 });
}

export async function loginAs(page: Page, email: string, password: string, options: { adminMfa?: boolean } = {}) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await resetAuth(page);
    await gotoOK(page, "/login");
    await waitForInteractivePage(page);
    await openLoginForm(page);

    const main = page.locator("main");
    await expectVisibleText(main, /Ingrese a su cuenta|Log in to your account|Bienvenido de vuelta|Welcome back/i);
    await main.locator('input[type="email"]').fill(email);
    await main.locator('input[type="password"]').fill(password);
    const terms = main.getByRole("checkbox");
    if (await terms.isVisible()) await terms.check();
    await main.getByRole("button", { name: /Ingresar|Log in/i }).first().click();

    try {
      await page.waitForURL(/(?:\/en)?\/dashboard\/profesional/, { timeout: 30_000, waitUntil: "domcontentloaded" });
      await expectAuthCookie(page);
      await page.locator("body").waitFor({ state: "visible", timeout: 5_000 });
      // The URL commits before the dashboard resolves Auth/bootstrap and its
      // initial route effects. Starting another navigation at that point races
      // those effects, which WebKit reports as an internal navigation error.
      await expect(page.getByRole("main").getByRole("heading", { level: 1 }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
      if (options.adminMfa !== false) {
        const state = await (await page.request.get("/api/auth/admin-mfa", { maxRetries: 2 })).json();
        if (state.isAdmin && state.required) {
          const destination = new URL(page.url()).pathname + new URL(page.url()).search;
          await gotoOK(page, "/admin");
          await completeAdminMfa(page, email);
          await gotoOK(page, destination);
        }
      }
      return;
    } catch (error) {
      lastError = error;
      if (!/(?:\/en)?\/login\?/.test(page.url())) break;
    }
  }
  throw lastError;
}

export async function resetAuth(page: Page) {
  // Signing out never changes the device: the app's platform cookie survives.
  const platform = (await page.context().cookies()).find((cookie) => cookie.name === "ccr_platform");
  // Unmount protected-route effects before clearing auth cookies. Otherwise a
  // delayed auth redirect can interrupt WebKit's reset navigation. Commit a
  // blank document first so the protected page cannot schedule another redirect.
  await page.goto("about:blank", { waitUntil: "commit" });
  await page.goto("/robots.txt", { waitUntil: "domcontentloaded" });
  await page.context().clearCookies();
  if (platform) await page.context().addCookies([{ name: platform.name, value: platform.value, domain: platform.domain, path: platform.path }]);
  // Same-origin text gives access to storage without mounting the whole home,
  // starting its carousel/media or reviving cached auth during fixture reset.
  await page.evaluate(() => {
    const privacy = ["analytics", "advertising"].map(purpose => { const key = `contratacr:consent:${purpose}:v1`; return [key, localStorage.getItem(key)] as const; });
    localStorage.clear();
    sessionStorage.clear();
    // Reset authentication, not the separate device preference.
    for (const [key,value] of privacy) if (value) localStorage.setItem(key,value);
  });
}

export async function apiJson<T = unknown>(
  page: Page,
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ path: requestPath, method, body }) => {
      const response = await fetch(requestPath, {
        method,
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      return { status: response.status, body: parsed };
    },
    { path, method: options.method ?? "GET", body: options.body },
  ) as Promise<{ status: number; body: T }>;
}

/**
 * Whether the server under test runs with the public directory on (DIR_ENABLED). The flag lives on the server, so ask
 * it: with the directory on `/categorias` is the catalogue page (200); with it off the middleware sends it to
 * `/servicios`. Specs use this to assert the production behaviour when off and the owner-approved test behaviour when on.
 */
let directoryFlag: Promise<boolean> | undefined;
export function directoryEnabled(request: APIRequestContext) {
  // /categorias redirects to /servicios with the directory on or off (2026-12-02); a section page exists only when on.
  directoryFlag ??= request.get("/restaurantes", { maxRedirects: 0 }).then(response => response.status() === 200);
  return directoryFlag;
}

/**
 * Phone search entry with the directory on (testing-notes §2, PHONE_DIRECTORY_HEADER): the home and the search/map
 * screens show the floating card («Accesos rápidos») instead of the navbar search; its second button (after ← or the
 * menu) carries the service and place and opens the same search sheet. Specs use it only when directoryEnabled().
 */
export function directoryPhoneSearchEntry(page: Page) {
  return page.locator("[data-quick-nav] [data-ccr-menu-row]").filter({ visible: true }).first().locator(":scope > button").nth(1);
}

export function isMobileProject(testInfo: TestInfo) {
  return testInfo.project.name.toLowerCase().includes("mobile");
}

export async function firstProfessionalHref(page: Page) {
  await gotoOK(page, "/profesionales");
  const links = page.locator('a[href*="/profesionales/"]').filter({ visible: true });

  await expect
    .poll(
      async () => await links.count(),
      {
        timeout: 12_000,
        message: "The verified production mirror should finish streaming at least one professional result",
      },
    )
    .toBeGreaterThan(0);

  const count = await links.count();
  for (let i = 0; i < count; i += 1) {
    const href = await links.nth(i).getAttribute("href");
    // Las cuentas desechables de otras pruebas pueden seguir en la lista hasta
    // que vence su caché (5 min) aunque ya se hayan borrado: no sirven de muestra.
    if (href?.includes("/profesionales/") && !href.includes("?tab=") && !/regression-disposable|disposable-regression/i.test(href)) return href;
  }
  return null;
}

// ---------------------------------------------------------------------------
// «Mi negocio» is a panel of its own at /dashboard/pro (owner 2026-12-29), with the shape of the admin panel: on a
// computer a column with every section; on a phone its own header, a menu (☰) and a bar with the sections of every day.
// The home shows what to do today, not the list of sections (the address of a group, ?tab=pro_tools&grupo=<key>, still
// opens its screen). «←» of a section goes to the home; Mi panel is the last option of the menu. /dashboard/profesional?tab=pro_… leads to the same section of this panel.
// The names below are kept so the specs read as before.
// ---------------------------------------------------------------------------
// The screen with every business group: tab=pro_tools and no group screen (Herramientas › «Mi negocio»).
export const PRO_SPACE_HOME_URL = /\/dashboard\/(?:pro|profesional)\?(?!.*\bgrupo=)(?:.*&)?tab=pro_tools(?:&|$)/;

/** Address of a business section (either path: the old one leads to the new). «quotes» = the Pro quotes, «pro_estimates» in Mi panel. */
export function proSpaceUrl(tab: string) {
  return new RegExp(`/dashboard/(?:pro|profesional)\\?(?:.*&)?tab=${tab === "quotes" ? "pro_estimates" : tab}(?:&|$)`);
}

/** The frame of «Mi negocio». */
export function proSpace(page: Page) {
  return page.locator("[data-negocio-panel]");
}

/** Title of the open section or group screen: Mi panel's header at this width. */
export function proSpaceTitle(page: Page) {
  // On phones the site's top bar can take over the section header (title + «←»): `[data-ccr-section-title]`.
  return page.locator("[data-panel-section-title], [data-ccr-section-title]").filter({ visible: true }).first();
}

/** A button of the business hub (`[data-pro-tools]`), avoiding the desktop side menu twin. */
export function proHubButton(page: Page, name: string) {
  return page.locator("[data-pro-tools]").getByRole("button", { name, exact: true });
}

/** A section in the column of a computer. */
function proSideEntry(page: Page, label: string) {
  return page.locator("[data-negocio-lateral]").getByRole("link", { name: label, exact: true });
}

/** «←» of the open screen (Mi panel's or the business panel's). */
function panelBack(page: Page) {
  return page.locator('[data-native-back="dashboard-section"], [data-ccr-section-back]').filter({ visible: true }).first();
}

/** One «←» that really moved: a tap that lands before hydration does nothing, so it is repeated until the URL changes. */
async function backOnce(page: Page) {
  const before = page.url();
  await expect(async () => {
    if (page.url() === before) await panelBack(page).click({ timeout: 5_000 });
    await expect.poll(() => page.url(), { timeout: 4_000 }).not.toBe(before);
  }).toPass({ timeout: 30_000 });
}

/** Opens the home of «Mi negocio» the way a person does: its row in Mi panel, or the way back from a section. */
export async function openProGroupsScreen(page: Page) {
  const home = page.locator("[data-negocio-panel] [data-pro-tools]");
  // Already there (e.g. a group's «←» landed on it): nothing to open.
  if (PRO_SPACE_HOME_URL.test(page.url()) && (await home.first().waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false))) return;
  const side = page.locator('[data-negocio-lateral] [data-pro-hub-entry="home"]').filter({ visible: true });
  if (await side.count()) {
    // A click that lands before hydration follows the link: the same address.
    await side.click();
  } else {
    const row = page.locator("[data-tools-pro-row]").filter({ visible: true }), entry = page.getByTestId("panel-tab-pro_tools").filter({ visible: true });
    // Phones: «←» up to the home of the business, or in Mi panel up to a list that has the row.
    for (let step = 0; step < 4 && !PRO_SPACE_HOME_URL.test(page.url()) && !(await row.count()) && !(await entry.count()) && (await panelBack(page).count()); step++) {
      await backOnce(page);
    }
    if (!PRO_SPACE_HOME_URL.test(page.url())) await (await row.count() ? row : entry.first()).click();
  }
  await expect(page).toHaveURL(PRO_SPACE_HOME_URL);
  await expect(home.first()).toBeVisible({ timeout: 30_000 });
}

/** Back to the home of «Mi negocio» with «←», one level at a time, at every width. At the home there is nothing to leave. */
export async function proSpaceBack(page: Page, _en = false) {
  const params = () => new URL(page.url()).searchParams;
  const atHome = () => ["home", "pro_tools"].includes(params().get("tab") ?? "home") && !params().get("grupo");
  for (let step = 0; step < 3 && !atHome(); step++) {
    await backOnce(page);
  }
}

/** Opens a part of the open project by its row. The rows are in the project itself: from another part it goes back first, with «←». */
export async function proIrAParte(page: Page, nombre: string) {
  const partes = page.locator("[data-job-workspace-nav]");
  await expect(partes).toBeAttached({ timeout: 30_000 });
  // A part opened from another part goes back to that one first.
  const aLaVista = () => partes.waitFor({ state: "visible", timeout: 5_000 }).then(() => true, () => false);
  // Inside a part its rows are never shown; in the project itself they come a moment after the page.
  const enUnaParte = () => /\/trabajo\/[^/?]+\/[^/?]+/.test(page.url()) || new URL(page.url()).searchParams.has("vistaTrabajo");
  for (let i = 0; i < 4 && (enUnaParte() || !(await aLaVista())); i++) await backOnce(page);
  await partes.getByRole("button", { name: nombre, exact: true }).click();
}

/** The former Pro bottom bar no longer exists (Mi panel uses the app's own bar); kept so old checks find nothing. */
export function proTabBar(page: Page) {
  return page.locator("[data-pro-tab-bar]");
}

/** Opens the menu of a phone. A tap that lands before hydration does nothing: it is repeated. */
export async function proOpenPhoneMenu(page: Page) {
  const menu = page.locator("[data-negocio-menu-abierto]");
  await expect(async () => {
    if (!(await menu.count())) await page.locator('[data-negocio-menu]').filter({ visible: true }).first().click({ timeout: 5_000 });
    await expect(menu).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  return menu;
}

/** Opens a section from any screen of the panel, by the menu: the column of a computer or «Menú» in the bar of a phone (the only full list, 2026-12-29). */
export async function proOpenFromHome(page: Page, label: string, options: { en?: boolean; dispatch?: boolean } = {}) {
  const press = async (target: Locator) => (options.dispatch ? target.dispatchEvent("click") : target.click());
  if (!(await proSpace(page).count())) await openProGroupsScreen(page);
  if ((page.viewportSize()?.width ?? 0) >= 1024) return press(proSideEntry(page, label));
  // The screen of a group (an address that was saved) has the rows of its sections.
  const row = page.locator("[data-pro-group-screen]").getByRole("button", { name: label, exact: true });
  if (await row.isVisible()) return press(row);
  return press((await proOpenPhoneMenu(page)).getByRole("link", { name: label, exact: true }));
}

/**
 * Opens a business section the way a person does, from wherever the page is. `label` is the menu entry. `dispatch` fires the click without
 * pointer checks (to exercise navigation guards under a dialog); on a phone the menu is behind the dialog, so it presses «←».
 */
export async function proGoToSection(page: Page, tab: string, label: string, options: { en?: boolean; dispatch?: boolean } = {}) {
  if (tab === "pro_tools") return openProGroupsScreen(page);
  if ((page.viewportSize()?.width ?? 0) < 1024 && options.dispatch && !(await page.locator("[data-pro-group-screen]").isVisible())) return panelBack(page).dispatchEvent("click");
  return proOpenFromHome(page, label, options);
}

/** Leads (Solicitudes): secondary actions live in the «…» menu next to the title, as in Houzz Pro. */
export async function openLeadOption(page: Page, en: boolean, label: string) {
  await page.getByRole("button", { name: en ? "Lead options" : "Opciones de solicitudes", exact: true }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
}

/** Opens «Mi negocio» from Mi panel; titled without «Pro». */
export async function openProSpaceFromPanel(page: Page, en = false) {
  await openProGroupsScreen(page);
  await expect(proSpaceTitle(page)).toHaveText(en ? "My business" : "Mi negocio");
}

/**
 * Compile cold dev routes before the timed part of a spec (webpack dev compiles
 * on first request; a first hit can exceed 12 s). Status must stay < 500 so a
 * real server error is not hidden; auth-dependent 401/403/405 are acceptable.
 */
export async function warmLocalRoutes(page: Page, paths: string[], timeout = 90_000) {
  for (const path of paths) {
    const response = await page.request.get(path, { timeout, maxRedirects: 0 }).catch(() => null);
    if (response) expect(response.status(), `Warm-up ${path}`).toBeLessThan(500);
  }
}

/** Phones keep a project's section menu closed (2026-12-10). */
export async function openIfCollapsed(page: Page, selector: "[data-job-sections-toggle]") {
  const toggle = page.locator(selector);
  if ((await toggle.isVisible()) && (await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
}

/**
 * The filters of a list of Mi negocio: the button next to its search opens the sheet (rule of 2026-12-31). The sheet is
 * in <body>, so what it holds is found inside the returned locator, not inside the section of the list.
 */
export async function openProFilters(page: Page) {
  const sheet = page.locator("[data-chip-sheet]");
  if (!(await sheet.count())) await page.locator("[data-pro-filters-toggle]").filter({ visible: true }).first().click();
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function closeProFilters(page: Page) {
  const sheet = page.locator("[data-chip-sheet]");
  if (await sheet.count()) await page.getByRole("button", { name: /^(Ver resultados|Show results)$/ }).click();
  await expect(sheet).toHaveCount(0);
}

/** One step inside the filters sheet: open it, act, close it. */
export async function withProFilters(page: Page, paso: (sheet: Locator) => Promise<unknown>) {
  await paso(await openProFilters(page));
  await closeProFilters(page);
}

/** Citas › the status filter (Pendientes, Confirmadas, Finalizadas, Canceladas, Todas): a group of buttons named «Mostrar citas». */
export const PRO_APPOINTMENT_FILTERS = {
  pending: ["Pendientes", "Pending"], confirmed: ["Confirmadas", "Confirmed"], completed: ["Finalizadas", "Completed"],
  cancelled: ["Canceladas", "Cancelled"], all: ["Todas", "All"],
} as const;
export function proAppointmentFilter(scope: Page | Locator, value: keyof typeof PRO_APPOINTMENT_FILTERS, en = false) {
  return scope.getByRole("group", { name: en ? "Show appointments" : "Mostrar citas", exact: true }).getByRole("button", { name: PRO_APPOINTMENT_FILTERS[value][en ? 1 : 0], exact: true });
}

/** A record row of «Mi negocio» (ProRecordCard): «Editar» is the first action of its ONE «…» menu (there is no pencil any more). */
export async function proRecordEdit(card: Locator, name = "Editar") {
  await card.locator('button[aria-haspopup="menu"]').click();
  await card.page().getByRole("menuitem", { name, exact: true }).click();
}

/** Pagos › the status filter: a group of buttons named «Mostrar pagos» (it was a native select). */
export const PRO_PAYMENT_FILTERS = {
  all: ["Todos", "All"], available: ["Por asignar", "To assign"], applied: ["Asignados", "Assigned"],
  reversed: ["Anulados", "Reversed"], undated: ["Sin fecha", "No date"],
} as const;
export function proPaymentFilter(scope: Page | Locator, value: keyof typeof PRO_PAYMENT_FILTERS, en = false) {
  return scope.getByRole("group", { name: en ? "Show payments" : "Mostrar pagos", exact: true }).getByRole("button", { name: PRO_PAYMENT_FILTERS[value][en ? 1 : 0], exact: true });
}

/** The shared SelectMenu: a button with `data-campo` and, once open, a list on <body> whose options carry `data-opcion`. */
export function selectMenuTrigger(scope: Page | Locator, campo: string) {
  return scope.locator(`button[data-campo="${campo}"]`);
}
// A Page is told from a Locator by its keyboard (both answer to other names such as `locator`).
const paginaDe = (scope: Page | Locator): Page => ("keyboard" in scope ? (scope as Page) : (scope as Locator).page());
const opcionDe = (scope: Page | Locator, value: string) => paginaDe(scope).locator(`[data-selectmenu-list] [data-opcion="${value.replace(/["\\]/g, "\\$&")}"]`);
const listaAbierta = (scope: Page | Locator) => paginaDe(scope).locator("[data-selectmenu-list]");
/** Opens the list unless it is already open (a second press on the button would close it). */
async function selectMenuOpen(scope: Page | Locator, campo: string) {
  const trigger = selectMenuTrigger(scope, campo);
  await expect(trigger).toBeEnabled();
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  await expect(listaAbierta(scope)).toBeVisible();
}
/** The list filters of Solicitudes live in the filters sheet: it is opened for the step and closed again (2026-12-31). */
const EN_LA_HOJA_DE_FILTROS = /^lead-(inbox|service-filter|assignee-filter)$/;
async function conSuHoja<T>(scope: Page | Locator, campo: string, paso: (donde: Page | Locator) => Promise<T>): Promise<T> {
  if (!EN_LA_HOJA_DE_FILTROS.test(campo)) return paso(scope);
  const page = paginaDe(scope);
  // Already on screen: in the open sheet, or outside it (the import history shows the inbox by itself).
  if (await page.locator("[data-chip-sheet]").count() || await selectMenuTrigger(page, campo).count()) return paso(page);
  await openProFilters(page);
  const resultado = await paso(page);
  await closeProFilters(page);
  return resultado;
}
/** Chooses an option by its VALUE, as `selectOption` did with the native control. */
export async function selectMenuChoose(scope: Page | Locator, campo: string, value: string) {
  await conSuHoja(scope, campo, async (donde) => {
    await selectMenuOpen(donde, campo);
    await opcionDe(donde, value).click();
    await expect(listaAbierta(donde)).toHaveCount(0);
  });
}
/** The text of one option (opens the list, reads it and closes it with Escape). Null when the option is not there. */
export async function selectMenuOptionText(scope: Page | Locator, campo: string, value: string) {
  return conSuHoja(scope, campo, async (donde) => {
    await selectMenuOpen(donde, campo);
    const option = opcionDe(donde, value);
    const text = (await option.count()) ? await option.textContent() : null;
    await paginaDe(donde).keyboard.press("Escape");
    await expect(listaAbierta(donde)).toHaveCount(0);
    return text;
  });
}

/** Productos y servicios › the filter (Activos, Productos, Servicios, Por reponer, Archivados): a group of buttons (it was a native select). */
export const PRO_CATALOG_FILTERS = {
  all: ["Activos", "Active"], products: ["Productos", "Products"], services: ["Servicios", "Services"],
  low: ["Por reponer", "To replenish"], archived: ["Archivados", "Archived"],
} as const;
export function proCatalogFilter(scope: Page | Locator, value: keyof typeof PRO_CATALOG_FILTERS, en = false) {
  return scope.getByRole("group", { name: en ? "Show products and services" : "Mostrar productos y servicios", exact: true }).getByRole("button", { name: PRO_CATALOG_FILTERS[value][en ? 1 : 0], exact: true });
}

/**
 * Chooses in a dropdown found by its own locator (its label, its role or a `data-*`): the app's SelectMenu/Desplegable or, where one is
 * still native, the `<select>`. Same arguments as `selectOption`: the value (or the visible text), `{label}`, `{value}` or `{index}`.
 */
export async function elegir(control: Locator, opcion: string | { value?: string; label?: string | RegExp; index?: number }, opciones?: { timeout?: number }) {
  await expect(control).toBeVisible(opciones);
  if (await control.evaluate((e) => e.tagName === "SELECT")) { await control.selectOption(opcion as { label?: string }, opciones); return; }
  await expect(control).toBeEnabled(opciones);
  if ((await control.getAttribute("aria-expanded")) !== "true") await control.click();
  const lista = listaAbierta(control);
  await expect(lista).toBeVisible();
  const pedido = typeof opcion === "string" ? { value: opcion } : opcion;
  let fila: Locator;
  if (pedido.index !== undefined) fila = lista.getByRole("option").nth(pedido.index);
  else if (pedido.label !== undefined) fila = lista.getByRole("option", { name: pedido.label, exact: true });
  else {
    const porTexto = lista.getByRole("option", { name: pedido.value!, exact: true });
    await expect(opcionDe(control, pedido.value!).or(porTexto).first()).toBeVisible();
    fila = (await opcionDe(control, pedido.value!).count()) ? opcionDe(control, pedido.value!) : porTexto;
  }
  await fila.click();
  await expect(lista).toHaveCount(0);
}
/** The value of a control, native or the app's dropdown (`toHaveValue` only reads native controls). */
export async function esperarElegido(control: Locator, valor: string | RegExp, opciones?: { timeout?: number }) {
  await expect(control).toHaveCount(1, opciones);
  if (await control.evaluate((e) => ["SELECT", "INPUT", "TEXTAREA"].includes(e.tagName))) await expect(control).toHaveValue(valor, opciones);
  else await expect(control).toHaveAttribute("data-valor", valor, opciones);
}
/** Opens one collapsed part: the row itself (`[data-plegable]` or `<details>`) or the first one inside `parte`. Already open: nothing. */
export async function abrirPlegable(parte: Locator) {
  const toque = parte.locator("summary, [data-plegable] button[aria-expanded]").or(parte.locator(":scope[data-plegable] button[aria-expanded]")).first();
  await expect(toque).toBeVisible();
  if (await toque.evaluate((n) => (n.tagName === "SUMMARY" ? (n.parentElement as HTMLDetailsElement).open : n.getAttribute("aria-expanded") === "true"))) return;
  await toque.click();
}
/** Opens every collapsed row (FilaPlegable, or a native `<details>`) inside `scope`, so a journey can reach what is in them. */
export async function abrirPlegables(scope: Page | Locator) {
  await scope.locator("details:not([open])").evaluateAll((nodos) => nodos.forEach((n) => { (n as HTMLDetailsElement).open = true; }));
  await scope.locator("[data-plegable]").evaluateAll((nodos) => nodos.forEach((n) => { if (!n.hasAttribute("data-open")) n.dispatchEvent(new Event("ccr:abrir-plegable")); }));
}
/** The options of a dropdown, native or the app's (it opens the list, reads it and closes it): `{valor, texto, activa}` in order. */
export async function opcionesDe(control: Locator): Promise<{ valor: string; texto: string; activa: boolean }[]> {
  await expect(control).toHaveCount(1);
  if (await control.evaluate((e) => e.tagName === "SELECT")) return control.evaluate((e) => [...(e as HTMLSelectElement).options].map((o) => ({ valor: o.value, texto: (o.textContent ?? "").trim(), activa: !o.disabled })));
  await expect(control).toBeEnabled();
  if ((await control.getAttribute("aria-expanded")) !== "true") await control.click();
  const lista = listaAbierta(control);
  await expect(lista).toBeVisible();
  const filas = await lista.getByRole("option").evaluateAll((nodos) => nodos.map((n) => ({ valor: n.getAttribute("data-opcion") ?? "", texto: (n.textContent ?? "").trim(), activa: !(n as HTMLButtonElement).disabled })));
  await paginaDe(control).keyboard.press("Escape");
  await expect(lista).toHaveCount(0);
  return filas;
}
/** Waits for one option of a dropdown, by value: that it is there (or not, `presente:false`) and, if given, its text. */
export async function esperarOpcion(control: Locator, valor: string, que: { presente?: boolean; texto?: string | RegExp } = {}, opciones?: { timeout?: number }) {
  const leer = async () => (await opcionesDe(control)).find((o) => o.valor === valor)?.texto ?? null;
  const espera = expect.poll(leer, opciones);
  if (que.presente === false) await espera.toBeNull();
  else if (que.texto instanceof RegExp) await espera.toMatch(que.texto);
  else if (que.texto !== undefined) await espera.toBe(que.texto);
  else await espera.not.toBeNull();
}
/** How many options a dropdown has (the empty one counts, as in a native `<select>`). */
export async function esperarOpciones(control: Locator, cuantas: number, opciones?: { timeout?: number }) {
  await expect.poll(async () => (await opcionesDe(control)).length, opciones).toBe(cuantas);
}
/** The text of the chosen option. */
export async function esperarTextoElegido(control: Locator, texto: string | RegExp, opciones?: { timeout?: number }) {
  await expect(control).toHaveCount(1, opciones);
  const nativo = await control.evaluate((e) => e.tagName === "SELECT");
  await expect(nativo ? control.locator("option:checked") : control).toHaveText(texto, opciones);
}
/**
 * Leaves the private quote editor without saving: «Cancelar» beside «Guardar» on a computer; on a phone the footer has one single
 * button and leaving is the X of the window. Both run the same check for unsaved changes.
 */
export async function cancelarCotizacion(page: Page) {
  const cancelar = page.locator("[data-private-estimate-actions]").getByRole("button", { name: /^(?:Cancelar|Cancel)$/ });
  await expect(page.locator("[data-private-estimate-actions]")).toBeVisible();
  if (await cancelar.isVisible()) await cancelar.click();
  else await page.getByRole("dialog").filter({ has: page.locator("[data-private-estimate-actions]") }).getByRole("button", { name: /^(?:Cerrar diálogo|Close dialog)$/ }).click();
}
/** Picks an action of a list row's (or a card's) single "..." menu. */
export async function accionDeFila(fila: Locator, accion: string) {
  await fila.locator('button[aria-haspopup="menu"]').first().click();
  await fila.page().getByRole("menuitem", { name: accion, exact: true }).click();
}
/** Selects a row: from its "..." while nothing is selected, with its checkbox once the selection has started. */
export async function marcarFila(fila: Locator, en: boolean, titulo?: string) {
  const casilla = titulo ? fila.getByRole("checkbox", { name: (en ? "Select task: " : "Seleccionar tarea: ") + titulo, exact: true }) : fila.getByRole("checkbox");
  await expect(fila).toBeVisible();
  if (await casilla.count()) await casilla.check(); else await accionDeFila(fila, en ? "Select" : "Seleccionar");
  await expect(casilla).toBeChecked();
}

/**
 * The sections of a professional's profile. Directory on (owner 2026-12-10): one page with every section and a bar that follows the
 * scroll (SpyTabs, plain buttons); off: tabs. `marcada` is the one the bar points at.
 */
export function seccionesDelPerfil(page: Page) {
  const todas = page.locator('[data-spy-tab], [role="tablist"] [role="tab"]').filter({ visible: true });
  return {
    todas,
    seccion: (nombre: string | RegExp) => todas.filter({ hasText: nombre }).first(),
    marcada: page.locator('[data-spy-tab][aria-current="true"], [role="tablist"] [role="tab"][aria-selected="true"]').filter({ visible: true }),
  };
}

/**
 * The name a person sees on a professional's profile: over the cover (owner 2026-12-10 and 2026-12-11), where the page's h1 stays for
 * screen readers only; without a cover, the h1 itself.
 */
export async function nombreEnLaFicha(page: Page) {
  const h1 = page.getByTestId("professional-profile-name").filter({ visible: true });
  await expect(h1).toHaveCount(1); // one h1, whatever the width
  const portada = page.locator("[data-cover-hero], [data-desktop-cover]").filter({ visible: true });
  return (await portada.count()) ? portada.locator("[data-inline-identity-name]") : h1;
}
