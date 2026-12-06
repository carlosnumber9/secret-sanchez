import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("the header shows the verified administrator name with an accessible active-session indicator", async () => {
  const header = await readFile(new URL("../src/components/Header/Header.astro", import.meta.url), "utf8");

  assert.match(header, /const admin = Astro\.locals\.admin/);
  assert.match(header, /admin && \(/);
  assert.match(header, /<span class="header__session-name">\{admin\.name\}<\/span>/);
  assert.match(header, /class="header__session-dot" aria-hidden="true"/);
  assert.match(header, /<span class="header__session-label">Sesión activa<\/span>/);
  assert.doesNotMatch(header, /admin\.email|supabase|getCurrentAdmin/);
});
