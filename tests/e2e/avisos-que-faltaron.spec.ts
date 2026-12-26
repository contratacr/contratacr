import { expect, test } from "playwright/test";

// The round of overdue notices (docs/infra/avisos-que-faltaron.md) tells real people, so nobody may start it without the secret of the
// scheduled tasks. Its rules are in tests/direct-chat/recordar-postulaciones.test.mjs.
test("the round of overdue notices does not start without the secret", async ({ request }) => {
  for (const headers of [{}, { Authorization: "Bearer no-es-el-secreto" }] as Record<string, string>[]) {
    const res = await request.post("/api/internal/avisos/que-faltaron", { headers });
    // 401 where the secret is set, 503 where it is not.
    expect([401, 503]).toContain(res.status());
    expect((await res.json().catch(() => ({}))).ok).not.toBe(true);
  }
});
