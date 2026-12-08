import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path: string) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const componentPath = "components/react/RevokeDraw/RevokeDraw.tsx";

test("reverting a draw opens a calm confirmation modal without typed confirmation or a reason", async () => {
  const component = await source(componentPath);
  const open = component.slice(component.indexOf("function openDialog()"), component.indexOf("async function refreshEdition()"));
  assert.match(open, /dialogRef.current\?\.showModal\(\)/);
  assert.doesNotMatch(open, /debugFetch|revoke\(/);
  assert.match(component, /variant="outline" disabled=\{busy\} onClick=\{openDialog\}/);
  assert.match(component, /<CreateDialog ref=\{dialogRef\} title="Revertir reparto"/);
  assert.match(component, /Los enlaces anteriores dejarán de funcionar y podrás volver a editar los participantes/);
  assert.match(component, /autoFocus disabled=\{busy\} onClick=\{\(\) => dialogRef.current\?\.close\(\)\}>Cancelar/);
  assert.match(component, /!revoked && <Button[^>]*onClick=\{\(\) => void revoke\(\)\}/);
  assert.match(component, /JSON.stringify\(\{ confirmation: "ANULAR REPARTO" \}\)/);
  assert.doesNotMatch(component, /<input|<label|reason|exposure|variant="destructive"|window.confirm/);
});

test("reverting shares the native accessible dialog dismissal protections", async () => {
  const component = await source(componentPath);
  const dialog = await source("components/react/CreateDialog/CreateDialog.tsx");
  assert.match(component, /<CreateDialog[^>]*busy=\{busy\}/);
  assert.match(dialog, /<dialog[\s\S]*aria-labelledby=\{titleId\}[\s\S]*aria-describedby=\{descriptionId\}/);
  assert.match(dialog, /event.target === event.currentTarget\) event.currentTarget.close\(\)/);
  assert.match(dialog, /onClick=\{busy \? undefined : closeOnBackdrop\}/);
  assert.match(dialog, /onCancel=\{\(event\) => \{ if \(busy\) event.preventDefault\(\); \}\}/);
  assert.match(dialog, /aria-label="Cerrar"\s*disabled=\{busy\}/);
});

test("reverting guards synchronous duplicate confirmation and retains request errors for modal retry", async () => {
  const component = await source(componentPath);
  const revoke = component.slice(component.indexOf("async function revoke()"), component.indexOf("return <>"));
  assert.match(component, /const inFlight = useRef\(false\)/);
  assert.match(revoke, /if \(inFlight.current \|\| revokedRef.current \|\| !dialogRef.current\?\.open\) return/);
  assert.ok(revoke.indexOf("inFlight.current = true") < revoke.indexOf("await debugFetch"));
  assert.match(revoke, /if \(!response.ok \|\| !payload.ok\) throw/);
  assert.match(revoke, /revokedRef.current = true;[\s\S]*setRevoked\(true\);[\s\S]*await refreshEdition\(\)/);
  const failure = revoke.slice(revoke.indexOf("} catch (error)"));
  assert.match(failure, /setMessage\(error instanceof Error/);
  assert.doesNotMatch(failure, /\.close\(/);
  assert.match(failure, /inFlight.current = false; setBusy\(false\)/);
  assert.match(component, /message && <p role=\{busy \? "status" : "alert"\}/);
});

test("a successful revert with failed refresh offers only a guarded read retry and ignores unmounted completions", async () => {
  const component = await source(componentPath);
  const refresh = component.slice(component.indexOf("async function refreshEdition()"), component.indexOf("async function revoke()"));
  assert.match(refresh, /await onRevoked\(\)/);
  assert.match(refresh, /setRefreshError\(true\)/);
  assert.match(refresh, /if \(inFlight.current \|\| !revokedRef.current\) return/);
  assert.match(refresh, /try \{ await refreshEdition\(\); \}/);
  assert.doesNotMatch(refresh, /debugFetch|method: "POST"|void revoke\(/);
  assert.match(component, /refreshError && <Button[^>]*onClick=\{\(\) => void retryRead\(\)\}>Actualizar datos \(solo lectura\)/);
  assert.match(component, /return \(\) => lifetime.current.dispose\(\)/);
  assert.match(component, /if \(!completion.isCurrent\(\)\) return/);
  assert.match(component, /if \(completion.isCurrent\(\)\) \{ inFlight.current = false; setBusy\(false\); \}/);
});

test("the workspace exposes only an inset revert action with no warning card or exposure props", async () => {
  const workspace = await source("components/react/EditionWorkspace/EditionWorkspace.tsx");
  const styles = await source("components/react/EditionWorkspace/EditionWorkspace.css");
  assert.match(workspace, /currentDraw && <div className="edition-workspace__revert">/);
  assert.match(workspace, /<RevokeDraw key=\{currentDraw.id\}[^>]*onRevoked=\{refresh\}/);
  assert.doesNotMatch(workspace, /Revertir intento|exposure=/);
  assert.match(styles, /\.edition-workspace__revert \{\s*padding-inline: 1.25rem;/);
  assert.match(styles, /@media \(max-width: 720px\)[\s\S]*\.edition-detail-shell \.edition-workspace__revert,[^{]*\{[^}]*padding-inline: 1rem;/);
});
