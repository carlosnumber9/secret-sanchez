import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path: string) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("edition phases are two native destinations with an accessible disabled status phase", async () => {
  const tabs = await source("components/react/EditionPhaseTabs/EditionPhaseTabs.tsx");
  assert.match(tabs, /<nav[^>]*aria-label="Fases de la edición"/);
  assert.match(tabs, /href=\{`\/ediciones\/\$\{edition.id\}`\}/);
  assert.match(tabs, /href=\{`\/ediciones\/\$\{edition.id\}\/envios`\}/);
  assert.equal((tabs.match(/<a /g) ?? []).length, 2);
  assert.equal((tabs.match(/aria-current=.*?"page"/g) ?? []).length, 2);
  assert.match(tabs, /<span aria-disabled="true"[^>]*>Estado del reparto<small>Disponible al generar el reparto/);
  assert.match(tabs, /<h1>\{edition.name\}<\/h1>/);
  assert.match(tabs, /getEditionStatusLabel\(edition.status\)/);
  assert.doesNotMatch(tabs, /role="tab|\/sorteo/);
});

test("participants own generation and both phases reuse the edition identity", async () => {
  const workspace = await source("components/react/EditionWorkspace/EditionWorkspace.tsx");
  const status = await source("pages/ediciones/[id]/envios.astro");
  const redirect = await source("pages/ediciones/[id]/sorteo.astro");
  assert.match(workspace, /<EditionPhaseTabs edition=\{edition\} phase="participants" hasDraw=\{Boolean\(currentDraw\)\}/);
  assert.match(status, /<EditionPhaseTabs edition=\{state.edition\} phase="status"/);
  assert.match(status, /<AdminLayout title=\{state.edition.name\}/);
  assert.match(workspace, /!currentDraw && edition.status !== "archived" && <DrawGenerator[^>]*onGenerated=\{refresh\}/);
  assert.match(workspace, /Boolean\(currentDraw\) \|\| generationPending \|\| edition.status === "archived"/);
  assert.match(workspace, /setState\(data\);[\s\S]*setGenerationPending\(false\);[\s\S]*setVersion/);
  assert.match(workspace, /<RevokeDraw[^>]*onRevoked=\{refresh\}/);
  assert.match(redirect, /return Astro.redirect\(state.currentDraw \? `\/ediciones\/\$\{id\}\/envios` : `\/ediciones\/\$\{id\}`\)/);
  assert.doesNotMatch(redirect, /DrawGenerator|method: "POST"|notifications\/send/);
});

test("generation prevents overlapping mutations and offers a read-only retry after refresh failure", async () => {
  const generator = await source("components/react/DrawGenerator/DrawGenerator.tsx");
  const retry = generator.slice(generator.indexOf("async function retryRead"), generator.indexOf("async function generateDraw"));
  const refresh = generator.slice(generator.indexOf("async function refreshEdition"), generator.indexOf("async function retryRead"));
  assert.match(generator, /if \(disabled \|\| busyRef.current \|\| state === "done"\) return/);
  assert.match(generator, /if \(!response.ok \|\| !payload.ok\) throw/);
  assert.match(generator, /setState\("done"\);[\s\S]*await refreshEdition\(\)/);
  assert.match(generator, /disabled=\{disabled \|\| state === "loading" \|\| state === "done"\}/);
  assert.match(refresh, /await onGenerated\?\.\(\)/);
  assert.match(refresh, /Reintenta solo la lectura; no vuelvas a generar/);
  assert.match(retry, /await refreshEdition\(\)/);
  assert.doesNotMatch(retry + refresh, /debugFetch|generateDraw\(/);
  assert.match(generator, /return \(\) => lifetime.current.dispose\(\)/);
  assert.match(generator, /if \(!completion.isCurrent\(\)\) return/);
});

test("generation waits for all participant saves without resetting pending state during effect updates", async () => {
  const configurator = await source("components/react/EditionConfigurator/EditionConfigurator.tsx");
  const workspace = await source("components/react/EditionWorkspace/EditionWorkspace.tsx");
  const generator = await source("components/react/DrawGenerator/DrawGenerator.tsx");
  assert.match(configurator, /onPendingChange\?: \(pending: boolean\) => void/);
  assert.match(configurator, /useEffect\(\(\) => \{\s*onPendingChange\?\.\(pending.size > 0\);\s*\}, \[pending, onPendingChange\]\)/);
  assert.match(configurator, /useEffect\(\(\) => \{\s*return \(\) => onPendingChange\?\.\(false\);\s*\}, \[onPendingChange\]\)/);
  assert.match(workspace, /const \[configurationPending, setConfigurationPending\] = useState\(false\)/);
  assert.match(workspace, /<EditionConfigurator[^>]*onPendingChange=\{setConfigurationPending\}/);
  assert.match(workspace, /<DrawGenerator[^>]*onPendingChange=\{setGenerationPending\} disabled=\{configurationPending\}/);
  const start = generator.indexOf("async function generateDraw");
  const handler = generator.slice(start, generator.indexOf("return (", start));
  assert.ok(handler.indexOf("if (disabled ||") < handler.indexOf("window.confirm("));
  assert.ok(handler.indexOf("if (disabled ||") < handler.indexOf("await debugFetch("));
  assert.match(generator, /disabled && <p role="status">Espera a que se guarden los cambios\./);
});

test("delivery uses a scrollable semantic table without changing sending and recipient visibility safeguards", async () => {
  const panel = await source("components/react/DeliveryStatusPanel/DeliveryStatusPanel.tsx");
  const styles = await source("components/react/DeliveryStatusPanel/DeliveryStatusPanel.css");
  assert.match(panel, /role="region" aria-label=\{`\$\{title\}: asignaciones y estado de los mensajes`\} tabIndex=\{0\}/);
  assert.match(panel, /<table className="delivery-panel__table">[\s\S]*<thead>[\s\S]*<tbody>/);
  assert.match(panel, /<th scope="row" className="delivery-panel__name">/);
  assert.match(panel, /visibleAssignments.has\(delivery.id\) \? delivery.receiverName : "Oculto"/);
  assert.match(panel, /aria-pressed=\{visibleAssignments.has\(delivery.id\)\}/);
  assert.match(panel, /if \(!window.confirm\(warning\)\)/);
  assert.match(panel, /idempotencyKey: attempt.current!.key/);
  assert.match(panel, /registerNavigationGuard\(operation.isBusy\)/);
  assert.match(styles, /\.delivery-panel \{[^}]*max-height: 28rem;[^}]*overflow: auto;[^}]*overscroll-behavior-x: contain;[^}]*overscroll-behavior-y: auto;/);
  assert.match(styles, /thead th \{[^}]*position: sticky;[^}]*top: 0;[^}]*z-index: 2;[^}]*background: var\(--card\)/);
  assert.match(styles, /\.delivery-panel__table \.delivery-panel__name \{[^}]*position: sticky;[^}]*left: 0;[^}]*z-index: 1;[^}]*background: var\(--card\)/);
  assert.match(styles, /thead \.delivery-panel__name \{[^}]*z-index: 3/);
  assert.match(styles, /input\[type="checkbox"\] \{[^}]*width: 26px;[^}]*height: 26px/);
  assert.match(styles, /@media \(max-width: 720px\)[\s\S]*\.edition-detail-shell \.edition-delivery-card/);
  assert.doesNotMatch(styles, /veil|position: fixed/);
});

test("delivery labels differentiate baby gifts while the reveal avoids a separate kind label", async () => {
  const panel = await source("components/react/DeliveryStatusPanel/DeliveryStatusPanel.tsx");
  const reveal = await source("components/react/RevealGift/RevealPresentation.tsx");
  const footer = await source("components/Footer/Footer.astro");
  assert.match(panel, /delivery.emailStatus === "pending" \? "Pendiente de enviar" : labels\[delivery.emailStatus\]/);
  assert.match(panel, /pending: "Pendiente"/);
  assert.match(panel, /<MessageCircle size=\{18\} \/>\{labels\[delivery.whatsappStatus\]\}/);
  assert.match(panel, /\(\["adult", "baby"\] as const\).map\(kind =>/);
  assert.match(panel, /kind === "adult" \? "Sorteo principal" : "Sorteo para bebés"/);
  assert.match(panel, /deliveries.filter\(delivery => delivery.kind === kind\)/);
  assert.match(panel, /<h2>\{title\}<\/h2>/);
  assert.match(panel, /groupDeliveries.map/);
  assert.doesNotMatch(panel, /<th[^>]*>Regalo<\/th>|<td>\{assignmentKindLabel\(delivery.kind\)\}<\/td>/);
  assert.doesNotMatch(panel, /regalo \$\{assignmentKindLabel/);
  assert.doesNotMatch(reveal, /assignmentKindLabel|Regalo para bebé/);
  assert.match(reveal, /kind === "baby" \? "Eres el amigo invisible de un bebé" : "Tu Amigo Invisible de Reyes está preparado"/);
  assert.match(reveal, /opened \? "Regalas a\.\.\."/);
  assert.match(footer, /href="\/simulacion\/adulto">Simular regalo<\/a>/);
  assert.doesNotMatch(panel + reveal + footer, /[Rr]egalo adulto/);
});

test("delivery group selection stays scoped to its table and baby recipients have their own heading", async () => {
  const panel = await source("components/react/DeliveryStatusPanel/DeliveryStatusPanel.tsx");
  assert.match(panel, /kind === "baby" \? "Bebé asignado" : "Familiar asignado"/);
  assert.match(panel, /<th[^>]*>\{receiverLabel\}<\/th>/);
  assert.match(panel, /<tbody>\s*<tr>[\s\S]*checked=\{allSelected\}[\s\S]*groupDeliveries.map/);
  assert.match(panel, /input.indeterminate = partiallySelected/);
  assert.match(panel, /disabled=\{busy \|\| !groupDeliveries.length\}/);
  assert.match(panel, /new Set\(groupDeliveries.map\(delivery => delivery.id\)\)/);
  assert.match(panel, /\[\.\.\.new Set\(\[\.\.\.current, \.\.\.groupIds\]\)\]/);
  assert.match(panel, /current.filter\(id => !groupIds.has\(id\)\)/);
});

test("recipient sizing measures names without rendering hidden copies and keeps the eye next to text", async () => {
  const panel = await source("components/react/DeliveryStatusPanel/DeliveryStatusPanel.tsx");
  const styles = await source("components/react/DeliveryStatusPanel/DeliveryStatusPanel.css");
  assert.match(panel, /document.createElement\("canvas"\).getContext\("2d"\)/);
  assert.match(panel, /getComputedStyle\(text\)/);
  assert.match(panel, /deliveries.map\(delivery => delivery.receiverName\)/);
  assert.match(panel, /context.measureText\(name\).width/);
  assert.match(panel, /document.fonts.ready.then\(measure\)/);
  assert.match(panel, /new ResizeObserver\(measure\)/);
  assert.match(panel, /observer.disconnect\(\)/);
  assert.match(panel, /style=\{\{ minWidth: receiverWidth \}\}/);
  assert.equal((panel.match(/\{delivery.receiverName\}/g) ?? []).length, 0);
  assert.equal((panel.match(/delivery.receiverName/g) ?? []).length, 2);
  assert.match(styles, /\.delivery-panel__receiver \{[^}]*display: inline-flex;[^}]*justify-content: flex-start;[^}]*gap: var\(--space-sm\);[^}]*white-space: nowrap;/);
  assert.doesNotMatch(styles, /space-between|min-width: 12rem/);
});

test("updating delivery statuses only reads persisted state and the current draw", async () => {
  const panel = await source("components/react/DeliveryStatusPanel/DeliveryStatusPanel.tsx");
  const endpoint = await source("pages/api/admin/editions/[id]/deliveries.ts");
  const refresh = panel.slice(panel.indexOf("async function refresh()"), panel.indexOf("async function send("));
  assert.match(refresh, /await refreshData<[^>]+>\(`\/api\/admin\/editions\/\$\{editionId\}\/deliveries`\)/);
  assert.match(refresh, /setDeliveries\(data.deliveries\)/);
  assert.match(refresh, /setHasDraw\(Boolean\(data.drawId\)\)/);
  assert.match(panel, /onClick=\{\(\) => void refreshOnly\(\)\}>Actualizar estados/);
  assert.doesNotMatch(refresh, /debugFetch|notifications\/send|send\(|method: "POST"/);
  assert.match(endpoint, /state.deliveries, drawId: state.currentDraw\?\.id \?\? null/);
  assert.doesNotMatch(endpoint, /notifications\/send|kapso|gmail|fetch\(/i);
});
