process.env.NODE_ENV = "test";
process.env.SUBSCRIPTION_LIMITS_BYPASS_FOR_TESTS = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Project = require("../models/Project");
const ProjectMember = require("../models/ProjectMember");
const ProjectTeam = require("../models/ProjectTeam");
const Issue = require("../models/Issue");
const webhookRouter = require("../routes/webhookRoutes");
const tenantCacheService = require("../services/tenantCacheService");
const { createProject, syncProjectGitRepository } = require("../controllers/projectController");
const { encryptGitToken } = require("../utils/gitTokenCrypto");

const originalProjectExists = Project.exists;
const originalProjectFindOne = Project.findOne;
const originalProjectCreate = Project.create;
const originalProjectFindById = Project.findById;
const originalProjectTeamFind = ProjectTeam.find;
const originalProjectMemberFind = ProjectMember.find;
const originalIssueCountDocuments = Issue.countDocuments;
const originalInvalidateTenantCache = tenantCacheService.invalidateTenantCache;
const originalFetch = global.fetch;

const createResponse = () => ({
  statusCode: 200,
  payload: undefined,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.payload = payload;
    return this;
  },
});

const invokeCreateProject = async (body) => {
  const req = {
    user: {
      _id: "admin-1",
      role: "Admin",
      workspaceId: "workspace-1",
      tenantId: "TENANT_001",
    },
    body,
  };
  const res = createResponse();

  await createProject(req, res, (error) => {
    if (error) {
      throw error;
    }
  });

  return res;
};

test.afterEach(() => {
  Project.exists = originalProjectExists;
  Project.findOne = originalProjectFindOne;
  Project.create = originalProjectCreate;
  Project.findById = originalProjectFindById;
  ProjectTeam.find = originalProjectTeamFind;
  ProjectMember.find = originalProjectMemberFind;
  Issue.countDocuments = originalIssueCountDocuments;
  tenantCacheService.invalidateTenantCache = originalInvalidateTenantCache;
  global.fetch = originalFetch;
});

test("createProject reads repositoryOwner from git when both git and repository payloads are sent", async () => {
  const projectId = new mongoose.Types.ObjectId();
  let createdPayload = null;

  Project.exists = async () => null;
  Project.findOne = () => ({
    select: () => ({
      lean: async () => null,
    }),
  });
  Project.create = async (payload) => {
    createdPayload = payload;
    return {
      _id: projectId,
      ...payload,
    };
  };
  Project.findById = () => ({
    populate() {
      return this;
    },
    lean: async () => ({
      _id: projectId,
      name: createdPayload.name,
      workspaceId: createdPayload.workspaceId,
      tenantId: createdPayload.tenantId,
      git: createdPayload.git,
      repository: createdPayload.repository,
      attachedTeams: [],
      teamIds: [],
      teams: [],
    }),
  });
  ProjectTeam.find = () => ({
    sort: () => ({
      lean: async () => [],
    }),
  });
  ProjectMember.find = () => ({
    populate: () => ({
      sort: () => ({
        lean: async () => [],
      }),
    }),
  });
  Issue.countDocuments = async () => 0;

  global.fetch = async (url) => {
    const target = String(url);

    if (target.endsWith("/repos/PirnavAdmin/ARPPB")) {
      return new Response(
        JSON.stringify({
          permissions: { admin: true },
          pushed_at: "2026-11-11T05:00:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (target.endsWith("/repos/PirnavAdmin/ARPPB/branches/main")) {
      return new Response(
        JSON.stringify({
          commit: { sha: "abc1234", commit: { message: "Initial commit" } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (target.includes("/repos/PirnavAdmin/ARPPB/commits/abc1234")) {
      return new Response(
        JSON.stringify({
          sha: "abc1234",
          commit: { message: "Initial commit", author: { name: "PirnavAdmin" } },
          files: [],
          stats: { additions: 1, deletions: 0 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (target.includes("/repos/PirnavAdmin/ARPPB/commits?")) {
      return new Response(
        JSON.stringify([
          {
            sha: "abc1234",
            commit: { message: "Initial commit", author: { name: "PirnavAdmin" } },
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (target.endsWith("/repos/PirnavAdmin/ARPPB/hooks")) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    throw new Error(`Unexpected fetch URL: ${target}`);
  };

  const res = await invokeCreateProject({
    name: "ARPPB Project",
    description: "Project created with Git config",
    deliveryModules: [{ name: "Login" }],
    git: {
      enabled: true,
      provider: "GitHub",
      repositoryOwner: "PirnavAdmin",
      repositoryName: "ARPPB",
      repositoryUrl: "https://github.com/PirnavAdmin/ARPPB.git",
      defaultBranch: "main",
      token: "ghp_test_token",
      webhookEndpoint: "https://www.pluxcode.com/api/webhooks/github",
      webhookSecret: "cc_p9l1a30w",
      webhookEvents: ["push", "pull_request"],
    },
    repository: {
      enabled: true,
      provider: "GitHub",
      name: "ARPPB",
      url: "https://github.com/PirnavAdmin/ARPPB.git",
      defaultBranch: "main",
      webhookEnabled: true,
      webhookEndpoint: "https://www.pluxcode.com/api/webhooks/github",
      webhookSecret: "cc_p9l1a30w",
      repositoryIdentifier: "PirnavAdmin/ARPPB",
    },
  });

  assert.equal(res.statusCode, 201);
  assert.equal(createdPayload.git.repositoryOwner, "PirnavAdmin");
  assert.equal(createdPayload.git.repositoryName, "ARPPB");
  assert.equal(createdPayload.git.tokenConfigured, true);
  assert.equal(createdPayload.repository.repositoryIdentifier, "PirnavAdmin/ARPPB");
});

test("createProject rejects missing git.repositoryOwner even when repository is also present", async () => {
  Project.exists = async () => null;

  await assert.rejects(
    () =>
      invokeCreateProject({
        name: "Invalid Git Project",
        deliveryModules: [{ name: "Login" }],
        git: {
          provider: "GitHub",
          repositoryOwner: "",
          repositoryName: "ARPPB",
          repositoryUrl: "https://github.com/PirnavAdmin/ARPPB.git",
          defaultBranch: "main",
          token: "ghp_test_token",
        },
        repository: {
          provider: "GitHub",
          name: "ARPPB",
          url: "https://github.com/PirnavAdmin/ARPPB.git",
          defaultBranch: "main",
        },
      }),
    /Repository owner is required/
  );
});

test("createProject allows optional repository payload when git is omitted", async () => {
  const projectId = new mongoose.Types.ObjectId();
  let createdPayload = null;

  Project.exists = async () => null;
  Project.findOne = () => ({
    select: () => ({
      lean: async () => null,
    }),
  });
  Project.create = async (payload) => {
    createdPayload = payload;
    return {
      _id: projectId,
      ...payload,
    };
  };
  Project.findById = () => ({
    populate() {
      return this;
    },
    lean: async () => ({
      _id: projectId,
      name: createdPayload.name,
      workspaceId: createdPayload.workspaceId,
      tenantId: createdPayload.tenantId,
      git: createdPayload.git,
      repository: createdPayload.repository,
      attachedTeams: [],
      teamIds: [],
      teams: [],
    }),
  });
  ProjectTeam.find = () => ({
    sort: () => ({
      lean: async () => [],
    }),
  });
  ProjectMember.find = () => ({
    populate: () => ({
      sort: () => ({
        lean: async () => [],
      }),
    }),
  });
  Issue.countDocuments = async () => 0;

  const res = await invokeCreateProject({
    name: "No Git Project",
    deliveryModules: [{ name: "Login" }],
    repository: {
      enabled: true,
      provider: "GitHub",
      name: "",
      url: "",
      defaultBranch: "main",
      webhookEnabled: true,
      webhookEndpoint: "https://www.pluxcode.com/api/webhooks/github",
      webhookSecret: "cc_p9l1a30w",
      repositoryIdentifier: "",
    },
  });

  assert.equal(res.statusCode, 201);
  assert.equal(createdPayload.repository.name, "");
  assert.equal(createdPayload.git.enabled, false);
});

const stubProjectCreateWithoutGitHubCalls = () => {
  const projectId = new mongoose.Types.ObjectId();
  let createdPayload = null;
  let fetchCalled = false;

  Project.exists = async () => null;
  Project.findOne = () => ({
    select: () => ({
      lean: async () => null,
    }),
  });
  Project.create = async (payload) => {
    createdPayload = payload;
    return {
      _id: projectId,
      ...payload,
    };
  };
  Project.findById = () => ({
    populate() {
      return this;
    },
    lean: async () => ({
      _id: projectId,
      name: createdPayload.name,
      workspaceId: createdPayload.workspaceId,
      tenantId: createdPayload.tenantId,
      git: createdPayload.git,
      repository: createdPayload.repository,
      attachedTeams: [],
      teamIds: [],
      teams: [],
    }),
  });
  ProjectTeam.find = () => ({
    sort: () => ({
      lean: async () => [],
    }),
  });
  ProjectMember.find = () => ({
    populate: () => ({
      sort: () => ({
        lean: async () => [],
      }),
    }),
  });
  Issue.countDocuments = async () => 0;
  global.fetch = async () => {
    fetchCalled = true;
    throw new Error("GitHub API should not be called when Git configuration is skipped");
  };

  return {
    getCreatedPayload: () => createdPayload,
    wasFetchCalled: () => fetchCalled,
  };
};

for (const testCase of [
  {
    name: "createProject succeeds with git.enabled=false and omits repository verification",
    git: { enabled: false },
  },
  {
    name: "createProject ignores autofilled token when git.enabled=false",
    git: { enabled: false, token: "autofilled-password" },
  },
  {
    name: "createProject succeeds with an empty git object and persists git.enabled=false",
    git: {},
  },
  {
    name: "createProject skips validation when git.enabled=true but all git inputs are empty",
    git: {
      enabled: true,
      repositoryOwner: "",
      repositoryName: "",
      repositoryUrl: "",
      token: "",
    },
  },
]) {
  test(testCase.name, async () => {
    const tracker = stubProjectCreateWithoutGitHubCalls();

    const res = await invokeCreateProject({
      name: `Optional Git Project - ${testCase.name}`,
      deliveryModules: [{ name: "Login" }],
      git: testCase.git,
    });

    const createdPayload = tracker.getCreatedPayload();
    assert.equal(res.statusCode, 201);
    assert.equal(tracker.wasFetchCalled(), false);
    assert.equal(createdPayload.git.enabled, false);
    assert.equal(createdPayload.repository.enabled, false);
    assert.equal(createdPayload.repository.webhookEnabled, false);
  });
}

const stubGitHubRepoSyncResponses = ({ owner, repo, branch = "main", commitSha, message }) => {
  global.fetch = async (url) => {
    const target = String(url);

    if (target.endsWith(`/repos/${owner}/${repo}`)) {
      return new Response(
        JSON.stringify({
          permissions: { admin: true },
          pushed_at: "2026-12-21T10:00:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (target.endsWith(`/repos/${owner}/${repo}/branches/${branch}`)) {
      return new Response(
        JSON.stringify({
          commit: {
            sha: commitSha,
            commit: { message, author: { date: "2026-12-21T10:00:00Z" } },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (target.includes(`/repos/${owner}/${repo}/commits/${commitSha}`)) {
      return new Response(
        JSON.stringify({
          sha: commitSha,
          commit: { message, author: { name: owner, date: "2026-12-21T10:00:00Z" } },
          files: [{ filename: "src/app.js" }],
          stats: { additions: 5, deletions: 2 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (target.includes(`/repos/${owner}/${repo}/commits?`)) {
      return new Response(
        JSON.stringify([
          {
            sha: commitSha,
            commit: { message, author: { name: owner, date: "2026-12-21T10:00:00Z" } },
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (target.endsWith(`/repos/${owner}/${repo}/hooks`)) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    throw new Error(`Unexpected fetch URL: ${target}`);
  };
};

const invokeSyncProjectGit = async ({ projectDoc, nextCommitSha, nextMessage }) => {
  stubGitHubRepoSyncResponses({
    owner: projectDoc.git.repositoryOwner,
    repo: projectDoc.git.repositoryName,
    branch: projectDoc.git.defaultBranch,
    commitSha: nextCommitSha,
    message: nextMessage,
  });

  Project.findOne = () => ({
    select: async () => projectDoc,
  });
  Project.findById = () => ({
    populate() {
      return this;
    },
    lean: async () => ({
      ...projectDoc,
      attachedTeams: [],
      teamIds: [],
      teams: [],
    }),
  });
  ProjectTeam.find = () => ({
    sort: () => ({
      lean: async () => [],
    }),
  });
  ProjectMember.find = () => ({
    populate: () => ({
      sort: () => ({
        lean: async () => [],
      }),
    }),
  });
  Issue.countDocuments = async () => 0;

  const req = {
    params: { id: String(projectDoc._id) },
    user: {
      _id: "admin-1",
      name: "Admin User",
      email: "admin@example.com",
      role: "Admin",
      workspaceId: projectDoc.workspaceId,
      tenantId: projectDoc.tenantId,
    },
  };
  const res = createResponse();

  await syncProjectGitRepository(req, res, (error) => {
    if (error) {
      throw error;
    }
  });

  return res;
};

test("syncProjectGitRepository resets carried-over aiReview when the commit SHA changes", async () => {
  const projectId = new mongoose.Types.ObjectId();
  const previousReview = {
    status: "COMPLETED",
    score: 85,
    rating: "Good",
    summary: "Previous commit looked good.",
    findings: [{ severity: "HIGH", title: "Previous commit finding" }],
  };
  const projectDoc = {
    _id: projectId,
    name: "PickNbook",
    workspaceId: "workspace-1",
    tenantId: "TENANT_001",
    git: {
      enabled: true,
      provider: "GitHub",
      repositoryOwner: "PirnavAdmin",
      repositoryName: "PickNbook",
      repositoryUrl: "https://github.com/PirnavAdmin/PickNbook.git",
      defaultBranch: "main",
      encryptedToken: encryptGitToken("ghp_test_token_123"),
      tokenConfigured: true,
      auditLog: [],
    },
    latestGitActivity: {
      commitSha: "old-sha-111",
      commitMessage: "Previous commit",
      branch: "main",
      pushedAt: new Date("2026-12-20T10:00:00Z"),
      aiReview: previousReview,
    },
    gitActivityHistory: [
      {
        commitSha: "old-sha-111",
        commitMessage: "Previous commit",
        branch: "main",
        pushedAt: new Date("2026-12-20T10:00:00Z"),
        aiReview: previousReview,
      },
    ],
    save: async () => {},
  };

  const res = await invokeSyncProjectGit({
    projectDoc,
    nextCommitSha: "new-sha-222",
    nextMessage: "Brand new commit",
  });

  assert.equal(res.statusCode, 200);
  assert.equal(projectDoc.latestGitActivity.commitSha, "new-sha-222");
  assert.equal(projectDoc.latestGitActivity.aiReview.status, "NOT_REVIEWED");
  assert.equal(projectDoc.latestGitActivity.aiReview.score, null);
  assert.deepEqual(projectDoc.latestGitActivity.aiReview.findings, []);
  assert.equal(projectDoc.gitActivityHistory[0].commitSha, "new-sha-222");
  assert.equal(projectDoc.gitActivityHistory[0].aiReview.status, "NOT_REVIEWED");
  assert.equal(projectDoc.gitActivityHistory[0].aiReview.score, null);
  assert.deepEqual(projectDoc.gitActivityHistory[0].aiReview.findings, []);
  assert.equal(projectDoc.gitActivityHistory[1].commitSha, "old-sha-111");
  assert.equal(projectDoc.gitActivityHistory[1].aiReview.score, 85);
});

test("syncProjectGitRepository preserves existing aiReview findings and score when commit SHA is unchanged", async () => {
  const projectId = new mongoose.Types.ObjectId();
  const existingReview = {
    status: "COMPLETED",
    score: 91,
    rating: "Good",
    summary: "Solid implementation.",
    findings: [{ severity: "MEDIUM", title: "Add edge-case guard" }],
  };
  const projectDoc = {
    _id: projectId,
    name: "PickNbook",
    workspaceId: "workspace-1",
    tenantId: "TENANT_001",
    git: {
      enabled: true,
      provider: "GitHub",
      repositoryOwner: "PirnavAdmin",
      repositoryName: "PickNbook",
      repositoryUrl: "https://github.com/PirnavAdmin/PickNbook.git",
      defaultBranch: "main",
      encryptedToken: encryptGitToken("ghp_test_token_123"),
      tokenConfigured: true,
      auditLog: [],
    },
    latestGitActivity: {
      commitSha: "same-sha-111",
      commitMessage: "Existing commit",
      branch: "main",
      pushedAt: new Date("2026-12-21T10:00:00Z"),
      aiReview: existingReview,
    },
    gitActivityHistory: [
      {
        commitSha: "same-sha-111",
        commitMessage: "Existing commit",
        branch: "main",
        pushedAt: new Date("2026-12-21T10:00:00Z"),
        aiReview: existingReview,
      },
    ],
    save: async () => {},
  };

  const res = await invokeSyncProjectGit({
    projectDoc,
    nextCommitSha: "same-sha-111",
    nextMessage: "Existing commit",
  });

  assert.equal(res.statusCode, 200);
  assert.equal(projectDoc.latestGitActivity.commitSha, "same-sha-111");
  assert.equal(projectDoc.latestGitActivity.aiReview.status, "COMPLETED");
  assert.equal(projectDoc.latestGitActivity.aiReview.score, 91);
  assert.deepEqual(projectDoc.latestGitActivity.aiReview.findings, existingReview.findings);
  assert.equal(projectDoc.gitActivityHistory[0].aiReview.status, "COMPLETED");
  assert.equal(projectDoc.gitActivityHistory[0].aiReview.score, 91);
  assert.deepEqual(projectDoc.gitActivityHistory[0].aiReview.findings, existingReview.findings);
});

test("GitHub push webhook resets aiReview on new commits without inheriting prior score or findings", async () => {
  const projectId = new mongoose.Types.ObjectId();
  const projectDoc = {
    _id: projectId,
    name: "PickNbook",
    workspaceId: "workspace-1",
    tenantId: "TENANT_001",
    git: {
      enabled: true,
      provider: "GitHub",
      repositoryOwner: "PirnavAdmin",
      repositoryName: "PickNbook",
      defaultBranch: "main",
      auditLog: [],
    },
    latestGitActivity: {
      commitSha: "old-webhook-sha",
      commitMessage: "Old commit",
      aiReview: {
        status: "COMPLETED",
        score: 85,
        findings: [{ severity: "HIGH", title: "Old finding" }],
      },
    },
    gitActivityHistory: [],
    save: async () => {},
  };

  Project.findOne = () => ({
    select: async () => projectDoc,
  });
  ProjectMember.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });
  ProjectTeam.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });
  tenantCacheService.invalidateTenantCache = async () => {};

  const postGithubLayer = webhookRouter.stack.find(
    (layer) => layer.route?.path === "/github" && layer.route?.methods?.post
  );
  assert.ok(postGithubLayer);

  const req = {
    get(header) {
      const key = String(header || "").toLowerCase();
      if (key === "x-github-event") return "push";
      if (key === "x-github-delivery") return "delivery-1";
      return "";
    },
    app: { get: () => null },
    body: {
      ref: "refs/heads/main",
      after: "new-webhook-sha",
      repository: {
        name: "PickNbook",
        full_name: "PirnavAdmin/PickNbook",
        owner: { login: "PirnavAdmin" },
      },
      pusher: { name: "Admin" },
      head_commit: {
        id: "new-webhook-sha",
        message: "New webhook commit",
        timestamp: "2026-12-21T11:00:00Z",
        added: ["src/new.js"],
      },
      commits: [
        {
          id: "new-webhook-sha",
          message: "New webhook commit",
          timestamp: "2026-12-21T11:00:00Z",
          added: ["src/new.js"],
        },
      ],
    },
  };
  const res = createResponse();

  await postGithubLayer.route.stack[0].handle(req, res, (error) => {
    if (error) {
      throw error;
    }
  });

  assert.equal(res.statusCode, 200);
  assert.equal(projectDoc.latestGitActivity.commitSha, "new-webhook-sha");
  assert.deepEqual(projectDoc.latestGitActivity.aiReview, {
    status: "NOT_REVIEWED",
    score: null,
    findings: [],
  });
  assert.equal(projectDoc.gitActivityHistory[0].commitSha, "new-webhook-sha");
  assert.deepEqual(projectDoc.gitActivityHistory[0].aiReview, {
    status: "NOT_REVIEWED",
    score: null,
    findings: [],
  });
});
