import assert from "node:assert/strict";
import test from "node:test";
import { renderEmail } from "../src/services/notifications/renderEmail";

const revealUrl = "https://app.example.invalid/r#synthetic-secret";

test("Gmail renders the branded HTML and text without revealing the receiver", () => {
  const result = renderEmail({ name: "Synthetic giver", revealUrl });
  assert.equal(result.subject, "Tu Amigo Invisible de Reyes ya está listo");
  assert.match(result.html, /#b83232/);
  assert.match(result.html, /Synthetic giver/);
  assert.match(result.text, /Synthetic giver/);
  assert.ok(result.html.includes(`href="${revealUrl}"`));
  assert.ok(result.text.includes(revealUrl));
  assert.doesNotMatch(result.html + result.text, /\{\{\{|PRUEBA:/);
});

test("safe delivery labels the subject, HTML notice and plain text without claiming admin delivery", () => {
  const result = renderEmail({ name: "Synthetic giver", revealUrl, safeDelivery: true });
  assert.match(result.subject, /^\[ENTORNO SEGURO\]/);
  assert.match(result.text, /^\[ENTORNO SEGURO\]/);
  assert.match(result.html, /Entorno no productivo:.*destinatario seguro configurado/);
  assert.doesNotMatch(result.html + result.text, /administrador/);
});

test("baby-gift email clearly distinguishes the assignment without exposing its receiver", () => {
  const result = renderEmail({ name: "Synthetic giver", revealUrl, kind: "baby" });
  assert.equal(result.subject, "Tu regalo para un bebé de Reyes ya está listo");
  assert.match(result.html, /El regalo asignado es para un bebé/);
  assert.match(result.text, /El regalo asignado es para un bebé/);
  assert.doesNotMatch(result.html + result.text, /Synthetic receiver/);
});

test("safe baby-gift email preserves the safe-delivery note and labels the gift kind", () => {
  const result = renderEmail({ name: "Synthetic giver", revealUrl, safeDelivery: true, kind: "baby" });
  assert.match(result.subject, /^\[ENTORNO SEGURO\] Tu regalo para un bebé/);
  assert.match(result.html, /Entorno no productivo:.*destinatario seguro configurado/);
  assert.match(result.html, /El regalo asignado es para un bebé/);
  assert.match(result.text, /Entorno no productivo:.*destinatario seguro configurado/);
  assert.match(result.text, /El regalo asignado es para un bebé/);
});

test("HTML variables are escaped once and never interpreted recursively", () => {
  const name = '<img src=x onerror="alert(1)"> & {{{REVEAL_URL}}}';
  const result = renderEmail({ name, revealUrl });
  assert.ok(result.html.includes('&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; {{{REVEAL_URL}}}'));
  assert.ok(result.text.includes(name));
  assert.ok(!result.html.includes('<img src=x'));
});

test("reveal URLs must use HTTP(S), contain a fragment and have no credentials", () => {
  for (const invalid of ["javascript:alert(1)", "https://app.example.invalid/r", "https://user:password@app.example.invalid/r#token"]) {
    assert.throws(() => renderEmail({ name: "Synthetic giver", revealUrl: invalid }));
  }
});
