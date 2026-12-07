const omitted = new Set(["script", "style", "link", "meta", "base", "iframe", "object", "embed", "template", "noscript", "dialog", "animate", "animateMotion", "animateTransform", "set"]);
const replaced = new Set(["input", "textarea", "select", "img", "canvas", "video", "audio"]);
const passive = new Set(["a", "button", "form", "label", "details", "summary"]);
const svgAttributes = new Set(["d", "viewBox", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "points", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx", "ry", "width", "height"]);

export function createVisualSnapshot(main: HTMLElement) {
  const document = main.ownerDocument;
  const window = document.defaultView;
  if (!window) return null;
  const scroll: { element: Element; top: number; left: number }[] = [];

  function copy(source: Node): Node | null {
    if (source.nodeType === 3) return document.createTextNode(source.textContent ?? "");
    if (source.nodeType !== 1) return null;
    const element = source as Element;
    const tag = element.localName;
    if (omitted.has(tag) || element.getAttribute("role") === "dialog") return null;
    const substitute = tag.includes("-") || replaced.has(tag) || passive.has(tag);
    const target = document.createElementNS(
      substitute ? "http://www.w3.org/1999/xhtml" : element.namespaceURI,
      substitute ? "div" : tag
    ) as HTMLElement | SVGElement;
    const computed = window!.getComputedStyle(element);
    for (const property of computed) {
      const value = computed.getPropertyValue(property);
      if (!property.startsWith("--") && !/url\s*\(/i.test(value)) target.style.setProperty(property, value);
    }
    target.style.setProperty("pointer-events", "none");
    target.style.setProperty("animation", "none");
    target.style.setProperty("transition", "none");
    if (element.namespaceURI === "http://www.w3.org/2000/svg") {
      for (const attribute of element.attributes) {
        if (svgAttributes.has(attribute.name) && !/url\s*\(/i.test(attribute.value)) {
          target.setAttribute(attribute.name, attribute.value);
        }
      }
    }
    if (!replaced.has(tag)) {
      for (const child of element.childNodes) {
        const clone = copy(child);
        if (clone) target.appendChild(clone);
      }
    }
    scroll.push({ element: target, top: element.scrollTop, left: element.scrollLeft });
    return target;
  }

  const rect = main.getBoundingClientRect();
  const content = copy(main) as HTMLElement;
  Object.assign(content.style, {
    position: "relative", margin: "0", inset: "auto",
    width: `${rect.width}px`, height: `${rect.height}px`, flex: "none"
  });
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.inert = true;
  Object.assign(layer.style, {
    position: "fixed", left: `${rect.left}px`, top: `${rect.top}px`,
    width: `${rect.width}px`, height: `${rect.height}px`,
    pointerEvents: "none", zIndex: "2"
  });
  layer.appendChild(content);
  return {
    layer,
    mount(parent: Element) {
      parent.appendChild(layer);
      for (const item of scroll) {
        item.element.scrollTop = item.top;
        item.element.scrollLeft = item.left;
      }
      scroll.length = 0;
    },
    remove() { layer.remove(); layer.replaceChildren(); scroll.length = 0; }
  };
}
