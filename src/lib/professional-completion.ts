import { hasBaseCanton } from "@/lib/location";
import { countCases } from "@/lib/services";

type ProRecord = Record<string, unknown>;

export type CompletionItem = {
  key: string;
  /** The exact part to open, when the step covers several (defaults to the key). */
  field?: string;
  done: boolean;
  tab: string;
};

function hasLen(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
}

function hasText(value: unknown, min = 1): boolean {
  return typeof value === "string" && value.trim().length >= min;
}

function firstObject(value: unknown): Record<string, unknown> {
  if (Array.isArray(value)) {
    const first = value.find((item) => item && typeof item === "object");
    return (first ?? {}) as Record<string, unknown>;
  }
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function activeServices(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter((service) => {
    if (!service || typeof service !== "object") return false;
    return (service as { active?: unknown }).active !== false;
  }) as Array<Record<string, unknown>>;
}

/**
 * The steps of «Complete su perfil» (owner 2026-12-31): only what a customer needs to find this person and write to them. Everything
 * else stays editable in the profile, but it is not a step and does not lower the progress. What registration requires to publish
 * (category, WhatsApp and a base canton) is not decided here and did not change.
 */
export function computeCompletion(pro: ProRecord): {
  percent: number;
  items: CompletionItem[];
  /** Every part of the profile that is filled, steps or not: the guides mark themselves done with it. */
  done: string[];
  verified: boolean;
} {
  const profiles = firstObject(pro.profiles);
  const hasProfilePhoto =
    hasText(profiles.avatar_url) ||
    (typeof pro.avatar_url === "string" && pro.avatar_url.trim().length > 0);
  // Completion must follow the editor's actual rule: a saved, non-empty
  // description is complete. Requiring a second hidden minimum here caused a
  // correctly saved description to keep reappearing in the checklist.
  const hasBio = [pro.bio, pro.description, profiles.bio, profiles.description]
    .some((value) => hasText(value));
  const services = activeServices(pro.services);
  const items: CompletionItem[] = [
    { key: "photo", done: hasProfilePhoto, tab: "profile" },
    { key: "whatsapp", done: hasText(pro.whatsapp), tab: "profile" },
    { key: "location", done: hasBaseCanton(pro.workplaces), tab: "profile" },
    { key: "services", done: services.length > 0, tab: "services" },
    { key: "bio", done: hasBio, tab: "profile" },
  ];

  const hasServicePrice = services.some((service) =>
    service.priceType !== "a_convenir" && (
      (typeof service.priceAmount === "number" && service.priceAmount > 0) ||
      hasText(service.price)
    )
  );
  const hasServiceExperience = services.some((service) =>
    (typeof service.startedAt === "string" && /^\d{4}-\d{2}$/.test(service.startedAt)) ||
    (typeof service.years === "number" && service.years > 0) ||
    (typeof service.months === "number" && service.months > 0)
  );
  const hasPortfolio =
    countCases(
      Array.isArray(pro.portfolio_items) ? pro.portfolio_items : null,
      Array.isArray(pro.portfolio_urls) ? pro.portfolio_urls : null
    ) > 0 || hasLen(pro.portfolio);
  const extras: [string, boolean][] = [
    ["serviceInfo", hasServicePrice && services.some((service) => hasText(service.description)) && hasServiceExperience],
    ["portfolio", hasPortfolio],
    ["reviews", Number(pro.review_count ?? 0) > 0],
  ];

  const doneSteps = items.filter((item) => item.done);
  return {
    percent: Math.round((doneSteps.length / items.length) * 100),
    items,
    done: [...doneSteps.map((item) => item.key), ...extras.filter(([, filled]) => filled).map(([key]) => key)],
    verified: pro.verification_status === "verified",
  };
}
