import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, ClipboardList, FolderKanban, LoaderCircle, Plus, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import {
  createIssue,
  deleteIssue,
  fetchIssues,
  fetchProjects,
  updateIssue,
  uploadIssueAttachment,
} from "@/lib/api";
import {
  BUG_PRIORITY_OPTIONS,
  BUG_SEVERITY_OPTIONS,
  BUG_STATUS_OPTIONS,
  ISSUE_STATUS,
  getIssueDisplayKey,
  groupBugsByLifecycle,
  issueBelongsToTester,
  normalizeBugStatusForIssue,
  resolveBugDetails,
  resolveIssueProjectId,
} from "@/lib/issues";
import { getProjectTeams, resolveUserId } from "@/lib/project-teams";
import { canDeleteBugForUser } from "@/lib/roles";
import { useAuth } from "@/hooks/use-auth";
import BugKanbanBoard from "@/components/bugs/BugKanbanBoard";
import { TESTER_BUG_COLUMNS } from "@/components/bugs/bugBoardConfig";
import IssueComposer from "@/components/issues/IssueComposer";
import IssueDetailsDialog from "@/components/issues/IssueDetailsDialog";
import EmptyState from "@/components/shared/EmptyState";
import ErrorBoundary from "@/components/shared/ErrorBoundary";
import ToastNotice from "@/components/shared/ToastNotice";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

const ATTACHMENT_ACCEPT =
  "image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.log,.csv,.json,.xml,.zip";
const TESTER_BUG_SELECTION_KEY = "curecode_tester_bug_saved_selection";
const ACTIVE_TESTING_SESSION_KEY = "curecode_active_testing_session";

const getIssueSeverity = (issue) => resolveBugDetails(issue)?.severity || "Not set";
const isIssueWithinDateRange = (issue, dateFrom, dateTo) => {
  if (!dateFrom && !dateTo) {
    return true;
  }

  const createdAt = new Date(issue?.createdAt || issue?.updatedAt || 0);

  if (Number.isNaN(createdAt.getTime())) {
    return false;
  }

  if (dateFrom && createdAt < new Date(`${dateFrom}T00:00:00`)) {
    return false;
  }

  return !dateTo || createdAt <= new Date(`${dateTo}T23:59:59.999`);
};
const isReporterEditableWorkQueueBug = (issue, testerId) => {
  const status = normalizeBugStatusForIssue(issue);
  const reporterId = String(issue?.reporter?._id || issue?.reporter || "");
  const testerOwnerId = String(
    resolveBugDetails(issue)?.testerOwner?._id || resolveBugDetails(issue)?.testerOwner || ""
  );
  const developerId = String(
    resolveBugDetails(issue)?.developerLead?._id ||
      resolveBugDetails(issue)?.developerLead ||
      issue?.assignedDeveloperId?._id ||
      issue?.assignedDeveloperId ||
      issue?.assignee?._id ||
      issue?.assignee ||
      ""
  );

  return (
    (reporterId === String(testerId) || testerOwnerId === String(testerId)) &&
    !developerId &&
    [
      ISSUE_STATUS.REPORTED,
      ISSUE_STATUS.NEW,
      ISSUE_STATUS.NEEDS_TRIAGE,
      ISSUE_STATUS.AVAILABLE_QUEUE,
      ISSUE_STATUS.OPEN,
      ISSUE_STATUS.TRIAGED,
    ].includes(status)
  );
};
const isTesterTeam = (team, testerId) =>
  (team?.members || []).some((member) => resolveUserId(member) === testerId);
const getAssignedTeamsForTester = (project, testerId) =>
  getProjectTeams(project).filter((team) => isTesterTeam(team, testerId));
const isDirectProjectMember = (project, testerId) =>
  (project?.projectMembers || []).some(
    (member) => resolveUserId(member?.user || member?.userId || member) === testerId
  );
const readSavedBugSelection = () => {
  if (typeof window === "undefined") {
    return { enabled: false, projectId: "", teamId: "" };
  }

  try {
    const value = JSON.parse(window.localStorage.getItem(TESTER_BUG_SELECTION_KEY) || "{}");

    return {
      enabled: Boolean(value.enabled),
      projectId: String(value.projectId || ""),
      teamId: String(value.teamId || ""),
    };
  } catch (error) {
    window.localStorage.removeItem(TESTER_BUG_SELECTION_KEY);
    return { enabled: false, projectId: "", teamId: "" };
  }
};

const readActiveTestingSession = () => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return JSON.parse(window.localStorage.getItem(ACTIVE_TESTING_SESSION_KEY) || "null");
  } catch {
    window.localStorage.removeItem(ACTIVE_TESTING_SESSION_KEY);
    return null;
  }
};

const buildTesterProject = (project, testerId) => {
  const assignedTeams = getAssignedTeamsForTester(project, testerId);

  if (!assignedTeams.length && !isDirectProjectMember(project, testerId)) {
    return null;
  }

  const teams = getProjectTeams(project);
  const uniqueMembers = new Map();

  teams.forEach((team) => {
    (team.members || []).forEach((member) => {
      const memberId = resolveUserId(member);

      if (memberId && !uniqueMembers.has(memberId)) {
        uniqueMembers.set(memberId, member);
      }
    });
  });

  return {
    ...project,
    teams,
    teamCount: teams.length,
    members: Array.from(uniqueMembers.values()),
    memberCount: uniqueMembers.size,
  };
};

const filterOptions = {
  statuses: [{ value: "all", label: "All statuses" }, ...BUG_STATUS_OPTIONS],
  severities: ["all", ...BUG_SEVERITY_OPTIONS],
  priorities: ["all", ...BUG_PRIORITY_OPTIONS],
};

const TesterBugsPage = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const reportFormRef = useRef(null);
  const [activePanel, setActivePanel] = useState(() =>
    searchParams.get("view") === "report" ? "create" : "board"
  );
  const [savedBugSelection, setSavedBugSelection] = useState(() => readSavedBugSelection());
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [toast, setToast] = useState(null);
  const [filters, setFilters] = useState({
    search: "",
    status: "all",
    severity: "all",
    priority: "all",
    projectId: "all",
    dateFrom: "",
    dateTo: "",
  });
  const testerId = String(user?._id || user?.id || "");
  const focusedBugId = searchParams.get("bug") || "";
  const activeView = searchParams.get("view") || "";

  const showToast = (type, message) => {
    setToast({ id: Date.now(), type, message });
  };

  const {
    data: projects = [],
    isLoading: isProjectsLoading,
    error: projectsError,
  } = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });

  const {
    data: issues = [],
    isLoading: isIssuesLoading,
    error: issuesError,
  } = useQuery({
    queryKey: ["issues", "tester-bugs", testerId],
    queryFn: () => fetchIssues({ type: "Bug" }),
    enabled: Boolean(testerId),
  });

  useEffect(() => {
    if (!selectedIssue) {
      return;
    }

    const nextIssue = issues.find((issue) => issue._id === selectedIssue._id);

    if (nextIssue) {
      setSelectedIssue(nextIssue);
    }
  }, [issues, selectedIssue]);

  useEffect(() => {
    if (!toast?.id) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [toast?.id]);

  const assignedProjects = useMemo(
    () => projects.map((project) => buildTesterProject(project, testerId)).filter(Boolean),
    [projects, testerId]
  );

  const reportedIssues = useMemo(
    () =>
      issues
        .filter((issue) => issueBelongsToTester(issue, testerId))
        .sort(
          (a, b) =>
            new Date(b.updatedAt || b.createdAt || 0).getTime() -
            new Date(a.updatedAt || a.createdAt || 0).getTime()
        ),
    [issues, testerId]
  );

  useEffect(() => {
    if (!focusedBugId) {
      return;
    }

    const focusedIssue = reportedIssues.find((issue) => String(issue._id) === focusedBugId);

    if (focusedIssue) {
      setSelectedIssue(focusedIssue);
    }
  }, [focusedBugId, reportedIssues]);

  useEffect(() => {
    if (activeView !== "report") {
      return undefined;
    }

    setActivePanel("create");

    const frameId = window.requestAnimationFrame(() => {
      reportFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [activeView]);

  const filteredIssues = useMemo(() => {
    const search = filters.search.trim().toLowerCase();

    return reportedIssues.filter((issue) => {
      const status = normalizeBugStatusForIssue(issue);
      const severity = getIssueSeverity(issue);
      const projectId = resolveIssueProjectId(issue);

      if (filters.status !== "all" && status !== filters.status) {
        return false;
      }

      if (filters.severity !== "all" && severity !== filters.severity) {
        return false;
      }

      if (filters.priority !== "all" && issue.priority !== filters.priority) {
        return false;
      }

      if (filters.projectId !== "all" && projectId !== filters.projectId) {
        return false;
      }

      if (!isIssueWithinDateRange(issue, filters.dateFrom, filters.dateTo)) {
        return false;
      }

      if (!search) {
        return true;
      }

      return [getIssueDisplayKey(issue), issue.title]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search));
    });
  }, [filters, reportedIssues]);

  const groupedFilteredIssues = useMemo(
    () => groupBugsByLifecycle(filteredIssues),
    [filteredIssues]
  );
  const reviewStats = useMemo(
    () => ({
      reported: groupedFilteredIssues.reported.length,
      active:
        groupedFilteredIssues.reported.length +
        groupedFilteredIssues.assigned.length +
        groupedFilteredIssues.inProgress.length +
        groupedFilteredIssues.readyForQa.length +
        groupedFilteredIssues.reopened.length,
      qa: groupedFilteredIssues.readyForQa.length,
      rejected: groupedFilteredIssues.rejected.length,
      closed: groupedFilteredIssues.closed.length,
    }),
    [groupedFilteredIssues]
  );

  const createIssueMutation = useMutation({
    mutationFn: createIssue,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["bugs"] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });

  const uploadAttachmentMutation = useMutation({
    mutationFn: uploadIssueAttachment,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["issue", variables?.issueId, "attachments"] });
      queryClient.invalidateQueries({ queryKey: ["issue", variables?.issueId, "history"] });
    },
  });

  const updateIssueMutation = useMutation({
    mutationFn: updateIssue,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["bugs"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (error) => {
      showToast("error", error.response?.data?.message || "Unable to update bug status.");
    },
  });

  const deleteIssueMutation = useMutation({
    mutationFn: deleteIssue,
    onSuccess: (_data, deletedIssueId) => {
      queryClient.setQueryData(["issues", "tester-bugs", testerId], (current = []) =>
        Array.isArray(current)
          ? current.filter((issue) => String(issue?._id || "") !== String(deletedIssueId))
          : current
      );
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      showToast("success", "Bug deleted successfully.");
      setDeleteCandidate(null);
      setSelectedIssue((current) =>
        String(current?._id || "") === String(deletedIssueId) ? null : current
      );
    },
    onError: (error) => {
      showToast("error", error.response?.data?.message || "Unable to delete bug.");
    },
  });

  const handleStatusChange = (issue, status) => {
    const currentStatus = normalizeBugStatusForIssue(issue);
    const canTesterMove =
      (([ISSUE_STATUS.READY_FOR_QA, ISSUE_STATUS.FIXED, ISSUE_STATUS.TESTING, ISSUE_STATUS.QA].includes(
        currentStatus
      ) && [ISSUE_STATUS.CLOSED, ISSUE_STATUS.REOPEN].includes(status)) ||
        (currentStatus === ISSUE_STATUS.REJECTED && status === ISSUE_STATUS.REOPEN));

    if (!canTesterMove) {
      showToast("warning", "Tester updates are limited to closing or reopening bugs from Ready For QA, or reopening rejected bugs.");
      return Promise.reject(new Error("Unsupported tester bug transition"));
    }

    if (status === ISSUE_STATUS.REOPEN) {
      const reason = window.prompt("Add a brief reason for reopening this bug:");

      if (!reason?.trim()) {
        return Promise.reject(new Error("Reopen reason is required"));
      }

      return updateIssueMutation.mutateAsync({
        id: issue._id,
        payload: {
          status,
          reopenReason: reason.trim(),
        },
      });
    }

    return updateIssueMutation.mutateAsync({
      id: issue._id,
      payload: {
        status,
        statusChangeComment: "QA approved the fixed bug.",
      },
    });
  };

  const handleBoardAction = (action, issue) => {
    if (action === "close") {
      return handleStatusChange(issue, ISSUE_STATUS.CLOSED);
    }

    if (action === "reopen") {
      return handleStatusChange(issue, ISSUE_STATUS.REOPEN);
    }

    if (action === "edit") {
      setSelectedIssue(issue);
      return Promise.resolve();
    }

    if (action === "delete") {
      setDeleteCandidate(issue);
      return Promise.resolve();
    }

    setSelectedIssue(issue);
    return Promise.resolve();
  };

  const showCreatePanel = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("view", "report");
    nextParams.delete("bug");
    setSearchParams(nextParams);
    setActivePanel("create");

    window.requestAnimationFrame(() => {
      reportFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  };

  const showBoardPanel = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("view");
    setSearchParams(nextParams);
    setActivePanel("board");
  };

  const handleRememberSelectionChange = ({ checked, projectId, teamId }) => {
    const nextSelection = {
      enabled: Boolean(checked),
      projectId: checked ? String(projectId || "") : "",
      teamId: checked ? String(teamId || "") : "",
    };

    setSavedBugSelection(nextSelection);

    if (typeof window !== "undefined") {
      if (checked) {
        window.localStorage.setItem(
          TESTER_BUG_SELECTION_KEY,
          JSON.stringify(nextSelection)
        );
      } else {
        window.localStorage.removeItem(TESTER_BUG_SELECTION_KEY);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteCandidate?._id || deleteIssueMutation.isPending) {
      return;
    }

    try {
      await deleteIssueMutation.mutateAsync(deleteCandidate._id);
    } catch (error) {
      // The mutation onError shows the toast and keeps the dialog open.
    }
  };

  const error = projectsError || issuesError;
  const isLoading = isProjectsLoading || isIssuesLoading;

  if (error) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-rose-700">
          {error.response?.data?.message || "Unable to load tester bugs data."}
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto w-[98%] max-w-none space-y-4">
        <Card className="rounded-[24px] border-white/70 bg-white">
          <CardContent className="p-5">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-600">Tester Workspace</p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">Create and track project bugs</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">Report assigned project issues with screenshots, then switch back to the board to verify fixes.</p>
          </CardContent>
        </Card>
        <Skeleton className="h-[620px] w-full rounded-[24px]" />
      </div>
    );
  }

  if (!assignedProjects.length) {
    return (
      <EmptyState
        title="No assigned projects yet"
        description="Once an admin adds you to a project team, you can report and track bugs from this page."
        icon={<FolderKanban className="h-5 w-5" />}
      />
    );
  }

  const savedProjectExists =
    savedBugSelection.enabled &&
    assignedProjects.some(
      (project) => String(project._id) === String(savedBugSelection.projectId)
    );
  const savedProject = savedProjectExists
    ? assignedProjects.find(
        (project) => String(project._id) === String(savedBugSelection.projectId)
      )
    : null;
  const requestedProjectId = searchParams.get("projectId") || "";
  const requestedProjectExists =
    requestedProjectId &&
    assignedProjects.some((project) => String(project._id) === String(requestedProjectId));
  const activeTestingSession = readActiveTestingSession();
  const activeSessionProjectExists =
    activeTestingSession?.status === "In Progress" &&
    activeTestingSession?.projectId &&
    assignedProjects.some(
      (project) => String(project._id) === String(activeTestingSession.projectId)
    );
  const sessionProjectId = activeSessionProjectExists ? String(activeTestingSession.projectId) : "";
  const defaultProjectId = requestedProjectExists
    ? String(requestedProjectId)
    : sessionProjectId || (savedProjectExists ? savedBugSelection.projectId : "");
  const defaultProject = assignedProjects.find(
    (project) => String(project._id) === String(defaultProjectId)
  );
  const savedTeamExists =
    defaultProject &&
    getProjectTeams(defaultProject).some(
      (team) => String(team._id) === String(savedBugSelection.teamId)
    );
  const defaultProjectTeams = defaultProject ? getProjectTeams(defaultProject) : [];
  const defaultSavedProjectId = defaultProjectId;
  const defaultSavedTeamId = savedTeamExists
    ? savedBugSelection.teamId
    : String(defaultProjectTeams[0]?._id || "");

  return (
    <ErrorBoundary>
    <div className="mx-auto w-[98%] max-w-none space-y-4">
      <section className="overflow-hidden rounded-[28px] border border-white/70 bg-[linear-gradient(135deg,#F8FBFF_0%,#EEF6FF_48%,#F7F3FF_100%)] p-5 shadow-[0_18px_50px_-34px_rgba(15,23,42,0.45)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 dark:bg-none dark:shadow-black/50">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-600 dark:text-blue-400">Tester Workspace</p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl dark:text-slate-100">
              Create and track project bugs
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
              Report assigned project issues with screenshots, then switch back to the board to verify fixes.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/80 bg-white/80 p-1 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
            <button
              className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${
                activePanel === "create"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              }`}
              type="button"
              onClick={showCreatePanel}
            >
              <Plus className="h-4 w-4" />
              Create Bug
            </button>
            <button
              className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${
                activePanel === "board"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              }`}
              type="button"
              onClick={showBoardPanel}
            >
              <ClipboardList className="h-4 w-4" />
              Bug Board
            </button>
          </div>
        </div>
      </section>

      {activePanel === "board" ? (
      <Card className="overflow-hidden border-white/70 bg-white/92 shadow-[0_18px_50px_-34px_rgba(15,23,42,0.45)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-black/50">
        <CardHeader className="border-b border-slate-200/80 bg-white/94 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle>Reported Bug Board</CardTitle>
              <CardDescription>
                Track your reported bugs by workflow stage and verify fixes from Ready For QA.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={() => queryClient.invalidateQueries({ queryKey: ["issues"] })}>
                <SlidersHorizontal className="h-4 w-4" />
                Refresh Board
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 p-4 sm:p-5">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ["Reported", reviewStats.reported],
              ["Active", reviewStats.active],
              ["Ready For QA", reviewStats.qa],
              ["Rejected", reviewStats.rejected],
              ["Closed", reviewStats.closed],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
                <p className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">{label}</p>
                <p className="mt-1 text-2xl font-semibold text-slate-950 dark:text-slate-100">{value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                placeholder="Search by bug ID or title"
                value={filters.search}
                onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
              />
            </label>
            <select
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-500/20"
              value={filters.status}
              onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}
            >
              {filterOptions.statuses.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-500/20"
              value={filters.severity}
              onChange={(event) => setFilters((current) => ({ ...current, severity: event.target.value }))}
            >
              {filterOptions.severities.map((severity) => (
                <option key={severity} value={severity}>
                  {severity === "all" ? "All severities" : severity}
                </option>
              ))}
            </select>
            <select
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-500/20"
              value={filters.priority}
              onChange={(event) => setFilters((current) => ({ ...current, priority: event.target.value }))}
            >
              {filterOptions.priorities.map((priority) => (
                <option key={priority} value={priority}>
                  {priority === "all" ? "All priorities" : priority}
                </option>
              ))}
            </select>
            <select
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-500/20"
              value={filters.projectId}
              onChange={(event) => setFilters((current) => ({ ...current, projectId: event.target.value }))}
            >
              <option value="all">All projects</option>
              {assignedProjects.map((project) => (
                <option key={project._id} value={project._id}>
                  {project.name}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="tester-bug-date-from">Created from</label>
            <input
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-500/20"
              id="tester-bug-date-from"
              aria-label="Created from"
              type="date"
              value={filters.dateFrom}
              onChange={(event) => setFilters((current) => ({ ...current, dateFrom: event.target.value }))}
            />
            <label className="sr-only" htmlFor="tester-bug-date-to">Created to</label>
            <input
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-500/20"
              id="tester-bug-date-to"
              aria-label="Created to"
              type="date"
              value={filters.dateTo}
              onChange={(event) => setFilters((current) => ({ ...current, dateTo: event.target.value }))}
            />
          </div>

          <BugKanbanBoard
            actionMode="tester"
            columns={TESTER_BUG_COLUMNS}
            currentUserId={testerId}
            issues={filteredIssues}
            onAction={handleBoardAction}
            onOpen={setSelectedIssue}
            onStatusChange={handleStatusChange}
            updatingId={updateIssueMutation.isPending ? updateIssueMutation.variables?.id : ""}
          />
        </CardContent>
      </Card>
      ) : null}

      {activePanel === "create" ? (
      <div ref={reportFormRef}>
        <IssueComposer
          key={`${defaultSavedProjectId || "default"}-${defaultSavedTeamId || "default"}`}
          defaultAssigneeId={testerId}
          defaultProjectId={defaultSavedProjectId}
          defaultTeamId={defaultSavedTeamId}
          defaultStatus={ISSUE_STATUS.TODO}
          defaultType="Bug"
          isPending={createIssueMutation.isPending || uploadAttachmentMutation.isPending}
          lockType
          onSubmit={async (payload) => {
            const createdIssue = await createIssueMutation.mutateAsync(payload);
            const hasAssignedDeveloper = Boolean(payload?.bugDetails?.developerLeadId);

            if (hasAssignedDeveloper) {
              showToast(
                createdIssue?.emailNotification?.status === "sent" ? "success" : "warning",
                createdIssue?.emailNotification?.status === "sent"
                  ? "Bug created and email sent to developer."
                  : "Bug created, but email notification failed."
              );
            }

            return createdIssue;
          }}
          onUploadAttachment={(payload) => uploadAttachmentMutation.mutateAsync(payload)}
          projects={assignedProjects}
          allowedTypes={["Bug"]}
          showAssigneeField={false}
          showStatusField={false}
          submitLabel="Report Assigned Project Bug / Issue"
          headerLabel="Bug / Issue Reporting Form"
          cardTitle="Report assigned project bug / issue"
          cardDescription="Choose one of your assigned projects, describe the issue clearly, and attach screenshots, documents, PDFs, or logs."
          projectLabel="Assigned Project"
          titleLabel="Issue title"
          titlePlaceholder="Describe the assigned project issue"
          descriptionPlaceholder="Summarize the behavior, impacted area, and testing context."
          includeAttachments
          attachmentAccept={ATTACHMENT_ACCEPT}
          isTesterBugReport
          reporterName={user?.name || user?.email || "Tester"}
          rememberSelection={savedBugSelection.enabled}
          onRememberSelectionChange={handleRememberSelectionChange}
        />
      </div>
      ) : null}

      <IssueDetailsDialog
        deletingId={deleteIssueMutation.isPending ? deleteIssueMutation.variables : ""}
        issue={selectedIssue}
        onDeleteIssue={(id) => deleteIssueMutation.mutateAsync(id)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedIssue(null);
            if (location.state?.notificationReturnTo) {
              navigate(location.state.notificationReturnTo, { replace: true, state: null });
              return;
            }

            if (searchParams.get("bug")) {
              const nextParams = new URLSearchParams(searchParams);
              nextParams.delete("bug");
              setSearchParams(nextParams, { replace: true, state: null });
            }
          }
        }}
        onUpdateIssue={(id, payload) => updateIssueMutation.mutateAsync({ id, payload })}
        open={Boolean(selectedIssue)}
        projects={assignedProjects}
        updatingId={updateIssueMutation.isPending ? updateIssueMutation.variables?.id : ""}
        canEditCoreDetails={isReporterEditableWorkQueueBug(selectedIssue, testerId)}
        restrictToReporterBugDetails={isReporterEditableWorkQueueBug(selectedIssue, testerId)}
        canEditPriority={isReporterEditableWorkQueueBug(selectedIssue, testerId)}
        canEditAssignee={false}
        canDeleteIssue={canDeleteBugForUser(selectedIssue, user)}
      />
      <Dialog open={Boolean(deleteCandidate)} onOpenChange={(open) => !open && setDeleteCandidate(null)}>
        <DialogContent className="max-w-2xl gap-0 rounded-[22px] border-rose-100 p-0 shadow-[0_24px_80px_-40px_rgba(15,23,42,0.5)]">
          <div className="grid gap-4 px-5 pb-4 pt-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start sm:pr-14">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 sm:mt-0.5">
              <AlertTriangle className="h-4 w-4" />
            </div>

            <div className="min-w-0 space-y-3">
              <DialogHeader className="space-y-1.5">
                <DialogTitle className="text-lg">Delete Bug</DialogTitle>
                <DialogDescription className="leading-5">
                  Are you sure you want to delete this bug? This action cannot be undone.
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <p className="text-xs font-semibold uppercase text-slate-500">Bug</p>
                  <p className="mt-1 truncate text-sm font-semibold text-slate-950">
                    {deleteCandidate?.title || getIssueDisplayKey(deleteCandidate) || "Selected bug"}
                  </p>
                </div>

                <DialogFooter className="gap-2 sm:flex-row sm:justify-end">
                  <Button
                    className="h-9 rounded-xl px-4"
                    type="button"
                    variant="outline"
                    disabled={deleteIssueMutation.isPending}
                    onClick={() => setDeleteCandidate(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    className="h-9 rounded-xl px-4"
                    type="button"
                    variant="destructive"
                    disabled={deleteIssueMutation.isPending || !deleteCandidate?._id}
                    onClick={handleConfirmDelete}
                  >
                    {deleteIssueMutation.isPending ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                    {deleteIssueMutation.isPending ? "Deleting..." : "Delete Bug"}
                  </Button>
                </DialogFooter>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <ToastNotice toast={toast} onDismiss={() => setToast(null)} />
    </div>
    </ErrorBoundary>
  );
};

export default TesterBugsPage;
