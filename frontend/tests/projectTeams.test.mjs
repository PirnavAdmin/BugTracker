import test from "node:test";
import assert from "node:assert/strict";

import {
  getProjectTeamMembers,
  getProjectTeams,
  isActiveProject,
  isUserAssignedToProject,
  isUserMemberOfTeam,
} from "../src/lib/project-teams.js";

test("getProjectTeams falls back to attachedTeams when teams are not present", () => {
  const teams = getProjectTeams({
    attachedTeams: [
      { _id: "team-qa", name: "Q/A team" },
      { _id: "team-dev", name: "dev-1" },
    ],
  });

  assert.deepEqual(
    teams.map((team) => team.name),
    ["dev-1", "Q/A team"]
  );
});

test("getProjectTeamMembers includes direct project members for task assignment", () => {
  const members = getProjectTeamMembers(
    {
      teams: [
        {
          _id: "team-dev",
          name: "Developers",
          members: [{ _id: "user-team", name: "Team Member", role: "Developer" }],
        },
      ],
      projectMembers: [
        {
          _id: "membership-1",
          role: "Developer",
          user: {
            _id: "user-project",
            name: "Project Member",
            role: "Developer",
          },
        },
      ],
    },
    "team-dev"
  );

  assert.deepEqual(
    members.map((member) => member.name),
    ["Project Member", "Team Member"]
  );
});

test("isActiveProject excludes completed and archived projects for all users", () => {
  assert.equal(isActiveProject({ _id: "p1", status: "Active", isCompleted: false }), true);
  assert.equal(isActiveProject({ _id: "p2", status: "On Hold", isCompleted: false }), true);
  assert.equal(isActiveProject({ _id: "p3", status: "Completed", isCompleted: false }), false);
  assert.equal(isActiveProject({ _id: "p4", status: "Active", isCompleted: true }), false);
  assert.equal(isActiveProject({ _id: "p5", status: "Archived" }), false);
  assert.equal(isActiveProject(null), false);
});

test("isUserAssignedToProject scopes strictly to membership, leadership, or open assigned issues for any user", () => {
  const projectA = {
    _id: "proj-a",
    teamLead: { _id: "lead-1" },
    teams: [{ _id: "t1", lead: "team-lead-2", members: [{ _id: "dev-1" }] }],
    projectMembers: [{ user: { _id: "qa-1" } }],
  };
  const projectB = {
    _id: "proj-b",
    createdBy: "manager-1",
    teams: [{ _id: "t2", members: [{ _id: "dev-2" }] }],
  };

  assert.equal(isUserAssignedToProject(projectA, "dev-1"), true);
  assert.equal(isUserAssignedToProject(projectA, "qa-1"), true);
  assert.equal(isUserAssignedToProject(projectA, "lead-1"), true);
  assert.equal(isUserAssignedToProject(projectA, "team-lead-2"), true);
  assert.equal(isUserAssignedToProject(projectB, "dev-1"), false);
  assert.equal(isUserAssignedToProject(projectB, "manager-1"), true);
  assert.equal(
    isUserAssignedToProject(projectB, "manager-1", new Set(), {
      includeCreatedBy: false,
    }),
    false
  );
  assert.equal(
    isUserAssignedToProject(projectB, "dev-1", new Set(["proj-b"])),
    true
  );
});

test("isUserMemberOfTeam returns true only when user belongs to or leads the team", () => {
  const team = {
    _id: "team-1",
    lead: { _id: "lead-1" },
    members: [{ _id: "mgr-1", name: "Manager" }, { user: { _id: "dev-1" } }],
  };

  assert.equal(isUserMemberOfTeam(team, "mgr-1"), true);
  assert.equal(isUserMemberOfTeam(team, "dev-1"), true);
  assert.equal(isUserMemberOfTeam(team, "lead-1"), true);
  assert.equal(isUserMemberOfTeam(team, "mgr-outside"), false);
  assert.equal(isUserMemberOfTeam(null, "mgr-1"), false);
});
