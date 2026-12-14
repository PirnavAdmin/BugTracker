const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { tenantCacheInvalidation } = require("../middleware/tenantCache");
const {
  getTeams,
  getTeamById,
  createTeam,
  updateTeam,
  addTeamMember,
  removeTeamMember,
  deleteTeam,
} = require("../controllers/teamController");

const TEAM_CACHE_RESOURCES = ["projects", "dashboard", "tasks", "bugs"];

const router = express.Router();

router.get("/", protect, getTeams);
router.post("/", protect, tenantCacheInvalidation(TEAM_CACHE_RESOURCES), createTeam);
router.get("/:id", protect, getTeamById);
router.put("/:id", protect, tenantCacheInvalidation(TEAM_CACHE_RESOURCES), updateTeam);
router.post("/:id/members", protect, tenantCacheInvalidation(TEAM_CACHE_RESOURCES), addTeamMember);
router.delete("/:id/members/:userId", protect, tenantCacheInvalidation(TEAM_CACHE_RESOURCES), removeTeamMember);
router.delete("/:id", protect, tenantCacheInvalidation(TEAM_CACHE_RESOURCES), deleteTeam);

module.exports = router;
