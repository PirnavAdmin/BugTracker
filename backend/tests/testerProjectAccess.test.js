process.env.NODE_ENV = "test";

const test = require("node:test");
const assert = require("node:assert/strict");

const Project = require("../models/Project");
const ProjectMember = require("../models/ProjectMember");
const {
  buildProjectAccessQuery,
  buildWorkspaceProjectQuery,
  getProjectIdsForTester,
} = require("../utils/projectRelations");

const createDistinctQuery = (value) => ({ distinct: async () => value });

test("tester project access is limited to that user's direct assignments", async () => {
  const originalMemberFind = ProjectMember.find;
  const originalProjectFind = Project.find;
  const seenMemberFilters = [];
  const seenProjectFilters = [];
  const testerOne = "tester-one";
  const testerTwo = "tester-two";

  ProjectMember.find = (filter) => {
    seenMemberFilters.push(filter);
    return createDistinctQuery(filter.userId === testerOne ? ["project-one"] : ["project-two"]);
  };
  Project.find = (filter) => {
    seenProjectFilters.push(filter);
    return createDistinctQuery(filter._id.$in);
  };

  try {
    const firstUser = { id: testerOne, role: "Tester", workspaceId: "workspace-a", tenantId: "tenant-a" };
    const secondUser = { id: testerTwo, role: "Tester", workspaceId: "workspace-a", tenantId: "tenant-a" };
    const firstQuery = await buildProjectAccessQuery(firstUser);
    const secondQuery = await buildProjectAccessQuery(secondUser);

    assert.deepEqual(await getProjectIdsForTester(firstUser), ["project-one"]);
    assert.deepEqual(firstQuery._id, { $in: ["project-one"] });
    assert.deepEqual(secondQuery._id, { $in: ["project-two"] });
    assert.equal(firstQuery.$or, undefined);
    assert.equal(secondQuery.$or, undefined);
    assert.equal(seenMemberFilters[0].userId, testerOne);
    assert.equal(seenMemberFilters[1].userId, testerTwo);
    assert.equal(seenProjectFilters[0].workspaceId, "workspace-a");
    assert.equal(seenProjectFilters[0].tenantId, "TENANT-A");
  } finally {
    ProjectMember.find = originalMemberFind;
    Project.find = originalProjectFind;
  }
});

test("admin project access remains workspace-wide", async () => {
  const query = await buildProjectAccessQuery({
    id: "admin",
    role: "Admin",
    workspaceId: "workspace-a",
    tenantId: "tenant-a",
  });

  assert.equal(query.$or, undefined);
  assert.equal(query.workspaceId, "workspace-a");
  assert.equal(query.tenantId, "TENANT-A");
});

test("bug reporting scope remains tenant and workspace scoped", () => {
  const query = buildWorkspaceProjectQuery({
    role: "Tester",
    workspaceId: "workspace-a",
    tenantId: "tenant-a",
  });

  assert.deepEqual(query, {
    workspaceId: "workspace-a",
    tenantId: "TENANT-A",
  });
});
