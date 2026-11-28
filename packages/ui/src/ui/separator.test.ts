import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { Separator } from "./separator";

function extractClassList(markup: string): string[] {
  const match = markup.match(/class="([^"]*)"/);
  assert.ok(match, `expected class attribute in markup: ${markup}`);
  return match[1].split(/\s+/).filter(Boolean);
}

test("Separator defaults to full width horizontal line", () => {
  const classes = extractClassList(renderToStaticMarkup(createElement(Separator)));
  assert.ok(classes.includes("w-full") || classes.includes("data-[orientation=horizontal]:w-full"));
  assert.ok(classes.includes("h-px") || classes.includes("data-[orientation=horizontal]:h-px"));
});

test("Separator allows custom width utility to override default horizontal full width", () => {
  const classes = extractClassList(
    renderToStaticMarkup(createElement(Separator, { className: "w-6" })),
  );
  assert.ok(classes.includes("w-6"), `expected w-6 in ${classes.join(" ")}`);
  assert.ok(
    !classes.includes("w-full") && !classes.includes("data-[orientation=horizontal]:w-full"),
    `unexpected full-width class overriding w-6: ${classes.join(" ")}`,
  );
});

test("Separator allows custom height utility on horizontal orientation", () => {
  const classes = extractClassList(
    renderToStaticMarkup(createElement(Separator, { className: "h-1 w-6" })),
  );
  assert.ok(classes.includes("h-1"), `expected h-1 in ${classes.join(" ")}`);
  assert.ok(classes.includes("w-6"), `expected w-6 in ${classes.join(" ")}`);
  assert.ok(
    !classes.includes("h-px") && !classes.includes("data-[orientation=horizontal]:h-px"),
    `unexpected h-px overriding h-1: ${classes.join(" ")}`,
  );
});

test("Separator vertical orientation preserves custom height and width overrides", () => {
  const classes = extractClassList(
    renderToStaticMarkup(
      createElement(Separator, { orientation: "vertical", className: "h-4 w-1" }),
    ),
  );
  assert.ok(classes.includes("h-4"), `expected h-4 in ${classes.join(" ")}`);
  assert.ok(classes.includes("w-1"), `expected w-1 in ${classes.join(" ")}`);
  assert.ok(
    !classes.includes("w-px") && !classes.includes("data-[orientation=vertical]:w-px"),
    `unexpected w-px overriding w-1: ${classes.join(" ")}`,
  );
});
