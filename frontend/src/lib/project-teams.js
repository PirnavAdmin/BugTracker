const normalizeLabel = (value = "") => value.trim().toLowerCase();

export const resolveProjectId = (project) =>
  String(project?._id || project || "");

export const resolveTeamId = (team) => String(team?._id || team || "");

export const resolveUserId = (user) => String(user?._id || user?.id || user || "");

export const isActiveProject = (project) => {
  if (!project || project.isCompleted) {
    return false;
  }

  const normalizedStatus = String(project.status || "Active").trim().toLowerCase();
  return !["completed", "archived"].includes(normalizedStatus);
};

export const isUserAssignedToProject = (
  project,
  userId,
  openAssignedProjectIds = new Set(),
  { includeCreatedBy = true } = {}
) => {
  if (!project || !userId) {
    return false;
  }

  const normalizedUserId = String(userId);
  const leadFields = [
    ...(includeCreatedBy ? [project.createdBy] : []),
    project.manager,
    project.projectManager,
    project.teamLead,
    project.qaLead,
  ];

  if (leadFields.some((entry) => resolveUserId(entry) === normalizedUserId)) {
    return true;
  }

  if (
    Array.isArray(project.members) &&
    project.members.some((member) => resolveUserId(member) === normalizedUserId)
  ) {
    return true;
  }

  if (
    Array.isArray(project.projectMembers) &&
    project.projectMembers.some(
      (member) => resolveUserId(member?.user || member?.userId || member) === normalizedUserId
    )
  ) {
    return true;
  }

  if (
    Array.isArray(project.teams) &&
    project.teams.some(
      (team) =>
        resolveUserId(team?.lead) === normalizedUserId ||
        (Array.isArray(team?.members) &&
          team.members.some(
            (member) => resolveUserId(member?.user || member?.userId || member) === normalizedUserId
          ))
    )
  ) {
    return true;
  }

  return openAssignedProjectIds.has(resolveProjectId(project));
};

/** Checks whether a user belongs to a workspace team directly or as team lead. */
export const isUserMemberOfTeam = (team, userId) => {
  if (!team || !userId) {
    return false;
  }

  const normalizedUserId = String(userId);
  if (resolveUserId(team.lead) === normalizedUserId) {
    return true;
  }

  return (
    Array.isArray(team.members) &&
    team.members.some(
      (member) => resolveUserId(member?.user || member?.userId || member) === normalizedUserId
    )
  );
};

export const sortByName = (items = []) =>
  [...items].sort((left, right) =>
    normalizeLabel(left?.name || "").localeCompare(normalizeLabel(right?.name || ""))
  );

export const findProjectById = (projects = [], projectId = "") =>
  projects.find((project) => resolveProjectId(project) === String(projectId)) || null;

export const getProjectTeams = (project) => {
  if (Array.isArray(project?.teams) && project.teams.length) {
    return sortByName(project.teams);
  }

  if (Array.isArray(project?.attachedTeams) && project.attachedTeams.length) {
    return sortByName(project.attachedTeams);
  }

  return sortByName(project?.teamIds || []);
};

export const getProjectMembers = (project) => {
  const uniqueMembers = new Map();

  (project?.members || []).forEach((member) => {
    const memberId = resolveUserId(member);

    if (!memberId || uniqueMembers.has(memberId)) {
      return;
    }

    uniqueMembers.set(memberId, member);
  });

  return sortByName(Array.from(uniqueMembers.values()));
};

const getDirectProjectMembers = (project) => {
  const uniqueMembers = new Map();

  (project?.projectMembers || []).forEach((member) => {
    const user = member?.user || member?.userId || member;
    const memberId = resolveUserId(user);

    if (!memberId || uniqueMembers.has(memberId)) {
      return;
    }

    uniqueMembers.set(memberId, {
      ...user,
      projectRole: member?.role || user?.projectRole || user?.role || "",
      membershipSource: "project",
      membershipId: member?._id || user?.membershipId || "",
    });
  });

  return Array.from(uniqueMembers.values());
};

const getProjectLeadershipMembers = (project) => {
  const uniqueMembers = new Map();

  [
    project?.manager,
    project?.projectManager,
    project?.teamLead,
    project?.qaLead,
  ].forEach((member) => {
    const memberId = resolveUserId(member);

    if (!memberId || uniqueMembers.has(memberId)) {
      return;
    }

    uniqueMembers.set(memberId, {
      ...member,
      membershipSource: "project-leadership",
    });
  });

  return Array.from(uniqueMembers.values());
};

export const findProjectTeamById = (project, teamId = "") =>
  getProjectTeams(project).find((team) => resolveTeamId(team) === String(teamId)) || null;

export const getProjectTeamMembers = (project, teamId = "") => {
  const team = findProjectTeamById(project, teamId);

  const uniqueMembers = new Map();

  (team?.members || []).forEach((member) => {
    const memberId = resolveUserId(member);

    if (!memberId || uniqueMembers.has(memberId)) {
      return;
    }

    uniqueMembers.set(memberId, member);
  });

  getDirectProjectMembers(project).forEach((member) => {
    const memberId = resolveUserId(member);

    if (!memberId || uniqueMembers.has(memberId)) {
      return;
    }

    uniqueMembers.set(memberId, member);
  });

  getProjectLeadershipMembers(project).forEach((member) => {
    const memberId = resolveUserId(member);

    if (!memberId || uniqueMembers.has(memberId)) {
      return;
    }

    uniqueMembers.set(memberId, member);
  });

  return sortByName(Array.from(uniqueMembers.values()));
};
