import { expect, test } from "playwright/test";
import { canvasTarget, photoType, readUpTo } from "../../src/lib/media/canvas-proxy";

// QA 2026-12-22: /api/media/canvas served an SVG of anybody's Cloudinary account from our own domain.
const CLOUD = "our-cloud";

test("@contract the canvas image proxy only reads our hosts and our Cloudinary cloud", () => {
  for (const url of ["https://assets.contratacr.com/a/b.webp", "https://contratacr.com/logo-mark.png", "https://test.contratacr.com/x.jpg", `https://res.cloudinary.com/${CLOUD}/image/upload/v1/a.jpg`]) {
    expect(canvasTarget(url, CLOUD)?.toString(), url).toBe(url);
  }
  for (const url of [
    "", "not a url", "http://assets.contratacr.com/a.png", "https://example.com/a.png", "https://assets.contratacr.com.example.com/a.png",
    "https://assets.contratacr.com:8443/a.png", "https://user:x@assets.contratacr.com/a.png",
    "https://res.cloudinary.com/demo/image/upload/e_vectorize/v1/sample.svg", `https://res.cloudinary.com/${CLOUD}-other/image/upload/a.jpg`,
    `https://res.cloudinary.com/${CLOUD}/../demo/image/upload/a.jpg`,
    "https://test.contratacr.com/api/media/canvas?url=https%3A%2F%2Fassets.contratacr.com%2Fa.png",
  ]) expect(canvasTarget(url, CLOUD), url).toBeNull();
  // Without its own cloud configured no Cloudinary address passes.
  expect(canvasTarget(`https://res.cloudinary.com/${CLOUD}/image/upload/a.jpg`, undefined)).toBeNull();
});

test("@contract the canvas image proxy answers photos only, never an SVG or a page", () => {
  expect(photoType("image/PNG")).toBe("image/png");
  expect(photoType("image/jpeg; charset=binary")).toBe("image/jpeg");
  for (const type of [null, "", "image/svg+xml", "image/svg+xml; charset=utf-8", "text/html", "application/json", "image/x-icon"]) expect(photoType(type), String(type)).toBeNull();
});

test("@contract the canvas image proxy stops at its size limit", async () => {
  expect(await readUpTo(new Response(new Uint8Array([1, 2, 3])), 3)).toEqual(new Uint8Array([1, 2, 3]));
  expect(await readUpTo(new Response(new Uint8Array(4)), 3)).toBeNull();
  expect(await readUpTo(new Response("abc", { headers: { "content-length": "99" } }), 10)).toBeNull();
});
