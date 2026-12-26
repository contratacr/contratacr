import { expect, test } from "playwright/test";
import { actorKey, ASK_AGAIN_MS, createActorPhotos, FIRST_RETRY_MS, idsOfKey, type ActorIds } from "../../src/lib/notifications/actor-photos-store";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function setup(answer: () => Record<string, string> | null) {
  let time = 0;
  const work: Array<{ at: number; run: () => void }> = [], asked: ActorIds[] = [];
  const store = createActorPhotos({ request: async (ids) => { asked.push(ids); return answer(); }, now: () => time, later: (run, ms) => work.push({ at: time + ms, run }) });
  const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
  const pass = async (ms: number) => {
    const end = time + ms;
    for (;;) {
      const next = work.filter((w) => w.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      work.splice(work.indexOf(next), 1); time = next.at; next.run(); await settle();
    }
    time = end;
  };
  return { store, asked, pass };
}

test("the key is the same text for a new list of the same people, and leaves out what is not an id", () => {
  const list = () => [{ data: { professional_id: id(2), proposal_id: "x" } }, { data: null }, { data: { follower_id: id(1) } }];
  expect(actorKey(list())).toBe(actorKey(list().reverse()));
  expect(idsOfKey(actorKey(list()))).toEqual([[id(2), "professionals"], [id(1), "profiles"]]);
  expect(idsOfKey(actorKey([]))).toEqual([]);
});

test("without a photo: asked once, nobody painted, and again only after several minutes", async () => {
  const { store, asked, pass } = setup(() => ({}));
  let painted = 0; store.subscribe(() => { painted++; });
  for (let i = 0; i < 50; i++) { store.ask([[id(1), "profiles"]]); await pass(100); }
  expect(asked).toHaveLength(1); expect(painted).toBe(0);
  await pass(ASK_AGAIN_MS); store.ask([[id(1), "profiles"]]); await pass(1);
  expect(asked).toHaveLength(2);
});

test("bell and list at once: one request with the people of both, and both paint", async () => {
  const { store, asked, pass } = setup(() => ({ [id(1)]: "foto" }));
  let bell = 0, list = 0; store.subscribe(() => { bell++; }); store.subscribe(() => { list++; });
  store.ask([[id(1), "profiles"]]); store.ask([[id(1), "profiles"], [id(2), "proposals"]]); await pass(1);
  expect(asked).toEqual([{ profiles: [id(1)], professionals: [], proposals: [id(2)] }]);
  expect([bell, list]).toEqual([1, 1]); expect(store.current()[id(1)]).toBe("foto");
});

test("a failure is repeated later and further apart each time, and not with nobody on screen", async () => {
  let answer: Record<string, string> | null = null;
  const { store, asked, pass } = setup(() => answer);
  const leave = store.subscribe(() => {});
  store.ask([[id(1), "profiles"]]); await pass(1); expect(asked).toHaveLength(1);
  store.ask([[id(1), "profiles"]]); await pass(FIRST_RETRY_MS - 100); expect(asked).toHaveLength(1);
  await pass(200); expect(asked).toHaveLength(2);
  await pass(FIRST_RETRY_MS + 1000); expect(asked).toHaveLength(2);
  answer = { [id(1)]: "foto" }; await pass(FIRST_RETRY_MS); expect(asked).toHaveLength(3); expect(store.current()[id(1)]).toBe("foto");
  answer = null; store.ask([[id(2), "profiles"]]); await pass(1); leave(); await pass(ASK_AGAIN_MS * 3); expect(asked).toHaveLength(4);
});

test("more than the route accepts goes in several requests", async () => {
  const { store, asked, pass } = setup(() => ({}));
  store.ask(Array.from({ length: 450 }, (_, n) => [id(n), "profiles"] as const)); await pass(1);
  expect(asked.map((ids) => ids.profiles.length)).toEqual([200, 200, 50]);
});
