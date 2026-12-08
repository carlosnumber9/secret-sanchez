import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const componentUrl = new URL("../src/components/react/EditionConfigurator/EditionConfigurator.tsx", import.meta.url);
const stylesUrl = new URL("../src/components/react/EditionConfigurator/EditionConfigurator.css", import.meta.url);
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
  assert.doesNotMatch(component, /pending\.size|person:\$\{/);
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

test("member names stay visible during horizontal scrolling below the sticky corner and saving veil", async () => {
  const styles = await readFile(stylesUrl, "utf8");

  assert.match(styles, /\.edition-configurator__table th:first-child \{[^}]*position: sticky;[^}]*left: 0;[^}]*z-index: 1;[^}]*background: var\(--card\);/);
  assert.match(styles, /\.edition-configurator__table thead th \{[^}]*top: 0;[^}]*z-index: 2;/);
  assert.match(styles, /\.edition-configurator__table thead th:first-child \{[^}]*z-index: 3;/);
  assert.match(styles, /\.edition-configurator__saving-veil \{[^}]*z-index: 4;/);
});
