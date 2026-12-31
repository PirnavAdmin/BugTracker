const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Issue = require("../models/Issue");
const IssueAttachment = require("../models/IssueAttachment");
const Project = require("../models/Project");
const ProjectMember = require("../models/ProjectMember");
const ProjectTeam = require("../models/ProjectTeam");
const Team = require("../models/Team");
const TeamMember = require("../models/TeamMember");
const { getBugBucket, pickIssue } = require("../controllers/issueController");
const {
  AVAILABLE_BUG_QUEUE_STATUSES,
  buildBugVisibilityFilter,
  buildDeveloperBugQueueQuery,
} = require("../utils/bugQueueQuery");
const { ISSUE_TYPES } = require("../utils/issueTypes");

test("buildDeveloperBugQueueQuery never includes sprint filters", () => {
  const projectId = "project-1";
  const teamId = "team-1";
  const query = buildDeveloperBugQueueQuery({
    accessibleProjectIds: [projectId],
    userTeamIds: [teamId],
  });
  const queueConditions = query.$and?.[1] || query;

  const bugCondition = queueConditions.$or.find(
    (condition) => condition.type === ISSUE_TYPES.BUG
  );
  const storyCondition = queueConditions.$or.find(
    (condition) => condition.type === ISSUE_TYPES.STORY
  );

  assert.equal(bugCondition.assignee, null);
  assert.equal(bugCondition.assignedDeveloperId, null);
  assert.equal(bugCondition["bugDetails.developerLead"], null);
  assert.deepEqual(bugCondition.status.$in, AVAILABLE_BUG_QUEUE_STATUSES);
  assert.equal(storyCondition.assignee, null);
  assert.equal(storyCondition["bugDetails.addToBucket"], true);
  assert.deepEqual(storyCondition.status.$nin, ["DONE", "CLOSED"]);
  assert.equal(Object.prototype.hasOwnProperty.call(query, "sprintId"), false);
  assert.equal(
    queueConditions.$or.some((condition) =>
      Object.prototype.hasOwnProperty.call(condition, "sprintId")
    ),
    false
  );
});

test("buildBugVisibilityFilter combines project and team access", () => {
  const projectId = "project-1";
  const teamId = "team-1";
  const filter = buildBugVisibilityFilter({
    accessibleProjectIds: [projectId],
    userTeamIds: [teamId],
  });

  assert.equal(filter.$or.length, 2);
  assert.deepEqual(filter.$or[0].projectId.$in, [projectId]);
  assert.deepEqual(filter.$or[1].teamId.$in, [teamId]);
});

test("developer bug queues stay within project membership even when they share other teams", () => {
  const projectIds = ["project-1", "project-2"];
  const query = buildDeveloperBugQueueQuery({
    accessibleProjectIds: projectIds,
    userTeamIds: ["team-outside-projects"],
    projectMembershipOnly: true,
  });

  assert.deepEqual(query.projectId.$in, projectIds);
  assert.equal(Object.prototype.hasOwnProperty.call(query, "teamId"), false);
  assert.equal(
    JSON.stringify(query).includes("team-outside-projects"),
    false
  );
});

test("buildDeveloperBugQueueQuery returns empty access when no projects or teams", () => {
  const query = buildDeveloperBugQueueQuery({
    accessibleProjectIds: [],
    userTeamIds: [],
  });

  assert.deepEqual(query._id.$in, []);
});

const createMockResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

const createDistinctChain = (values) => ({
  distinct: async () => values,
});

const createBugListQueryChain = (items) => {
  const chain = {
    populate: () => chain,
    lean: () => chain,
    sort: () => chain,
    skip: () => chain,
    limit: () => chain,
    then: (resolve, reject) => Promise.resolve(items).then(resolve, reject),
  };
  return chain;
};

const setupQueueAccessStubs = ({
  btsProjectId,
  cmsProjectId,
  btsTeamId,
  otherCmsTeamId,
  cmsBug,
  btsBug,
}) => {
  const originals = {
    TeamMemberFind: TeamMember.find,
    TeamFind: Team.find,
    ProjectTeamFind: ProjectTeam.find,
    ProjectMemberFind: ProjectMember.find,
    ProjectFind: Project.find,
    ProjectFindOne: Project.findOne,
    IssueFind: Issue.find,
    IssueFindOne: Issue.findOne,
    IssueAttachmentAggregate: IssueAttachment.aggregate,
  };

  const capturedQueueFilters = [];

  TeamMember.find = () => createDistinctChain([btsTeamId]);
  Team.find = (filter) => {
    if (filter && Object.prototype.hasOwnProperty.call(filter, "_id")) {
      const requested = Array.isArray(filter._id?.$in) ? filter._id.$in : [];
      if (filter.name || !filter._id?.$in) {
        return createDistinctChain([]);
      }
      return {
        distinct: async () => requested.filter((id) => String(id) === String(btsTeamId)),
        select: () => ({
          lean: async () =>
            requested
              .filter((id) => String(id) === String(btsTeamId))
              .map((id) => ({ _id: id, name: "BTS Dev Team" })),
        }),
      };
    }
    return createDistinctChain([]);
  };
  ProjectTeam.find = (filter) => {
    if (filter?.teamId?.$in) {
      return createDistinctChain(
        filter.teamId.$in.some((id) => String(id) === String(btsTeamId)) ? [btsProjectId] : []
      );
    }
    if (filter?.projectId) {
      const teamsForProject =
        String(filter.projectId) === String(btsProjectId) ? [btsTeamId] : [otherCmsTeamId];
      return {
        select: () => ({
          lean: async () => teamsForProject.map((teamId) => ({ teamId })),
        }),
      };
    }
    return createDistinctChain([]);
  };
  ProjectMember.find = () => createDistinctChain([]);
  Project.find = (filter) => {
    if (filter?.$or?.some((clause) => clause._id?.$in)) {
      const allowed = filter.$or.find((clause) => clause._id?.$in)._id.$in;
      return createDistinctChain(allowed);
    }
    if (filter?._id?.$in) {
      return createDistinctChain(filter._id.$in);
    }
    return createDistinctChain([]);
  };
  Project.findOne = (filter) => {
    const targetId = String(filter?._id || "");
    const hasMemberProjectCondition = Boolean(
      filter?.$or?.some(
        (clause) =>
          Array.isArray(clause._id?.$in) &&
          clause._id.$in.some((id) => String(id) === targetId)
      )
    );
    const projectDoc =
      targetId === String(btsProjectId) && (!filter?.$or || hasMemberProjectCondition)
        ? { _id: btsProjectId, name: "Bug Tracking System", attachedTeams: [btsTeamId], teamIds: [btsTeamId] }
        : targetId === String(cmsProjectId) && (!filter?.$or || hasMemberProjectCondition)
          ? { _id: cmsProjectId, name: "Clinical Management System", attachedTeams: [otherCmsTeamId], teamIds: [otherCmsTeamId] }
          : null;
    if (!filter) return null;
    return {
      select: () => ({
        lean: async () => projectDoc,
      }),
      then: (resolve, reject) => Promise.resolve(projectDoc).then(resolve, reject),
    };
  };
  Issue.find = (filter) => {
    capturedQueueFilters.push(filter);
    // Simulate legacy getAccessibleProjectIds check: user worked on a closed historical CMS issue.
    if (filter?.$or?.some((clause) => clause.reporter || clause["bugDetails.developerLead"])) {
      return createDistinctChain([btsProjectId, cmsProjectId]);
    }
    const allowedProjectIds =
      filter?.projectId?.$in?.map(String) ||
      filter?.$and?.find((c) => c.projectId?.$in || c.$or)?.$or?.find((c) => c.projectId?.$in)?.projectId?.$in?.map(String) ||
      [];
    const matchingTeamIds =
      filter?.$and?.find((c) => c.$or)?.$or?.find((c) => c.teamId?.$in)?.teamId?.$in?.map(String) || [];
    const results = [btsBug, cmsBug].filter(
      (bug) =>
        allowedProjectIds.includes(String(bug.projectId._id)) ||
        matchingTeamIds.includes(String(bug.teamId))
    );
    return createBugListQueryChain(results);
  };
  Issue.findOne = () => cmsBug;
  IssueAttachment.aggregate = async () => [];

  return {
    capturedQueueFilters,
    restore: () => {
      TeamMember.find = originals.TeamMemberFind;
      Team.find = originals.TeamFind;
      ProjectTeam.find = originals.ProjectTeamFind;
      ProjectMember.find = originals.ProjectMemberFind;
      Project.find = originals.ProjectFind;
      Project.findOne = originals.ProjectFindOne;
      Issue.find = originals.IssueFind;
      Issue.findOne = originals.IssueFindOne;
      IssueAttachment.aggregate = originals.IssueAttachmentAggregate;
    },
  };
};

test("getBugBucket excludes other-project bugs even when developer has historical issues or matching teamId", async () => {
  const userId = new mongoose.Types.ObjectId();
  const btsProjectId = new mongoose.Types.ObjectId();
  const cmsProjectId = new mongoose.Types.ObjectId();
  const btsTeamId = new mongoose.Types.ObjectId();
  const otherCmsTeamId = new mongoose.Types.ObjectId();

  const btsBug = {
    _id: new mongoose.Types.ObjectId(),
    type: ISSUE_TYPES.BUG,
    title: "BTS bug",
    status: "New",
    projectId: { _id: btsProjectId, name: "Bug Tracking System" },
    teamId: btsTeamId,
    assignee: null,
  };
  const cmsBug = {
    _id: new mongoose.Types.ObjectId(),
    type: ISSUE_TYPES.BUG,
    title: "CMS bug with shared teamId",
    status: "New",
    projectId: { _id: cmsProjectId, name: "Clinical Management System" },
    teamId: btsTeamId,
    assignee: null,
  };

  const stubs = setupQueueAccessStubs({
    btsProjectId,
    cmsProjectId,
    btsTeamId,
    otherCmsTeamId,
    cmsBug,
    btsBug,
  });

  try {
    const req = {
      user: {
        _id: userId,
        id: String(userId),
        role: "Developer",
        workspaceId: "legacy-workspace",
        tenantId: "TENANT_001",
      },
      query: {},
    };
    const res = createMockResponse();

    await getBugBucket(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(
      res.body.map((item) => item.title),
      ["BTS bug"]
    );
    const queueQuery = stubs.capturedQueueFilters[stubs.capturedQueueFilters.length - 1];
    assert.deepEqual(queueQuery.projectId.$in.map(String), [String(btsProjectId)]);
  } finally {
    stubs.restore();
  }
});

test("getBugBucket rejects filtering by a non-member project even if developer had historical issues", async () => {
  const userId = new mongoose.Types.ObjectId();
  const btsProjectId = new mongoose.Types.ObjectId();
  const cmsProjectId = new mongoose.Types.ObjectId();
  const btsTeamId = new mongoose.Types.ObjectId();
  const otherCmsTeamId = new mongoose.Types.ObjectId();

  const stubs = setupQueueAccessStubs({
    btsProjectId,
    cmsProjectId,
    btsTeamId,
    otherCmsTeamId,
    cmsBug: { _id: new mongoose.Types.ObjectId(), projectId: { _id: cmsProjectId }, teamId: btsTeamId },
    btsBug: { _id: new mongoose.Types.ObjectId(), projectId: { _id: btsProjectId }, teamId: btsTeamId },
  });

  try {
    const req = {
      user: {
        _id: userId,
        id: String(userId),
        role: "Developer",
        workspaceId: "legacy-workspace",
        tenantId: "TENANT_001",
      },
      query: { projectId: String(cmsProjectId) },
    };
    const res = createMockResponse();
    let capturedError = null;

    await getBugBucket(req, res, (err) => {
      capturedError = err;
    });
    assert.match(capturedError?.message || "", /You do not have access to that project/);
    assert.equal(res.statusCode, 403);
  } finally {
    stubs.restore();
  }
});

test("pickIssue blocks picking a bug from a project the developer is not a member of", async () => {
  const userId = new mongoose.Types.ObjectId();
  const btsProjectId = new mongoose.Types.ObjectId();
  const cmsProjectId = new mongoose.Types.ObjectId();
  const btsTeamId = new mongoose.Types.ObjectId();
  const otherCmsTeamId = new mongoose.Types.ObjectId();
  const cmsBug = {
    _id: new mongoose.Types.ObjectId(),
    type: ISSUE_TYPES.BUG,
    title: "CMS bug",
    status: "New",
    projectId: cmsProjectId,
    teamId: btsTeamId,
    assignee: null,
  };

  const stubs = setupQueueAccessStubs({
    btsProjectId,
    cmsProjectId,
    btsTeamId,
    otherCmsTeamId,
    cmsBug,
    btsBug: { _id: new mongoose.Types.ObjectId(), projectId: { _id: btsProjectId }, teamId: btsTeamId },
  });

  try {
    const req = {
      user: {
        _id: userId,
        id: String(userId),
        role: "Developer",
        workspaceId: "legacy-workspace",
        tenantId: "TENANT_001",
      },
      params: { id: String(cmsBug._id) },
    };
    const res = createMockResponse();
    let capturedError = null;

    await pickIssue(req, res, (err) => {
      capturedError = err;
    });
    assert.match(capturedError?.message || "", /Issue not found/);
    assert.equal(res.statusCode, 404);

    // Even if the developer previously reported the bug (so loadTenantSafeIssue resolves it),
    // pickIssue still rejects because they are not a member of the bug's project.
    cmsBug.reporter = userId;
    const secondRes = createMockResponse();
    let secondError = null;

    await pickIssue(req, secondRes, (err) => {
      secondError = err;
    });
    assert.match(secondError?.message || "", /You do not have access to this work item/);
    assert.equal(secondRes.statusCode, 403);
  } finally {
    stubs.restore();
  }
});
