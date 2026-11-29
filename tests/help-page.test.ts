import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path: string) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the administrative header links to help with an accessible icon and current-page state", async () => {
  const header = await source("components/Header/Header.astro");
  assert.match(header, /href="\/ayuda"/);
  assert.match(header, /aria-label="Ayuda"/);
  assert.match(header, /aria-current=\{current === "\/ayuda" \? "page" : undefined\}/);
});

test("help uses the administrative layout and remains behind the existing session guard", async () => {
  const help = await source("pages/ayuda.astro");
  const middleware = await source("middleware.ts");
  assert.match(help, /<AdminLayout title="Ayuda">/);
  assert.match(middleware, /protectedPagePaths = new Set\(\[[^\]]*"\/ayuda"/);
  for (const section of ["Familia", "Ediciones", "Reparto", "Envíos", "Reglas del reparto"]) {
    assert.ok(help.includes(section));
  }
  assert.match(help, /Las ediciones anteriores conservan sus reglas y exclusiones guardadas/);
});

test("edition configuration no longer mounts the rule editor", async () => {
  const workspace = await source("components/react/EditionWorkspace/EditionWorkspace.tsx");
  assert.doesNotMatch(workspace, /EditionRules|Reglas y exclusiones/);
  assert.match(workspace, /<EditionConfigurator/);
  assert.match(workspace, /<RevokeDraw/);
});
