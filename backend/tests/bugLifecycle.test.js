const test = require("node:test");
const assert = require("node:assert/strict");

const {
  BUG_LIFECYCLE_STATUS,
  BUG_STATUS,
  getBugLifecycleStatus,
} = require("../utils/bugLifecycle");
const { serializeIssue } = require("../utils/issuePresentation");

test("getBugLifecycleStatus preserves REJECTED instead of falling back to REPORTED", () => {
  assert.equal(BUG_LIFECYCLE_STATUS.REJECTED, "REJECTED");
  assert.equal(getBugLifecycleStatus(BUG_STATUS.REJECTED), BUG_LIFECYCLE_STATUS.REJECTED);
  assert.equal(getBugLifecycleStatus("rejected"), BUG_LIFECYCLE_STATUS.REJECTED);
});

test("serializeIssue returns bugLifecycleStatus REJECTED for rejected bugs", () => {
  const serialized = serializeIssue({
    _id: "bug-1",
    type: "Bug",
    status: BUG_STATUS.REJECTED,
    assignee: "dev-1",
    projectId: { _id: "project-1", name: "CMS" },
    bugDetails: {
      developerLead: "dev-1",
      rejectionReason: "Cannot reproduce on current build",
    },
  });

  assert.equal(serialized.status, BUG_STATUS.REJECTED);
  assert.equal(serialized.bugLifecycleStatus, BUG_LIFECYCLE_STATUS.REJECTED);
});
