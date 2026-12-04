const asyncHandler = require("../utils/asyncHandler");
const { hasTesterAccess, hasWorkspaceMailAccess, ROLE_MANAGER } = require("../utils/roles");

const mailSettingsAccess = asyncHandler(async (req, res, next) => {
  if (!req.user) {
    res.status(401);
    throw new Error("Unauthorized");
  }

  if (
    req.user.role === ROLE_MANAGER ||
    (!hasWorkspaceMailAccess(req.user.role) && !hasTesterAccess(req.user.role))
  ) {
    res.status(403);
    throw new Error("Admin, team lead, Q/A lead, or tester access required");
  }

  next();
});

module.exports = mailSettingsAccess;
