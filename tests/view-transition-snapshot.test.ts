import assert from "node:assert/strict";
import test from "node:test";
import { createVisualSnapshot } from "../src/lib/view-transitions/snapshot";

class VisualNode {
  nodeType = 1;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  attributes: { name: string; value: string }[] = [];
  childNodes: VisualNode[] = [];
  parent: VisualNode | null = null;
  textContent = "";
  scrollTop = 0;
  scrollLeft = 0;
  inert = false;
  style: Record<string, unknown> & { setProperty(name: string, value: string): void } = {
    setProperty(name, value) { this[name] = value; }
  };
  computed: Record<string, string> = { display: "block", color: "red" };
  ownerDocument!: VisualDocument;
  constructor(public localName: string) {}
  setAttribute(name: string, value: string) { this.attributes.push({ name, value }); }
  getAttribute(name: string) { return this.attributes.find((attribute) => attribute.name === name)?.value ?? null; }
  appendChild(child: VisualNode) { child.parent = this; this.childNodes.push(child); return child; }
  replaceChildren() { this.childNodes.forEach((child) => { child.parent = null; }); this.childNodes = []; }
  remove() {
    if (this.parent) this.parent.childNodes = this.parent.childNodes.filter((child) => child !== this);
    this.parent = null;
  }
  getBoundingClientRect() { return { left: 16, top: -120, width: 900, height: 1400 }; }
}

class VisualDocument {
  created: string[] = [];
  defaultView = {
    getComputedStyle(node: VisualNode) {
      return Object.assign(Object.keys(node.computed), { getPropertyValue: (key: string) => node.computed[key] });
    }
  };
  createElement(name: string) {
    this.created.push(name);
    const node = new VisualNode(name);
    node.ownerDocument = this;
    return node;
  }
  createElementNS(namespace: string, name: string) {
    const node = this.createElement(name);
    node.namespaceURI = namespace;
    return node;
  }
  createTextNode(value: string) {
    const node = this.createElement("#text");
    node.nodeType = 3;
    node.textContent = value;
    return node;
  }
}

function descendants(node: VisualNode): VisualNode[] {
  return [node, ...node.childNodes.flatMap(descendants)];
}

test("the snapshot is a static inert visual tree, never a cloned hydrated island or sensitive DOM attributes", () => {
  const document = new VisualDocument();
  const main = document.createElement("main");
  const island = main.appendChild(document.createElement("astro-island"));
  island.computed.display = "contents";
  island.setAttribute("props", "private-reveal-token");
  island.setAttribute("data-token", "private-reveal-token");
  const layout = island.appendChild(document.createElement("section"));
  layout.computed = { display: "grid", "grid-template-columns": "100px 200px", gap: "24px", "--token": "private-reveal-token", "background-image": "url(/private-token)" };
  layout.scrollTop = 72;
  layout.scrollLeft = 12;
  const button = layout.appendChild(document.createElement("button"));
  button.setAttribute("id", "duplicate-id");
  button.setAttribute("onclick", "executable");
  button.appendChild(document.createTextNode("Visible label"));
  const password = layout.appendChild(document.createElement("input"));
  password.setAttribute("type", "password");
  password.setAttribute("value", "private-password");
  const textarea = layout.appendChild(document.createElement("textarea"));
  textarea.appendChild(document.createTextNode("private-input"));
  for (const tag of ["script", "template", "iframe", "style", "dialog"]) {
    const excluded = layout.appendChild(document.createElement(tag));
    excluded.appendChild(document.createTextNode("executable-or-modal"));
  }
  document.created = [];
  const snapshot = createVisualSnapshot(main as unknown as HTMLElement)!;
  const layer = snapshot.layer as unknown as VisualNode;
  assert.equal(layer.inert, true);
  assert.equal(layer.getAttribute("aria-hidden"), "true");
  assert.equal(layer.style.pointerEvents, "none");
  assert.equal(layer.style.position, "fixed");
  assert.equal(layer.style.top, "-120px");
  assert.equal(layer.style.width, "900px");
  assert.equal(layer.style.height, "1400px");
  assert.equal(layer.style.zIndex, "2");
  assert.ok(!document.created.includes("astro-island"));
  assert.ok(!document.created.includes("script"));
  assert.ok(!document.created.includes("button"));
  assert.ok(!document.created.includes("input"));
  assert.ok(!document.created.includes("textarea"));
  const nodes = descendants(layer);
  assert.ok(!nodes.some((node) => node.localName.includes("-")));
  assert.ok(!nodes.some((node) => node.getAttribute("id") || node.getAttribute("props") || node.getAttribute("data-token") || node.getAttribute("onclick") || node.getAttribute("value")));
  assert.deepEqual(nodes.filter((node) => node.nodeType === 3).map((node) => node.textContent), ["Visible label"]);
  const grid = nodes.find((node) => node.localName === "section")!;
  assert.equal(grid.style.display, "grid");
  assert.equal(grid.style["grid-template-columns"], "100px 200px");
  assert.equal(grid.style.gap, "24px");
  assert.equal(grid.style["--token"], undefined);
  assert.equal(grid.style["background-image"], undefined);
  assert.equal(nodes.find((node) => node.style.display === "contents")?.localName, "div");
  const parent = document.createElement("div");
  snapshot.mount(parent as unknown as Element);
  assert.equal(layer.parent, parent);
  assert.equal(grid.scrollTop, 72);
  assert.equal(grid.scrollLeft, 12);
  snapshot.remove();
  assert.equal(parent.childNodes.length, 0);
  assert.equal(layer.childNodes.length, 0);
  snapshot.remove();
});
