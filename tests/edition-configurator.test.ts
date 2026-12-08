import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const componentUrl = new URL("../src/components/react/EditionConfigurator/EditionConfigurator.tsx", import.meta.url);
const stylesUrl = new URL("../src/components/react/EditionConfigurator/EditionConfigurator.css", import.meta.url);
const workspaceUrl = new URL("../src/components/react/EditionWorkspace/EditionWorkspace.tsx", import.meta.url);
const workspaceStylesUrl = new URL("../src/components/react/EditionWorkspace/EditionWorkspace.css", import.meta.url);
const options = ["Participa", "Regala a adultos", "Recibe de adultos", "Regala a bebés", "Email", "WhatsApp"];

test("edition units use semantic tables with uniquely named checkbox options", async () => {
  const component = await readFile(componentUrl, "utf8");

  assert.match(component, /<table className="edition-configurator__table">/);
  assert.match(component, /<th scope="col">Nombre<\/th>/);
  assert.match(component, /<th scope="row">/);
  assert.match(component, /<thead>[\s\S]*<tbody>/);
  for (const option of options) {
    assert.ok(component.includes(`<th scope="col">${option}</th>`));
    assert.ok(component.includes('aria-label={`' + option + ': ${person.name}`}'));
  }
  const checkboxes = component.match(/<input type="checkbox".*?\/>/g) ?? [];
  assert.equal(checkboxes.length, 6);
  for (const checkbox of checkboxes) {
    assert.match(checkbox, /disabled=\{locked \|\| islandBusy \|\| islandDisabled/);
  }
  assert.doesNotMatch(component, /family-editor__island|delivery-panel__row|<label/);
});

test("all mutations share a synchronous unit guard and retain targeted optimistic rollback", async () => {
  const component = await readFile(componentUrl, "utf8");
  const islandHandler = component.slice(component.indexOf("async function changeIsland"), component.indexOf("async function changePerson"));
  const personHandler = component.slice(component.indexOf("async function changePerson"), component.indexOf('return <section'));

  assert.match(islandHandler, /if \(pendingRef\.current\.has\(island\.id\)\) return;/);
  assert.match(personHandler, /if \(pendingRef\.current\.has\(person\.islandId\)\) return;/);
  assert.ok(islandHandler.indexOf("pendingRef.current.has") < islandHandler.indexOf("setIslands"));
  assert.ok(personHandler.indexOf("pendingRef.current.has") < personHandler.indexOf("setPeople"));
  assert.match(islandHandler, /await patch\(island\.id,/);
  assert.match(personHandler, /await patch\(person\.islandId,/);
  assert.match(component, /pendingRef\.current\.add\(key\);[\s\S]*await debugFetch/);
  assert.match(component, /finally \{[\s\S]*pendingRef\.current\.delete\(key\)/);
  assert.match(islandHandler, /item\.id === island\.id \? island : item/);
  assert.match(personHandler, /item\.id === person\.id \? person : item/);
  assert.match(personHandler, /next\.enabled && !next\.isBaby && !next\.canGive && !next\.canReceive && !next\.canGiveToBabies/);
  assert.match(component, /!person\.enabled \|\| person\.isBaby \|\| !person\.hasEmail/);
  assert.match(component, /!person\.enabled \|\| person\.isBaby \|\| !person\.hasPhone/);
  assert.doesNotMatch(component, /person:\$\{/);
});

test("saving feedback is unit-local, accessible and does not steal focus from another control", async () => {
  const component = await readFile(componentUrl, "utf8");
  const styles = await readFile(stylesUrl, "utf8");

  assert.match(component, /<article[^>]*aria-busy=\{islandBusy\}/);
  assert.match(component, /islandBusy && <div className="edition-configurator__saving-veil" aria-hidden="true"/);
  assert.match(component, /<\/article>\s*<span className="sr-only" role="status">/);
  assert.match(component, /document\.activeElement === document\.body && control\.isConnected && !control\.matches\(":disabled"\)/);
  assert.match(component, /control\.focus\(\{ preventScroll: true \}\)/);
  assert.match(styles, /\.edition-configurator__island \{[^}]*position: relative;[^}]*isolation: isolate;[^}]*overflow: hidden;/);
  assert.match(styles, /\.edition-configurator__saving-veil \{[^}]*position: absolute;[^}]*inset: 0;[^}]*border-radius: inherit;[^}]*background: white;/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none;/);
  assert.doesNotMatch(styles, /position: fixed|family-editor__|delivery-panel__/);
});

test("unit tables scroll locally with opaque sticky headers and double-size native checkboxes", async () => {
  const component = await readFile(componentUrl, "utf8");
  const styles = await readFile(stylesUrl, "utf8");

  assert.match(component, /className="edition-configurator__table-scroll" role="region" aria-label=\{`Participantes de \$\{island\.name\}`\} tabIndex=\{0\}/);
  assert.match(styles, /\.edition-configurator__table-scroll \{[^}]*min-width: 0;[^}]*max-height: 28rem;[^}]*overflow: auto;/);
  assert.match(styles, /\.edition-configurator__table thead th \{[^}]*position: sticky;[^}]*top: 0;[^}]*background: var\(--card\);/);
  assert.match(styles, /\.edition-configurator__table input\[type="checkbox"\] \{[^}]*width: 26px;[^}]*height: 26px;/);
  assert.match(styles, /input:focus-visible/);
});

test("unit tables allow vertical scroll chaining to the page while containing horizontal gestures", async () => {
  const styles = await readFile(stylesUrl, "utf8");

  assert.match(styles, /\.edition-configurator__table-scroll \{[^}]*overscroll-behavior-x: contain;[^}]*overscroll-behavior-y: auto;/);
  assert.doesNotMatch(styles, /overscroll-behavior:\s*(contain|none)/);
});

test("member names stay visible during horizontal scrolling below the sticky corner and saving veil", async () => {
  const styles = await readFile(stylesUrl, "utf8");

  assert.match(styles, /\.edition-configurator__table th:first-child \{[^}]*position: sticky;[^}]*left: 0;[^}]*z-index: 1;[^}]*background: var\(--card\);/);
  assert.match(styles, /\.edition-configurator__table thead th \{[^}]*top: 0;[^}]*z-index: 2;/);
  assert.match(styles, /\.edition-configurator__table thead th:first-child \{[^}]*z-index: 3;/);
  assert.match(styles, /\.edition-configurator__saving-veil \{[^}]*z-index: 4;/);
});

test("both edition phases opt into the optional admin shell hook and the legacy draw route redirects", async () => {
  const [layout, detail, draw, deliveries] = await Promise.all([
    readFile(new URL("../src/layouts/AdminLayout.astro", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/ediciones/[id]/index.astro", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/ediciones/[id]/sorteo.astro", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/ediciones/[id]/envios.astro", import.meta.url), "utf8")
  ]);

  assert.match(layout, /shellClass\?: string/);
  assert.match(layout, /class:list=\{\["page-shell", "page-stack", shellClass\]\}/);
  assert.match(detail, /<AdminLayout[^>]*shellClass="edition-detail-shell"/);
  assert.match(deliveries, /<AdminLayout[^>]*shellClass="edition-detail-shell"/);
  assert.match(draw, /return Astro\.redirect/);
  assert.doesNotMatch(draw, /<AdminLayout/);
});

test("mobile edition detail flattens all outer cards without changing desktop or shared Card styles", async () => {
  const [component, styles] = await Promise.all([
    readFile(workspaceUrl, "utf8"),
    readFile(workspaceStylesUrl, "utf8")
  ]);

  assert.match(component, /import "\.\/EditionWorkspace\.css"/);
  const cards = component.match(/<Card className="[^"]*"/g) ?? [];
  assert.equal(cards.length, 2);
  assert.ok(cards.every(card => card.includes("edition-workspace__card")));
  const contents = component.match(/<CardContent className="[^"]*"/g) ?? [];
  assert.equal(contents.length, 2);
  assert.ok(contents.every(content => content.includes("edition-workspace__content")));
  assert.equal(contents.filter(content => content.includes("edition-workspace__content--inset")).length, 1);
  assert.match(component, /currentDraw && <div className="edition-workspace__revert">/);
  assert.match(styles, /@media \(max-width: 720px\) \{/);
  assert.match(styles, /\.page-shell\.edition-detail-shell \{[^}]*padding-inline: 0;[^}]*grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(styles, /\.edition-detail-shell > \*,[\s\S]*min-width: 0;/);
  assert.match(styles, /\.edition-detail-shell \.edition-workspace__card \{[^}]*padding: 0;[^}]*border: 0;[^}]*border-radius: 0;[^}]*background: transparent;[^}]*box-shadow: none;[^}]*backdrop-filter: none;/);
  assert.match(styles, /\.edition-detail-shell \.edition-workspace__content \{[^}]*padding: 0;/);
  assert.match(styles, /\.edition-workspace__heading,[\s\S]*\.edition-workspace__actions,[\s\S]*\.edition-workspace__section > h2,[\s\S]*\.edition-workspace__section > p,[\s\S]*\.edition-workspace__content--inset \{[^}]*padding-inline: 1rem;/);
  assert.doesNotMatch(styles, /100vw|calc\(|!important|overflow:\s*(hidden|visible)|\[data-slot/);
});

test("mobile units remove nested insets but retain the colored separator, local clipping and table scrolling", async () => {
  const [component, styles] = await Promise.all([
    readFile(componentUrl, "utf8"),
    readFile(stylesUrl, "utf8")
  ]);
  const mobile = styles.slice(styles.indexOf("@media (max-width: 720px)"), styles.indexOf("@media (prefers-reduced-motion"));

  assert.match(mobile, /\.edition-detail-shell \.edition-configurator__island \{[^}]*padding: var\(--space-md\) 0 0;[^}]*border-inline: 0;[^}]*border-bottom: 0;[^}]*border-radius: 0;[^}]*background: transparent;/);
  assert.match(mobile, /\.edition-configurator__summary,[\s\S]*\.edition-configurator > p,[\s\S]*\.edition-configurator__island > \.cluster \{[^}]*padding-inline: 1rem;/);
  assert.match(styles, /\.edition-configurator__island \{[^}]*overflow: hidden;[^}]*border-top: 4px solid;/);
  assert.match(component, /style=\{\{ borderTopColor: island\.color/);
  assert.match(styles, /\.edition-configurator__table-scroll \{[^}]*min-width: 0;[^}]*overflow: auto;/);
  assert.doesNotMatch(mobile, /border-top:|overflow:|position:|100vw|calc\(|!important/);
});
