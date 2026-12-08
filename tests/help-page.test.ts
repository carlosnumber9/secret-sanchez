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

test("help explains permanent edition deletion without deleting the family", async () => {
  const help = await source("pages/ayuda.astro");
  assert.match(help, /papelera al final de su fila/);
  assert.match(help, /confirma «Eliminar edición»/);
  assert.match(help, /borrado es permanente y afecta a todos los administradores/);
  assert.match(help, /sus enlaces dejan de funcionar/);
  assert.match(help, /La familia, sus participantes y las demás ediciones se conservan/);
  assert.match(help, /mensajes ya enviados o en curso no se pueden retirar/);
});

test("help follows the edition phases and separates generation, sending and read-only refresh", async () => {
  const help = await source("pages/ayuda.astro");
  for (const label of [
    "Participantes", "Estado del reparto", "Realizar reparto",
    "Enviar pendientes", "Reintentar fallidos", "Reenviar seleccionados",
    "Actualizar estados", "Revertir reparto"
  ]) {
    assert.ok(help.includes(label));
  }
  assert.match(help, /Generar no envía emails ni WhatsApp/);
  assert.match(help, /no envía, no reintenta ni consulta al proveedor/);
  assert.match(help, /sin escribir una frase ni un motivo/);
  assert.doesNotMatch(help, /Ir al reparto|Ver envíos/);
});
