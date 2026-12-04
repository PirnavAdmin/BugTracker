import test from "node:test";
import assert from "node:assert/strict";
import {
  BUG_LIFECYCLE_STATUS,
  ISSUE_STATUS,
  groupBugsByLifecycle,
  normalizeBugLifecycleStatus,
  normalizeBugStatusForIssue,
} from "../src/lib/issues.js";

test("normalizeBugLifecycleStatus and normalizeBugStatusForIssue preserve REJECTED", () => {
  const rejectedBug = {
    _id: "bug-1",
    type: "Bug",
    status: ISSUE_STATUS.REJECTED,
    bugLifecycleStatus: BUG_LIFECYCLE_STATUS.REJECTED,
  };

  assert.equal(normalizeBugLifecycleStatus(rejectedBug), BUG_LIFECYCLE_STATUS.REJECTED);
  assert.equal(normalizeBugStatusForIssue(rejectedBug), ISSUE_STATUS.REJECTED);

  const staleLifecycleBug = {
    _id: "bug-2",
    type: "Bug",
    status: ISSUE_STATUS.REJECTED,
    bugLifecycleStatus: BUG_LIFECYCLE_STATUS.REPORTED,
  };

  assert.equal(normalizeBugLifecycleStatus(staleLifecycleBug), BUG_LIFECYCLE_STATUS.REJECTED);
  assert.equal(normalizeBugStatusForIssue(staleLifecycleBug), ISSUE_STATUS.REJECTED);
});

test("groupBugsByLifecycle places rejected bugs in the rejected column", () => {
  const grouped = groupBugsByLifecycle([
    {
      _id: "bug-1",
      type: "Bug",
      status: ISSUE_STATUS.REJECTED,
      bugLifecycleStatus: BUG_LIFECYCLE_STATUS.REJECTED,
    },
    {
      _id: "bug-2",
      type: "Bug",
      status: ISSUE_STATUS.NEW,
      bugLifecycleStatus: BUG_LIFECYCLE_STATUS.REPORTED,
    },
  ]);

  assert.equal(grouped.rejected.length, 1);
  assert.equal(grouped.rejected[0]._id, "bug-1");
  assert.equal(grouped.reported.length, 1);
  assert.equal(grouped.reported[0]._id, "bug-2");
});
