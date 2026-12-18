import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Archive,
  BarChart3,
  Bug,
  CalendarClock,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  ClipboardList,
  FolderKanban,
  FolderOpen,
  FileText,
  GitBranch,
  GitCommit,
  HeartPulse,
  Layers3,
  Link2,
  LoaderCircle,
  Plus,
  Route,
  Rocket,
  Search,
  Settings,
  Settings2,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  TimerReset,
  TrendingUp,
  Trash2,
  UserRoundPlus,
  Users2,
  WalletCards,
} from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  attachProjectTeam,
  addProjectMember,
  createEpic,
  createProject,
  createTeam,
  deleteEpic,
  deleteProject,
  deleteTeam,
  fetchEpics,
  fetchProjects,
  fetchIssues,
  fetchTeams,
  fetchWorkspaceUsers,
  fetchUsers,
  detachProjectTeam,
  removeProjectMember,
  syncProjectGitRepository,
  testProjectGitConnection,
  updateEpic,
  updateIssuePlanning,
  updateProject,
  updateProjectFavorite,
  updateProjectDeliveryWorkflow,
  updateProjectStatus,
} from "@/lib/api";
import ProjectComposer from "@/components/projects/ProjectComposer";
import EpicDialog from "@/components/backlog/EpicDialog";
import ProjectManageDialog from "@/components/projects/ProjectManageDialog";
import ProjectAIAssist from "@/components/projects/ProjectAIAssist";
import ProjectDeliveryConfiguration, {
  normalizeProjectDeliveryConfiguration,
} from "@/components/projects/ProjectDeliveryConfiguration";
import {
  projectDialogBodyClass,
  projectDialogContentClass,
  projectDialogFooterClass,
  projectDialogHeaderClass,
} from "@/components/projects/projectDialogStyles";
import TeamCard from "@/components/teams/TeamCard";
import TeamComposer from "@/components/teams/TeamComposer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import EmptyState from "@/components/shared/EmptyState";
import ToastNotice from "@/components/shared/ToastNotice";
import { useAuth } from "@/hooks/use-auth";
import {
  ROLE_ADMIN,
  ROLE_MANAGER,
  ROLE_QA_LEAD,
  ROLE_TEAM_LEAD,
  ROLE_TESTER,
  hasAdminPanelAccess,
} from "@/lib/roles";
import { getWorkspaceScope } from "@/lib/workspace";
import {
  getProjectTeams,
  isUserAssignedToProject,
  isUserMemberOfTeam,
  resolveUserId,
} from "@/lib/project-teams";
import { matchesProjectName, normalizeProjectSearch } from "@/lib/project-search";
import { cn, getInitials } from "@/lib/utils";
import { ISSUE_TYPES, normalizeIssueType } from "@/lib/issues";
import {
  getLatestGitActivity,
  getRepositorySummary,
  normalizeDeliveryModules,
} from "@/lib/delivery-workflow";
import {
  TASK_BOARD_COLUMNS,
  getTaskBoardStatus,
} from "@/components/tasks/taskBoardStatus";
import {
  DEVELOPER_BUG_COLUMNS,
  getBugColumnKey,
} from "@/components/bugs/bugBoardConfig";

const TEAM_PANEL_SKELETON_COUNT = 3;

const getProjectStatus = (project) =>
  project?.status || (project?.isCompleted ? "Completed" : "Active");

const getProjectMemberCount = (project) =>
  project?.memberCount || project?.members?.length || project?.projectMembers?.length || 0;

const getProjectThemeColor = (project) => {
  const color = String(project?.themeColor || "").trim();

  return /^#[0-9a-f]{6}$/i.test(color) ? color : "#2563EB";
};

const getProjectInitials = (project) =>
  String(project?.shortCode || project?.name || "PR")
    .split(/\s|-/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "PR";

const getProjectOwnerName = (project) => {
  const owner = project?.projectManager || project?.manager;
  return owner?.name || owner?.email || "Unassigned";
};

const getCommitShortSha = (sha = "") => String(sha || "").slice(0, 7);

const hasRecordedGitActivity = (activity = {}) =>
  Boolean(
    activity.commitSha ||
      activity.pushedAt ||
      (activity.commitMessage && activity.commitMessage !== "No pushes recorded yet")
  );

const getGitActivityDateParts = (value) => {
  if (!value) {
    return { date: "Date not recorded", time: "" };
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return { date: "Date not recorded", time: "" };
  }

  return {
    date: date.toLocaleDateString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    time: date.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
};

const formatShortDate = (value) => {
  if (!value) {
    return "Not set";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not set";
  }

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const getTimelineStatus = (item = {}) => {
  const targetDate = item.targetDate ? new Date(item.targetDate) : null;

  if (String(item.status || "").toUpperCase() === "DONE") {
    return { label: "Done", className: "bg-emerald-50 text-emerald-700" };
  }

  if (!targetDate || Number.isNaN(targetDate.getTime())) {
    return { label: "No deadline", className: "bg-slate-100 text-slate-600" };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  targetDate.setHours(0, 0, 0, 0);

  if (targetDate < today) {
    return { label: "Off track", className: "bg-rose-50 text-rose-700" };
  }

  const daysLeft = Math.ceil((targetDate.getTime() - today.getTime()) / 86400000);

  return daysLeft <= 7
    ? { label: "Due soon", className: "bg-amber-50 text-amber-700" }
    : { label: "On track", className: "bg-emerald-50 text-emerald-700" };
};

const getMetricTone = (tone = "blue") => {
  const tones = {
    blue: {
      card: "border-blue-200 from-white via-blue-50 to-sky-100",
      label: "text-blue-700",
      icon: "bg-blue-600 text-white shadow-blue-500/35",
      bar: "bg-blue-600",
      ring: "hover:ring-blue-300/60",
    },
    emerald: {
      card: "border-emerald-200 from-white via-emerald-50 to-teal-100",
      label: "text-emerald-700",
      icon: "bg-emerald-600 text-white shadow-emerald-500/35",
      bar: "bg-emerald-600",
      ring: "hover:ring-emerald-300/60",
    },
    amber: {
      card: "border-amber-200 from-white via-amber-50 to-orange-100",
      label: "text-amber-700",
      icon: "bg-amber-500 text-white shadow-amber-500/35",
      bar: "bg-amber-500",
      ring: "hover:ring-amber-300/60",
    },
    rose: {
      card: "border-rose-200 from-white via-rose-50 to-red-100",
      label: "text-rose-700",
      icon: "bg-rose-600 text-white shadow-rose-500/35",
      bar: "bg-rose-600",
      ring: "hover:ring-rose-300/60",
    },
    violet: {
      card: "border-violet-200 from-white via-violet-50 to-indigo-100",
      label: "text-violet-700",
      icon: "bg-violet-600 text-white shadow-violet-500/35",
      bar: "bg-violet-600",
      ring: "hover:ring-violet-300/60",
    },
    slate: {
      card: "border-slate-200 from-white via-slate-50 to-slate-100",
      label: "text-slate-600",
      icon: "bg-slate-100 text-slate-600 shadow-slate-300/30",
      bar: "bg-slate-500",
      ring: "hover:ring-slate-300/60",
    },
  };

  return tones[tone] || tones.blue;
};

const getProgressTone = (progress = 0) => {
  if (progress >= 80) return "emerald";
  if (progress >= 45) return "blue";
  if (progress >= 20) return "amber";
  return "rose";
};

const getTimelineTone = (project = {}) => {
  if (!project.startDate || !project.targetDate) return "slate";
  return getTimelineStatus(project).label === "Off track" ? "rose" : "blue";
};

const getDaysRemainingMeta = (targetDate) => {
  if (!targetDate) {
    return { label: "-", tone: "slate", helper: "-" };
  }

  const end = new Date(targetDate);

  if (Number.isNaN(end.getTime())) {
    return { label: "-", tone: "slate", helper: "-" };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);

  const days = Math.ceil((end.getTime() - today.getTime()) / 86400000);

  if (days < 0) {
    return {
      label: `${Math.abs(days)} overdue`,
      tone: "rose",
      helper: "Past project deadline",
    };
  }

  if (days <= 7) {
    return {
      label: days === 1 ? "1 day" : `${days} days`,
      tone: "amber",
      helper: "Deadline is close",
    };
  }

  return {
    label: days === 1 ? "1 day" : `${days} days`,
    tone: "emerald",
    helper: "Time remaining",
  };
};

const getHealthTone = (statusLabel = "", progress = 0) => {
  if (statusLabel === "Off track") return "rose";
  if (statusLabel === "Due soon") return progress >= 70 ? "amber" : "rose";
  if (statusLabel === "No deadline") return "slate";
  if (progress >= 80) return "emerald";
  if (progress >= 45) return "blue";
  return "amber";
};

const getPeriodLabel = (startDate, targetDate) => {
  if (!startDate || !targetDate) {
    return "-";
  }

  const start = new Date(startDate);
  const end = new Date(targetDate);
  const days = Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1;

  return Number.isFinite(days) && days > 0 ? `${days} days` : "-";
};

const getDaysRemainingLabel = (targetDate) => {
  if (!targetDate) {
    return "Not set";
  }

  const end = new Date(targetDate);

  if (Number.isNaN(end.getTime())) {
    return "Not set";
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);

  const days = Math.ceil((end.getTime() - today.getTime()) / 86400000);

  if (days < 0) {
    return `${Math.abs(days)} overdue`;
  }

  return days === 1 ? "1 day" : `${days} days`;
};

const formatBudget = (project = {}) => {
  const budget = project.budget ?? project.projectBudget ?? project.estimatedBudget;

  if (budget === null || typeof budget === "undefined" || budget === "") {
    return "-";
  }

  const numericBudget = Number(budget);

  if (!Number.isFinite(numericBudget)) {
    return String(budget);
  }

  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(numericBudget);
};

const getBudgetTone = (project = {}) =>
  project.budget || project.projectBudget || project.estimatedBudget ? "violet" : "slate";

const getProjectListProgress = (project = {}) => {
  const progress = Number(project?.metrics?.progress ?? project?.progress);

  if (Number.isFinite(progress)) {
    return Math.max(0, Math.min(100, Math.round(progress)));
  }

  const status = getProjectStatus(project);

  if (status === "Completed") return 100;
  if (status === "On Hold") return 35;
  return project?.issueCount ? 68 : 0;
};

const isProjectFavorite = (project = {}) =>
  Boolean(project.isFavorite || project.isStarred || project.favorite);

const getStatusChipClassName = (status = "Active") => {
  const normalizedStatus = String(status || "Active").toLowerCase();

  if (normalizedStatus.includes("hold")) {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }

  if (normalizedStatus.includes("complete")) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }

  if (normalizedStatus.includes("delay")) {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }

  if (normalizedStatus.includes("archive")) {
    return "border-slate-200 bg-slate-100 text-slate-600";
  }

  if (normalizedStatus.includes("plan")) {
    return "border-blue-200 bg-blue-50 text-blue-700";
  }

  return "border-emerald-200 bg-emerald-50 text-emerald-700";
};

const getKpiIconClassName = (label = "") => {
  const iconClasses = {
    Timeline: "bg-[#EFF6FF] text-blue-600 dark:bg-blue-950/60 dark:text-blue-300",
    Progress: "bg-[#ECFDF5] text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300",
    "Days Remaining": "bg-[#FFF7ED] text-orange-600 dark:bg-orange-950/60 dark:text-orange-300",
    Health: "bg-[#FEF2F2] text-red-600 dark:bg-red-950/60 dark:text-red-300",
    Budget: "bg-[#F5F3FF] text-violet-600 dark:bg-violet-950/60 dark:text-violet-300",
    Tasks: "bg-[#EFF6FF] text-blue-600 dark:bg-blue-950/60 dark:text-blue-300",
    Bugs: "bg-[#FEF2F2] text-red-600 dark:bg-red-950/60 dark:text-red-300",
    Members: "bg-[#EFF6FF] text-blue-600 dark:bg-blue-950/60 dark:text-blue-300",
    Teams: "bg-[#F5F3FF] text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300",
  };

  return iconClasses[label] || "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300";
};

const CompletionRing = ({ value = 0 }) => {
  const progress = Math.max(0, Math.min(100, Number(value) || 0));
  const circumference = 2 * Math.PI * 17;
  const offset = circumference - (progress / 100) * circumference;

  return (
    <span className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center">
      <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
        <circle
          cx="22"
          cy="22"
          fill="none"
          r="17"
          stroke="#E5E7EB"
          strokeWidth="5"
        />
        <circle
          cx="22"
          cy="22"
          fill="none"
          r="17"
          stroke="#22C55E"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          strokeWidth="5"
        />
      </svg>
      <span className="absolute text-[10px] font-bold text-slate-950">{progress}%</span>
    </span>
  );
};

const ProjectsPage = () => {
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const { projectId: routeProjectId } = useParams();
  const { user } = useAuth();
  const workspaceScope = getWorkspaceScope(user);
  const [activeTab, setActiveTab] = useState(() =>
    new URLSearchParams(location.search).get("tab") === "teams" ? "teams" : "projects"
  );
  const [activeSidebarItem, setActiveSidebarItem] = useState(() => {
    if (routeProjectId) {
      return "ai-assist";
    }

    return new URLSearchParams(location.search).get("tab") === "teams"
      ? "teams"
      : "all-projects";
  });
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isCreateTeamDialogOpen, setIsCreateTeamDialogOpen] = useState(false);
  const [isEpicProjectPickerOpen, setIsEpicProjectPickerOpen] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [projectStatusFilter, setProjectStatusFilter] = useState(
    () => location.state?.projectStatusFilter || "all"
  );
  const [projectMode, setProjectMode] = useState(
    () => location.state?.projectMode || "overview"
  );
  const [projectDetailView, setProjectDetailView] = useState("overview");
  const [projectPanelView, setProjectPanelView] = useState("details");
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [isSelectedProjectDeleteOpen, setIsSelectedProjectDeleteOpen] = useState(false);
  const [isProjectDescriptionOpen, setIsProjectDescriptionOpen] = useState(false);
  const [selectedProjectDeleteConfirmation, setSelectedProjectDeleteConfirmation] = useState("");
  const [projectSettings, setProjectSettings] = useState({
    name: "",
    description: "",
    targetDate: "",
    status: "Active",
    priority: "Medium",
    themeColor: "#2563EB",
    projectManager: "",
    teamLead: "",
    qaLead: "",
  });
  const [settingsTeamId, setSettingsTeamId] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [gitConfigError, setGitConfigError] = useState("");
  const [gitTestResult, setGitTestResult] = useState(null);
  const [gitSyncResult, setGitSyncResult] = useState(null);
  const [projectDeliveryConfig, setProjectDeliveryConfig] = useState(() =>
    normalizeProjectDeliveryConfiguration()
  );
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [isProjectListCollapsed, setIsProjectListCollapsed] = useState(false);
  const selectedProjectCardRef = useRef(null);
  const [isSelectedProjectManageOpen, setIsSelectedProjectManageOpen] = useState(false);
  const [epicDialogState, setEpicDialogState] = useState({ open: false, epic: null });
  const [toast, setToast] = useState(null);

  const updateActiveTab = (
    tab,
    sidebarItem,
    nextProjectStatusFilter = projectStatusFilter,
    nextProjectMode = projectMode
  ) => {
    const nextTab = tab === "teams" ? "teams" : "projects";
    setActiveTab(nextTab);
    setActiveSidebarItem(sidebarItem);
    setProjectStatusFilter(nextProjectStatusFilter);
    setProjectMode(nextProjectMode);

    const params = new URLSearchParams(location.search);
    if (nextTab === "teams") {
      params.set("tab", "teams");
    } else {
      params.delete("tab");
    }

    navigate(`/projects${params.toString() ? `?${params}` : ""}`, {
      state: {
        ...(location.state || {}),
        activeSidebarItem: sidebarItem,
        projectStatusFilter: nextProjectStatusFilter,
        projectMode: nextProjectMode,
      },
    });
  };

  useEffect(() => {
    const requestedTab = new URLSearchParams(location.search).get("tab");
    setActiveTab(requestedTab === "teams" ? "teams" : "projects");
    if (location.state?.projectStatusFilter) {
      setProjectStatusFilter(location.state.projectStatusFilter);
    }
    if (location.state?.projectMode) {
      setProjectMode(location.state.projectMode);
    }
    setActiveSidebarItem(
      routeProjectId
        ? "ai-assist"
        : requestedTab === "teams"
          ? "teams"
          : location.state?.activeSidebarItem || "all-projects"
    );
  }, [
    location.search,
    location.state?.activeSidebarItem,
    location.state?.projectMode,
    location.state?.projectStatusFilter,
    routeProjectId,
  ]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const requestedProjectId =
      params.get("projectId") || location.state?.selectedProjectId || "";
    const requestedView = params.get("view") || location.state?.projectPanelView || "";

    if (requestedProjectId) {
      setActiveTab("projects");
      setSelectedProjectId(requestedProjectId);
    }

    if (requestedView === "git-activity") {
      setActiveTab("projects");
      setProjectMode("overview");
      setProjectPanelView("git-activity");
    }
  }, [location.search, location.state?.projectPanelView, location.state?.selectedProjectId]);

  useEffect(() => {
    if (!routeProjectId) return;
    setActiveTab("projects");
    setActiveSidebarItem("ai-assist");
    setSelectedProjectId(routeProjectId);
    setProjectMode("overview");
    setProjectPanelView("ai-assist");
  }, [routeProjectId]);

  const showToast = (type, message) => {
    setToast({
      id: Date.now(),
      type,
      message,
    });
  };

  useEffect(() => {
    if (!toast?.id) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setToast(null);
    }, 3600);

    return () => window.clearTimeout(timer);
  }, [toast?.id]);

  useEffect(() => {
    if (!location.state?.toast) {
      return;
    }

    setToast({
      id: Date.now(),
      ...location.state.toast,
    });

    navigate(location.pathname, {
      replace: true,
      state: null,
    });
  }, [location.pathname, location.state, navigate]);

  const {
    data: rawProjects = [],
    isLoading: isProjectsLoading,
    error: projectsError,
  } = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });

  const {
    data: rawTeams = [],
    isLoading: isTeamsLoading,
    error: teamsError,
  } = useQuery({
    queryKey: ["teams", "project-attachments", workspaceScope],
    queryFn: () => fetchTeams(workspaceScope),
  });

  const currentUserId = resolveUserId(user);
  const isManagerUser = user?.role === ROLE_MANAGER;

  const projects = useMemo(() => {
    const projectList = Array.isArray(rawProjects) ? rawProjects : [];

    if (!isManagerUser) {
      return projectList;
    }

    return projectList.filter((project) =>
      isUserAssignedToProject(project, currentUserId)
    );
  }, [currentUserId, isManagerUser, rawProjects]);

  const teams = useMemo(() => {
    const teamList = Array.isArray(rawTeams) ? rawTeams : [];

    if (!isManagerUser) {
      return teamList;
    }

    return teamList.filter((team) => isUserMemberOfTeam(team, currentUserId));
  }, [currentUserId, isManagerUser, rawTeams]);

  const {
    data: users = [],
    isLoading: isUsersLoading,
    error: usersError,
  } = useQuery({
    queryKey: ["users", "project-composer"],
    queryFn: fetchUsers,
  });

  const {
    data: workspaceUsers = [],
    isLoading: isWorkspaceUsersLoading,
    error: workspaceUsersError,
  } = useQuery({
    queryKey: ["workspace-users", workspaceScope],
    queryFn: () => fetchWorkspaceUsers(workspaceScope),
  });

  const createProjectMutation = useMutation({
    mutationFn: createProject,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });

  const createTeamMutation = useMutation({
    mutationFn: createTeam,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["teams"] });
    },
  });

  const attachProjectTeamMutation = useMutation({
    mutationFn: attachProjectTeam,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["project-teams"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });

  const detachProjectTeamMutation = useMutation({
    mutationFn: detachProjectTeam,
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["project-teams"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
      showToast("success", response?.message || "Team detached from project.");
    },
  });

  const updateProjectMutation = useMutation({
    mutationFn: updateProject,
    onSuccess: async (updatedProject, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["issues"] }),
        queryClient.invalidateQueries({ queryKey: ["reports"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
        queryClient.invalidateQueries({ queryKey: ["backlog"] }),
        queryClient.invalidateQueries({
          queryKey: ["project-epics", variables?.projectId],
        }),
      ]);
      showToast("success", updatedProject?.message || "Project updated.");
    },
  });

  const updateProjectFavoriteMutation = useMutation({
    mutationFn: updateProjectFavorite,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["projects"] }),
    onError: (error) => {
      showToast(
        "error",
        error?.response?.data?.message || "Couldn't update the project favorite."
      );
    },
  });

  const updateProjectDeliveryWorkflowMutation = useMutation({
    mutationFn: updateProjectDeliveryWorkflow,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      showToast("success", "Project delivery setup updated.");
    },
    onError: (error) => {
      showToast(
        "error",
        error.response?.data?.message || "Unable to update project delivery setup."
      );
    },
  });

  const testProjectGitConnectionMutation = useMutation({
    mutationFn: testProjectGitConnection,
    onSuccess: (response) => {
      setGitTestResult({
        type: "success",
        message: response?.message || "GitHub connection verified successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (error) => {
      setGitTestResult({
        type: "error",
        message: error.response?.data?.message || "GitHub connection test failed.",
      });
    },
  });

  const syncProjectGitRepositoryMutation = useMutation({
    mutationFn: syncProjectGitRepository,
    onSuccess: (response) => {
      setGitSyncResult({
        type: "success",
        message: response?.lastSyncTime
          ? `Repository synchronized successfully at ${new Date(response.lastSyncTime).toLocaleString()}.`
          : response?.message || "Repository synchronized successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (error) => {
      setGitSyncResult({
        type: "error",
        message: error.response?.data?.message || "Unable to synchronize repository.",
      });
    },
  });

  const updateProjectStatusMutation = useMutation({
    mutationFn: updateProjectStatus,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });

  const createEpicMutation = useMutation({
    mutationFn: createEpic,
    onSuccess: async (_createdEpic, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["backlog"] }),
        queryClient.invalidateQueries({ queryKey: ["issues"] }),
        queryClient.invalidateQueries({ queryKey: ["project-epics", variables?.projectId] }),
      ]);
    },
  });

  const updateEpicMutation = useMutation({
    mutationFn: updateEpic,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["backlog"] }),
        queryClient.invalidateQueries({ queryKey: ["issues"] }),
        queryClient.invalidateQueries({ queryKey: ["project-epics"] }),
      ]);
    },
  });

  const deleteEpicMutation = useMutation({
    mutationFn: deleteEpic,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["backlog"] }),
        queryClient.invalidateQueries({ queryKey: ["issues"] }),
        queryClient.invalidateQueries({ queryKey: ["project-epics"] }),
      ]);
    },
  });

  const deleteProjectMutation = useMutation({
    mutationFn: deleteProject,
    onSuccess: async (_, deletedProjectId) => {
      queryClient.removeQueries({
        queryKey: ["project-meetings", deletedProjectId],
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["project-teams"] }),
        queryClient.invalidateQueries({ queryKey: ["issues"] }),
        queryClient.invalidateQueries({ queryKey: ["reports"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]);
    },
    onError: (error) => {
      showToast(
        "error",
        error.response?.data?.message || "Unable to delete this project right now."
      );
    },
  });

  const deleteTeamMutation = useMutation({
    mutationFn: deleteTeam,
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["teams"] }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["project-teams"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]);
      showToast("success", data?.message || "Team deleted successfully.");
    },
    onError: (error) => {
      showToast(
        "error",
        error.response?.data?.message || "Unable to delete this team right now."
      );
    },
  });

  const addProjectMemberMutation = useMutation({
    mutationFn: addProjectMember,
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]);
      showToast("success", data?.message || "Member added to the project.");
    },
  });

  const removeProjectMemberMutation = useMutation({
    mutationFn: removeProjectMember,
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]);
      showToast("success", data?.message || "Member removed from the project.");
    },
  });

  const teamsErrorMessage =
    teamsError?.response?.data?.message ||
    (teamsError ? "Couldn't load workspace teams right now." : "");
  const usersErrorMessage =
    usersError?.response?.data?.message ||
    (usersError ? "Couldn't load workspace users right now." : "");
  const workspaceUsersErrorMessage =
    workspaceUsersError?.response?.data?.message ||
    (workspaceUsersError
      ? "Couldn't load workspace users for team creation right now."
      : "");

  const teamStats = useMemo(() => {
    const emptyTeams = teams.filter(
      (team) => !(team.memberCount || team.members?.length)
    ).length;
    const totalMembersAssigned = teams.reduce(
      (total, team) => total + (team.memberCount || team.members?.length || 0),
      0
    );

    return {
      totalTeams: teams.length,
      emptyTeams,
      totalMembersAssigned,
    };
  }, [teams]);

  const canManageProjects = hasAdminPanelAccess(user?.role);
  const canManageGitConfiguration = [ROLE_ADMIN, ROLE_MANAGER].includes(user?.role);
  const handleOpenAIAssist = () => {
    const projectId = selectedProject?._id || filteredProjects[0]?._id;

    if (!projectId) {
      showToast("error", "Select or create a project before opening AI Assist.");
      return;
    }

    setSelectedProjectId(projectId);
    setProjectMode("overview");
    setActiveSidebarItem("ai-assist");
    navigate(`/projects/${projectId}/ai-assist`, {
      state: {
        ...(location.state || {}),
        activeSidebarItem: "ai-assist",
        projectStatusFilter,
        projectMode: "overview",
      },
    });
  };
  const handleOpenEpics = () => {
    updateActiveTab("projects", "epics", projectStatusFilter, "planning");
    if (!selectedProject) {
      setIsEpicProjectPickerOpen(true);
    }
  };

  const projectStats = useMemo(() => {
    const active = projects.filter((project) => getProjectStatus(project) === "Active").length;
    const completed = projects.filter(
      (project) => getProjectStatus(project) === "Completed"
    ).length;
    const onHold = projects.filter((project) => getProjectStatus(project) === "On Hold").length;
    const totalIssues = projects.reduce(
      (total, project) => total + (project.issueCount || 0),
      0
    );

    return {
      active,
      completed,
      onHold,
      totalIssues,
    };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const normalizedSearch = normalizeProjectSearch(projectSearch);

    return [...projects]
      .filter((project) => {
        if (
          projectStatusFilter === "favorites" &&
          !isProjectFavorite(project)
        ) {
          return false;
        }

        if (
          projectStatusFilter !== "all" &&
          projectStatusFilter !== "favorites" &&
          getProjectStatus(project) !== projectStatusFilter
        ) {
          return false;
        }

        return matchesProjectName(project, normalizedSearch);
      })
      .sort((left, right) => {
        const favoriteOrder =
          Number(isProjectFavorite(right)) - Number(isProjectFavorite(left));

        return (
          favoriteOrder ||
          String(left.name || "").localeCompare(String(right.name || ""))
        );
      });
  }, [projectSearch, projectStatusFilter, projects]);

  const selectedProject = useMemo(
    () => filteredProjects.find((project) => project._id === selectedProjectId) || null,
    [filteredProjects, selectedProjectId]
  );

  useEffect(() => {
    if (!isProjectListCollapsed) {
      selectedProjectCardRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [isProjectListCollapsed, selectedProject?._id]);

  const isSelectedProjectDeleteConfirmationValid =
    Boolean(selectedProject?.name) &&
    selectedProjectDeleteConfirmation === selectedProject.name;

  const selectedProjectTeams = useMemo(
    () => (selectedProject ? getProjectTeams(selectedProject) : []),
    [selectedProject]
  );

  const settingsAvailableTeams = useMemo(() => {
    const attachedTeamIds = new Set(
      selectedProjectTeams.map((team) => String(team?._id || team))
    );

    return [...teams]
      .filter((team) => !attachedTeamIds.has(String(team._id)))
      .sort((left, right) => (left.name || "").localeCompare(right.name || ""));
  }, [selectedProjectTeams, teams]);
  const projectManagerOptions = useMemo(
    () =>
      users
        .filter((workspaceUser) =>
          [ROLE_ADMIN, ROLE_MANAGER].includes(workspaceUser.role)
        )
        .sort((left, right) =>
          (left.name || left.email || "").localeCompare(right.name || right.email || "")
        ),
    [users]
  );
  const teamLeadOptions = useMemo(
    () =>
      users
        .filter((workspaceUser) => workspaceUser.role === ROLE_TEAM_LEAD)
        .sort((left, right) =>
          (left.name || left.email || "").localeCompare(right.name || right.email || "")
        ),
    [users]
  );
  const qaLeadOptions = useMemo(
    () =>
      users
        .filter((workspaceUser) =>
          [ROLE_QA_LEAD, ROLE_TESTER].includes(workspaceUser.role)
        )
        .sort((left, right) =>
          (left.name || left.email || "").localeCompare(right.name || right.email || "")
        ),
    [users]
  );

  const selectedProjectMembers = useMemo(() => {
    if (!selectedProject) {
      return [];
    }

    const uniqueMembers = new Map();
    const addMember = (member, source = "") => {
      const user = member?.user || member?.userId || member;
      const memberId = resolveUserId(user);

      if (!memberId || uniqueMembers.has(memberId)) {
        return;
      }

      uniqueMembers.set(memberId, {
        ...user,
        projectRole: member?.role || user?.projectRole || user?.role || "",
        membershipSource: source,
      });
    };

    (selectedProject.members || []).forEach((member) => addMember(member, "Project"));
    (selectedProject.projectMembers || []).forEach((member) =>
      addMember(member, "Project")
    );
    [
      selectedProject.projectManager || selectedProject.manager,
      selectedProject.teamLead,
      selectedProject.qaLead,
    ].forEach((member) => addMember(member, "Leadership"));
    selectedProjectTeams.forEach((team) =>
      (team?.members || []).forEach((member) => addMember(member, team.name || "Team"))
    );

    return Array.from(uniqueMembers.values()).sort((left, right) =>
      (left.name || left.email || "").localeCompare(right.name || right.email || "")
    );
  }, [selectedProject, selectedProjectTeams]);

  const { data: selectedProjectEpicData = [] } = useQuery({
    queryKey: ["project-epics", selectedProject?._id],
    queryFn: () => fetchEpics({ projectId: selectedProject._id }),
    enabled: Boolean(selectedProject?._id),
  });

  const selectedProjectEpics = useMemo(() => {
    if (Array.isArray(selectedProjectEpicData) && selectedProjectEpicData.length) {
      return selectedProjectEpicData.filter((epic) => epic?.name);
    }

    if (!Array.isArray(selectedProject?.epics)) {
      return [];
    }

    return selectedProject.epics
      .map((epic, index) =>
        typeof epic === "string"
          ? {
              _id: `${epic}-${index}`,
              name: epic,
              description: "",
              color: getProjectThemeColor(selectedProject),
            }
          : epic
      )
      .filter((epic) => epic?.name);
  }, [selectedProject, selectedProjectEpicData]);

  const selectedProjectTimelineStatus = useMemo(
    () => getTimelineStatus(selectedProject || {}),
    [selectedProject]
  );
  const selectedProjectDaysRemainingMeta = useMemo(
    () => getDaysRemainingMeta(selectedProject?.targetDate),
    [selectedProject?.targetDate]
  );

  const {
    data: selectedProjectIssuesData = [],
    isLoading: isSelectedProjectIssuesLoading,
  } = useQuery({
    queryKey: ["issues", "project-overview", selectedProject?._id],
    queryFn: () => fetchIssues({ projectId: selectedProject._id, view: "list" }),
    enabled: Boolean(selectedProject?._id),
  });

  const selectedProjectIssues = useMemo(
    () => (Array.isArray(selectedProjectIssuesData) ? selectedProjectIssuesData : []),
    [selectedProjectIssuesData]
  );

  const selectedProjectGitActivityRows = useMemo(() => {
    if (!selectedProject) {
      return [];
    }

    const repository = getRepositorySummary(selectedProject);
    const activitySources = [
      selectedProject.gitActivity,
      selectedProject.gitActivities,
      selectedProject.gitActivityHistory,
      selectedProject.gitHistory,
      selectedProject.commitHistory,
      selectedProject.commits,
    ];
    const historicalActivities = activitySources.flatMap((source) =>
      Array.isArray(source) ? source : []
    );
    const latestActivity = selectedProject.latestGitActivity || {};
    const rows = historicalActivities
      .map((activity, index) => ({
        ...getLatestGitActivity({
          ...selectedProject,
          latestGitActivity: activity,
        }),
        id: activity._id || activity.id || activity.commitSha || `${activity.pushedAt || "activity"}-${index}`,
        source: activity,
      }))
      .filter((row) => hasRecordedGitActivity(row.source || row));

    if (hasRecordedGitActivity(latestActivity)) {
      const latestSha = String(latestActivity.commitSha || "");
      const latestPushedAt = latestActivity.pushedAt ? new Date(latestActivity.pushedAt).getTime() : 0;
      const alreadyIncluded = rows.some((row) => {
        const rowPushedAt = row.pushedAt ? new Date(row.pushedAt).getTime() : 0;
        return latestSha && row.commitSha === latestSha && rowPushedAt === latestPushedAt;
      });

      if (!alreadyIncluded) {
        rows.unshift({
          ...getLatestGitActivity(selectedProject),
          id: latestActivity.commitSha || latestActivity.pushedAt || "latest-git-activity",
          source: latestActivity,
        });
      }
    }

    const seenActivityKeys = new Set();

    return rows
      .map((row) => ({
        ...row,
        branch: row.branch || repository.defaultBranch,
        modulesChanged: row.modulesChanged?.length ? row.modulesChanged : normalizeDeliveryModules(selectedProject),
        repository,
      }))
      .filter((row) => {
        const key = [
          row.commitSha || "",
          row.pushedAt ? new Date(row.pushedAt).getTime() : "",
        ]
          .filter(Boolean)
          .join(":");

        if (!key) {
          return true;
        }

        if (seenActivityKeys.has(key)) {
          return false;
        }

        seenActivityKeys.add(key);
        return true;
      })
      .sort(
        (left, right) =>
          new Date(right.pushedAt || 0).getTime() - new Date(left.pushedAt || 0).getTime()
      );
  }, [selectedProject]);

  const selectedProjectProgress = useMemo(() => {
    const epicProgressValues = selectedProjectEpics
      .map((epic) => Number(epic?.metrics?.progress))
      .filter((progress) => Number.isFinite(progress));

    if (epicProgressValues.length) {
      return Math.round(
        epicProgressValues.reduce((total, progress) => total + progress, 0) /
          epicProgressValues.length
      );
    }

    if (!selectedProjectIssues.length) {
      return 0;
    }

    const completedIssues = selectedProjectIssues.filter((issue) => {
      const issueType = normalizeIssueType(issue?.type, ISSUE_TYPES.TASK);

      if ([ISSUE_TYPES.TASK, ISSUE_TYPES.SUB_TASK].includes(issueType)) {
        return getTaskBoardStatus(issue) === "DONE";
      }

      if (issueType === ISSUE_TYPES.BUG) {
        return getBugColumnKey(issue, DEVELOPER_BUG_COLUMNS) === "closed";
      }

      return ["DONE", "CLOSED"].includes(String(issue?.status || "").toUpperCase());
    }).length;

    return Math.round((completedIssues / selectedProjectIssues.length) * 100);
  }, [selectedProjectEpics, selectedProjectIssues]);

  const selectedProjectTasks = useMemo(
    () =>
      selectedProjectIssues.filter((issue) =>
        [ISSUE_TYPES.TASK, ISSUE_TYPES.SUB_TASK].includes(
          normalizeIssueType(issue?.type, ISSUE_TYPES.TASK)
        )
      ),
    [selectedProjectIssues]
  );

  const selectedProjectBugs = useMemo(
    () =>
      selectedProjectIssues.filter(
        (issue) => normalizeIssueType(issue?.type, ISSUE_TYPES.TASK) === ISSUE_TYPES.BUG
      ),
    [selectedProjectIssues]
  );

  const taskStatusRows = useMemo(
    () =>
      TASK_BOARD_COLUMNS.map((column) => ({
        ...column,
        count: selectedProjectTasks.filter(
          (issue) => getTaskBoardStatus(issue) === column.key
        ).length,
      })),
    [selectedProjectTasks]
  );

  const bugStatusRows = useMemo(
    () =>
      DEVELOPER_BUG_COLUMNS.map((column) => ({
        ...column,
        count: selectedProjectBugs.filter(
          (issue) => getBugColumnKey(issue, DEVELOPER_BUG_COLUMNS) === column.key
        ).length,
      })),
    [selectedProjectBugs]
  );

  const selectedProjectWidgetStats = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const twoWeeksFromNow = new Date(today);
    twoWeeksFromNow.setDate(today.getDate() + 14);

    const parseDate = (value) => {
      if (!value) return null;
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return null;
      date.setHours(0, 0, 0, 0);
      return date;
    };

    const activeEpics = selectedProjectEpics.filter(
      (epic) => String(epic?.status || "").toUpperCase() !== "DONE"
    );
    const upcomingEpics = activeEpics.filter((epic) => {
      const deadline = parseDate(epic?.targetDate);
      return deadline && deadline >= today && deadline <= twoWeeksFromNow;
    });
    const overdueEpics = activeEpics.filter((epic) => {
      const deadline = parseDate(epic?.targetDate);
      return deadline && deadline < today;
    });
    const projectDeadline = parseDate(selectedProject?.targetDate);
    const hasUpcomingProjectDeadline =
      projectDeadline && projectDeadline >= today && projectDeadline <= twoWeeksFromNow;

    const completedIssues = selectedProjectIssues.filter((issue) => {
      const issueType = normalizeIssueType(issue?.type, ISSUE_TYPES.TASK);

      if ([ISSUE_TYPES.TASK, ISSUE_TYPES.SUB_TASK].includes(issueType)) {
        return getTaskBoardStatus(issue) === "DONE";
      }

      if (issueType === ISSUE_TYPES.BUG) {
        return getBugColumnKey(issue, DEVELOPER_BUG_COLUMNS) === "closed";
      }

      return ["DONE", "CLOSED"].includes(String(issue?.status || "").toUpperCase());
    }).length;

    const blockedIssues = selectedProjectIssues.filter((issue) => {
      const status = String(issue?.status || issue?.workflowStatus || "").toUpperCase();
      return (
        status.includes("BLOCK") ||
        Boolean(issue?.isBlocked || issue?.blockedBy || issue?.blocker)
      );
    }).length;

    const criticalBugs = selectedProjectBugs.filter((bugIssue) => {
      const severity = String(
        bugIssue?.severity || bugIssue?.priority || bugIssue?.bugDetails?.severity || ""
      ).toUpperCase();
      return severity.includes("CRITICAL") || severity.includes("BLOCKER");
    }).length;

    const completedTasks = selectedProjectTasks.filter(
      (issue) => getTaskBoardStatus(issue) === "DONE"
    ).length;
    const closedBugs = selectedProjectBugs.filter(
      (issue) => getBugColumnKey(issue, DEVELOPER_BUG_COLUMNS) === "closed"
    ).length;
    const releaseReady =
      selectedProjectProgress >= 80 && !blockedIssues && !criticalBugs && !overdueEpics.length;

    return {
      blockedIssues,
      closedBugs,
      completedIssues,
      completedTasks,
      criticalBugs,
      overdueEpics: overdueEpics.length,
      releaseReadiness: releaseReady ? "Ready" : "Needs work",
      upcomingDeadlines: upcomingEpics.length + (hasUpcomingProjectDeadline ? 1 : 0),
      velocityLabel: selectedProjectIssues.length
        ? `${completedIssues} closed`
        : "No issues",
    };
  }, [
    selectedProject?.targetDate,
    selectedProjectBugs,
    selectedProjectEpics,
    selectedProjectIssues,
    selectedProjectProgress,
    selectedProjectTasks,
  ]);

  const selectedProjectWidgets = useMemo(
    () => [
      {
        label: "Upcoming Deadlines",
        value: selectedProjectWidgetStats.upcomingDeadlines,
        helper: "Due in the next 14 days",
        Icon: CalendarClock,
        tone: selectedProjectWidgetStats.upcomingDeadlines ? "amber" : "emerald",
      },
      {
        label: "Overdue Epics",
        value: selectedProjectWidgetStats.overdueEpics,
        helper: "Epic deadlines already missed",
        Icon: AlertTriangle,
        tone: selectedProjectWidgetStats.overdueEpics ? "rose" : "emerald",
      },
      {
        label: "Project Health",
        value: selectedProjectTimelineStatus.label,
        helper: `${selectedProjectProgress}% complete`,
        Icon: HeartPulse,
        tone: getHealthTone(selectedProjectTimelineStatus.label, selectedProjectProgress),
      },
      {
        label: "Roadmap Progress",
        value: `${selectedProjectProgress}%`,
        helper: `${selectedProjectEpics.length} epics tracked`,
        Icon: Route,
        tone: getProgressTone(selectedProjectProgress),
      },
      {
        label: "Milestones",
        value: selectedProjectEpics.length,
        helper: "Planning workstreams",
        Icon: Target,
        tone: selectedProjectEpics.length ? "violet" : "slate",
      },
      {
        label: "Sprint Burndown",
        value: `${selectedProjectWidgetStats.completedTasks}/${selectedProjectTasks.length}`,
        helper: "Tasks completed",
        Icon: TrendingUp,
        tone: getProgressTone(
          selectedProjectTasks.length
            ? Math.round(
                (selectedProjectWidgetStats.completedTasks / selectedProjectTasks.length) *
                  100
              )
            : 0
        ),
      },
      {
        label: "Team Workload",
        value: selectedProjectMembers.length,
        helper: `${selectedProjectTeams.length} attached teams`,
        Icon: Users2,
        tone: selectedProjectMembers.length ? "blue" : "slate",
      },
      {
        label: "Blocked Issues",
        value: selectedProjectWidgetStats.blockedIssues,
        helper: "Needs attention",
        Icon: Link2,
        tone: selectedProjectWidgetStats.blockedIssues ? "rose" : "emerald",
      },
      {
        label: "Critical Bugs",
        value: selectedProjectWidgetStats.criticalBugs,
        helper: "Highest severity bugs",
        Icon: Bug,
        tone: selectedProjectWidgetStats.criticalBugs ? "rose" : "emerald",
      },
      {
        label: "Velocity",
        value: selectedProjectWidgetStats.velocityLabel,
        helper: "Closed work items",
        Icon: Activity,
        tone: selectedProjectWidgetStats.completedIssues ? "blue" : "slate",
      },
      {
        label: "Release Readiness",
        value: selectedProjectWidgetStats.releaseReadiness,
        helper: "Progress, blockers, and bugs",
        Icon: Rocket,
        tone:
          selectedProjectWidgetStats.releaseReadiness === "Ready" ? "emerald" : "amber",
      },
    ],
    [
      selectedProjectEpics.length,
      selectedProjectMembers.length,
      selectedProjectProgress,
      selectedProjectTasks.length,
      selectedProjectTeams.length,
      selectedProjectTimelineStatus.label,
      selectedProjectWidgetStats,
    ]
  );

  useEffect(() => {
    setProjectDetailView("overview");
    const params = new URLSearchParams(location.search);
    const requestedProjectId =
      params.get("projectId") || location.state?.selectedProjectId || "";
    const requestedView =
      params.get("view") || location.state?.projectPanelView || "";
    const shouldRestoreGitActivity =
      requestedProjectId === selectedProject?._id && requestedView === "git-activity";
    setProjectPanelView(
      routeProjectId
        ? "ai-assist"
        : shouldRestoreGitActivity
          ? "git-activity"
          : "details"
    );
    setSettingsTeamId("");
    setSettingsError("");
    setGitConfigError("");
    setGitTestResult(null);
    setGitSyncResult(null);
    setSelectedProjectDeleteConfirmation("");
    setIsSelectedProjectDeleteOpen(false);
  }, [
    location.search,
    location.state?.projectPanelView,
    location.state?.selectedProjectId,
    routeProjectId,
    selectedProject?._id,
  ]);

  useEffect(() => {
    if (!selectedProject) {
      return;
    }

    setProjectSettings({
      name: selectedProject.name || "",
      description: selectedProject.description || "",
      targetDate: selectedProject.targetDate && !Number.isNaN(new Date(selectedProject.targetDate).getTime())
        ? new Date(selectedProject.targetDate).toISOString().slice(0, 10)
        : "",
      status: getProjectStatus(selectedProject),
      priority: selectedProject.priority || "Medium",
      themeColor: getProjectThemeColor(selectedProject),
      projectManager: resolveUserId(selectedProject.projectManager || selectedProject.manager),
      teamLead: resolveUserId(selectedProject.teamLead),
      qaLead: resolveUserId(selectedProject.qaLead),
    });
    setProjectDeliveryConfig(normalizeProjectDeliveryConfiguration(selectedProject));
  }, [selectedProject]);

  const handleCreateProject = async (payload) => {
    await createProjectMutation.mutateAsync(payload);
    setIsCreateDialogOpen(false);
  };

  const handleCreateTeam = async (payload) => {
    await createTeamMutation.mutateAsync(payload);
    setIsCreateTeamDialogOpen(false);
    showToast("success", "Team created successfully.");
  };

  const handleSettingsChange = (field, value) => {
    setProjectSettings((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handleSaveProjectSettings = async () => {
    if (!selectedProject) {
      return;
    }

    if (!projectSettings.name.trim()) {
      setSettingsError("Project name is required.");
      return;
    }

    try {
      setSettingsError("");
      await updateProjectMutation.mutateAsync({
        projectId: selectedProject._id,
        payload: {
          name: projectSettings.name.trim(),
          description: projectSettings.description.trim(),
          targetDate: projectSettings.targetDate || null,
          status: projectSettings.status,
          priority: projectSettings.priority,
          themeColor: projectSettings.themeColor,
          projectManager: projectSettings.projectManager || null,
          teamLead: projectSettings.teamLead || null,
          qaLead: projectSettings.qaLead || null,
        },
      });
    } catch (error) {
      setSettingsError(error.response?.data?.message || "Unable to update project.");
    }
  };

  const handleHoldSelectedProject = async () => {
    if (!selectedProject) {
      return;
    }

    try {
      await updateProjectMutation.mutateAsync({
        projectId: selectedProject._id,
        payload: {
          status: "On Hold",
        },
      });
    } catch (error) {
      showToast(
        "error",
        error.response?.data?.message || "Unable to put this project on hold."
      );
    }
  };

  const handleCompleteSelectedProject = async () => {
    if (!selectedProject) {
      return;
    }

    try {
      await updateProjectStatusMutation.mutateAsync({
        projectId: selectedProject._id,
        isCompleted: true,
      });
      showToast("success", "Project marked as completed.");
    } catch (error) {
      showToast(
        "error",
        error.response?.data?.message || "Unable to mark this project as completed."
      );
    }
  };

  const handleSaveGitConfiguration = async () => {
    if (!selectedProject) {
      return;
    }

    if (!canManageGitConfiguration) {
      setGitConfigError("Only Admins and Managers can save Git configuration.");
      return;
    }
    if (!projectDeliveryConfig.git.repositoryOwner.trim()) {
      setGitConfigError("Repository owner is required.");
      return;
    }
    if (!projectDeliveryConfig.git.repositoryName.trim()) {
      setGitConfigError("Repository name is required.");
      return;
    }
    if (!projectDeliveryConfig.git.repositoryUrl.trim()) {
      setGitConfigError("Repository URL is required.");
      return;
    }
    if (!projectDeliveryConfig.git.defaultBranch.trim()) {
      setGitConfigError("Default branch is required.");
      return;
    }
    if (!projectDeliveryConfig.git.tokenConfigured && !projectDeliveryConfig.git.token?.trim()) {
      setGitConfigError("GitHub Personal Access Token is required before saving.");
      return;
    }
    if (!projectDeliveryConfig.git.tokenAcknowledged) {
      setGitConfigError("Confirm the GitHub Personal Access Token checklist before saving.");
      return;
    }
    if (!projectDeliveryConfig.deliveryModules.some((module) => module.name.trim())) {
      setGitConfigError("At least one module is required.");
      return;
    }

    try {
      setGitConfigError("");
      await updateProjectDeliveryWorkflowMutation.mutateAsync({
        projectId: selectedProject._id,
        payload: {
          git: projectDeliveryConfig.git,
          repository: projectDeliveryConfig.repository,
          deliveryWorkflow: projectDeliveryConfig.deliveryWorkflow,
          deliveryModules: projectDeliveryConfig.deliveryModules,
          defaultTestSuites: projectDeliveryConfig.defaultTestSuites,
          testCases: projectDeliveryConfig.testCases,
        },
      });
    } catch (error) {
      setGitConfigError(
        error.response?.data?.message || "Unable to update Git configuration."
      );
    }
  };

  const handleTestGitConnection = async (config = projectDeliveryConfig) => {
    if (!selectedProject) {
      return;
    }

    if (!canManageGitConfiguration) {
      setGitTestResult({ type: "error", message: "Only Admins and Managers can test Git configuration." });
      return;
    }

    try {
      setGitTestResult(null);
      await testProjectGitConnectionMutation.mutateAsync({
        projectId: selectedProject._id,
        payload: { git: config.git },
      });
    } catch {
      // The mutation owns the visible error state.
    }
  };

  const handleSyncGitRepository = async () => {
    if (!selectedProject) {
      return;
    }

    if (!canManageGitConfiguration) {
      setGitSyncResult({ type: "error", message: "Only Admins and Managers can synchronize Git configuration." });
      return;
    }

    try {
      setGitSyncResult(null);
      await syncProjectGitRepositoryMutation.mutateAsync({
        projectId: selectedProject._id,
      });
    } catch {
      // The mutation owns the visible error state.
    }
  };

  const handleAttachSettingsTeam = async () => {
    if (!selectedProject || !settingsTeamId) {
      setSettingsError("Select a team to attach.");
      return;
    }

    try {
      setSettingsError("");
      await attachProjectTeamMutation.mutateAsync({
        projectId: selectedProject._id,
        teamId: settingsTeamId,
      });
      setSettingsTeamId("");
    } catch (error) {
      setSettingsError(error.response?.data?.message || "Unable to attach team.");
    }
  };

  const handleDetachSettingsTeam = async (team) => {
    if (!selectedProject || !team?._id) {
      return;
    }

    try {
      setSettingsError("");
      await detachProjectTeamMutation.mutateAsync({
        projectId: selectedProject._id,
        teamId: team._id,
      });
    } catch (error) {
      setSettingsError(error.response?.data?.message || "Unable to detach team.");
    }
  };

  const handleSelectedProjectDeleteDialogChange = (open) => {
    setIsSelectedProjectDeleteOpen(open);

    if (!open) {
      setSelectedProjectDeleteConfirmation("");
    }
  };

  const handleDeleteSelectedProject = async () => {
    if (!selectedProject || !isSelectedProjectDeleteConfirmationValid) {
      return;
    }

    await deleteProjectMutation.mutateAsync(selectedProject._id);
    handleSelectedProjectDeleteDialogChange(false);
    setSelectedProjectId("");
    showToast("success", "Project deleted successfully.");
  };

  const handleEpicSubmit = async (payload) => {
    if (!selectedProject) {
      throw new Error("Select a project before saving an epic.");
    }

    if (epicDialogState.epic) {
      const { issueIds: _issueIds, ...epicPayload } = payload;
      const updatedEpic = await updateEpicMutation.mutateAsync({
        id: epicDialogState.epic._id,
        payload: epicPayload,
      });
      showToast("success", `${epicPayload.name} was updated.`);
      return updatedEpic;
    }

    const { issueIds = [], ...epicPayload } = payload;
    const createdEpic = await createEpicMutation.mutateAsync({
      projectId: selectedProject._id,
      ...epicPayload,
    });

    if (issueIds.length) {
      await Promise.all(
        issueIds.map((issueId) =>
          updateIssuePlanning({
            id: issueId,
            payload: { epicId: createdEpic._id },
          })
        )
      );
      await queryClient.invalidateQueries({ queryKey: ["issues"] });
    }

    showToast(
      "success",
      `${createdEpic.name} was created${issueIds.length ? ` with ${issueIds.length} linked work item${issueIds.length === 1 ? "" : "s"}` : ""}.`
    );
    return createdEpic;
  };

  const handleEpicDialogOpenChange = (open) => {
    setEpicDialogState((current) => ({
      ...current,
      open,
      epic: open ? current.epic : null,
    }));
  };

  const isInlineEpicEditor = activeTab === "projects" && projectMode === "planning";

  if (projectsError) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-rose-700">
          {projectsError.response?.data?.message || "Unable to load projects."}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="h-full min-h-0 w-full overflow-y-auto rounded-[20px] bg-slate-50/60 dark:bg-transparent lg:overflow-hidden">
      <ToastNotice toast={toast} onDismiss={() => setToast(null)} />

      <div className="grid min-h-full w-full gap-4 lg:h-full lg:min-h-0 lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)] 2xl:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="min-h-0 min-w-0 rounded-[20px] border border-slate-200/80 bg-white/95 p-3 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.22)] dark:border-slate-800 dark:bg-slate-900/95 lg:overflow-y-auto">
          <div className="flex min-h-0 flex-col gap-4">
            <Button
              className="h-11 w-full justify-center rounded-xl"
              type="button"
              onClick={() => {
                setIsCreateTeamDialogOpen(false);
                setIsCreateDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Create Project
            </Button>
            <nav className="grid grid-cols-2 gap-1 sm:grid-cols-4 lg:block lg:space-y-1" aria-label="Project page sidebar">
              {[
                {
                  label: "All Projects",
                  Icon: FolderKanban,
                  iconTone: "text-blue-600",
                  active: activeSidebarItem === "all-projects",
                  action: () => {
                    updateActiveTab("projects", "all-projects", "all", "overview");
                    setProjectSearch("");
                  },
                },
                {
                  label: "Active",
                  Icon: CheckCircle2,
                  iconTone: "text-emerald-600",
                  active: activeSidebarItem === "active",
                  action: () => {
                    updateActiveTab("projects", "active", "Active", "overview");
                  },
                },
                {
                  label: "On Hold",
                  Icon: Archive,
                  iconTone: "text-amber-600",
                  active: activeSidebarItem === "on-hold",
                  action: () => {
                    updateActiveTab("projects", "on-hold", "On Hold", "overview");
                  },
                },
                {
                  label: "Completed",
                  Icon: ShieldCheck,
                  iconTone: "text-green-600",
                  active: activeSidebarItem === "completed",
                  action: () => {
                    updateActiveTab("projects", "completed", "Completed", "overview");
                  },
                },
                {
                  label: "Epics",
                  Icon: Layers3,
                  iconTone: "text-indigo-600",
                  active: activeSidebarItem === "epics",
                  action: handleOpenEpics,
                },
                {
                  label: "AI Assist",
                  Icon: Sparkles,
                  iconTone: "text-violet-600",
                  active: activeSidebarItem === "ai-assist",
                  action: handleOpenAIAssist,
                },
                {
                  label: "Teams",
                  Icon: Users2,
                  iconTone: "text-emerald-700",
                  active: activeSidebarItem === "teams",
                  highlight: "green",
                  action: () => updateActiveTab("teams", "teams"),
                },
              ].map(({ label, Icon, active, action, highlight, iconTone }) => (
                <Fragment key={label}>
                {label === "Epics" ? <div role="separator" className="col-span-full my-2 border-t border-slate-200 dark:border-slate-700 lg:my-3" /> : null}
                <button
                  className={`group flex h-10 w-full items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                    active
                      ? highlight === "green"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : highlight
                        ? "border-violet-300 bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-200"
                        : "border-[#B6D4FE] bg-[#E9F2FF] text-[#0C66E4] dark:border-blue-500/50 dark:bg-blue-950/40 dark:text-blue-300"
                      : highlight === "green"
                        ? "border-emerald-100 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                        : "border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  }`}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={action}
                >
                  <Icon className={`h-4 w-4 shrink-0 transition duration-200 group-hover:scale-110 group-hover:-rotate-3 ${active || highlight === "green" ? iconTone : "text-slate-600 dark:text-slate-400"}`} />
                  {label}
                </button>
                </Fragment>
              ))}
            </nav>
          </div>
        </aside>

        <main className="min-h-0 min-w-0 lg:overflow-hidden">

      {(isCreateDialogOpen || isCreateTeamDialogOpen) ? (
        <section className="h-full min-h-0 overflow-y-auto rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          {isCreateDialogOpen ? (
            <>
              <ProjectComposer
                onSubmit={handleCreateProject}
                isPending={createProjectMutation.isPending}
                users={users}
                teams={teams}
                formId="create-project-form"
                usersErrorMessage={isUsersLoading ? "" : usersErrorMessage}
                teamsErrorMessage={isTeamsLoading ? "" : teamsErrorMessage}
                canManageGitConfiguration={canManageGitConfiguration}
              />
              <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCreateDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  form="create-project-form"
                  type="submit"
                  disabled={createProjectMutation.isPending}
                >
                  {createProjectMutation.isPending ? "Creating..." : "Create Project"}
                </Button>
              </div>
            </>
          ) : (
            <>
              {workspaceUsersErrorMessage && !isWorkspaceUsersLoading ? (
                <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {workspaceUsersErrorMessage}
                </div>
              ) : null}
              {isWorkspaceUsersLoading ? (
                <Skeleton className="h-40 w-full rounded-xl" />
              ) : (
                <TeamComposer
                  users={workspaceUsers}
                  workspaceId={workspaceScope}
                  isPending={createTeamMutation.isPending}
                  onSubmit={handleCreateTeam}
                  onCancel={() => setIsCreateTeamDialogOpen(false)}
                />
              )}
            </>
          )}
        </section>
      ) : null}

      {activeTab === "projects" && projectMode === "overview" && !isCreateDialogOpen && !isCreateTeamDialogOpen ? (
        <section
          aria-labelledby="projects-tab"
          className={cn(
            "grid min-h-0 min-w-0 w-full gap-4 lg:h-full",
            isProjectListCollapsed
              ? "grid-cols-1"
              : "md:grid-cols-[minmax(240px,0.85fr)_minmax(0,1.15fr)] xl:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.6fr)] 2xl:grid-cols-[400px_minmax(0,1fr)]"
          )}
          id="projects-panel"
          role="tabpanel"
        >
          <aside id="project-list-panel" aria-labelledby="project-list-title" className={cn("flex h-[min(65dvh,640px)] min-h-[320px] min-w-0 flex-col overflow-hidden rounded-[20px] border border-slate-200/80 bg-white shadow-[0_8px_24px_-18px_rgba(15,23,42,0.22)] dark:border-slate-800 dark:bg-slate-900/95 lg:h-full lg:min-h-0", isProjectListCollapsed && "hidden")}>
              <div className="shrink-0 space-y-3 px-4 pb-3 pt-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h1 id="project-list-title" className="text-xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">
                      Projects
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      {filteredProjects.length} of {projects.length} projects
                    </p>
                  </div>
                  {selectedProject ? (
                    <Button
                      className="h-8 w-8 shrink-0 rounded-lg p-0"
                      type="button"
                      variant="outline"
                      aria-expanded={!isProjectListCollapsed}
                      aria-label="Collapse projects list"
                      aria-controls="project-list-panel"
                      title="Collapse projects list"
                      onClick={() => setIsProjectListCollapsed(true)}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
                    placeholder="Search projects..."
                    aria-label="Search projects"
                    value={projectSearch}
                    onChange={(event) => setProjectSearch(event.target.value)}
                  />
                </div>

              </div>

            <div role="region" aria-label="Project list" tabIndex={0} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-2 pb-3 pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500/50 [scrollbar-color:rgba(148,163,184,.35)_transparent] [scrollbar-width:thin]">
              {isProjectsLoading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <Skeleton
                    key={`project-list-skeleton-${index}`}
                    className="h-[108px] w-full rounded-2xl"
                  />
                ))
              ) : filteredProjects.length ? (
                filteredProjects.map((project) => {
                  const isSelected = selectedProject?._id === project._id;
                  const themeColor = getProjectThemeColor(project);
                  const listProgress = getProjectListProgress(project);

                  return (
                    <button
                      key={project._id}
                      ref={isSelected ? selectedProjectCardRef : null}
                      className={`group flex min-h-[108px] w-full items-start gap-3 rounded-2xl border p-3 text-left shadow-[0_2px_8px_rgba(15,23,42,0.04)] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${
                        isSelected
                          ? "border-[#B6D4FE] bg-[#E9F2FF] dark:border-blue-500/50 dark:bg-blue-950/50"
                          : "border-slate-200/80 bg-white hover:border-[#B6D4FE] hover:bg-[#F3F8FF] hover:shadow-[0_4px_14px_rgba(37,99,235,0.10)] dark:border-slate-700 dark:bg-slate-900/90 dark:hover:border-slate-600 dark:hover:bg-slate-800/80"
                      }`}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (routeProjectId) {
                          setSelectedProjectId(project._id);
                          navigate(`/projects/${project._id}/ai-assist`);
                          return;
                        }
                        setSelectedProjectId(project._id);
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-[var(--project-color)] dark:text-blue-200"
                        style={{
                          backgroundColor: `${themeColor}18`,
                          "--project-color": themeColor,
                        }}
                      >
                        {getProjectInitials(project)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          <span className={cn(
                            "min-w-0 break-words text-sm font-semibold leading-5",
                            isSelected ? "text-blue-950 dark:text-blue-100" : "text-slate-950 dark:text-slate-100"
                          )} title={project.name}>
                            {project.name}
                          </span>
                          <span className={cn("shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold", getStatusChipClassName(getProjectStatus(project)))}>
                            {getProjectStatus(project)}
                          </span>
                        </span>
                        <span className={cn(
                          "mt-1 flex flex-wrap items-center gap-1.5 text-xs",
                          isSelected ? "text-blue-700/80 dark:text-blue-300/80" : "text-slate-500 dark:text-slate-400"
                        )}>
                          <span>{project.issueCount || 0} issues</span>
                          <span>/</span>
                          <span>{getProjectMemberCount(project)} members</span>
                        </span>
                        <span className="mt-2 flex items-center gap-2">
                          <span role="progressbar" aria-label={`${project.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={listProgress}
                            className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                            <span className="block h-full rounded-full bg-blue-600 dark:bg-blue-400" style={{ width: `${listProgress}%` }} />
                          </span>
                          <span className="min-w-8 text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">{listProgress}%</span>
                        </span>
                      </span>
                    </button>
                  );
                })
              ) : (
                <Card>
                  <CardContent className="p-4 text-sm text-slate-500">
                    No projects found.
                  </CardContent>
                </Card>
              )}
            </div>
          </aside>

          <div className={cn("min-h-0 min-w-0 overflow-y-auto overscroll-contain md:max-h-[min(65dvh,640px)] lg:max-h-none", selectedProject && "space-y-4 pb-10 pr-1")}>
            {selectedProject ? (
              <>
                {projectPanelView !== "ai-assist" ? (
                <Card className="overflow-hidden rounded-[18px] border-[#EEF2F7] bg-white shadow-[0_2px_12px_rgba(0,0,0,.04)]">
                  <CardContent className="p-0">
                    <div
                      className="h-1.5"
                      style={{ backgroundColor: getProjectThemeColor(selectedProject) }}
                    />
                    <div
                      className="flex flex-col gap-3 px-5 py-4 transition-colors lg:flex-row lg:items-start lg:justify-between"
                      style={{
                        background: `linear-gradient(110deg, ${getProjectThemeColor(selectedProject)}24 0%, ${getProjectThemeColor(selectedProject)}10 58%, var(--app-surface) 100%)`,
                        borderBottom: `1px solid ${getProjectThemeColor(selectedProject)}24`,
                      }}
                    >
                      <div className="flex min-w-0 items-start gap-4">
                        <div className="min-w-0">
                          <div className="mb-1 flex items-center justify-between gap-3">
                            <p className="text-xs font-medium text-slate-500">
                              Projects / {selectedProject.name}
                            </p>
                            {isProjectListCollapsed ? (
                              <Button
                                className="h-8 w-8 shrink-0 rounded-lg p-0"
                                type="button"
                                variant="outline"
                                aria-expanded={false}
                                aria-label="Expand projects list"
                                aria-controls="project-list-panel"
                                title="Expand projects list"
                                onClick={() => setIsProjectListCollapsed(false)}
                              >
                                <ChevronRight className="h-4 w-4" />
                              </Button>
                            ) : null}
                          </div>
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <h2 className="truncate text-2xl font-semibold tracking-tight text-slate-950">
                              {selectedProject.name}
                            </h2>
                            <button
                              aria-label={
                                isProjectFavorite(selectedProject)
                                  ? "Unstar project"
                                  : "Star project"
                              }
                              aria-pressed={isProjectFavorite(selectedProject)}
                              className={`rounded-lg p-1 transition hover:bg-slate-50 hover:text-amber-500 ${
                                isProjectFavorite(selectedProject)
                                  ? "text-amber-500"
                                  : "text-slate-400"
                              }`}
                              disabled={updateProjectFavoriteMutation.isPending}
                              type="button"
                              title={
                                isProjectFavorite(selectedProject)
                                  ? "Unstar project"
                                  : "Star project"
                              }
                              onClick={() =>
                                updateProjectFavoriteMutation.mutate({
                                  projectId: selectedProject._id,
                                  isFavorite: !isProjectFavorite(selectedProject),
                                })
                              }
                            >
                              <Star
                                className="h-4 w-4"
                                fill={
                                  isProjectFavorite(selectedProject)
                                    ? "currentColor"
                                    : "none"
                                }
                              />
                            </button>
                            <button
                              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white/80 hover:text-blue-700"
                              type="button"
                              title="View project description"
                              aria-label="View project description"
                              onClick={() => setIsProjectDescriptionOpen(true)}
                            >
                              <FileText className="h-4 w-4" />
                            </button>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span>
                              Owner: {getProjectOwnerName(selectedProject)}
                            </span>
                            <span className="text-slate-300">/</span>
                            <span className={`rounded-full border px-2.5 py-1 ${getStatusChipClassName(getProjectStatus(selectedProject))}`}>
                              {getProjectStatus(selectedProject)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="grid shrink-0 grid-cols-[40px_auto_auto] items-center justify-end gap-2">
                        <Button
                          className="h-10 w-10 rounded-xl px-0"
                          variant="outline"
                          type="button"
                          title="Project settings"
                          onClick={() => setProjectPanelView("settings")}
                          disabled={!canManageProjects}
                        >
                          <Settings className="h-4 w-4" />
                        </Button>
                        <div className="relative">
                          <Button
                            className="h-10 rounded-xl"
                            type="button"
                            onClick={() => setIsQuickAddOpen((current) => !current)}
                          >
                            <Plus className="h-4 w-4" />
                            Create
                            <ChevronDown className="h-3.5 w-3.5" />
                          </Button>
                          {isQuickAddOpen ? (
                            <div className="absolute right-0 top-11 z-20 w-44 overflow-hidden rounded-xl border border-[#EEF2F7] bg-white p-1 shadow-[0_18px_46px_-28px_rgba(15,23,42,0.35)] dark:border-slate-800 dark:bg-slate-900">
                              {[
                                { label: "Story", path: `/stories?projectId=${selectedProject._id}` },
                                { label: "Task", path: `/tasks?projectId=${selectedProject._id}` },
                                { label: "Bug", path: `/issues?projectId=${selectedProject._id}` },
                                {
                                  label: "Epic",
                                  action: () => {
                                    handleOpenEpics();
                                    setEpicDialogState({ open: true, epic: null });
                                  },
                                },
                                { label: "Sprint", path: `/sprint-planning?projectId=${selectedProject._id}` },
                              ].map((item) => (
                                <button
                                  key={item.label}
                                  className="flex h-9 w-full items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-[#E9F2FF] hover:text-[#0C66E4] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                                  type="button"
                                  onClick={() => {
                                    setIsQuickAddOpen(false);
                                    item.path ? navigate(item.path) : item.action?.();
                                  }}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  {item.label}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        <Button
                          className="h-10 rounded-xl"
                          variant="outline"
                          type="button"
                          disabled={
                            !canManageProjects ||
                            updateProjectMutation.isPending ||
                            getProjectStatus(selectedProject) === "On Hold" ||
                            getProjectStatus(selectedProject) === "Completed"
                          }
                          onClick={handleHoldSelectedProject}
                        >
                          <Archive className="h-4 w-4" />
                          Hold
                        </Button>
                        <Button
                          className="col-span-2 h-10 rounded-xl"
                          variant="outline"
                          type="button"
                          disabled={
                            !canManageProjects ||
                            updateProjectStatusMutation.isPending ||
                            getProjectStatus(selectedProject) === "Completed"
                          }
                          onClick={handleCompleteSelectedProject}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Mark Completed
                        </Button>
                        <Button
                          className="h-10 w-10 rounded-xl border-rose-200 px-0 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          variant="outline"
                          type="button"
                          title="Delete project"
                          aria-label="Delete project"
                          disabled={!canManageProjects || deleteProjectMutation.isPending}
                          onClick={() => handleSelectedProjectDeleteDialogChange(true)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
                ) : null}

                {projectPanelView !== "ai-assist" ? (
                <>
                  <div className="grid gap-3 rounded-[18px] border border-slate-200 bg-white p-3 shadow-sm lg:grid-cols-3">
                    <div className="flex min-w-0 items-center gap-4 border-b border-slate-100 p-2 pb-4 lg:border-b-0 lg:border-r lg:pb-2 lg:pr-5">
                      <CompletionRing value={selectedProjectProgress} />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-500">Progress</p>
                        <p className="text-lg font-bold text-slate-950">{selectedProjectProgress}%</p>
                        <p className="text-xs text-slate-500">{selectedProjectIssues.length} work items</p>
                      </div>
                    </div>
                    <div className="flex min-w-0 items-center gap-4 border-b border-slate-100 p-2 pb-4 lg:border-b-0 lg:border-r lg:pb-2 lg:pr-5">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-violet-700">
                        <CalendarClock className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-500">Deadline</p>
                        <p className="truncate text-base font-bold text-slate-950">
                          {selectedProject.targetDate ? formatShortDate(selectedProject.targetDate) : "No deadline set"}
                        </p>
                        <button
                          className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                          type="button"
                          onClick={() => setProjectPanelView("settings")}
                        >
                          {selectedProject.targetDate ? selectedProjectDaysRemainingMeta.label : "Set project deadline"}
                        </button>
                      </div>
                    </div>
                    <div className="flex min-w-0 items-center gap-4 p-2">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-orange-600">
                        <HeartPulse className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-500">Health</p>
                        <p className="truncate text-base font-bold text-slate-950">
                          {selectedProjectTimelineStatus.label === "No deadline" ? "Awaiting milestones" : selectedProjectTimelineStatus.label}
                        </p>
                        <p className="text-xs text-slate-500">Delivery signal</p>
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                      { label: "Issues", value: selectedProjectIssues.length || selectedProject.issueCount || 0, helper: `${selectedProjectTasks.length} tasks / ${selectedProjectBugs.length} bugs`, Icon: Layers3, tone: "bg-blue-50 text-blue-600", detail: "issues" },
                      { label: "Members", value: selectedProjectMembers.length || getProjectMemberCount(selectedProject), helper: "Assigned people", Icon: Users2, tone: "bg-rose-50 text-rose-600", detail: "members" },
                      { label: "Teams", value: selectedProjectTeams.length, helper: "Attached teams", Icon: Users2, tone: "bg-emerald-50 text-emerald-600", detail: "teams" },
                      { label: "Budget", value: formatBudget(selectedProject) === "-" ? "Not configured" : formatBudget(selectedProject), helper: "Planned spend", Icon: WalletCards, tone: "bg-violet-50 text-violet-600", detail: "settings" },
                    ].map(({ label, value, helper, Icon, tone, detail }) => (
                      <button
                        key={label}
                        className="flex min-w-0 items-center gap-3 rounded-[18px] border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        type="button"
                        aria-label={`Open project ${label.toLowerCase()}`}
                        onClick={() => {
                          setProjectPanelView("details");
                          setProjectDetailView(detail === "settings" ? "overview" : detail);
                          if (routeProjectId) {
                            navigate(`/projects?projectId=${selectedProject._id}`);
                          }
                        }}
                      >
                        <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${tone}`}>
                          <Icon className="h-6 w-6" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-500">{label}</p>
                          <p className="truncate text-base font-bold text-slate-950">{value}</p>
                          <p className="truncate text-xs text-slate-500">{helper}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
                ) : null}

                <div className="overflow-hidden rounded-[18px] border border-slate-200 bg-white px-4 shadow-sm">
                  <nav
                    className="-mb-px flex gap-2 overflow-x-auto"
                    aria-label="Project sections"
                    style={{ scrollbarWidth: "none" }}
                  >
                  {[
                    { id: "details", label: "Overview", detail: "overview", Icon: FolderKanban },
                    { id: "roadmap", label: "Roadmap", Icon: Route },
                    { id: "tasks", label: "Tasks", detail: "tasks", Icon: ClipboardList },
                    { id: "bugs", label: "Bugs", detail: "bugs", Icon: Bug },
                    { id: "reports", label: "Reports", path: "/reports", Icon: BarChart3 },
                    { id: "git-activity", label: "Git Activity", Icon: GitCommit },
                    { id: "git", label: "Git Configuration", Icon: GitBranch },
                    { id: "settings", label: "Settings", Icon: Settings2 },
                  ].map(({ id, label, detail, path, Icon }) => {
                    const isActive = projectPanelView === id;
                    const themeColor = getProjectThemeColor(selectedProject);

                    return (
                      <button
                        key={id}
                        className={`group relative inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-t-lg px-3 text-sm font-semibold transition-colors ${
                          isActive
                            ? "text-slate-950"
                            : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                        }`}
                        type="button"
                        aria-label={label}
                        title={label}
                        aria-current={isActive ? "page" : undefined}
                        style={isActive ? { backgroundColor: `${themeColor}12` } : undefined}
                        onClick={() => {
                          if (path) {
                            navigate(`${path}?projectId=${encodeURIComponent(selectedProject._id)}`);
                            return;
                          }

                          if (routeProjectId) {
                            navigate(`/projects?projectId=${selectedProject._id}`);
                          }

                          setProjectPanelView(id);
                          if (detail) {
                            setProjectDetailView(detail);
                          }
                        }}
                      >
                        <Icon
                          className="h-4 w-4 shrink-0 transition-transform group-hover:-translate-y-0.5"
                          style={{ color: isActive ? themeColor : undefined }}
                        />
                        {id === "settings" ? null : label}
                        {isActive ? (
                          <span
                            className="absolute inset-x-3 bottom-0 h-[3px] rounded-full"
                            style={{ backgroundColor: themeColor }}
                          />
                        ) : null}
                      </button>
                    );
                  })}
                  </nav>
                </div>

                {projectPanelView === "roadmap" ? (
                <section className="rounded-[18px] border border-[#EEF2F7] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,.04)]">
                  <div className="flex flex-col gap-3 border-b border-[#EEF2F7] pb-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h3 className="text-base font-semibold text-slate-950">
                        Roadmap
                      </h3>
                      <p className="mt-1 text-sm text-slate-500">
                        {formatShortDate(selectedProject.startDate)} to{" "}
                        {formatShortDate(selectedProject.targetDate)} /{" "}
                        {getPeriodLabel(
                          selectedProject.startDate,
                          selectedProject.targetDate
                        )}
                      </p>
                    </div>
                    <span
                      className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${selectedProjectTimelineStatus.className}`}
                    >
                      {selectedProjectTimelineStatus.label}
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    {selectedProjectEpics.length ? (
                      selectedProjectEpics.map((epic) => {
                        const epicStatus = getTimelineStatus(epic);

                        return (
                          <div
                            key={epic._id || epic.name}
                            className="grid gap-3 rounded-xl border border-[#EEF2F7] bg-slate-50 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto]"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-950">
                                {epic.name}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                {formatShortDate(epic.startDate)} to{" "}
                                {formatShortDate(epic.targetDate)}
                              </p>
                            </div>
                            <span
                              className={`h-fit w-fit rounded-full px-3 py-1 text-xs font-semibold ${epicStatus.className}`}
                            >
                              {epicStatus.label}
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-sm text-slate-500">
                        <div className="mx-auto flex max-w-sm flex-col items-center text-center">
                          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F5F3FF] text-indigo-600">
                            <Layers3 className="h-5 w-5" />
                          </span>
                          <p className="mt-3 text-sm font-semibold text-slate-950">
                            No roadmap yet
                          </p>
                          <p className="mt-1 text-xs leading-5 text-slate-500">
                            Create your first epic to start tracking delivery phases.
                          </p>
                          <Button
                            className="mt-3 h-8 rounded-lg px-3 text-xs"
                            type="button"
                            onClick={() => {
                              handleOpenEpics();
                              setEpicDialogState({ open: true, epic: null });
                            }}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Create Epic
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
                ) : null}

                {projectPanelView === "ai-assist" ? (
                  <ProjectAIAssist project={selectedProject} />
                ) : null}

                {["details", "tasks", "bugs"].includes(projectPanelView) ? (
                <section className="space-y-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-950">
                      {projectDetailView === "tasks"
                        ? "Task Overview"
                        : projectDetailView === "bugs"
                          ? "Bug Overview"
                          : projectDetailView === "members"
                            ? "Project Members"
                            : projectDetailView === "teams"
                              ? "Attached Teams"
                              : projectDetailView === "issues"
                                ? "Project Issues"
                              : "Project Details"}
                    </h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {projectDetailView === "tasks"
                        ? "Tasks are separated into To Do, In Progress, and Done."
                        : projectDetailView === "bugs"
                          ? "Bugs are separated by the bug workflow stages."
                          : projectDetailView === "members"
                            ? "All people available through project ownership and attached teams."
                            : projectDetailView === "teams"
                              ? "Workspace teams attached to this project."
                              : projectDetailView === "issues"
                                ? "All tasks and bugs assigned to this project."
                              : "Selected project summary, ownership, teams, and epics."}
                    </p>
                  </div>

                  {projectDetailView === "tasks" ? (
                    <div className="grid gap-3 md:grid-cols-3">
                      {taskStatusRows.map((row) => (
                        <div
                          key={row.key}
                          className={`rounded-2xl border p-4 ${row.borderClassName || "border-[#EEF2F7]"} ${row.surfaceClassName || "bg-white"}`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className={`h-2.5 w-2.5 rounded-full ${row.accentClassName}`} />
                            <span className="text-2xl font-semibold text-slate-950">
                              {row.count}
                            </span>
                          </div>
                          <h4 className="mt-3 text-sm font-semibold text-slate-950">
                            {row.label === "Open" ? "To Do" : row.label}
                          </h4>
                          <p className="mt-1 text-sm text-slate-500">{row.helper}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {projectDetailView === "bugs" ? (
                    <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
                      {bugStatusRows.map((row) => (
                        <div
                          key={row.key}
                          className={`rounded-2xl border p-4 ${row.borderClassName || "border-[#EEF2F7]"} ${row.surfaceClassName || "bg-white"}`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className={`h-2.5 w-2.5 rounded-full ${row.accentClassName}`} />
                            <span className="text-2xl font-semibold text-slate-950">
                              {row.count}
                            </span>
                          </div>
                          <h4 className="mt-3 text-sm font-semibold text-slate-950">
                            {row.label}
                          </h4>
                          <p className="mt-1 text-sm text-slate-500">{row.helper}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {projectDetailView === "members" ? (
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {selectedProjectMembers.length ? (
                        selectedProjectMembers.map((member) => (
                          <div
                            key={resolveUserId(member)}
                            className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4"
                          >
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-sm font-semibold text-blue-700">
                              {getInitials(member.name || member.email || "User")}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-slate-950">
                                {member.name || member.email || "Unnamed member"}
                              </span>
                              <span className="mt-1 block truncate text-xs text-slate-500">
                                {[member.projectRole || member.role, member.membershipSource]
                                  .filter(Boolean)
                                  .join(" / ") || "Project member"}
                              </span>
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-5 text-sm text-slate-500 md:col-span-2 xl:col-span-3">
                          No members are attached to this project yet.
                        </div>
                      )}
                    </div>
                  ) : null}

                  {projectDetailView === "teams" ? (
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {selectedProjectTeams.length ? (
                        selectedProjectTeams.map((team) => (
                          <div
                            key={team._id || team.name}
                            className="rounded-2xl border border-slate-200 bg-white p-4"
                          >
                            <div className="flex items-center gap-3">
                              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-sm font-semibold text-indigo-700">
                                {getInitials(team.name || "Team")}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-slate-950">
                                  {team.name || "Untitled team"}
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                  {team.memberCount || team.members?.length || 0} members
                                </p>
                              </div>
                            </div>
                            {team.members?.length ? (
                              <div className="mt-4 border-t border-slate-100 pt-3">
                                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                  Team members
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {team.members.map((entry) => {
                                    const member = entry?.user || entry?.userId || entry;
                                    const memberId = resolveUserId(member);
                                    return (
                                      <span
                                        key={memberId || member?.email || member?.name}
                                        className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600"
                                      >
                                        {member?.name || member?.email || "Team member"}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                          </div>
                        ))
                      ) : (
                        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-5 text-sm text-slate-500 md:col-span-2 xl:col-span-3">
                          No teams are attached to this project yet.
                        </div>
                      )}
                    </div>
                  ) : null}

                  {projectDetailView === "issues" ? (
                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      {isSelectedProjectIssuesLoading ? (
                        <div className="p-5 text-sm text-slate-500">Loading project issues...</div>
                      ) : selectedProjectIssues.length ? (
                        <div className="divide-y divide-slate-100">
                          {selectedProjectIssues.map((issue) => {
                            const issueType = normalizeIssueType(issue?.type, ISSUE_TYPES.TASK);
                            const isBug = issueType === ISSUE_TYPES.BUG;
                            const status = isBug
                              ? getBugColumnKey(issue, DEVELOPER_BUG_COLUMNS)
                              : getTaskBoardStatus(issue);
                            return (
                              <button
                                key={issue._id}
                                className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                                type="button"
                                onClick={() => navigate(`/${isBug ? "bugs" : "tasks"}?projectId=${encodeURIComponent(selectedProject._id)}`)}
                              >
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-semibold text-slate-950">
                                    {issue.title || issue.summary || "Untitled work item"}
                                  </span>
                                  <span className="mt-1 block text-xs text-slate-500">
                                    {isBug ? "Bug" : issueType === ISSUE_TYPES.SUB_TASK ? "Subtask" : "Task"}
                                    {issue.assignee?.name || issue.assignedTo?.name
                                      ? ` · ${issue.assignee?.name || issue.assignedTo?.name}`
                                      : ""}
                                  </span>
                                </span>
                                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                                  {issue.status || status || "Open"}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-5 text-sm text-slate-500">No issues are linked to this project yet.</div>
                      )}
                    </div>
                  ) : null}

                  {projectDetailView === "overview" ? (
                    <div className="grid gap-3 lg:grid-cols-3">
                      <div className="flex min-w-0 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4">
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600"><UserRoundPlus className="h-6 w-6" /></span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Ownership</p>
                          <p className="mt-1 truncate text-sm font-semibold text-slate-950">{getProjectOwnerName(selectedProject)}</p>
                          <p className="mt-1 text-xs text-slate-500">Project owner</p>
                        </div>
                      </div>
                      <div className="flex min-w-0 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4">
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><Users2 className="h-6 w-6" /></span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Team Coverage</p>
                          <p className="mt-1 truncate text-sm font-semibold text-slate-950">{selectedProjectMembers.length || getProjectMemberCount(selectedProject)} Members</p>
                          <p className="mt-1 text-xs text-slate-500">Across {selectedProjectTeams.length} {selectedProjectTeams.length === 1 ? "team" : "teams"}</p>
                        </div>
                      </div>
                      <div className="flex min-w-0 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4">
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-600"><Layers3 className="h-6 w-6" /></span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Epics</p>
                          <p className="mt-1 truncate text-sm font-semibold text-slate-950">{selectedProjectEpics.length ? `${selectedProjectEpics.length} workstreams` : "See epics"}</p>
                          <p className="mt-1 text-xs text-slate-500">Manage project epics</p>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </section>
                ) : null}

                {projectPanelView === "activity" ? (
                  <section className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                      <div>
                        <h3 className="text-base font-semibold text-slate-950">
                          Activity
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          Recent project movement and status signals.
                        </p>
                      </div>
                      <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                        <Activity className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-3 space-y-2">
                      {selectedProjectIssues.length ? (
                        selectedProjectIssues.slice(0, 6).map((issue) => (
                          <div
                            key={issue._id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-950">
                                {issue.title || issue.summary || "Untitled work item"}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                {normalizeIssueType(issue?.type, ISSUE_TYPES.TASK)} /{" "}
                                {issue.status || "Open"}
                              </p>
                            </div>
                            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-500">
                              {issue.priority || "Normal"}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-sm text-slate-500">
                          No activity yet.
                        </div>
                      )}
                    </div>
                  </section>
                ) : null}

                {projectPanelView === "git-activity" ? (
                  <section className="space-y-4">
                    <div className="flex flex-col gap-3 border-b border-[#EEF2F7] pb-4 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <h3 className="text-base font-semibold text-slate-950">
                          Git Activity
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          Commit history captured for this project's connected repository.
                        </p>
                      </div>
                      <span className="inline-flex h-9 w-fit items-center gap-2 rounded-full border border-blue-100 bg-blue-50 px-3 text-sm font-semibold text-blue-700">
                        <GitBranch className="h-4 w-4" />
                        {selectedProjectGitActivityRows.length}{" "}
                        {selectedProjectGitActivityRows.length === 1 ? "commit" : "commits"}
                      </span>
                    </div>

                    {selectedProjectGitActivityRows.length ? (
                      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                        <div className="hidden border-b border-slate-200 bg-slate-50 px-4 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500 md:grid md:grid-cols-[170px_120px_minmax(0,1fr)_140px] md:gap-4">
                          <span>Date</span>
                          <span>Time</span>
                          <span>Commit Message</span>
                          <span>Commit</span>
                        </div>
                        <div className="divide-y divide-slate-200">
                          {selectedProjectGitActivityRows.map((activity) => {
                            const { date, time } = getGitActivityDateParts(activity.pushedAt);
                            const shortSha = getCommitShortSha(activity.commitSha);

                            return (
                              <div
                                className="grid gap-3 px-4 py-4 md:grid-cols-[170px_120px_minmax(0,1fr)_140px] md:items-center md:gap-4"
                                key={activity.id}
                              >
                                <div className="min-w-0">
                                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 md:hidden">
                                    Date
                                  </p>
                                  <p className="text-sm font-semibold text-slate-950">{date}</p>
                                </div>
                                <div className="min-w-0">
                                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 md:hidden">
                                    Time
                                  </p>
                                  <p className="text-sm font-semibold text-slate-700">{time || "-"}</p>
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                                      <GitCommit className="h-3.5 w-3.5" />
                                      {activity.branch || "main"}
                                    </span>
                                    {activity.pushedByName ? (
                                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                                        {activity.pushedByName}
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="mt-2 break-words text-sm font-semibold text-slate-950">
                                    {activity.commitMessage || "No commit message recorded"}
                                  </p>
                                  {activity.modulesChanged?.length ? (
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                      {activity.modulesChanged.slice(0, 4).map((module) => (
                                        <span
                                          className="rounded-full bg-cyan-50 px-2 py-1 text-xs font-semibold text-cyan-700"
                                          key={module}
                                        >
                                          {module}
                                        </span>
                                      ))}
                                    </div>
                                  ) : null}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 md:hidden">
                                    Commit
                                  </p>
                                  <p
                                    className={cn(
                                      "truncate text-sm font-semibold",
                                      shortSha ? "font-mono text-slate-800" : "text-slate-400"
                                    )}
                                  >
                                    {shortSha || "No SHA"}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/40 px-4 py-8 text-center">
                        <GitBranch className="mx-auto h-8 w-8 text-blue-500" />
                        <p className="mt-3 text-sm font-semibold text-slate-950">
                          No Git activity history yet
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          Push history will appear here after the connected repository receives commits.
                        </p>
                      </div>
                    )}
                  </section>
                ) : null}

                {projectPanelView === "git" ? (
                  <section className="space-y-4">
                    <div className="border-b border-[#EEF2F7] pb-4">
                      <div>
                        <h3 className="text-base font-semibold text-slate-950">
                          Git Configuration
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          Configure repository, webhooks, branch strategy, modules, and QA defaults.
                        </p>
                      </div>
                    </div>

                    {gitConfigError ? (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                        {gitConfigError}
                      </div>
                    ) : null}

                    <ProjectDeliveryConfiguration
                      value={projectDeliveryConfig}
                      onChange={setProjectDeliveryConfig}
                      readOnly={!canManageGitConfiguration}
                      mode="settings"
                      onTestConnection={handleTestGitConnection}
                      onSyncNow={handleSyncGitRepository}
                      isTestingConnection={testProjectGitConnectionMutation.isPending}
                      isSyncing={syncProjectGitRepositoryMutation.isPending}
                      testResult={gitTestResult}
                      syncResult={gitSyncResult}
                    />
                    <div className="flex justify-end">
                      <Button
                        className="h-9 rounded-lg"
                        type="button"
                        disabled={
                          !canManageGitConfiguration ||
                          updateProjectDeliveryWorkflowMutation.isPending
                        }
                        onClick={handleSaveGitConfiguration}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Save Git Configuration
                      </Button>
                    </div>
                  </section>
                ) : null}

                {projectPanelView === "settings" ? (
                  <section className="space-y-4">
                    <div className="border-b border-[#EEF2F7] pb-4">
                      <div>
                        <h3 className="text-base font-semibold text-slate-950">
                          Project Settings
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          Edit project details, ownership, theme, and attached teams.
                        </p>
                      </div>
                    </div>

                    {settingsError ? (
                      <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                        {settingsError}
                      </div>
                    ) : null}

                    <div className="mt-4 space-y-5">
                      <div className="space-y-4">
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(280px,1fr)_180px_180px_160px_180px]">
                          <label className="space-y-1.5">
                            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Name
                            </span>
                            <input
                              className="h-10 w-full rounded-xl border border-[#DDE5F0] bg-white px-3 text-sm text-slate-950 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
                              value={projectSettings.name}
                              disabled={!canManageProjects}
                              onChange={(event) =>
                                handleSettingsChange("name", event.target.value)
                              }
                            />
                          </label>
                          <label className="space-y-1.5">
                            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Status
                            </span>
                            <select
                              className="h-10 w-full rounded-xl border border-[#DDE5F0] bg-white px-3 text-sm text-slate-950 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
                              value={projectSettings.status}
                              disabled={!canManageProjects}
                              onChange={(event) =>
                                handleSettingsChange("status", event.target.value)
                              }
                            >
                              {["Active", "Planning", "On Hold", "Completed", "Delayed", "Archived"].map((status) => (
                                <option key={status} value={status}>
                                  {status}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-1.5">
                            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Priority
                            </span>
                            <select
                              className="h-10 w-full rounded-xl border border-[#DDE5F0] bg-white px-3 text-sm text-slate-950 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
                              value={projectSettings.priority}
                              disabled={!canManageProjects}
                              onChange={(event) =>
                                handleSettingsChange("priority", event.target.value)
                              }
                            >
                              {["Low", "Medium", "High", "Critical"].map((priority) => (
                                <option key={priority} value={priority}>
                                  {priority}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-1.5">
                            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Theme
                            </span>
                            <input
                              className="h-10 w-full rounded-xl border border-[#DDE5F0] bg-white px-3"
                              type="color"
                              value={projectSettings.themeColor}
                              disabled={!canManageProjects}
                              onChange={(event) =>
                                handleSettingsChange("themeColor", event.target.value)
                              }
                            />
                          </label>
                          <label className="space-y-1.5">
                            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Project Deadline
                            </span>
                            <input
                              className="h-10 w-full rounded-xl border border-[#DDE5F0] bg-white px-3 text-sm text-slate-950 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
                              type="date"
                              value={projectSettings.targetDate}
                              disabled={!canManageProjects}
                              onChange={(event) =>
                                handleSettingsChange("targetDate", event.target.value)
                              }
                            />
                            <span className="block text-xs text-slate-500">
                              Leave empty to clear the deadline.
                            </span>
                          </label>
                        </div>

                        <label className="block space-y-1.5">
                          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                            Description
                          </span>
                          <textarea
                            className="min-h-[112px] w-full resize-y rounded-xl border border-[#DDE5F0] bg-white px-3 py-2 text-sm text-slate-950 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
                            value={projectSettings.description}
                            disabled={!canManageProjects}
                            onChange={(event) =>
                              handleSettingsChange("description", event.target.value)
                            }
                          />
                        </label>

                        <div className="grid gap-3 lg:grid-cols-3">
                          <div className="rounded-2xl border border-[#EEF2F7] bg-white/80 p-4">
                            <label className="space-y-1.5">
                              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                Project Manager
                              </span>
                              <select
                                className="h-10 w-full rounded-xl border border-[#DDE5F0] bg-white px-3 text-sm text-slate-950 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
                                value={projectSettings.projectManager}
                                disabled={!canManageProjects || isUsersLoading}
                                onChange={(event) =>
                                  handleSettingsChange("projectManager", event.target.value)
                                }
                              >
                                <option value="">Unassigned</option>
                                {projectManagerOptions.map((workspaceUser) => (
                                  <option key={workspaceUser._id} value={workspaceUser._id}>
                                    {workspaceUser.name || workspaceUser.email}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <p className="mt-2 text-xs text-slate-500">
                              Managers own project settings and delivery decisions.
                            </p>
                          </div>

                          <div className="rounded-2xl border border-[#B6D4FE] bg-[#F4F8FF] p-4 dark:border-blue-500/40 dark:bg-blue-950/30">
                            <label className="space-y-1.5">
                              <span className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-300">
                                Team Lead
                              </span>
                              <select
                                className="h-10 w-full rounded-xl border border-[#B6D4FE] bg-white px-3 text-sm text-slate-950 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                value={projectSettings.teamLead}
                                disabled={!canManageProjects || isUsersLoading}
                                onChange={(event) =>
                                  handleSettingsChange("teamLead", event.target.value)
                                }
                              >
                                <option value="">Unassigned</option>
                                {teamLeadOptions.map((workspaceUser) => (
                                  <option key={workspaceUser._id} value={workspaceUser._id}>
                                    {workspaceUser.name || workspaceUser.email}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                              Only users with the Team Lead role are listed here.
                            </p>
                          </div>

                          <div className="rounded-2xl border border-[#EEF2F7] bg-white/80 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                            <label className="space-y-1.5">
                              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                QA Lead
                              </span>
                              <select
                                className="h-10 w-full rounded-xl border border-[#DDE5F0] bg-white px-3 text-sm text-slate-950 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                value={projectSettings.qaLead}
                                disabled={!canManageProjects || isUsersLoading}
                                onChange={(event) =>
                                  handleSettingsChange("qaLead", event.target.value)
                                }
                              >
                                <option value="">Unassigned</option>
                                {qaLeadOptions.map((workspaceUser) => (
                                  <option key={workspaceUser._id} value={workspaceUser._id}>
                                    {workspaceUser.name || workspaceUser.email}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                              QA Leads coordinate test ownership and verification.
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-[#EEF2F7] pt-4 dark:border-slate-800">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                              Teams
                            </h4>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                              Attach or remove teams from this project.
                            </p>
                          </div>
                          <span className="rounded-full border border-[#B6D4FE] bg-[#E9F2FF] px-2.5 py-1 text-xs font-semibold text-[#0C66E4] dark:border-blue-500/40 dark:bg-blue-950/40 dark:text-blue-300">
                            {selectedProjectTeams.length}
                          </span>
                        </div>

                        <div className="mt-3 flex max-w-2xl gap-2">
                          <select
                            className="h-10 min-w-0 flex-1 rounded-xl border border-[#DDE5F0] bg-white px-3 text-sm text-slate-950 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
                            value={settingsTeamId}
                            disabled={!canManageProjects || isTeamsLoading}
                            onChange={(event) => setSettingsTeamId(event.target.value)}
                          >
                            <option value="">Select team</option>
                            {settingsAvailableTeams.map((team) => (
                              <option key={team._id} value={team._id}>
                                {team.name}
                              </option>
                            ))}
                          </select>
                          <Button
                            className="h-10 rounded-xl"
                            type="button"
                            disabled={!canManageProjects || !settingsTeamId || attachProjectTeamMutation.isPending}
                            onClick={handleAttachSettingsTeam}
                          >
                            Attach
                          </Button>
                        </div>

                        <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                          {selectedProjectTeams.length ? (
                            selectedProjectTeams.map((team) => (
                              <div
                                key={team._id || team.name}
                                className="flex items-center justify-between gap-3 rounded-xl border border-[#EEF2F7] bg-white/70 px-3 py-2"
                              >
                                <span className="min-w-0 truncate text-sm font-semibold text-slate-800">
                                  {team.name || "Untitled team"}
                                </span>
                                <button
                                  className="text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:text-slate-400"
                                  type="button"
                                  disabled={!canManageProjects || detachProjectTeamMutation.isPending}
                                  onClick={() => handleDetachSettingsTeam(team)}
                                >
                                  Remove
                                </button>
                              </div>
                            ))
                          ) : (
                            <div className="rounded-xl border border-dashed border-[#DDE5F0] bg-white/70 px-3 py-4 text-sm text-slate-500 md:col-span-2 xl:col-span-3">
                              No teams attached.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        className="h-9 rounded-lg"
                        type="button"
                        disabled={!canManageProjects || updateProjectMutation.isPending}
                        onClick={handleSaveProjectSettings}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Save Changes
                      </Button>
                    </div>
                  </section>
                ) : null}

                {projectPanelView === "widgets" ? (
                  <section className="rounded-2xl border border-slate-200 bg-white/92 p-4 shadow-[0_18px_46px_-36px_rgba(15,23,42,0.55)]">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-slate-950">
                          Project Widgets
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          Live planning signals for this project.
                        </p>
                      </div>
                      <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                        <BarChart3 className="h-4 w-4" />
                      </span>
                    </div>

                    <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                      {selectedProjectWidgets.map((widget) => {
                        const tone = getMetricTone(widget.tone);
                        const Icon = widget.Icon;

                        return (
                          <div
                            key={widget.label}
                            className={`group relative overflow-hidden rounded-2xl border bg-gradient-to-br p-3.5 shadow-[0_14px_34px_-30px_rgba(15,23,42,0.65)] ring-0 transition duration-200 hover:-translate-y-1 hover:scale-[1.015] hover:shadow-[0_22px_46px_-30px_rgba(15,23,42,0.7)] hover:ring-4 ${tone.card} ${tone.ring}`}
                          >
                            <div className="pointer-events-none absolute -right-7 -top-8 h-20 w-20 rounded-full bg-white/45" />
                            <div className="relative flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p
                                  className={`truncate text-[11px] font-bold uppercase ${tone.label}`}
                                >
                                  {widget.label}
                                </p>
                                <p className="mt-1 truncate text-xl font-semibold text-slate-950">
                                  {isSelectedProjectIssuesLoading &&
                                  ["Critical Bugs", "Blocked Issues", "Velocity"].includes(
                                    widget.label
                                  )
                                    ? "..."
                                    : widget.value}
                                </p>
                              </div>
                              <span
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl shadow-lg transition group-hover:rotate-3 group-hover:scale-110 ${tone.icon}`}
                              >
                                <Icon className="h-4 w-4" />
                              </span>
                            </div>
                            <p className="relative mt-2 text-xs leading-4 text-slate-600">
                              {widget.helper}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ) : null}
              </>
            ) : !isProjectsLoading ? (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center overflow-hidden rounded-[20px] border border-slate-200/80 bg-white p-6 text-center shadow-[0_8px_24px_-18px_rgba(15,23,42,0.22)] dark:border-slate-800 dark:bg-slate-900/95 sm:p-8">
                <div className="relative mb-4 flex h-36 w-48 items-center justify-center">
                  <span className="absolute h-32 w-32 rounded-full bg-blue-100/70 blur-2xl dark:bg-blue-500/15" />
                  <span className="absolute h-16 w-44 rotate-[-10deg] rounded-[50%] border border-blue-200/80 dark:border-blue-400/30" />
                  <span className="absolute h-12 w-36 rotate-[12deg] rounded-[50%] border border-violet-200/80 dark:border-violet-400/30" />
                  <span className="absolute left-5 top-6 text-blue-500 dark:text-blue-300">
                    <BarChart3 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="absolute right-5 top-8 text-sky-500 dark:text-sky-300">
                    <GitBranch className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="absolute bottom-5 left-8 text-emerald-500 dark:text-emerald-300">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="relative flex h-[76px] w-24 items-center justify-center rounded-2xl border border-blue-100 bg-gradient-to-br from-white via-blue-50 to-violet-100 text-blue-600 shadow-[0_16px_32px_-16px_rgba(50,100,220,0.5)] dark:border-blue-400/20 dark:from-slate-800 dark:via-blue-950/50 dark:to-violet-950/40 dark:text-blue-300">
                    <FolderOpen className="h-10 w-10" strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <Sparkles className="absolute right-8 top-3 h-4 w-4 text-violet-500 dark:text-violet-300" aria-hidden="true" />
                  <Sparkles className="absolute bottom-8 right-5 h-3.5 w-3.5 text-blue-400 dark:text-blue-300" aria-hidden="true" />
                </div>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100 sm:text-3xl">Select a Project</h2>
                <p className="mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400 sm:text-base">Choose a project from the list to view its overview, teams, and progress.</p>
                <button
                  className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-violet-600 px-5 text-sm font-semibold text-white shadow-[0_14px_28px_-14px_rgba(79,70,229,0.72)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_34px_-14px_rgba(79,70,229,0.78)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/25"
                  type="button"
                  onClick={() => {
                    setIsCreateTeamDialogOpen(false);
                    setIsCreateDialogOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create Project
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {activeTab === "projects" && projectMode === "planning" && !isCreateDialogOpen && !isCreateTeamDialogOpen ? (
        <section
          aria-label="Project epics"
          className="h-full min-h-0 min-w-0 space-y-5 overflow-y-auto pr-1"
        >
          <div className="grid items-start gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
            <aside className="min-w-0 space-y-3 rounded-[22px] border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-950">
                    Select Project
                  </h2>
                  <p className="text-xs text-slate-500">
                    Epics follow the selected project.
                  </p>
                </div>
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-500">
                  {filteredProjects.length}
                </span>
              </div>

              <div className="max-h-[calc(100svh-10rem)] space-y-2 overflow-y-auto pr-1">
                {isProjectsLoading ? (
                  Array.from({ length: 5 }).map((_, index) => (
                    <Skeleton
                      key={`planning-project-skeleton-${index}`}
                      className="h-[70px] w-full rounded-xl"
                    />
                  ))
                ) : filteredProjects.length ? (
                  filteredProjects.map((project) => {
                    const isSelected = selectedProject?._id === project._id;
                    const themeColor = getProjectThemeColor(project);

                    return (
                      <button
                        key={project._id}
                        className={`flex w-full items-start gap-3 rounded-xl border p-2.5 text-left transition ${
                          isSelected
                            ? "border-blue-300 bg-blue-50/70"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                        type="button"
                        onClick={() => setSelectedProjectId(project._id)}
                      >
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold"
                          style={{
                            backgroundColor: `${themeColor}18`,
                            color: themeColor,
                          }}
                        >
                          {getProjectInitials(project)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block whitespace-normal break-words text-sm font-semibold text-slate-950">
                            {project.name}
                          </span>
                          <span className="mt-1 block whitespace-normal text-xs text-slate-500">
                            {getProjectTeams(project).length} teams / {project.issueCount || 0} issues
                          </span>
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-sm text-slate-500">
                    No projects available for planning.
                  </div>
                )}
              </div>
            </aside>

            <div className="min-w-0 space-y-5 rounded-[24px] border border-slate-200 bg-slate-50/50 p-4 shadow-sm">
              {selectedProject ? (
                <>
                  <div className="rounded-[22px] border border-slate-200 bg-white p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex min-w-0 gap-3">
                        <span
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-sm font-bold"
                          style={{
                            backgroundColor: `${getProjectThemeColor(selectedProject)}18`,
                            color: getProjectThemeColor(selectedProject),
                          }}
                        >
                          {getProjectInitials(selectedProject)}
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate text-xl font-semibold text-slate-950">
                            {selectedProject.name}
                          </h2>
                          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
                            {selectedProject.description || "No description added yet."}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">
                              Owner: {getProjectOwnerName(selectedProject)}
                            </span>
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">
                              {selectedProjectTeams.length} teams
                            </span>
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">
                              {selectedProjectEpics.length} epics
                            </span>
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">
                              {selectedProject.issueCount || 0} issues
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          className="h-10 rounded-xl"
                          type="button"
                          onClick={() => navigate(`/sprint-planning?projectId=${selectedProject._id}`)}
                        >
                          <Route className="h-4 w-4" />
                          Sprint Planning
                        </Button>
                        <Button
                          className="h-10 rounded-xl"
                          type="button"
                          variant="outline"
                          onClick={() =>
                            navigate(`/issues?projectId=${selectedProject._id}&compose=1`)
                          }
                        >
                          <Bug className="h-4 w-4" />
                          Add Issue
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-4">
                    <section className="rounded-[22px] border border-slate-200 bg-white p-4">
                      <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
                        <div>
                          <h3 className="text-base font-semibold text-slate-950">
                            Epic Plan
                          </h3>
                          <p className="mt-1 text-sm text-slate-500">
                            Workstreams created during project setup.
                          </p>
                        </div>
                        <Button
                          className="h-9 rounded-lg"
                          type="button"
                          variant="outline"
                          onClick={() => setEpicDialogState({ open: true, epic: null })}
                        >
                          <Plus className="h-4 w-4" />
                          Epic
                        </Button>
                      </div>

                      <div className="mt-3 space-y-2">
                        {selectedProjectEpics.length ? (
                          selectedProjectEpics.map((epic, index) => (
                            <button
                              key={epic._id || epic.name}
                              type="button"
                              className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left transition hover:border-blue-200 hover:bg-blue-50/60"
                              onClick={() => setEpicDialogState({ open: true, epic })}
                            >
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{
                                  backgroundColor:
                                    epic.color || getProjectThemeColor(selectedProject),
                                }}
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-slate-950">
                                  {epic.name}
                                </span>
                                <span className="text-xs text-slate-500">
                                  Planning order {epic.planningOrder || index + 1}
                                </span>
                              </span>
                              <span className="text-xs font-semibold text-blue-600">Edit</span>
                            </button>
                          ))
                        ) : (
                          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                            No epics yet. Create the first project workstream here.
                          </div>
                        )}
                      </div>
                    </section>

                    {epicDialogState.open ? (
                      <EpicDialog
                        open={epicDialogState.open}
                        inline
                        onOpenChange={handleEpicDialogOpenChange}
                        initialEpic={epicDialogState.epic}
                        issues={selectedProjectIssues}
                        members={selectedProjectMembers}
                        isPending={createEpicMutation.isPending || updateEpicMutation.isPending}
                        onSubmit={handleEpicSubmit}
                      />
                    ) : null}

                  </div>
                </>
              ) : (
                <EmptyState
                  title="Select a project to create or edit an epic"
                  description="Choose the project whose epics you want to manage."
                  icon={<ClipboardList className="h-5 w-5" />}
                  action={
                    <Button type="button" onClick={() => setIsEpicProjectPickerOpen(true)}>
                      <FolderKanban className="h-4 w-4" />
                      Select Project
                    </Button>
                  }
                />
              )}
            </div>
          </div>
        </section>
      ) : null}

      {activeTab === "teams" && !isCreateDialogOpen && !isCreateTeamDialogOpen ? (
        <section
          aria-labelledby="teams-tab"
          className="h-full min-h-0 min-w-0 w-full space-y-3 overflow-y-auto pr-1"
          id="teams-panel"
          role="tabpanel"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-semibold text-slate-950 dark:text-slate-100">Teams</h1>
            {canManageProjects ? (
              <Button type="button" className="h-10 rounded-xl" onClick={() => {
                setIsCreateDialogOpen(false);
                setIsCreateTeamDialogOpen(true);
              }}>
                <Plus className="h-4 w-4" />
                Create Team
              </Button>
            ) : null}
          </div>
          {isTeamsLoading ? (
            <Skeleton className="h-12 w-full rounded-xl" />
          ) : (
            <div
              className="grid min-h-12 grid-cols-3 items-center border-b border-slate-300/80 pb-3"
              aria-label="Team summary"
            >
              <div className="flex items-center justify-center gap-2 px-2 text-sm text-slate-600">
                <Users2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span className="hidden sm:inline">Total teams</span>
                <span className="font-semibold text-slate-950">{teamStats.totalTeams}</span>
              </div>
              <div className="flex items-center justify-center gap-2 border-x border-slate-200 px-2 text-sm text-slate-600">
                <UserRoundPlus className="h-4 w-4 shrink-0 text-sky-600" />
                <span className="hidden sm:inline">Members assigned</span>
                <span className="font-semibold text-slate-950">
                  {teamStats.totalMembersAssigned}
                </span>
              </div>
              <div className="flex items-center justify-center gap-2 px-2 text-sm text-slate-600">
                <Users2 className="h-4 w-4 shrink-0 text-amber-600" />
                <span className="hidden sm:inline">Empty teams</span>
                <span className="font-semibold text-slate-950">{teamStats.emptyTeams}</span>
              </div>
            </div>
          )}

          {teamsErrorMessage && !isTeamsLoading ? (
            <Card>
              <CardContent className="p-4 text-sm text-rose-700">
                {teamsErrorMessage}
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {isTeamsLoading ? (
              Array.from({ length: TEAM_PANEL_SKELETON_COUNT }).map((_, index) => (
                <Skeleton
                  key={`team-skeleton-${index}`}
                  className="h-[104px] w-full rounded-2xl"
                />
              ))
            ) : teams.length ? (
              teams.map((team) => (
                <TeamCard
                  key={team._id}
                  canManageTeam={hasAdminPanelAccess(user?.role)}
                  isDeleting={
                    deleteTeamMutation.isPending &&
                    deleteTeamMutation.variables === team._id
                  }
                  onDeleteTeam={(teamId) => deleteTeamMutation.mutateAsync(teamId)}
                  team={team}
                />
              ))
            ) : (
              <div className="md:col-span-2 xl:col-span-3">
                <EmptyState
                  title="No teams yet. Create your first team."
                  description="Build workspace-specific teams to keep ownership, planning, and delivery clearer across projects."
                  icon={<Users2 className="h-5 w-5" />}
                />
              </div>
            )}
          </div>
        </section>
      ) : null}
        </main>
      </div>

      {selectedProject ? (
        <ProjectManageDialog
          open={isSelectedProjectManageOpen}
          onOpenChange={setIsSelectedProjectManageOpen}
          project={selectedProject}
          users={users}
          workspaceTeams={teams}
          epics={selectedProjectEpics}
          canManageProject={canManageProjects}
          onUpdateProject={(payload) => updateProjectMutation.mutateAsync(payload)}
          onUpdateDeliveryWorkflow={(payload) =>
            updateProjectDeliveryWorkflowMutation.mutateAsync(payload)
          }
          onAttachTeam={(payload) => attachProjectTeamMutation.mutateAsync(payload)}
          onDetachTeam={(payload) => detachProjectTeamMutation.mutateAsync(payload)}
          onCreateEpic={(payload) => createEpicMutation.mutateAsync(payload)}
          onUpdateEpic={(payload) => updateEpicMutation.mutateAsync(payload)}
          onDeleteEpic={(payload) => deleteEpicMutation.mutateAsync(payload)}
          onEpicClick={(epic) => {
            setIsSelectedProjectManageOpen(false);
            handleOpenEpics();
            setEpicDialogState({ open: true, epic });
          }}
          isUpdatingProject={
            updateProjectMutation.isPending &&
            updateProjectMutation.variables?.projectId === selectedProject._id
          }
          isAttachingTeam={
            attachProjectTeamMutation.isPending &&
            attachProjectTeamMutation.variables?.projectId === selectedProject._id
          }
          detachingTeamId={
            detachProjectTeamMutation.isPending &&
            detachProjectTeamMutation.variables?.projectId === selectedProject._id
              ? detachProjectTeamMutation.variables?.teamId
              : ""
          }
          isSavingEpic={createEpicMutation.isPending || updateEpicMutation.isPending}
          deletingEpicId={deleteEpicMutation.isPending ? deleteEpicMutation.variables?.id : ""}
          teamsErrorMessage={isTeamsLoading ? "" : teamsErrorMessage}
          usersErrorMessage={isUsersLoading ? "" : usersErrorMessage}
        />
      ) : null}

      {selectedProject && !isInlineEpicEditor ? (
        <EpicDialog
          open={epicDialogState.open}
          onOpenChange={handleEpicDialogOpenChange}
          initialEpic={epicDialogState.epic}
          issues={selectedProjectIssues}
          members={selectedProjectMembers}
          isPending={createEpicMutation.isPending || updateEpicMutation.isPending}
          onSubmit={handleEpicSubmit}
        />
      ) : null}

      <Dialog
        open={isSelectedProjectDeleteOpen && Boolean(selectedProject)}
        onOpenChange={handleSelectedProjectDeleteDialogChange}
      >
        <DialogContent
          className={projectDialogContentClass(
            "grid max-h-[calc(100svh-6.25rem)] w-[calc(100%-2rem)] max-w-lg grid-rows-[auto_minmax(0,1fr)_auto] rounded-[26px] sm:max-h-[calc(100vh-7.5rem)]"
          )}
        >
          <DialogHeader className={projectDialogHeaderClass("space-y-4")}>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-600 shadow-sm">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-2">
              <DialogTitle>Delete Project</DialogTitle>
              <DialogDescription>
                This action will permanently delete the project and all associated
                data.
              </DialogDescription>
            </div>
          </DialogHeader>

          <div className={projectDialogBodyClass("space-y-4")}>
            <div className="rounded-[24px] border border-rose-200 bg-[linear-gradient(145deg,rgba(255,241,242,0.96),rgba(255,255,255,0.98))] p-4 text-sm text-rose-900 shadow-sm">
              <p className="font-semibold">This action cannot be undone.</p>
              <p className="mt-2 leading-6 text-rose-700">
                Type the project name exactly as shown to confirm the deletion.
              </p>
            </div>

            <div className="rounded-[24px] border border-slate-200 bg-slate-50/85 p-4 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Project Name
              </p>
              <p className="mt-2 break-words text-lg font-semibold text-slate-950">
                {selectedProject?.name}
              </p>
            </div>

            <label className="space-y-2">
              <span className="text-sm font-medium text-slate-700">
                Confirmation
              </span>
              <Input
                autoComplete="off"
                className="rounded-[20px] border-slate-300"
                disabled={deleteProjectMutation.isPending}
                placeholder={`Type "${selectedProject?.name || "project name"}"`}
                value={selectedProjectDeleteConfirmation}
                onChange={(event) =>
                  setSelectedProjectDeleteConfirmation(event.target.value)
                }
              />
            </label>
          </div>

          <DialogFooter className={projectDialogFooterClass()}>
            <Button
              variant="ghost"
              type="button"
              onClick={() => handleSelectedProjectDeleteDialogChange(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={
                !isSelectedProjectDeleteConfirmationValid ||
                deleteProjectMutation.isPending
              }
              type="button"
              onClick={handleDeleteSelectedProject}
            >
              {deleteProjectMutation.isPending ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              {deleteProjectMutation.isPending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isEpicProjectPickerOpen}
        onOpenChange={setIsEpicProjectPickerOpen}
      >
        <DialogContent className="max-h-[calc(100svh-3rem)] max-w-lg overflow-hidden rounded-2xl">
          <DialogHeader>
            <DialogTitle>Select a project</DialogTitle>
            <DialogDescription>
              Choose a project to create or edit its epics.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[min(60vh,32rem)] space-y-2 overflow-y-auto pr-1">
            {filteredProjects.length ? (
              filteredProjects.map((project) => {
                const themeColor = getProjectThemeColor(project);
                return (
                  <button
                    key={project._id}
                    className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-blue-300 hover:bg-blue-50/60"
                    type="button"
                    onClick={() => {
                      setSelectedProjectId(project._id);
                      setIsEpicProjectPickerOpen(false);
                    }}
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold"
                      style={{ backgroundColor: `${themeColor}18`, color: themeColor }}
                    >
                      {getProjectInitials(project)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block whitespace-normal break-words text-sm font-semibold text-slate-950">
                        {project.name}
                      </span>
                      <span className="mt-1 block text-xs text-slate-500">
                        {getProjectTeams(project).length} teams / {project.issueCount || 0} issues
                      </span>
                    </span>
                  </button>
                );
              })
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
                No projects are available. Create a project first, then add its epics.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isProjectDescriptionOpen && Boolean(selectedProject)}
        onOpenChange={setIsProjectDescriptionOpen}
      >
        <DialogContent className="max-h-[calc(100svh-3rem)] max-w-xl overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-600" />
              {selectedProject?.name} Description
            </DialogTitle>
            <DialogDescription>
              Project description
            </DialogDescription>
          </DialogHeader>
          <div className="whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
            {selectedProject?.description?.trim() || "No description has been added for this project."}
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
};

export default ProjectsPage;
