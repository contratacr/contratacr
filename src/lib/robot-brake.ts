/**
 * Brake for robots that read the site page by page (2026-12-23). The database is a small one: that morning every visit of a
 * 40 s sample came from robots (PerplexityBot, Meta's ad and index crawlers, SEO tools), about 380 a minute, many on
 * filter combinations no cache holds, and searches of real people timed out.
 *
 * Only robots that say their name are touched. Never here: Googlebot, Bingbot, Applebot, and the link previews of
 * Facebook and WhatsApp (facebookexternalhit, WhatsApp), which bring people.
 */
type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };

/** SEO tools that sell the data: no use to visitors, always refused. */
const SEO_TOOLS = /AhrefsBot|SERankingBacklinksBot|SemrushBot|MJ12bot|DotBot|BLEXBot|DataForSeoBot|serpstatbot|Barkrowler/i;
/** Useful or tolerated, a few pages a minute each (the limit is in wrangler.jsonc, ROBOT_LIMIT). */
const SLOW = /PerplexityBot|meta-externalads|meta-webindexer|meta-externalagent|OAI-SearchBot|GPTBot|ClaudeBot|Amazonbot|Bytespider|CCBot|PetalBot|YandexBot/i;
/** What a robot may always read: its rules, the site map and files that never reach the database. */
const FREE = /^\/(?:robots\.txt|sitemap|_next\/|_pro\/|api\/fotos-lugar\/|logos-negocio\/|favicon|icons?\/|images\/|brand\/)/;

/** Marks that ads and shared links add: the page is the same one, so its check by Meta must pass. */
const CAMPAIGN = /^(?:utm_\w+|fbclid|gclid|igshid|mibextid)$/;

function refuse(status: 403 | 429, seconds: number): Response {
  return new Response(null, { status, headers: { "Cache-Control": "no-store", "Retry-After": String(seconds) } });
}

/** null = carry on. */
export async function brakeRobot(request: Request, limiter?: RateLimiter): Promise<Response | null> {
  const agent = request.headers.get("user-agent") ?? "";
  const url = new URL(request.url);
  if (FREE.test(url.pathname)) return null;
  if (SEO_TOOLS.test(agent)) return refuse(403, 86_400);
  const name = SLOW.exec(agent)?.[0].toLowerCase();
  if (!name) return null;
  // Filters, sorts and prefetches: the same places again, each one a full search in the database.
  if ([...url.searchParams.keys()].some((name) => !CAMPAIGN.test(name))) return refuse(429, 3600);
  if (!limiter) return null;
  const { success } = await limiter.limit({ key: name });
  return success ? null : refuse(429, 120);
}
