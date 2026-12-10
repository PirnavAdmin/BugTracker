import test from "node:test";
import assert from "node:assert/strict";
import { getPageTitle } from "../src/lib/pageTitle.js";

test("page titles match the main workspace navigation on direct routes", () => {
  const cases = [
    ["/admin/dashboard", "CureCode | Dashboard"],
    ["/projects", "CureCode | Projects"],
    ["/tasks", "CureCode | Tasks"],
    ["/bugs", "CureCode | Bugs"],
    ["/chat", "CureCode | Chat"],
    ["/sprint-planning", "CureCode | Sprint Planning"],
  ];

  for (const [pathname, expected] of cases) {
    assert.equal(getPageTitle(pathname), expected);
  }
});

test("nested pages and public routes receive descriptive titles", () => {
  assert.equal(getPageTitle("/projects/project-123/ai-assist"), "CureCode | Projects");
  assert.equal(getPageTitle("/issues/issue-123"), "CureCode | Tasks");
  assert.equal(getPageTitle("/pricing"), "CureCode | Pricing");
  assert.equal(getPageTitle("/"), "CureCode | Home");
});
