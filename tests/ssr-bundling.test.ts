import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("SSR bundles GSAP instead of relying on Node CommonJS named exports", async () => {
  const config = await readFile(new URL("../astro.config.mjs", import.meta.url), "utf8");
  assert.match(config, /ssr:\s*\{\s*noExternal:\s*\["gsap"\]/);
});
