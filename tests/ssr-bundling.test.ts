import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("SSR bundles GSAP instead of relying on Node CommonJS named exports", async () => {
  const config = await readFile(new URL("../astro.config.mjs", import.meta.url), "utf8");
  assert.match(config, /ssr:\s*\{\s*noExternal:\s*\["gsap"\]/);
});

test("route stylesheets remain external without relaxing the element CSP", async () => {
  const config = await readFile(new URL("../astro.config.mjs", import.meta.url), "utf8");
  assert.match(config, /build:\s*\{\s*inlineStylesheets:\s*"never"\s*\}/);
  assert.match(config, /styleDirective:\s*\{\s*resources:\s*\[\s*\{\s*resource:\s*"'self'",\s*kind:\s*"element"\s*\},\s*\{\s*resource:\s*"'unsafe-inline'",\s*kind:\s*"attribute"\s*\}\s*\]\s*\}/);
});
