process.env.NODE_ENV = "test";

const test = require("node:test");
const assert = require("node:assert/strict");

const Project = require("../models/Project");
const ProjectMember = require("../models/ProjectMember");
const ProjectTeam = require("../models/ProjectTeam");
const Team = require("../models/Team");
const TeamMember = require("../models/TeamMember");
const {
  buildProjectAccessQuery,
  buildWorkspaceProjectQuery,
  getProjectIdsForTester,
} = require("../utils/projectRelations");

const createDistinctQuery = (value) => ({ distinct: async () => value });

test("tester project access combines team memberships and direct assignments", async () => {
  const originalMemberFind = ProjectMember.find;
  const originalProjectFind = Project.find;
  const originalTeamMemberFind = TeamMember.find;
  const originalTeamFind = Team.find;
  const originalProjectTeamFind = ProjectTeam.find;
  const seenMemberFilters = [];
  const seenTeamMemberFilters = [];
  const seenProjectFilters = [];
  const testerOne = "tester-one";
  const testerTwo = "tester-two";

  TeamMember.find = (filter) => {
    seenTeamMemberFilters.push(filter);
    return createDistinctQuery(filter.userId === testerOne ? ["team-one"] : []);
  };
  Team.find = (filter) => createDistinctQuery(filter._id.$in);
  ProjectTeam.find = (filter) =>
    createDistinctQuery(filter.teamId.$in.includes("team-one") ? ["project-team"] : []);
  ProjectMember.find = (filter) => {
    seenMemberFilters.push(filter);
    return createDistinctQuery(
      filter.userId === testerOne ? ["project-team", "project-one"] : ["project-two"]
    );
  };
  Project.find = (filter) => {
    seenProjectFilters.push(filter);
    if (filter._id?.$in) {
      return createDistinctQuery(filter._id.$in);
    }
    return createDistinctQuery([]);
  };

  try {
    const firstUser = { id: testerOne, role: "Tester", workspaceId: "workspace-a", tenantId: "tenant-a" };
    const secondUser = { id: testerTwo, role: "Tester", workspaceId: "workspace-a", tenantId: "tenant-a" };
    const firstQuery = await buildProjectAccessQuery(firstUser);
    const secondQuery = await buildProjectAccessQuery(secondUser);

    assert.deepEqual(await getProjectIdsForTester(firstUser), ["project-team", "project-one"]);
    assert.deepEqual(firstQuery.$or, [{ _id: { $in: ["project-team", "project-one"] } }]);
    assert.deepEqual(secondQuery.$or, [{ _id: { $in: ["project-two"] } }]);
    assert.equal(firstQuery._id, undefined);
    assert.equal(secondQuery._id, undefined);
    assert.equal(seenTeamMemberFilters[0].userId, testerOne);
    assert.equal(seenMemberFilters[0].userId, testerOne);
    assert.equal(seenMemberFilters[1].userId, testerTwo);
    assert.equal(seenProjectFilters[0].workspaceId, "workspace-a");
    assert.equal(seenProjectFilters[0].tenantId, "TENANT-A");

    // Merging the tester access filter after a specific _id must preserve the requested project _id.
    const mergedProjectFilter = {
      _id: "project-one",
      ...firstQuery,
    };
    assert.equal(mergedProjectFilter._id, "project-one");
    assert.deepEqual(mergedProjectFilter.$or, [{ _id: { $in: ["project-team", "project-one"] } }]);
  } finally {
    ProjectMember.find = originalMemberFind;
    Project.find = originalProjectFind;
    TeamMember.find = originalTeamMemberFind;
    Team.find = originalTeamFind;
    ProjectTeam.find = originalProjectTeamFind;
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
