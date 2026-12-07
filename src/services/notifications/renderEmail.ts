import { readFileSync } from "node:fs";
import { join } from "node:path";

let templates: { html: string; text: string } | undefined;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]!);
}

export function renderEmail(input: { name: string; revealUrl: string; safeDelivery?: boolean; kind?: "adult" | "baby" }) {
  const url = new URL(input.revealUrl);
  if (!["https:", "http:"].includes(url.protocol) || !url.hash || url.username || url.password) {
    throw new Error("Invalid reveal URL.");
  }
  templates ??= {
    html: readFileSync(join(process.cwd(), "emails/reveal-resend.html"), "utf8"),
    text: readFileSync(join(process.cwd(), "emails/reveal-resend.txt"), "utf8")
  };
  const variables: Record<string, string> = {
    PARTICIPANT_NAME: input.name,
    REVEAL_URL: input.revealUrl,
    DELIVERY_NOTE: input.safeDelivery
      ? `Entorno no productivo: este mensaje se ha redirigido al destinatario seguro configurado.${input.kind === "baby" ? " El regalo asignado es para un bebé." : ""}`
      : input.kind === "baby"
        ? "Este enlace es personal. Guárdalo para volver a consultar tu reparto. El regalo asignado es para un bebé."
        : "Este enlace es personal. Guárdalo para volver a consultar tu reparto."
  };
  const substitute = (template: string, html: boolean) => template.replace(/\{\{\{([A-Z_]+)\}\}\}/g, (_, key: string) => {
    if (!Object.hasOwn(variables, key)) throw new Error("Unknown email template variable.");
    return html ? escapeHtml(variables[key]) : variables[key];
  });
  return {
    subject: `${input.safeDelivery ? "[ENTORNO SEGURO] " : ""}${input.kind === "baby" ? "Tu regalo para un bebé de Reyes ya está listo" : "Tu Amigo Invisible de Reyes ya está listo"}`,
    html: substitute(templates.html, true),
    text: `${input.safeDelivery ? "[ENTORNO SEGURO]\n\n" : ""}${substitute(templates.text, false)}`
  };
}
