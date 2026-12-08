import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the page scrolls naturally without locking document height or overflow", async () => {
  const [global, layout] = await Promise.all([
    source("src/styles/global.css"),
    source("src/layouts/BaseLayout.astro")
  ]);
  const root = global.match(/^html \{([^}]*)\}/m)?.[1] ?? "";
  const body = global.match(/^body \{([^}]*)\}/m)?.[1] ?? "";
  const content = layout.match(/\.app-content-layer \{([^}]*)\}/)?.[1] ?? "";

  assert.match(root, /min-height: 100%;/);
  assert.match(body, /margin: 0;/);
  assert.match(content, /min-height: 100dvh;/);
  assert.match(content, /overflow-x: clip;/);
  assert.match(layout, /\.app-content-layer > main \{[^}]*flex: 1;/);
  for (const block of [root, body, content]) {
    assert.doesNotMatch(block, /(?:^|;)\s*(?:height|max-height|overflow|overflow-y)\s*:/);
    assert.doesNotMatch(block, /position:\s*fixed/);
  }
});

test("delivery scrolling contains absolutely positioned screen-reader labels before the footer", async () => {
  const styles = await source("src/components/react/DeliveryStatusPanel/DeliveryStatusPanel.css");
  const block = [...styles.matchAll(/^\.delivery-panel \{([^}]*)\}/gm)]
    .map(match => match[1]).join("\n");

  assert.match(block, /position: relative;/);
  assert.match(block, /overflow: auto;/);
  assert.match(block, /max-height: 28rem;/);
});

test("both edition table scrollers still chain vertical gestures to the document", async () => {
  for (const [path, selector] of [
    ["src/components/react/EditionConfigurator/EditionConfigurator.css", "edition-configurator__table-scroll"],
    ["src/components/react/DeliveryStatusPanel/DeliveryStatusPanel.css", "delivery-panel"]
  ]) {
    const styles = await source(path);
    const block = [...styles.matchAll(new RegExp(`^\\.${selector} \\{([^}]*)\\}`, "gm"))]
      .map((match) => match[1]).join("\n");
    assert.match(block, /overflow: auto;/);
    assert.match(block, /overscroll-behavior-x: contain;/);
    assert.match(block, /overscroll-behavior-y: auto;/);
  }
});
