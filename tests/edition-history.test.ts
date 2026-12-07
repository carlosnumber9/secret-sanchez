import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const componentUrl = new URL("../src/components/react/EditionHistory/EditionHistory.tsx", import.meta.url);
const stylesUrl = new URL("../src/components/react/EditionHistory/EditionHistory.css", import.meta.url);

test("edition history uses a semantic table with no type or year and separate native open and delete controls", async () => {
  const component = await readFile(componentUrl, "utf8");

  assert.match(component, /<table className="edition-history__table">/);
  for (const column of ["Nombre", "Estado"]) {
    assert.ok(component.includes(`<th scope="col">${column}</th>`));
  }
  assert.match(component, /<th scope="row">/);
  assert.match(component, /<a className="edition-history__link" href=\{`\/ediciones\/\$\{edition\.id\}`\}>/);
  assert.match(component, /<span className="edition-history__hint" aria-hidden="true">/);
  assert.match(component, /onClick=\{\(\) => confirmDeletion\(edition\)\}/);
  assert.doesNotMatch(component, /edition\.(year|kind)|Tipo|Año|buttonVariants|window\.location/);
  assert.ok(component.indexOf("</a>") < component.indexOf("onClick={() => confirmDeletion(edition)}"));
});

test("edition history stretches the native link and limits the animated hint to desktop pointers", async () => {
  const styles = await readFile(stylesUrl, "utf8");

  assert.match(styles, /\.edition-history__link::after\s*\{[^}]*position: absolute;[^}]*inset: 0;/);
  assert.match(styles, /\.edition-history__delete\s*\{[^}]*z-index: 2;[^}]*width: 44px;[^}]*height: 44px;/);
  assert.match(styles, /@media \(hover: hover\) and \(pointer: fine\) and \(min-width: 641px\)/);
  assert.match(styles, /:hover:not\(:has\(\.edition-history__delete:hover\)\)/);
  assert.match(styles, /transform: translateX\(-100%\)/);
  assert.match(styles, /transform: translateX\(0\)/);
  assert.match(styles, /transition: transform 900ms ease, opacity 900ms ease;/);
  assert.match(styles, /\.edition-history__hint > span\s*\{[^}]*opacity: 0;/);
  assert.match(styles, /\.edition-history__row:hover[^{]+\.edition-history__hint > span\s*\{[^}]*opacity: 0\.8;/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*transition: none;/);
});

test("the hover leaves the name uncovered and the hint fits its available width on all screens", async () => {
  const styles = await readFile(stylesUrl, "utf8");

  assert.match(styles, /inset: 0 76px 0 46%;/);
  assert.match(styles, /container-type: inline-size;/);
  assert.match(styles, /font-size: clamp\(0\.75rem, 7cqi, 3\.25rem\);/);
  assert.doesNotMatch(styles, /white-space: nowrap;/);
  assert.match(styles, /@media \(max-width: 640px\), \(hover: none\), \(pointer: coarse\)/);
  assert.match(styles, /padding-block: 1rem 3\.5rem;/);
  assert.match(styles, /justify-content: flex-end;/);
  assert.match(styles, /font-size: clamp\(0\.75rem, 5cqi, 1rem\);/);
});
