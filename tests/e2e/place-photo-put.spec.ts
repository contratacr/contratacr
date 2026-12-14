import { expect, test } from "playwright/test";

// La puerta interna de fotos del directorio (/api/internal/place-photo-put, 14-dic-2026). La usan solo los scripts de
// importación con la llave de servicio. Lo que se sostiene aquí: sin la llave, o con una llave equivocada, no escribe
// ni lee nada del bucket.
test.describe("puerta interna de fotos del directorio", () => {
  const ruta = "/api/internal/place-photo-put?path=dir-places/00000000-0000-0000-0000-000000000000/foto.webp";

  test("sin la llave de servicio no escribe ni lee", async ({ request }) => {
    for (const headers of [{}, { Authorization: "Bearer no-es-la-llave" }] as Record<string, string>[]) {
      const escribir = await request.put(ruta, { headers, data: Buffer.from([1, 2, 3]) });
      expect(escribir.status()).toBe(401);
      expect((await escribir.json().catch(() => ({}))).ok).not.toBe(true);
      const leer = await request.get(ruta, { headers });
      expect(leer.status()).toBe(401);
      expect((await leer.json().catch(() => ({}))).found).toBeUndefined();
    }
  });
});
