import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Select, { components as selectComponents } from "react-select";
import { LoaderCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  BUG_PRIORITY_OPTIONS,
  ISSUE_STATUS,
  ISSUE_TYPE_OPTIONS,
  getIssueDisplayKey,
  getSprintLifecycleState,
  isSprintLocked,
  resolveIssueProjectId,
} from "@/lib/issues";
import {
  fetchEpics,
  fetchIssues,
  fetchProjectTeams,
  fetchSprints,
  generateWorkItemDescription,
  logTeamSelectionDebug,
} from "@/lib/api";
import {
  findProjectById,
  getProjectMembers,
  getProjectTeamMembers,
  getProjectTeams,
  resolveProjectId,
  resolveTeamId,
  resolveUserId,
} from "@/lib/project-teams";
import {
  hasAdminPanelAccess,
  hasTaskStoryLeadAccess,
  ROLE_DEVELOPER,
  ROLE_MANAGER,
  ROLE_QA_LEAD,
  ROLE_TEAM_LEAD,
  ROLE_TESTER,
} from "@/lib/roles";
import { formatDate, getInitials } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";

const ISSUE_TYPES = ISSUE_TYPE_OPTIONS;
const ISSUE_PRIORITIES = ["Low", "Medium", "High", "Critical"];
const SELECT_MENU_MAX_HEIGHT = 220;
const PROJECT_COLOR_PALETTE = [
  { accent: "#2563eb", soft: "#dbeafe", border: "#bfdbfe" },
  { accent: "#7c3aed", soft: "#ede9fe", border: "#ddd6fe" },
  { accent: "#0891b2", soft: "#cffafe", border: "#a5f3fc" },
  { accent: "#ea580c", soft: "#ffedd5", border: "#fed7aa" },
  { accent: "#16a34a", soft: "#dcfce7", border: "#bbf7d0" },
  { accent: "#db2777", soft: "#fce7f3", border: "#fbcfe8" },
];

const resolveProjectSelection = (defaultProjectId, projects = []) => {
  if (String(defaultProjectId || "").toLowerCase() === "all") {
    return "";
  }

  if (
    defaultProjectId &&
    defaultProjectId !== "all" &&
    findProjectById(projects, defaultProjectId)
  ) {
    return String(defaultProjectId);
  }

  return resolveProjectId(projects[0]);
};

const resolveTeamSelection = (teams = [], defaultTeamId = "") => {
  const projectTeams = getProjectTeams({ teams });

  if (
    defaultTeamId &&
    defaultTeamId !== "all" &&
    projectTeams.some((team) => resolveTeamId(team) === String(defaultTeamId))
  ) {
    return String(defaultTeamId);
  }

  return resolveTeamId(projectTeams[0]);
};

const buildInitialState = ({
  projects,
  defaultProjectId,
  defaultTeamId,
  defaultType,
  defaultParentStoryId = "",
}) => {
  const projectId = resolveProjectSelection(defaultProjectId, projects);
  const project = findProjectById(projects, projectId);
  const isBug = defaultType === "Bug";

  return {
    title: "",
    description: "",
    projectId,
    teamId: resolveTeamSelection(getProjectTeams(project), defaultTeamId),
    assigneeId: "",
    assigneeIds: [],
    priority: isBug ? "High" : "Medium",
    type: defaultType,
    status: isBug ? ISSUE_STATUS.NEW : ISSUE_STATUS.TODO,
    epicId: "",
    sprintId: "",
    dueAt: "",
    dependsOnIssueId: "",
    parentStoryId: defaultParentStoryId,
    storyPoints: "",
    acceptanceCriteria: "",
    definitionOfDone: "",
    labels: "",
    timeEstimateMinutes: "",
    bugDetails: {
      severity: isBug ? "Major" : "",
      testerOwnerId: "",
      developerLeadId: "",
      stepsToReproduce: "",
      expectedResult: "",
      actualResult: "",
    },
  };
};

const formatDependencyOption = (issue) => `${getIssueDisplayKey(issue)} ${issue.title}`;

const hashValue = (value = "") =>
  String(value)
    .split("")
    .reduce((total, character) => total + character.charCodeAt(0), 0);

const getProjectTheme = (project) =>
  PROJECT_COLOR_PALETTE[
    hashValue(project?._id || project?.name || "project") % PROJECT_COLOR_PALETTE.length
  ];

const buildProjectOption = (project) => ({
  value: resolveProjectId(project),
  label: project?.name || "Untitled project",
  project,
  theme: getProjectTheme(project),
});

const buildTeamOption = (team) => ({
  value: resolveTeamId(team),
  label: team?.name || "Unnamed team",
  team,
});

const buildAssigneeOption = (assignee) => ({
  value: resolveUserId(assignee),
  label: assignee?.name || "Unnamed teammate",
  email: assignee?.email || "",
  role: assignee?.role || "",
});

const buildDependencyOption = (issue) => ({
  value: String(issue?._id || ""),
  label: formatDependencyOption(issue),
  issue,
});

const buildEpicOption = (epic) => ({
  value: String(epic?._id || ""),
  label: epic?.name || "Untitled epic",
  color: epic?.color || "#7C3AED",
  epic,
});

const resolveSprintTeamId = (sprint) =>
  String(sprint?.teamId?._id || sprint?.teamId || "");

const buildSprintOption = (sprint) => {
  if (!sprint) {
    return {
      value: "",
      label: "Backlog",
      state: "BACKLOG",
      sprint: null,
    };
  }

  return {
    value: String(sprint?._id || ""),
    label: sprint?.name || "Untitled sprint",
    state: getSprintLifecycleState(sprint) || sprint?.state || sprint?.status || "PLANNED",
    startDate: sprint?.startDate || null,
    endDate: sprint?.endDate || null,
    sprint,
  };
};

const issueSelectStyles = {
  container: (base) => ({
    ...base,
    position: "relative",
    overflow: "visible",
  }),
  control: (base, state) => ({
    ...base,
    minHeight: 48,
    borderRadius: 18,
    borderColor: state.isFocused ? "rgba(59, 130, 246, 0.48)" : "#dbe2ea",
    backgroundColor: state.isDisabled ? "rgba(248, 250, 252, 0.96)" : "#ffffff",
    boxShadow: state.isFocused
      ? "0 0 0 4px rgba(59, 130, 246, 0.12)"
      : "0 1px 2px rgba(15, 23, 42, 0.04)",
    transition: "all 180ms ease",
    "&:hover": {
      borderColor: state.isFocused ? "rgba(59, 130, 246, 0.48)" : "#cbd5e1",
    },
  }),
  valueContainer: (base) => ({
    ...base,
    padding: "4px 14px",
  }),
  input: (base) => ({
    ...base,
    color: "#0f172a",
  }),
  placeholder: (base) => ({
    ...base,
    color: "#94a3b8",
  }),
  indicatorSeparator: () => ({
    display: "none",
  }),
  dropdownIndicator: (base, state) => ({
    ...base,
    color: state.isFocused ? "#2563eb" : "#64748b",
    "&:hover": {
      color: "#2563eb",
    },
  }),
  clearIndicator: (base) => ({
    ...base,
    color: "#94a3b8",
    "&:hover": {
      color: "#475569",
    },
  }),
  menuPortal: (base) => ({
    ...base,
    zIndex: 9999,
    pointerEvents: "auto",
  }),
  menu: (base) => ({
    ...base,
    overflow: "hidden",
    borderRadius: 18,
    border: "1px solid #e2e8f0",
    boxShadow: "0 20px 40px -24px rgba(15, 23, 42, 0.28)",
    zIndex: 9999,
    marginTop: 8,
  }),
  menuList: (base) => ({
    ...base,
    padding: 8,
    maxHeight: SELECT_MENU_MAX_HEIGHT,
    overflowY: "auto",
    overflowX: "hidden",
    overscrollBehavior: "contain",
    scrollBehavior: "smooth",
    scrollbarWidth: "thin",
    WebkitOverflowScrolling: "touch",
  }),
  option: (base, state) => ({
    ...base,
    borderRadius: 14,
    padding: "10px 12px",
    backgroundColor: state.isSelected
      ? "rgba(219, 234, 254, 0.92)"
      : state.isFocused
        ? "rgba(248, 250, 252, 0.96)"
        : "transparent",
    color: "#0f172a",
    cursor: "pointer",
  }),
  singleValue: (base) => ({
    ...base,
    color: "#0f172a",
  }),
  multiValue: (base) => ({
    ...base,
    alignItems: "center",
    maxWidth: "100%",
    borderRadius: 12,
    backgroundColor: "#eff6ff",
    margin: "2px 4px 2px 0",
  }),
  multiValueLabel: (base) => ({
    ...base,
    maxWidth: 150,
    overflow: "hidden",
    padding: "4px 7px 4px 8px",
    color: "#1e3a8a",
    fontSize: 13,
    fontWeight: 600,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  }),
  multiValueRemove: (base) => ({
    ...base,
    alignSelf: "stretch",
    borderRadius: "0 12px 12px 0",
    color: "#64748b",
    ":hover": {
      backgroundColor: "#dbeafe",
      color: "#1d4ed8",
    },
  }),
  noOptionsMessage: (base) => ({
    ...base,
    color: "#64748b",
    padding: "12px 16px",
  }),
};

const formatProjectOptionLabel = (option) => (
  <div className="flex min-w-0 items-center gap-3">
    <span
      className="h-4 w-4 shrink-0 rounded-[5px] border"
      style={{
        backgroundColor: option.theme.soft,
        borderColor: option.theme.border,
        boxShadow: `inset 0 0 0 6px ${option.theme.accent}`,
      }}
    />
    <span className="truncate text-sm font-medium text-slate-900">{option.label}</span>
  </div>
);

const formatTeamOptionLabel = (option) => (
  <div className="min-w-0">
    <p className="truncate text-sm font-medium text-slate-900">{option.label}</p>
  </div>
);

const formatAssigneeOptionLabel = (option, meta = {}) => {
  if (meta.context === "value") {
    return <span className="truncate">{option.label}</span>;
  }

  return (
  <div className="flex min-w-0 items-center gap-3">
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-700">
      {getInitials(option.label)}
    </div>
    <div className="min-w-0">
      <p className="truncate text-sm font-medium text-slate-900">{option.label}</p>
      <p className="truncate text-xs text-slate-500">
        {[option.role, option.email].filter(Boolean).join(" • ")}
      </p>
    </div>
  </div>
  );
};

const formatDependencyLabel = (option) => (
  <div className="min-w-0">
    <p className="truncate text-sm font-medium text-slate-900">{option.label}</p>
  </div>
);

const formatParentStoryOptionLabel = (option) => (
  <div className="min-w-0 py-0.5">
    <p className="truncate text-sm font-semibold text-slate-900">
      {option.issue?.title || option.label}
    </p>
    <p className="truncate text-xs text-slate-500">
      {getIssueDisplayKey(option.issue)}
    </p>
  </div>
);

const formatEpicOptionLabel = (option) => (
  <div className="flex min-w-0 items-center gap-3">
    <span
      className="h-3.5 w-3.5 shrink-0 rounded-full"
      style={{ backgroundColor: option.color }}
    />
    <span className="truncate text-sm font-medium text-slate-900">{option.label}</span>
  </div>
);

const formatSprintOptionLabel = (option) => {
  const dateRange =
    option.startDate && option.endDate
      ? `${formatDate(option.startDate)} - ${formatDate(option.endDate)}`
      : "Dates not set";
  const statusLabel =
    option.state === "ACTIVE"
      ? "Active Sprint"
      : option.state === "PLANNED"
        ? "Upcoming Sprint"
        : "Backlog";

  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-medium text-slate-900">{option.label}</p>
      <p className="truncate text-xs text-slate-500">
        {option.state === "BACKLOG" ? "Backlog" : `${statusLabel} / ${dateRange}`}
      </p>
    </div>
  );
};

const SectionLabel = ({ title, description }) => (
  <div className="space-y-0.5">
    <p className="text-sm font-semibold text-slate-900">{title}</p>
    {description ? <p className="text-sm text-slate-500">{description}</p> : null}
  </div>
);

const ScrollableMenuList = (props) => (
  <selectComponents.MenuList
    {...props}
    innerProps={{
      ...props.innerProps,
      onWheel: (event) => {
        const menuList = event.currentTarget;

        if (menuList.scrollHeight <= menuList.clientHeight) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();
        menuList.scrollTop += event.deltaY;
      },
    }}
  />
);

const baseSelectProps = {
  components: {
    MenuList: ScrollableMenuList,
  },
  // Let react-select open upward when a field is close to the bottom of the
  // create dialog. This keeps the Epic and Sprint options inside the viewport
  // at 100% browser zoom.
  menuPlacement: "auto",
  menuPosition: "absolute",
  menuShouldScrollIntoView: false,
  menuShouldBlockScroll: false,
  closeMenuOnScroll: false,
  captureMenuScroll: true,
  maxMenuHeight: SELECT_MENU_MAX_HEIGHT,
};

const parentStorySelectStyles = {
  ...issueSelectStyles,
  menu: (base) => ({
    ...issueSelectStyles.menu(base),
    marginTop: 6,
  }),
  menuList: (base) => ({
    ...issueSelectStyles.menuList(base),
    padding: 6,
    maxHeight: 240,
  }),
  option: (base, state) => ({
    ...issueSelectStyles.option(base, state),
    padding: "8px 12px",
  }),
};

const IssueCreateDialog = ({
  open,
  onOpenChange,
  projects = [],
  availableIssues = [],
  allowedTypes = ISSUE_TYPES,
  defaultProjectId = "",
  defaultTeamId = "",
  defaultType = "Task",
  defaultParentStoryId = "",
  lockType = false,
  showStoryPoints = false,
  isPending = false,
  onSubmit,
  onUploadAttachment,
}) => {
  const typeOptions = allowedTypes.length ? allowedTypes : ISSUE_TYPES;
  const resolvedDefaultType = typeOptions.includes(defaultType)
    ? defaultType
    : typeOptions[0];
  const [formData, setFormData] = useState(() =>
    buildInitialState({
      projects,
      defaultProjectId,
      defaultTeamId,
      defaultType: resolvedDefaultType,
      defaultParentStoryId,
    })
  );
  const [assignEntireTeam, setAssignEntireTeam] = useState(false);
  const [assignToQueue, setAssignToQueue] = useState(false);
  const [assignToSelf, setAssignToSelf] = useState(false);
  const [isSequenceSubmitting, setIsSequenceSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [aiError, setAiError] = useState("");
  const [isGeneratingDescription, setIsGeneratingDescription] = useState(false);
  const [hasGeneratedDescription, setHasGeneratedDescription] = useState(false);
  const [isReplaceDescriptionConfirmOpen, setIsReplaceDescriptionConfirmOpen] = useState(false);
  const { role, user } = useAuth();
  const canManagePlanningFields = hasAdminPanelAccess(role);
  const currentUserId = resolveUserId(user);

  const projectOptions = useMemo(
    () => [
      {
        value: "all",
        label: "All Projects",
        theme: { accent: "#2563eb", soft: "#dbeafe", border: "#bfdbfe" },
      },
      ...projects.map(buildProjectOption),
    ],
    [projects]
  );

  const selectedProject = useMemo(
    () => findProjectById(projects, formData.projectId),
    [formData.projectId, projects]
  );
  const selectedProjectOption = useMemo(
    () =>
      projectOptions.find((project) =>
        formData.projectId
          ? project.value === String(formData.projectId)
          : project.value === "all"
      ) || null,
    [formData.projectId, projectOptions]
  );
  const selectedProjectId = String(formData.projectId || "");
  const { data: projectTeamsData } = useQuery({
    queryKey: ["project-teams", selectedProjectId],
    queryFn: () => fetchProjectTeams(selectedProjectId),
    enabled: open && Boolean(selectedProjectId),
    refetchOnMount: "always",
  });
  const { data: projectEpicsData = [] } = useQuery({
    queryKey: ["project-epics", selectedProjectId],
    queryFn: () => fetchEpics({ projectId: selectedProjectId }),
    enabled: open && canManagePlanningFields && Boolean(selectedProjectId),
    refetchOnMount: "always",
  });
  const { data: projectSprintsData = [] } = useQuery({
    queryKey: ["project-sprints", selectedProjectId],
    queryFn: () => fetchSprints({ projectId: selectedProjectId }),
    enabled: open && canManagePlanningFields && Boolean(selectedProjectId),
    refetchOnMount: "always",
  });
  const { data: projectStoriesData = [] } = useQuery({
    queryKey: ["project-stories", selectedProjectId],
    queryFn: () => fetchIssues({ projectId: selectedProjectId, type: "Story" }),
    enabled: open && Boolean(selectedProjectId),
    refetchOnMount: "always",
  });
  const selectedProjectTeams = useMemo(
    () => getProjectTeams(selectedProject),
    [selectedProject]
  );
  const useProjectTeamsApi =
    Array.isArray(projectTeamsData) && projectTeamsData.length > 0;
  const projectTeamsSource = useProjectTeamsApi
    ? "project-teams-api"
    : Array.isArray(projectTeamsData)
      ? "projects-api-fallback-empty-project-teams"
      : "projects-api";

  const availableTeams = useMemo(
    () =>
      useProjectTeamsApi
        ? getProjectTeams({ teams: projectTeamsData })
        : selectedProjectTeams,
    [projectTeamsData, selectedProjectTeams, useProjectTeamsApi]
  );
  const selectedProjectWithTeams = useMemo(
    () =>
      selectedProject
        ? {
            ...selectedProject,
            teams: availableTeams,
          }
        : {
            teams: availableTeams,
          },
    [availableTeams, selectedProject]
  );
  const projectMembers = useMemo(
    () => getProjectMembers(selectedProjectWithTeams),
    [selectedProjectWithTeams]
  );
  const teamOptions = useMemo(
    () => availableTeams.map(buildTeamOption),
    [availableTeams]
  );
  const projectMemberOptions = useMemo(
    () => projectMembers.map(buildAssigneeOption),
    [projectMembers]
  );
  const selectedTeamOption = useMemo(
    () => teamOptions.find((team) => team.value === String(formData.teamId)) || null,
    [formData.teamId, teamOptions]
  );

  const availableAssignees = useMemo(
    () => getProjectTeamMembers(selectedProjectWithTeams, formData.teamId),
    [formData.teamId, selectedProjectWithTeams]
  );
  const taskAssignableAssignees = useMemo(
    () => {
      const nonManagerAssignees = availableAssignees.filter(
        (assignee) => assignee.role !== ROLE_MANAGER
      );

      return hasTaskStoryLeadAccess(role) && ["Task", "Sub-task"].includes(formData.type)
        ? nonManagerAssignees.filter((assignee) =>
            [ROLE_DEVELOPER, ROLE_TEAM_LEAD, ROLE_QA_LEAD, ROLE_TESTER].includes(assignee.role)
          )
        : nonManagerAssignees;
    },
    [availableAssignees, formData.type, role]
  );
  const teamWideAssignableAssignees = useMemo(
    () =>
      taskAssignableAssignees.filter((assignee) => {
        if (assignee.role === ROLE_MANAGER) {
          return false;
        }

        return role !== ROLE_MANAGER || !currentUserId
          ? true
          : resolveUserId(assignee) !== String(currentUserId);
      }),
    [currentUserId, role, taskAssignableAssignees]
  );
  const assigneeOptions = useMemo(
    () => taskAssignableAssignees.map(buildAssigneeOption),
    [taskAssignableAssignees]
  );
  const selectedAssigneeOptions = useMemo(
    () =>
      assigneeOptions.filter((assignee) =>
        Array.isArray(formData.assigneeIds)
          ? formData.assigneeIds.includes(assignee.value)
          : false
      ),
    [assigneeOptions, formData.assigneeIds]
  );
  const hasSelectedAssignees = selectedAssigneeOptions.length > 0;

  const dependencyOptions = useMemo(
    () =>
      availableIssues
        .filter(
          (issue) => resolveIssueProjectId(issue) === String(formData.projectId)
        )
        .sort(
          (left, right) =>
            new Date(right.createdAt || 0) - new Date(left.createdAt || 0)
        )
        .map(buildDependencyOption),
    [availableIssues, formData.projectId]
  );
  const selectedDependencyOption = useMemo(
    () =>
      dependencyOptions.find(
        (issue) => issue.value === String(formData.dependsOnIssueId)
      ) || null,
    [dependencyOptions, formData.dependsOnIssueId]
  );
  const storyOptions = useMemo(
    () =>
      [...projectStoriesData, ...availableIssues]
        .filter(
          (issue, index, issues) =>
            issues.findIndex(
              (candidate) => String(candidate._id) === String(issue._id)
            ) === index
        )
        .filter(
          (issue) =>
            issue.type === "Story" &&
            resolveIssueProjectId(issue) === String(formData.projectId)
        )
        .map(buildDependencyOption),
    [availableIssues, formData.projectId, projectStoriesData]
  );
  const selectedStoryOption = useMemo(
    () =>
      storyOptions.find(
        (story) => story.value === String(formData.parentStoryId)
      ) || null,
    [formData.parentStoryId, storyOptions]
  );
  const supportsParentStory = ["Task", "Sub-task", "Bug"].includes(formData.type);
  const activeEpicOptions = useMemo(
    () =>
      (Array.isArray(projectEpicsData) ? projectEpicsData : [])
        .filter((epic) => String(epic?.status || "ACTIVE") !== "ARCHIVED")
        .map(buildEpicOption),
    [projectEpicsData]
  );
  const selectedEpicOption = useMemo(
    () =>
      activeEpicOptions.find((epic) => epic.value === String(formData.epicId)) ||
      null,
    [activeEpicOptions, formData.epicId]
  );
  const sprintOptions = useMemo(() => {
    const assignableSprints = (Array.isArray(projectSprintsData) ? projectSprintsData : [])
      .filter((sprint) => !isSprintLocked(sprint))
      .filter((sprint) => ["ACTIVE", "PLANNED"].includes(getSprintLifecycleState(sprint)))
      .filter((sprint) => {
        const sprintTeamId = resolveSprintTeamId(sprint);

        return !sprintTeamId || !formData.teamId || sprintTeamId === String(formData.teamId);
      })
      .sort((left, right) => {
        const stateDelta =
          (left.state === "ACTIVE" ? 0 : 1) - (right.state === "ACTIVE" ? 0 : 1);

        if (stateDelta !== 0) {
          return stateDelta;
        }

        return new Date(left.startDate || left.createdAt || 0) -
          new Date(right.startDate || right.createdAt || 0);
      });

    return [buildSprintOption(null), ...assignableSprints.map(buildSprintOption)];
  }, [formData.teamId, projectSprintsData]);
  const selectedSprintOption = useMemo(
    () =>
      sprintOptions.find((sprint) => sprint.value === String(formData.sprintId)) ||
      sprintOptions[0],
    [formData.sprintId, sprintOptions]
  );
  const isBugType = formData.type === "Bug";
  const isStoryType = formData.type === "Story";
  const isDeveloperStoryTask =
    role === ROLE_DEVELOPER &&
    Boolean(formData.parentStoryId) &&
    ["Task", "Sub-task"].includes(formData.type);
  const canManagerSelfAssign =
    role === ROLE_MANAGER &&
    Boolean(currentUserId) &&
    ["Task", "Sub-task"].includes(formData.type);
  const supportsDescription = isStoryType || formData.type === "Task" || isBugType;
  const supportsAiDescription = formData.type === "Task" || formData.type === "Sub-task" || isBugType;
  const qaOwnerOptions = useMemo(
    () =>
      projectMemberOptions.filter((option) => option.role === "Tester").length
        ? projectMemberOptions.filter((option) => option.role === "Tester")
        : projectMemberOptions,
    [projectMemberOptions]
  );
  const developerLeadOptions = useMemo(
    () =>
      assigneeOptions.filter((option) => option.role === "Developer").length
        ? assigneeOptions.filter((option) => option.role === "Developer")
        : assigneeOptions,
    [assigneeOptions]
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    logTeamSelectionDebug("Selected project", {
      component: "IssueCreateDialog",
      projectId: selectedProjectId,
      projectName: selectedProject?.name || "",
    });
  }, [open, selectedProject?.name, selectedProjectId]);

  useEffect(() => {
    if (!open) {
      return;
    }

    logTeamSelectionDebug("Filtered teams", {
      component: "IssueCreateDialog",
      projectId: selectedProjectId,
      source: projectTeamsSource,
      teams: availableTeams.map((team) => ({
        id: resolveTeamId(team),
        name: team?.name || "",
        memberCount: team?.memberCount || team?.members?.length || 0,
      })),
    });
  }, [availableTeams, open, projectTeamsSource, selectedProjectId]);

  useEffect(() => {
    if (!open) {
      return;
    }

    setFormData(
      buildInitialState({
        projects,
        defaultProjectId,
        defaultTeamId,
        defaultType: resolvedDefaultType,
        defaultParentStoryId,
      })
    );
    setAssignEntireTeam(false);
    setAssignToQueue(false);
    setAssignToSelf(false);
    setIsSequenceSubmitting(false);
    setError("");
    setAiError("");
    setHasGeneratedDescription(false);
    setIsGeneratingDescription(false);
    setIsReplaceDescriptionConfirmOpen(false);
  }, [
    defaultParentStoryId,
    defaultProjectId,
    defaultTeamId,
    open,
    projects,
    resolvedDefaultType,
  ]);

  const handleGenerateDescription = async ({ forceReplace = false } = {}) => {
    if (isGeneratingDescription) {
      return;
    }

    if (!formData.title.trim()) {
      setAiError("Add a title first to generate a description.");
      return;
    }

    if (formData.description.trim() && !forceReplace) {
      setAiError("");
      setIsReplaceDescriptionConfirmOpen(true);
      return;
    }

    try {
      setAiError("");
      setIsReplaceDescriptionConfirmOpen(false);
      setIsGeneratingDescription(true);

      const response = await generateWorkItemDescription({
        title: formData.title.trim(),
        workItemType: isBugType ? "Bug" : "Task",
        projectName: selectedProject?.name || "",
        priority: formData.priority || "",
      });

      if (!response?.success || typeof response.description !== "string") {
        throw new Error(response?.message || "Unable to generate description. Please try again.");
      }

      setFormData((current) => ({
        ...current,
        description: response.description,
      }));
      setHasGeneratedDescription(true);
    } catch (generationError) {
      setAiError(
        generationError.response?.data?.message ||
          generationError.message ||
          "Unable to generate description. Please try again."
      );
    } finally {
      setIsGeneratingDescription(false);
    }
  };

  useEffect(() => {
    const nextTeamId = availableTeams.some(
      (team) => resolveTeamId(team) === String(formData.teamId)
    )
      ? String(formData.teamId)
      : resolveTeamSelection(availableTeams, defaultTeamId);

    if (nextTeamId === String(formData.teamId || "")) {
      return;
    }

    setFormData((current) => ({
      ...current,
      teamId: nextTeamId,
      assigneeId: assignToSelf && currentUserId ? currentUserId : "",
      assigneeIds: assignToSelf && currentUserId ? [currentUserId] : [],
      sprintId: "",
      bugDetails: {
        ...current.bugDetails,
        testerOwnerId: "",
        developerLeadId: "",
      },
    }));
  }, [assignToSelf, availableTeams, currentUserId, defaultTeamId, formData.teamId]);

  useEffect(() => {
    if (!canManagerSelfAssign && assignToSelf) {
      setAssignToSelf(false);
      return;
    }

    if (assignToSelf && currentUserId) {
      if (
        String(formData.assigneeId || "") === String(currentUserId) &&
        Array.isArray(formData.assigneeIds) &&
        formData.assigneeIds.length === 1 &&
        String(formData.assigneeIds[0]) === String(currentUserId)
      ) {
        return;
      }

      setFormData((current) => ({
        ...current,
        assigneeId: currentUserId,
        assigneeIds: [currentUserId],
      }));
      return;
    }

    const assigneeIds = new Set(
      taskAssignableAssignees.map((assignee) => resolveUserId(assignee))
    );

    const selectedAssigneeIds = Array.isArray(formData.assigneeIds)
      ? formData.assigneeIds
      : [];

    if (
      (!formData.assigneeId || assigneeIds.has(String(formData.assigneeId))) &&
      selectedAssigneeIds.every((assigneeId) => assigneeIds.has(String(assigneeId)))
    ) {
      return;
    }

    setFormData((current) => ({
      ...current,
      assigneeId: assigneeIds.has(String(current.assigneeId)) ? current.assigneeId : "",
      assigneeIds: (current.assigneeIds || []).filter((assigneeId) =>
        assigneeIds.has(String(assigneeId))
      ),
    }));
  }, [
    assignToSelf,
    canManagerSelfAssign,
    currentUserId,
    formData.assigneeId,
    formData.assigneeIds,
    taskAssignableAssignees,
  ]);

  useEffect(() => {
    const assigneeIds = new Set(assigneeOptions.map((assignee) => assignee.value));
    const projectMemberIds = new Set(
      projectMemberOptions.map((member) => member.value)
    );
    const testerOwnerValid =
      !formData.bugDetails.testerOwnerId ||
      projectMemberIds.has(String(formData.bugDetails.testerOwnerId));
    const developerLeadValid =
      !formData.bugDetails.developerLeadId ||
      assigneeIds.has(String(formData.bugDetails.developerLeadId));

    if (testerOwnerValid && developerLeadValid) {
      return;
    }

    setFormData((current) => ({
      ...current,
      bugDetails: {
        ...current.bugDetails,
        testerOwnerId: testerOwnerValid ? current.bugDetails.testerOwnerId : "",
        developerLeadId: developerLeadValid ? current.bugDetails.developerLeadId : "",
      },
    }));
  }, [
    assigneeOptions,
    formData.bugDetails.developerLeadId,
    formData.bugDetails.testerOwnerId,
    projectMemberOptions,
  ]);

  useEffect(() => {
    if (
      !formData.dependsOnIssueId ||
      dependencyOptions.some(
        (issue) => issue.value === String(formData.dependsOnIssueId)
      )
    ) {
      return;
    }

    setFormData((current) => ({
      ...current,
      dependsOnIssueId: "",
      parentStoryId: "",
    }));
  }, [dependencyOptions, formData.dependsOnIssueId]);

  useEffect(() => {
    if (
      !formData.parentStoryId ||
      storyOptions.some(
        (story) => story.value === String(formData.parentStoryId)
      )
    ) {
      return;
    }

    setFormData((current) => ({
      ...current,
      parentStoryId: "",
    }));
  }, [formData.parentStoryId, storyOptions]);

  useEffect(() => {
    if (
      !formData.epicId ||
      activeEpicOptions.some((epic) => epic.value === String(formData.epicId))
    ) {
      return;
    }

    setFormData((current) => ({
      ...current,
      epicId: "",
    }));
  }, [activeEpicOptions, formData.epicId]);

  useEffect(() => {
    if (
      !formData.sprintId ||
      sprintOptions.some((sprint) => sprint.value === String(formData.sprintId))
    ) {
      return;
    }

    setFormData((current) => ({
      ...current,
      sprintId: "",
    }));
  }, [formData.sprintId, sprintOptions]);

  useEffect(() => {
    if (!assignEntireTeam && !assignToQueue) {
      return;
    }

    setFormData((current) => ({
      ...current,
      assigneeId: "",
      assigneeIds: [],
    }));
  }, [assignEntireTeam, assignToQueue]);

  const blockedMessage = useMemo(() => {
    if (!projects.length) {
      return "Create a project before adding work items.";
    }

    if (!selectedProject) {
      return "Select a project to continue.";
    }

    if (!availableTeams.length) {
      return "No teams were returned for this project. Attach a team or ask an admin to verify the project-team links.";
    }

    return "";
  }, [availableTeams.length, projects.length, selectedProject]);

  const isSubmitPending = isPending || isSequenceSubmitting;

  const handleProjectChange = (option) => {
    setFormData((current) => ({
      ...current,
      projectId: option?.value === "all" ? "" : option?.value || "",
      teamId: "",
      assigneeId: "",
      assigneeIds: [],
      dependsOnIssueId: "",
      epicId: "",
      sprintId: "",
      bugDetails: {
        ...current.bugDetails,
        testerOwnerId: "",
        developerLeadId: "",
      },
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!formData.title.trim() || !formData.projectId || !formData.teamId) {
      setError("Title, project, and team are required.");
      return;
    }

    if (blockedMessage) {
      setError(blockedMessage);
      return;
    }

    if (
      !assignEntireTeam &&
      !assignToSelf &&
      formData.assigneeId &&
      !taskAssignableAssignees.some(
        (assignee) => resolveUserId(assignee) === String(formData.assigneeId)
      )
    ) {
      setError("Choose an assignee from the selected team.");
      return;
    }

    const selectedAssigneeIds = Array.isArray(formData.assigneeIds)
      ? formData.assigneeIds
      : [];

    if (
      !assignEntireTeam &&
      !assignToSelf &&
      selectedAssigneeIds.some(
        (assigneeId) =>
          !taskAssignableAssignees.some(
            (assignee) => resolveUserId(assignee) === String(assigneeId)
          )
      )
    ) {
      setError("Choose assignees from the selected team.");
      return;
    }

    if (canManagePlanningFields) {
      if (
        formData.epicId &&
        !activeEpicOptions.some((epic) => epic.value === String(formData.epicId))
      ) {
        setError("Choose an epic from the selected project.");
        return;
      }

      if (
        formData.sprintId &&
        !sprintOptions.some((sprint) => sprint.value === String(formData.sprintId))
      ) {
        setError("Choose a sprint from the selected project.");
        return;
      }
    }

    if (assignEntireTeam && !teamWideAssignableAssignees.length) {
      setError("The selected team does not have any developers to assign.");
      return;
    }

    if (isBugType) {
      if (!formData.priority) {
        setError("Priority is required for bugs.");
        return;
      }

      if (
        !formData.bugDetails.stepsToReproduce.trim() ||
        !formData.bugDetails.expectedResult.trim() ||
        !formData.bugDetails.actualResult.trim()
      ) {
        setError("Steps to reproduce, expected result, and actual result are required for bugs.");
        return;
      }
    }

    const storyPoints =
      showStoryPoints && isStoryType && formData.storyPoints !== ""
        ? Number(formData.storyPoints)
        : null;

    if (storyPoints !== null && (!Number.isFinite(storyPoints) || storyPoints < 0)) {
      setError("Story Points must be zero or a positive number.");
      return;
    }

    const basePayload = {
      title: formData.title.trim(),
      description: supportsDescription ? formData.description.trim() : "",
      projectId: formData.projectId,
      teamId: formData.teamId,
      priority: formData.priority,
      type: formData.type,
      dueAt: formData.dueAt || null,
      dependsOnIssueId: null,
      parentStoryId: formData.parentStoryId || null,
      status:
        isBugType
          ? ISSUE_STATUS.NEW
          : formData.type === "Story"
            ? ISSUE_STATUS.DRAFT
            : ISSUE_STATUS.TODO,
      storyPoints,
      acceptanceCriteria: [],
      definitionOfDone: "",
      labels: [],
      timeEstimateMinutes: 0,
      addToBucket: assignToQueue,
      ...(canManagePlanningFields
        ? {
            epicId: formData.epicId || null,
            sprintId: formData.sprintId || null,
          }
        : {}),
      ...(isBugType
        ? {
            bugDetails: {
              severity: formData.bugDetails.severity || "Major",
              testerOwnerId: formData.bugDetails.testerOwnerId || null,
              developerLeadId: assignToQueue ? null : formData.bugDetails.developerLeadId || null,
              addToBucket: assignToQueue,
              stepsToReproduce: formData.bugDetails.stepsToReproduce.trim(),
              expectedResult: formData.bugDetails.expectedResult.trim(),
              actualResult: formData.bugDetails.actualResult.trim(),
            },
          }
        : {
            bugDetails: {
              addToBucket: assignToQueue,
            },
          }),
    };

    const forcedAssigneeId =
      isDeveloperStoryTask || assignToSelf ? resolveUserId(user) : "";
    const isTaskAssignment = ["Task", "Sub-task"].includes(formData.type);
    const selectedTaskAssigneeIds = isTaskAssignment
      ? [...new Set(selectedAssigneeIds.map((assigneeId) => String(assigneeId)).filter(Boolean))]
      : [];
    const payloads = assignEntireTeam
      ? teamWideAssignableAssignees.map((assignee) => ({
          ...basePayload,
          assigneeId: resolveUserId(assignee),
        }))
      : selectedTaskAssigneeIds.length > 1
        ? selectedTaskAssigneeIds.map((assigneeId) => ({
            ...basePayload,
            assigneeId,
            assigneeIds: [assigneeId],
          }))
      : [
          {
            ...basePayload,
            assigneeId: forcedAssigneeId || (assignToQueue ? null : formData.assigneeId || null),
            assigneeIds: forcedAssigneeId
              ? [forcedAssigneeId]
              : assignToQueue
              ? []
              : selectedAssigneeIds.length
                ? selectedAssigneeIds
                : formData.assigneeId
                  ? [formData.assigneeId]
                  : [],
          },
        ];

    let createdCount = 0;

    try {
      setError("");
      setIsSequenceSubmitting(payloads.length > 1);

      for (const payload of payloads) {
        await onSubmit(payload);
        createdCount += 1;
      }

      onOpenChange(false);
    } catch (submitError) {
      const message =
        submitError.response?.data?.message || "Unable to create the work item.";

      setError(
        createdCount > 0
          ? `Created ${createdCount} work item${createdCount === 1 ? "" : "s"} before the next assignment failed. ${message}`
          : message
      );
    } finally {
      setIsSequenceSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid w-[calc(100vw-1rem)] max-w-[1280px] max-h-[calc(var(--app-viewport-height)-1rem)] grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden rounded-[24px] border border-slate-200/80 bg-white p-0 shadow-[0_36px_90px_-50px_rgba(15,23,42,0.35)] sm:w-[calc(100vw-2rem)] sm:max-h-[calc(var(--app-viewport-height)-2rem)] sm:rounded-[32px]">
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <DialogHeader className="sticky top-0 z-20 border-b border-slate-200/80 bg-white px-5 py-2.5 sm:px-6">
            <div className="flex items-center justify-between gap-4 pr-12">
              <DialogTitle className="text-xl tracking-tight text-slate-950">
                Create work item
              </DialogTitle>
              <Button
                className="h-9 rounded-xl px-5"
                type="submit"
                form="create-work-item-form"
                disabled={isSubmitPending || Boolean(blockedMessage)}
              >
                {isSubmitPending ? "Creating..." : "Create"}
              </Button>
            </div>
          </DialogHeader>

          <form id="create-work-item-form" className="px-5 py-3.5 sm:px-6" onSubmit={handleSubmit}>
            {blockedMessage ? (
              <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-700">
                {blockedMessage}
              </div>
            ) : null}

            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.08fr)_minmax(380px,0.92fr)]">
              <div className="space-y-3.5">
                <div className="max-w-md space-y-1.5">
                  <SectionLabel title="Project" />
                  <Select
                    options={projectOptions}
                    value={selectedProjectOption}
                    onChange={handleProjectChange}
                    styles={issueSelectStyles}
                    formatOptionLabel={formatProjectOptionLabel}
                    isSearchable={false}
                    isDisabled={!projects.length || isSubmitPending}
                    {...baseSelectProps}
                    placeholder="Select a project"
                  />
                </div>

                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold text-slate-900">Work Item Title</span>
                  <Input
                    className="h-12 rounded-2xl border-slate-200 text-base shadow-none focus-visible:border-blue-500 focus-visible:ring-4 focus-visible:ring-blue-500/10"
                    name="title"
                    value={formData.title}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        title: event.target.value,
                      }))
                    }
                    placeholder="Add a concise summary"
                    disabled={isSubmitPending}
                  />
                </label>

                {supportsDescription ? (
                  <div className="block space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">Description</span>
                      {supportsAiDescription ? (
                        <Button
                          className="h-8 rounded-xl border-blue-100 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          type="button"
                          variant="outline"
                          disabled={isSubmitPending || isGeneratingDescription}
                          onClick={() => handleGenerateDescription()}
                        >
                          {isGeneratingDescription ? (
                            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          {isGeneratingDescription
                            ? "Generating..."
                            : hasGeneratedDescription
                              ? "Regenerate"
                              : "Generate with AI"}
                        </Button>
                      ) : null}
                    </div>
                    <Textarea
                      className="min-h-[156px] rounded-2xl border-slate-200 text-sm shadow-none focus-visible:border-blue-500 focus-visible:ring-4 focus-visible:ring-blue-500/10"
                      value={formData.description}
                      onChange={(event) =>
                        setFormData((current) => ({
                          ...current,
                          description: event.target.value,
                        }))
                      }
                      placeholder="Add context, user value, acceptance notes, or scope details"
                      disabled={isSubmitPending}
                    />
                    {aiError ? (
                      <p className="text-xs font-semibold text-rose-600">{aiError}</p>
                    ) : null}
                    {isReplaceDescriptionConfirmOpen ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        <span className="font-medium">
                          Replace the existing description with an AI-generated description?
                        </span>
                        <span className="flex items-center gap-2">
                          <Button
                            className="h-7 rounded-lg px-2.5 text-xs"
                            type="button"
                            variant="ghost"
                            onClick={() => setIsReplaceDescriptionConfirmOpen(false)}
                          >
                            Cancel
                          </Button>
                          <Button
                            className="h-7 rounded-lg px-2.5 text-xs"
                            type="button"
                            disabled={isSubmitPending || isGeneratingDescription}
                            onClick={() => handleGenerateDescription({ forceReplace: true })}
                          >
                            Generate
                          </Button>
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {canManagePlanningFields ? (
                  <div className="rounded-[24px] border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-[0_16px_40px_-32px_rgba(15,23,42,0.28)]">
                    <div className="space-y-3">
                      <SectionLabel
                        title="Planning"
                        description="Map the work item into an epic and sprint when needed."
                      />

                      <div className="grid items-start gap-3 md:grid-cols-2">
                        <div className="space-y-1.5">
                          <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                            Epic (Optional)
                          </span>
                          <Select
                            options={activeEpicOptions}
                            value={selectedEpicOption}
                            onChange={(option) =>
                              setFormData((current) => ({
                                ...current,
                                epicId: option?.value || "",
                              }))
                            }
                            styles={issueSelectStyles}
                            formatOptionLabel={formatEpicOptionLabel}
                            isClearable
                            isSearchable
                            isDisabled={!formData.projectId || !activeEpicOptions.length || isSubmitPending}
                            {...baseSelectProps}
                            placeholder={
                              activeEpicOptions.length
                                ? "Search epics"
                                : "No epics in this project"
                            }
                            noOptionsMessage={() =>
                              formData.projectId
                                ? "No epics available."
                                : "Select a project first."
                            }
                          />
                        </div>

                        <div className="space-y-1.5">
                          <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                            Sprint
                          </span>
                          <Select
                            options={sprintOptions}
                            value={selectedSprintOption}
                            onChange={(option) =>
                              setFormData((current) => ({
                                ...current,
                                sprintId: option?.value || "",
                              }))
                            }
                            styles={issueSelectStyles}
                            formatOptionLabel={formatSprintOptionLabel}
                            isSearchable
                            isDisabled={!formData.projectId || isSubmitPending}
                            {...baseSelectProps}
                            placeholder="Backlog"
                            noOptionsMessage={() =>
                              formData.projectId
                                ? "No active or upcoming sprints."
                                : "Select a project first."
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}

              </div>

              <div className="space-y-3.5">
            {!isDeveloperStoryTask ? (
            <div className="rounded-[22px] border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-[0_16px_40px_-32px_rgba(15,23,42,0.24)]">
              <div className="space-y-3">
                <SectionLabel
                  title="Assign"
                  description="Quickly assign this work item"
                />

                <div className="grid items-start gap-3 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                      Team
                    </span>
                    <Select
                      options={teamOptions}
                      value={selectedTeamOption}
                      onChange={(option) =>
                        setFormData((current) => ({
                          ...current,
                          teamId: option?.value || "",
                          assigneeId: assignToSelf && currentUserId ? currentUserId : "",
                          assigneeIds: assignToSelf && currentUserId ? [currentUserId] : [],
                          sprintId: "",
                          bugDetails: {
                            ...current.bugDetails,
                            testerOwnerId: "",
                            developerLeadId: "",
                          },
                        }))
                      }
                      styles={issueSelectStyles}
                      formatOptionLabel={formatTeamOptionLabel}
                      isSearchable={false}
                      isDisabled={!teamOptions.length || isSubmitPending}
                      {...baseSelectProps}
                      placeholder="Select team"
                    />

                    <label className="mt-2.5 flex min-h-[96px] items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-sm text-amber-900">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500/30"
                        checked={assignToQueue}
                        disabled={!formData.teamId || assignEntireTeam || assignToSelf || isSubmitPending}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setAssignToQueue(checked);
                          if (checked) {
                            setAssignToSelf(false);
                            setFormData((current) => ({
                              ...current,
                              assigneeId: "",
                              assigneeIds: [],
                            }));
                          }
                        }}
                      />
                      <span className="space-y-1">
                        <span className="block font-medium text-amber-950">
                          Add to Work Queue
                        </span>
                        <span className="block text-amber-800/80">
                          Developers can pick this up later from the shared queue.
                        </span>
                      </span>
                    </label>
                  </div>

                  <div className="space-y-2.5">
                    <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                      Assignee
                    </span>
                    <div className="space-y-2.5">
                      <div
                        className={
                          assignEntireTeam
                            ? "cursor-not-allowed rounded-[20px] opacity-65 transition-opacity"
                            : "rounded-[20px] transition-opacity"
                        }
                      >
                        <Select
                          options={assigneeOptions}
                          value={selectedAssigneeOptions}
                          onChange={(option) => {
                            setAssignEntireTeam(false);
                            setFormData((current) => ({
                              ...current,
                              assigneeId: Array.isArray(option)
                                ? option[0]?.value || ""
                                : option?.value || "",
                              assigneeIds: Array.isArray(option)
                                ? option.map((assignee) => assignee.value)
                                : option?.value
                                  ? [option.value]
                                  : [],
                            }));
                          }}
                          styles={issueSelectStyles}
                          formatOptionLabel={formatAssigneeOptionLabel}
                          isMulti
                          isClearable
                          isDisabled={
                            !formData.teamId ||
                            assignEntireTeam ||
                            assignToQueue ||
                            assignToSelf ||
                            isSubmitPending
                          }
                          {...baseSelectProps}
                          placeholder={
                            assignEntireTeam
                              ? "Disabled while team-wide assignment is enabled"
                              : assignToSelf
                                ? "Manager self-assignment is enabled"
                              : assignToQueue
                                ? "Disabled while work queue is enabled"
                                : "Select assignees"
                          }
                          noOptionsMessage={() =>
                            formData.teamId
                              ? hasTaskStoryLeadAccess(role) && ["Task", "Sub-task"].includes(formData.type)
                                ? "No developers, team leads, QA leads, or testers available in this team."
                                : "No teammates available in this team."
                              : "Select a team first."
                          }
                        />
                      </div>

                      {hasSelectedAssignees && ["Task", "Sub-task"].includes(formData.type) && selectedAssigneeOptions.length > 1 ? (
                        <div className="rounded-2xl border border-blue-100 bg-blue-50/80 px-3 py-2.5 text-sm text-blue-900">
                          This creates one task for each of the {selectedAssigneeOptions.length} selected people.
                        </div>
                      ) : null}

                      {canManagerSelfAssign ? (
                        <label className="flex min-h-[96px] items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 px-3 py-2.5 text-sm text-blue-800">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 rounded border-blue-300 text-blue-600 focus:ring-blue-500/30"
                            checked={assignToSelf}
                            disabled={!formData.teamId || assignEntireTeam || assignToQueue || isSubmitPending}
                            onChange={(event) => {
                              const checked = event.target.checked;
                              setAssignToSelf(checked);
                              if (checked) {
                                setAssignToQueue(false);
                                setFormData((current) => ({
                                  ...current,
                                  assigneeId: currentUserId,
                                  assigneeIds: [currentUserId],
                                }));
                              } else {
                                setFormData((current) => ({
                                  ...current,
                                  assigneeId:
                                    String(current.assigneeId || "") === String(currentUserId)
                                      ? ""
                                      : current.assigneeId,
                                  assigneeIds: (current.assigneeIds || []).filter(
                                    (assigneeId) => String(assigneeId) !== String(currentUserId)
                                  ),
                                }));
                              }
                            }}
                          />
                          <span className="space-y-1">
                            <span className="block font-medium text-blue-950">
                              Assign to myself
                            </span>
                            <span className="block text-blue-800/80">
                              Managers can pick up tasks from their own projects.
                            </span>
                          </span>
                        </label>
                      ) : null}

                      {!hasSelectedAssignees ? (
                      <label className="flex min-h-[96px] items-start gap-3 rounded-2xl border border-slate-200 bg-white/80 px-3 py-2.5 text-sm text-slate-600">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500/30"
                          checked={assignEntireTeam}
                          disabled={!formData.teamId || assignToQueue || assignToSelf || isSubmitPending}
                          onChange={(event) => setAssignEntireTeam(event.target.checked)}
                        />
                        <span className="space-y-1">
                          <span className="block font-medium text-slate-800">
                            Assign to entire team
                          </span>
                          <span className="block text-slate-500">
                            When enabled, this creates one work item for each available assignee.
                          </span>
                        </span>
                      </label>
                      ) : null}

                      {assignEntireTeam && !hasSelectedAssignees ? (
                        <div className="rounded-2xl border border-blue-100 bg-blue-50/80 px-3 py-2.5 text-sm text-blue-900">
                          {teamWideAssignableAssignees.length
                            ? `This work item will be created for ${teamWideAssignableAssignees.length} non-manager assignee${teamWideAssignableAssignees.length === 1 ? "" : "s"}.`
                            : "This team does not have any assignees available yet."}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            ) : null}

            <div className="rounded-[22px] border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-[0_16px_40px_-32px_rgba(15,23,42,0.18)]">
              <div className="grid items-start gap-3 md:grid-cols-2">
                <div className="space-y-3">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                      Priority
                    </span>
                    <select
                      className="field-select rounded-2xl"
                      value={formData.priority}
                      onChange={(event) =>
                        setFormData((current) => ({
                          ...current,
                          priority: event.target.value,
                        }))
                      }
                      disabled={isSubmitPending}
                    >
                      {(isBugType ? BUG_PRIORITY_OPTIONS : ISSUE_PRIORITIES).map((priority) => (
                        <option key={priority} value={priority}>
                          {priority}
                        </option>
                      ))}
                    </select>
                  </label>

                  {showStoryPoints && isStoryType ? (
                    <label className="block space-y-1.5 rounded-2xl border border-amber-200 bg-amber-50/80 p-3">
                      <span className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-800">
                        Story Points (Optional)
                      </span>
                      <Input
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        className="h-auto rounded-xl border-amber-200 bg-yellow-50 py-3 focus-visible:border-amber-400 focus-visible:ring-amber-200"
                        placeholder="Set Story Points"
                        value={formData.storyPoints}
                        onChange={(event) =>
                          setFormData((current) => ({
                            ...current,
                            storyPoints: event.target.value,
                          }))
                        }
                        disabled={isSubmitPending}
                      />
                    </label>
                  ) : null}
                </div>

                <label className="space-y-1.5">
                  <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                    Due Date & Time (Optional)
                  </span>
                  <Input
                    type="datetime-local"
                    className="h-auto rounded-2xl py-3"
                    value={formData.dueAt}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        dueAt: event.target.value,
                      }))
                    }
                    disabled={isSubmitPending}
                  />
                </label>
              </div>

              {supportsParentStory ? (
                <div className="mt-3 space-y-1.5">
                  <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                    Parent Story (Optional)
                  </span>
                  <Select
                    options={storyOptions}
                    value={selectedStoryOption}
                    onChange={(option) => {
                      const story = option?.issue;

                      setFormData((current) => ({
                        ...current,
                        parentStoryId: option?.value || "",
                        teamId: story?.teamId?._id || story?.teamId || current.teamId,
                        epicId: story?.epicId?._id || story?.epicId || current.epicId,
                        sprintId:
                          story?.sprintId?._id || story?.sprintId || current.sprintId,
                      }));
                    }}
                    styles={parentStorySelectStyles}
                    formatOptionLabel={formatParentStoryOptionLabel}
                    isSearchable
                    isClearable
                    isDisabled={!formData.projectId || isSubmitPending}
                    {...baseSelectProps}
                    placeholder="No parent Story"
                    noOptionsMessage={() => "No Stories found in this project."}
                  />
                </div>
              ) : null}
            </div>

            {isBugType ? (
              <div className="rounded-[24px] border border-rose-100 bg-rose-50/40 p-3 sm:p-3.5 shadow-[0_16px_40px_-32px_rgba(15,23,42,0.28)]">
                <div className="space-y-3">
                  <SectionLabel
                    title="Bug details"
                    description="Capture enough context for the team to reproduce and verify the issue."
                  />

                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                        Severity
                      </span>
                      <select
                        className="field-select rounded-2xl"
                        value={formData.bugDetails.severity || "Major"}
                        onChange={(event) =>
                          setFormData((current) => ({
                            ...current,
                            bugDetails: {
                              ...current.bugDetails,
                              severity: event.target.value,
                            },
                          }))
                        }
                        disabled={isSubmitPending}
                      >
                        {["Blocker", "Critical", "Major", "Minor"].map((severity) => (
                          <option key={severity} value={severity}>
                            {severity}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                      Steps to Reproduce
                    </span>
                    <Textarea
                      className="min-h-[110px] rounded-2xl border-slate-200 text-sm shadow-none focus-visible:border-blue-500 focus-visible:ring-4 focus-visible:ring-blue-500/10"
                      value={formData.bugDetails.stepsToReproduce}
                      onChange={(event) =>
                        setFormData((current) => ({
                          ...current,
                          bugDetails: {
                            ...current.bugDetails,
                            stepsToReproduce: event.target.value,
                          },
                        }))
                      }
                      placeholder="List the exact actions that reproduce the bug"
                      disabled={isSubmitPending}
                    />
                  </label>

                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                        Expected Result
                      </span>
                      <Textarea
                        className="min-h-[96px] rounded-2xl border-slate-200 text-sm shadow-none focus-visible:border-blue-500 focus-visible:ring-4 focus-visible:ring-blue-500/10"
                        value={formData.bugDetails.expectedResult}
                        onChange={(event) =>
                          setFormData((current) => ({
                            ...current,
                            bugDetails: {
                              ...current.bugDetails,
                              expectedResult: event.target.value,
                            },
                          }))
                        }
                        placeholder="What should happen"
                        disabled={isSubmitPending}
                      />
                    </label>

                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                        Actual Result
                      </span>
                      <Textarea
                        className="min-h-[96px] rounded-2xl border-slate-200 text-sm shadow-none focus-visible:border-blue-500 focus-visible:ring-4 focus-visible:ring-blue-500/10"
                        value={formData.bugDetails.actualResult}
                        onChange={(event) =>
                          setFormData((current) => ({
                            ...current,
                            bugDetails: {
                              ...current.bugDetails,
                              actualResult: event.target.value,
                            },
                          }))
                        }
                        placeholder="What actually happens"
                        disabled={isSubmitPending}
                      />
                    </label>
                  </div>
                </div>
              </div>
            ) : null}

              </div>
            </div>

            {error ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
                {error}
              </div>
            ) : null}

          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default IssueCreateDialog;
