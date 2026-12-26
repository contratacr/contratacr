/**
 * Photos beside notices, shared by every bell and list of the page. No React here: tests/e2e/actor-photos-store.spec.ts.
 *
 * 2026-12-25: each component asked on its own, for a list that was new on every render, and painted again after every
 * answer. Someone without a photo was never "known", so it was asked again without end (about 8 times per second).
 * - An id is asked once, also when it turns out to have no photo; again only after ASK_AGAIN_MS, or on reload.
 * - What several components ask at the same moment travels in one request, and all of them paint the answer.
 * - A request that fails is repeated later, each time further apart, and only while somebody is on screen.
 * - Listeners are called only when a photo arrived.
 */
export type ActorKind = "proposals" | "professionals" | "profiles";
export type ActorIds = Record<ActorKind, string[]>;
export type ActorPhotos = Readonly<Record<string, string>>;

export const ASK_AGAIN_MS = 10 * 60_000;
export const FIRST_RETRY_MS = 30_000;
const MAX = 200;
const KINDS: ActorKind[] = ["proposals", "professionals", "profiles"];

type Options = {
  /** Null: it was not done (no connection, no session, any refusal). */
  request: (ids: ActorIds) => Promise<Record<string, string> | null>;
  now?: () => number;
  later?: (work: () => void, ms: number) => unknown;
  save?: (photos: ActorPhotos) => void;
};

export function createActorPhotos({ request, now = Date.now, later = (work, ms) => setTimeout(work, ms), save }: Options) {
  let photos: ActorPhotos = {};
  /** When each id may be asked again. Infinity while it is queued or travelling. */
  const nextAsk = new Map<string, number>();
  const queue = new Map<string, ActorKind>();
  const listeners = new Set<() => void>();
  let scheduled = false, failures = 0;

  function schedule() {
    if (scheduled || queue.size === 0) return;
    scheduled = true;
    later(() => { scheduled = false; void send(); }, 0);
  }

  async function send() {
    const ids: ActorIds = { proposals: [], professionals: [], profiles: [] };
    const sent: Array<[string, ActorKind]> = [];
    for (const [id, kind] of queue) if (ids[kind].length < MAX) { ids[kind].push(id); sent.push([id, kind]); }
    for (const [id] of sent) queue.delete(id);
    schedule();
    const answer = await request(ids).catch(() => null);
    if (!answer) {
      const wait = Math.min(ASK_AGAIN_MS, FIRST_RETRY_MS * 2 ** failures++);
      for (const [id] of sent) nextAsk.set(id, now() + wait);
      later(() => { if (listeners.size) ask(sent); }, wait);
      return;
    }
    failures = 0;
    for (const [id] of sent) nextAsk.set(id, now() + ASK_AGAIN_MS);
    if (Object.entries(answer).every(([id, url]) => photos[id] === url)) return;
    photos = { ...photos, ...answer };
    save?.(photos);
    for (const listener of [...listeners]) listener();
  }

  function ask(wanted: Iterable<readonly [string, ActorKind]>) {
    for (const [id, kind] of wanted) {
      if (photos[id] || now() < (nextAsk.get(id) ?? 0)) continue;
      nextAsk.set(id, Infinity);
      queue.set(id, kind);
    }
    schedule();
  }

  return {
    ask,
    /** The same object until a photo arrives. */
    current: () => photos,
    remember: (known: Record<string, string>) => { photos = { ...known, ...photos }; },
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The ids behind a list of notices, as text: the same text while the notices point at the same people. */
export function actorKey(items: ReadonlyArray<{ data?: Record<string, unknown> | null }>): string {
  const found = new Set<string>();
  const add = (kind: ActorKind, id: unknown) => { if (typeof id === "string" && UUID.test(id)) found.add(`${kind}:${id}`); };
  for (const { data } of items) {
    add("profiles", data?.actor_profile_id);
    add("professionals", data?.professional_id);
    add("proposals", data?.proposal_id);
    add("profiles", data?.follower_id);
  }
  return [...found].sort().join(",");
}

export function idsOfKey(key: string): Array<[string, ActorKind]> {
  return key.split(",").flatMap((entry) => {
    const [kind, id] = entry.split(":");
    return id && KINDS.includes(kind as ActorKind) ? [[id, kind as ActorKind] as [string, ActorKind]] : [];
  });
}
