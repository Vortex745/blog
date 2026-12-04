import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  buildDetailTargetKey,
  computeStageGeometry,
  createTransitionCoordinator,
  isPublicTransitionEligible,
  parseDetailTargetKey,
} from "./route-transition";

describe("route-transition", () => {
  test("parses encoded detail pathnames to match decoded route slugs", () => {
    assert.equal(parseDetailTargetKey("/articles/local-grape"), "article-local-grape");
    assert.equal(parseDetailTargetKey("/projects/local-pi-cli/"), "project-local-pi-cli");

    const encodedKey = parseDetailTargetKey("/articles/local-%E8%91%A1%E8%90%84%201?from=home#top");
    assert.equal(encodedKey, buildDetailTargetKey("article", "local-葡萄 1"));
    assert.equal(parseDetailTargetKey("/archive"), null);
  });

  test("gates public transitions away from admin, scaffold, and same-path updates", () => {
    assert.equal(isPublicTransitionEligible("/", "/about"), true);
    assert.equal(isPublicTransitionEligible("/articles/local-a", "/"), true);
    assert.equal(isPublicTransitionEligible("/", "/"), false);
    assert.equal(isPublicTransitionEligible("/", "/admin"), false);
    assert.equal(isPublicTransitionEligible("/admin/articles", "/"), false);
    assert.equal(isPublicTransitionEligible("/", "/articles/new"), false);
    assert.equal(isPublicTransitionEligible("/projects/new", "/"), false);
  });

  test("keeps the viewport stage but moves the incoming card only a short fixed offset", () => {
    const tallToShort = computeStageGeometry({
      leaving: { left: 350, top: 16, width: 874, height: 1498 },
      entering: { left: 350, top: 16, width: 874, height: 162 },
      viewportHeight: 720,
      isBack: false,
    });
    const shortToTall = computeStageGeometry({
      leaving: { left: 350, top: 16, width: 874, height: 162 },
      entering: { left: 350, top: 16, width: 874, height: 1498 },
      viewportHeight: 720,
      isBack: false,
    });

    assert.equal(tallToShort.height, 704);
    assert.equal(shortToTall.height, 704);
    assert.equal(tallToShort.enterOffsetY, 32);
    assert.equal(shortToTall.enterOffsetY, 32);
    assert.equal(tallToShort.newRestY, 0);

    const scrolledToShort = computeStageGeometry({
      leaving: { left: 350, top: -484, width: 874, height: 1498 },
      entering: { left: 350, top: 16, width: 874, height: 162 },
      viewportHeight: 720,
      isBack: false,
    });
    assert.equal(scrolledToShort.top, 16);
    assert.equal(scrolledToShort.oldOffsetY, -500);
    assert.equal(scrolledToShort.enterOffsetY, 32);
    assert.equal(scrolledToShort.oldOriginY, 852);

    const backToScrolled = computeStageGeometry({
      leaving: { left: 350, top: 16, width: 874, height: 162 },
      entering: { left: 350, top: -484, width: 874, height: 1498 },
      viewportHeight: 720,
      isBack: true,
    });
    assert.equal(backToScrolled.top, 0);
    assert.equal(backToScrolled.height, 720);
    assert.equal(backToScrolled.newRestY, -484);
    assert.equal(backToScrolled.enterOffsetY, -32);
    assert.equal(backToScrolled.oldOffsetY, 16);

    const mobileLayout = computeStageGeometry({
      leaving: { left: 0, top: 0, width: 375, height: 1800 },
      entering: { left: 0, top: 0, width: 375, height: 812 },
      viewportHeight: 812,
      isBack: false,
    });
    assert.equal(mobileLayout.top, 0);
    assert.equal(mobileLayout.height, 812);
    assert.equal(mobileLayout.enterOffsetY, 32);
  });

  test("enables shared morph when clicking a home card into its detail page", () => {
    const coord = createTransitionCoordinator();
    coord.markCardNavigation("article-local-grape");
    assert.equal(coord.getSharedTarget(), "article-local-grape");
    assert.deepEqual(
      coord.resolveNavigation({
        fromPath: "/",
        toPath: "/articles/local-grape",
        isBack: false,
      }),
      { eligible: true, mode: "shared", sharedKey: "article-local-grape" },
    );
  });

  test("forces plain stack when returning from detail to home via Dock", () => {
    const coord = createTransitionCoordinator();
    coord.markDockNavigation();
    assert.deepEqual(
      coord.resolveNavigation({
        fromPath: "/articles/local-grape",
        toPath: "/",
        isBack: false,
      }),
      { eligible: true, mode: "stack", sharedKey: null },
    );
    assert.equal(coord.getSharedTarget(), null);
  });

  test("enables shared morph when navigating back from detail to home", () => {
    const coord = createTransitionCoordinator();
    assert.deepEqual(
      coord.resolveNavigation({
        fromPath: "/articles/local-grape",
        toPath: "/",
        isBack: true,
      }),
      { eligible: true, mode: "shared", sharedKey: "article-local-grape" },
    );
    assert.equal(coord.getSharedTarget(), "article-local-grape");
  });

  test("falls back to stack when back target filters out the detail kind", () => {
    const coord = createTransitionCoordinator();
    assert.deepEqual(
      coord.resolveNavigation({
        fromPath: "/articles/local-grape",
        toPath: "/",
        toSearchType: "project",
        isBack: true,
      }),
      { eligible: true, mode: "stack", sharedKey: null },
    );
  });

  test("enables shared morph when returning via detail breadcrumb", () => {
    const coord = createTransitionCoordinator();
    coord.markBreadcrumbNavigation("article-local-grape");
    assert.deepEqual(
      coord.resolveNavigation({
        fromPath: "/articles/local-grape",
        toPath: "/",
        isBack: false,
      }),
      { eligible: true, mode: "shared", sharedKey: "article-local-grape" },
    );
  });

  test("clears stale card selection when Dock is clicked instead", () => {
    const coord = createTransitionCoordinator();
    coord.markCardNavigation("article-local-grape");
    coord.markDockNavigation();
    assert.deepEqual(
      coord.resolveNavigation({
        fromPath: "/",
        toPath: "/archive",
        isBack: false,
      }),
      { eligible: true, mode: "stack", sharedKey: null },
    );
    assert.equal(coord.getSharedTarget(), null);
  });
});
