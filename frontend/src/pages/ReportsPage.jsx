import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { NavLink, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  AreaChart as AreaChartIcon,
  ArrowUpRight,
  BarChart3,
  Bug,
  CalendarDays,
  CalendarClock,
  Check,
  CheckCircle2,
  Cloud,
  ChevronDown,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Flame,
  Gauge,
  GitBranch,
  Laptop,
  Layers3,
  Loader2,
  Mail,
  Maximize2,
  MessageSquare,
  PieChart as PieChartIcon,
  Printer,
  RefreshCcw,
  RotateCcw,
  Save,
  Send,
  Share2,
  ShieldCheck,
  Star,
  Table,
  TimerReset,
  TrendingUp,
  Trophy,
  UserCheck,
  Users2,
  X,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AnimatePresence, motion } from "framer-motion";
import useAnalytics, { useAnalyticsIssues, useDeveloperDashboard, useDeveloperMetrics, useQAMetrics } from "@/hooks/use-analytics";
import { useAuth } from "@/hooks/use-auth";
import { fetchEpics, fetchIssues, fetchProjects, fetchSprints, fetchUsers } from "@/lib/api";
import {
  BUG_STATUS_OPTIONS,
  BUG_SEVERITY_OPTIONS,
  ISSUE_STATUS,
  TASK_WORKFLOW_STATUS_OPTIONS,
  ISSUE_TYPES,
  getIssuePriorityVariant,
  getIssueDisplayKey,
  getIssueStatusLabel,
  getIssueStatusVariant,
  getIssueTesterIds,
  issueBelongsToTester,
  normalizeBugStatusForIssue,
  resolveBugDetails,
} from "@/lib/issues";
import {
  getProjectMembers,
  getProjectTeams,
  resolveTeamId,
  resolveUserId,
} from "@/lib/project-teams";
import { getLatestGitActivity, normalizeDeliveryModules } from "@/lib/delivery-workflow";
import {
  hasTesterPanelAccess,
  ROLE_ADMIN,
  ROLE_DEVELOPER,
  ROLE_MANAGER,
  ROLE_QA_LEAD,
  ROLE_TEAM_LEAD,
  ROLE_TESTER,
} from "@/lib/roles";
import {
  ANALYTICS_FIELD_CLASS,
  ANALYTICS_PANEL_CLASS,
  ANALYTICS_SELECT_CLASS,
  CHART_GRID_COLOR,
  AnalyticsEmptyState,
  AnalyticsPanel,
  chartTooltipStyle,
  formatCompactNumber,
  formatDuration,
} from "@/components/analytics/analytics-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import ToastNotice from "@/components/shared/ToastNotice";
import ReportTrendInteraction from "@/components/analytics/ReportTrendInteraction";
import pirnavLogo from "@/assets/pirnav-logo.png";
import { getBugColumnKey, TESTER_BUG_COLUMNS } from "@/components/bugs/bugBoardConfig";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatDateTime } from "@/lib/utils";
import {
  buildPerformanceInsights,
  calculateBugMetrics,
  calculateDeveloperPerformance,
  calculateTaskMetrics,
  clamp,
  metricLabel,
} from "@/lib/enterprise-report-metrics";

const EnterpriseChart = lazy(() => import("@/components/analytics/EnterpriseCharts"));

const PRIORITIES = ["Critical", "High", "Medium", "Low"];
const WORKFLOW_VIEW_OPTIONS = [
  { value: "all", label: "All" },
  { value: "tasks", label: "Tasks" },
  { value: "bugs", label: "Bugs" },
];
const TASK_ISSUE_TYPES = new Set([
  ISSUE_TYPES.TASK,
  ISSUE_TYPES.STORY,
  ISSUE_TYPES.EPIC,
  ISSUE_TYPES.SUB_TASK,
]);
const BUG_SEVERITY_GROUPS = [
  { key: "Critical", labels: ["Blocker", "Critical"], color: "#dc2626" },
  { key: "High", labels: ["Major", "High"], color: "#f97316" },
  { key: "Medium", labels: ["Medium"], color: "#f59e0b" },
  { key: "Low", labels: ["Minor", "Low"], color: "#10b981" },
];
const BUG_PRIORITY_GROUPS = [
  { key: "P1", label: "P1 Critical", source: "Critical", color: "#dc2626" },
  { key: "P2", label: "P2 High", source: "High", color: "#f97316" },
  { key: "P3", label: "P3 Medium", source: "Medium", color: "#2563eb" },
  { key: "P4", label: "P4 Low", source: "Low", color: "#10b981" },
];
const DEVELOPER_WORK_DISTRIBUTION_COLORS = {
  Tasks: "#3b82f6",
  Bugs: "#ef4444",
};
const DEVELOPER_SEVERITY_COLORS = {
  Critical: "#ef4444",
  Major: "#f97316",
  Minor: "#f59e0b",
  Low: "#10b981",
  Unspecified: "#64748b",
};
const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "open", label: "Open group", statusGroup: "open" },
  { value: "closed", label: "Closed group", statusGroup: "closed" },
  { value: ISSUE_STATUS.TODO, label: "To Do" },
  { value: ISSUE_STATUS.IN_PROGRESS, label: "In Progress" },
  { value: ISSUE_STATUS.REVIEW, label: "Review" },
  { value: ISSUE_STATUS.QA, label: "Ready for QA" },
  { value: ISSUE_STATUS.DONE, label: "Done" },
  { value: ISSUE_STATUS.NEW, label: "New" },
  { value: ISSUE_STATUS.OPEN, label: "Open" },
  { value: ISSUE_STATUS.ASSIGNED, label: "Assigned" },
  { value: ISSUE_STATUS.FIXED, label: "Fixed" },
  { value: ISSUE_STATUS.REOPEN, label: "Reopened" },
  { value: ISSUE_STATUS.CLOSED, label: "Closed" },
  { value: ISSUE_STATUS.REJECTED, label: "Rejected" },
];
const CHART_COLORS = ["#2563eb", "#06b6d4", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6"];
const CLOSED_STATUSES = new Set([
  ISSUE_STATUS.DONE,
  ISSUE_STATUS.CLOSED,
  ISSUE_STATUS.REJECTED,
  ISSUE_STATUS.DEFERRED,
]);
const ACTIVE_STATUSES = new Set([
  ISSUE_STATUS.IN_PROGRESS,
  ISSUE_STATUS.REVIEW,
  ISSUE_STATUS.QA,
  ISSUE_STATUS.OPEN,
  ISSUE_STATUS.ASSIGNED,
  ISSUE_STATUS.FIXED,
  ISSUE_STATUS.REOPEN,
]);
const BUG_WORK_QUEUE_STATUSES = new Set([
  ISSUE_STATUS.NEW,
  ISSUE_STATUS.TRIAGED,
  ISSUE_STATUS.AVAILABLE_QUEUE,
  ISSUE_STATUS.NEEDS_TRIAGE,
  ISSUE_STATUS.OPEN,
]);

const asArray = (value) => (Array.isArray(value) ? value : []);
const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};
const sumChartValues = (rows = [], dataKey = "value") =>
  asArray(rows).reduce((sum, row) => sum + toNumber(row?.[dataKey]), 0);
const hasChartValues = (rows = [], dataKey = "value") =>
  sumChartValues(rows, dataKey) > 0;
const percent = (part, total) => (total ? Math.round((part / total) * 100) : 0);
const normalizeAnalyticsValue = (value) => String(value || "").trim().toLowerCase();
const isPlaceholderTester = (tester) => {
  const testerId = normalizeAnalyticsValue(resolveUserId(tester));
  const placeholderValues = [
    testerId,
    tester?.name,
    tester?.email,
    tester?.username,
    tester?.displayName,
    tester?.label,
    resolveUserLabel(tester),
  ].map((value) => normalizeAnalyticsValue(value).replace(/[\s_-]+/g, ""));
  const isUnassignedValue = (value) => ["unassigned", "unassignedtester", "unassignedqa", "null", "undefined"].includes(value);

  return !testerId || placeholderValues.some(isUnassignedValue);
};
const getBugSeverityValue = (issue) => issue?.severity || issue?.bugDetails?.severity || "";
const getBugPriorityValue = (issue) => issue?.priority || issue?.bugDetails?.priority || "";
const resolveUserLabel = (user, fallback = "Unassigned") =>
  user?.name || user?.email || fallback;
const resolveBugTester = (issue) =>
  resolveBugDetails(issue)?.testerOwner || issue?.testerOwner || issue?.reporter || null;
const bugBelongsToTester = issueBelongsToTester;
const resolveBugTesterLabel = (issue, fallback = "Unassigned") =>
  resolveUserLabel(resolveBugTester(issue), issue?.testerOwnerName || issue?.reporterName || fallback);
const resolveStoryCreator = (issue, fallback = "Unassigned") => {
  const story = issue?.story || issue?.parentStoryId;
  const reporter = story?.reporter && typeof story.reporter === "object"
    ? story.reporter
    : null;
  return resolveUserLabel(reporter || null, story?.reporterName || fallback);
};

const resolveReportOwner = (issue, fallback = "Unassigned") => {
  if (issue?.type === ISSUE_TYPES.BUG) {
    return resolveUserLabel(
      resolveBugDetails(issue)?.developerLead ||
        issue?.developerLead ||
        issue?.assignedDeveloperId ||
        issue?.assignee ||
        issue?.assignees?.[0],
      fallback
    );
  }

  if (issue?.story || issue?.parentStoryId) {
    return resolveStoryCreator(issue, fallback);
  }

  return resolveUserLabel(issue?.assignee, fallback);
};
const isClosed = (issue) => CLOSED_STATUSES.has(issue?.status);
const isActive = (issue) => ACTIVE_STATUSES.has(issue?.status);
const isDeletedIssue = (issue) => Boolean(issue?.isDeleted || issue?.deletedAt);
const isCriticalBug = (issue) =>
  ["Blocker", "Critical"].includes(issue?.severity) ||
  ["Critical", "High"].includes(issue?.priority);
const getNormalizedBugStatus = (issue) => normalizeBugStatusForIssue(issue);
const resolveBugDeveloperId = (issue) =>
  resolveUserId(
    resolveBugDetails(issue)?.developerLead ||
      issue?.developerLead ||
      issue?.assignedDeveloperId ||
      issue?.assignee
  );
const isBugWorkQueue = (issue) =>
  BUG_WORK_QUEUE_STATUSES.has(getNormalizedBugStatus(issue)) && !resolveBugDeveloperId(issue);
const isBugAssigned = (issue) => getNormalizedBugStatus(issue) === ISSUE_STATUS.ASSIGNED;
const isBugInProgress = (issue) => getNormalizedBugStatus(issue) === ISSUE_STATUS.IN_PROGRESS;
const isBugClosed = (issue) => CLOSED_STATUSES.has(getNormalizedBugStatus(issue));
const isReadyForQa = (issue) =>
  [
    ISSUE_STATUS.QA,
    ISSUE_STATUS.READY_FOR_QA,
    "READY_FOR_TESTING",
    "READY_FOR_VERIFICATION",
    ISSUE_STATUS.TESTING,
    ISSUE_STATUS.FIXED,
  ].includes(getNormalizedBugStatus(issue));
const QA_VERIFIED_BUG_STATUSES = new Set([
  ISSUE_STATUS.CLOSED,
  ISSUE_STATUS.DONE,
  ISSUE_STATUS.RESOLVED,
]);
const QA_ACTIVE_BUG_STATUSES = new Set([
  ISSUE_STATUS.NEW,
  ISSUE_STATUS.TODO,
  ISSUE_STATUS.OPEN,
  ISSUE_STATUS.TRIAGED,
  ISSUE_STATUS.NEEDS_TRIAGE,
  ISSUE_STATUS.AVAILABLE_QUEUE,
  "NEED_INFO",
  ISSUE_STATUS.ASSIGNED,
  ISSUE_STATUS.IN_PROGRESS,
  ISSUE_STATUS.REOPEN,
]);
const isRejectedBugBucket = (issue) => {
  const status = getNormalizedBugStatus(issue);
  const resolutionAndLabels = `${issue?.resolution || ""} ${Array.isArray(issue?.labels) ? issue.labels.join(" ") : ""}`;
  return [ISSUE_STATUS.REJECTED, "DUPLICATE", "INVALID"].includes(status) || /invalid|duplicate/i.test(resolutionAndLabels);
};
const getTesterBugBuckets = (issues = []) => issues.reduce((counts, issue) => {
  const status = getNormalizedBugStatus(issue);
  if (isRejectedBugBucket(issue)) counts.rejected += 1;
  else if (QA_VERIFIED_BUG_STATUSES.has(status)) counts.closed += 1;
  else if (isReadyForQa(issue)) counts.readyForQa += 1;
  else if (QA_ACTIVE_BUG_STATUSES.has(status)) counts.active += 1;
  else counts.other += 1;
  return counts;
}, { active: 0, readyForQa: 0, rejected: 0, closed: 0, other: 0 });
const isReopened = (issue) => getNormalizedBugStatus(issue) === ISSUE_STATUS.REOPEN;
const isOverdue = (issue) =>
  Boolean(issue?.dueAt) && !isClosed(issue) && new Date(issue.dueAt) < new Date();
const getTeamKey = (issue) => issue?.team?._id || "unassigned";
const getTeamName = (issue) => issue?.team?.name || "Unassigned team";
const matchesTeam = (row, teamId) =>
  teamId === "all" || row.teamIds?.has(teamId) || (!row.teamIds?.size && teamId === "unassigned");

const buildRows = (rows = [], keyAccessor, labelAccessor) => {
  const buckets = new Map();

  rows.forEach((row) => {
    const key = keyAccessor(row) || "unassigned";
    const label = labelAccessor(row) || "Unassigned";
    const bucket = buckets.get(key) || { key, label, count: 0, name: label, value: 0 };
    bucket.count += 1;
    bucket.value += 1;
    buckets.set(key, bucket);
  });

  return Array.from(buckets.values()).sort((left, right) => right.count - left.count);
};

const buildGroupedBugRows = (issues = [], groups = [], valueAccessor, fallback) => {
  const rows = groups.map((group) => {
    const groupLabels = new Set(group.labels.map(normalizeAnalyticsValue));
    const count = issues.filter((issue) =>
      groupLabels.has(normalizeAnalyticsValue(valueAccessor(issue)))
    ).length;

    return {
      ...group,
      name: group.label || group.key,
      value: count,
      count,
    };
  }).filter((row) => row.count > 0);
  const groupedValues = new Set(
    groups.flatMap((group) => group.labels.map(normalizeAnalyticsValue))
  );
  const fallbackCount = issues.filter((issue) => {
    const value = normalizeAnalyticsValue(valueAccessor(issue));

    return !value || !groupedValues.has(value);
  }).length;

  if (fallbackCount > 0) {
    rows.push({
      ...fallback,
      name: fallback.label || fallback.key,
      value: fallbackCount,
      count: fallbackCount,
    });
  }

  return rows;
};

const BugDistributionWidget = ({
  emptyDescription,
  priorityRows = [],
  severityRows = [],
  title = "Bug Risk Distribution",
  total = 0,
}) => {
  const hasRows = severityRows.length || priorityRows.length;
  const renderRows = (rows, tone) => (
    <div className="space-y-2">
      {rows.map((row) => (
        <div
          className="rounded-xl border border-white/60 bg-white/62 px-3 py-2 shadow-sm"
          key={row.key}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: row.color }}
              />
              <span className="truncate text-sm font-semibold text-slate-800">
                {row.name}
              </span>
            </div>
            <span className="shrink-0 text-sm font-semibold text-slate-700">
              {row.count}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200/80">
            <div
              className={cn("h-full rounded-full", tone)}
              style={{ width: `${Math.max(percent(row.count, total), row.count ? 4 : 0)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="rounded-[16px] border border-white/55 bg-white/50 p-3 lg:col-span-2">
      <SectionTitle kicker="Risk" title={title} />
      {hasRows ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                Severity
              </p>
              <span className="text-xs font-semibold text-slate-500">
                {sumChartValues(severityRows)} bugs
              </span>
            </div>
            {renderRows(severityRows, "bg-rose-500")}
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                Priority
              </p>
              <span className="text-xs font-semibold text-slate-500">
                {sumChartValues(priorityRows)} bugs
              </span>
            </div>
            {renderRows(priorityRows, "bg-blue-500")}
          </div>
        </div>
      ) : (
        <AnalyticsEmptyState
          className="mt-4 min-h-[220px]"
          icon={Bug}
          title="No bug risk data"
          description={emptyDescription}
        />
      )}
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <MiniStat label="Total Bugs" tone="rose" value={formatCompactNumber(total)} />
        <MiniStat
          label="Severity Groups"
          tone="amber"
          value={severityRows.length}
        />
        <MiniStat
          label="Priority Groups"
          tone="blue"
          value={priorityRows.length}
        />
      </div>
    </div>
  );
};

const DeveloperDistributionWidget = ({
  emptyDescription,
  icon: Icon = BarChart3,
  rows = [],
  title,
  total = 0,
}) => {
  const normalizedRows = asArray(rows)
    .map((row, index) => ({
      color: row.color || CHART_COLORS[index % CHART_COLORS.length],
      key: row.key || row.name || `row-${index}`,
      name: row.name || row.label || "Unknown",
      value: toNumber(row.value ?? row.count),
    }))
    .filter((row) => row.name && row.value > 0);
  const rowTotal = total || sumChartValues(normalizedRows);

  return (
    <AnalyticsPanel title={title}>
      {normalizedRows.length ? (
        <div className="space-y-3">
          {normalizedRows.map((row) => (
            <div
              className="rounded-xl border border-white/60 bg-white/62 p-3 shadow-sm"
              key={row.key}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: row.color }}
                  />
                  <span className="truncate text-sm font-semibold text-slate-900">
                    {row.name}
                  </span>
                </div>
                <span className="shrink-0 text-sm font-semibold text-slate-700">
                  {row.value}
                </span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200/80">
                <div
                  className="h-full rounded-full"
                  style={{
                    backgroundColor: row.color,
                    width: `${Math.max(percent(row.value, rowTotal), 4)}%`,
                  }}
                />
              </div>
            </div>
          ))}
          <div className="grid gap-2 sm:grid-cols-2">
            <MiniStat label="Total" tone="blue" value={formatCompactNumber(rowTotal)} />
            <MiniStat label="Groups" tone="slate" value={normalizedRows.length} />
          </div>
        </div>
      ) : (
        <AnalyticsEmptyState
          className="min-h-[260px]"
          icon={Icon}
          title="No distribution data"
          description={emptyDescription}
        />
      )}
    </AnalyticsPanel>
  );
};

const getReportExportFilename = (name = "report") => {
  const safeName =
    String(name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "report";

  return `${safeName}-${new Date().toISOString().slice(0, 10)}`;
};

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const exportCsv = (rows, reportName = "workflow-analytics") => {
  if (typeof document === "undefined") {
    throw new Error("Report export is only available in a browser");
  }

  const escapeValue = (value) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = rows.map((row) => row.map(escapeValue).join(",")).join("\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
  downloadBlob(blob, `${getReportExportFilename(reportName)}.csv`);
};

const exportExcel = async (rows, reportName = "report") => {
  if (typeof document === "undefined") {
    throw new Error("Report export is only available in a browser");
  }

  const excelModule = await import("exceljs");
  const ExcelJS = excelModule.default || excelModule;
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Report");
  const headers = rows[0] || [];

  worksheet.columns = headers.map((header, index) => ({
    header: String(header ?? ""),
    key: `column${index}`,
    width: Math.min(
      Math.max(String(header ?? "").length + 4, 14),
      36
    ),
  }));
  worksheet.addRows(rows.slice(1));
  worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  worksheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF2563EB" },
  };
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  if (headers.length) {
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(rows.length, 1), column: headers.length },
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlob(blob, `${getReportExportFilename(reportName)}.xlsx`);
};

const generatePdfBlob = (rows = [], reportTitle = "Report", scopeSummary = "", metricsSummary = "") => {
  const sanitize = (str) =>
    String(str ?? "")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");

  const pages = [];
  const rowsPerPage = 22;
  const headers = rows[0] || [];
  const dataRows = rows.slice(1);
  const totalPages = Math.max(1, Math.ceil(Math.max(dataRows.length, 1) / rowsPerPage));

  for (let p = 0; p < totalPages; p++) {
    const pageRows = dataRows.slice(p * rowsPerPage, (p + 1) * rowsPerPage);
    const ops = [];

    // Header banner on first page
    if (p === 0) {
      // Blue executive banner
      ops.push("q 0.145 0.388 0.921 rg 36 760 523 52 re f Q");
      ops.push("BT /F1 15 Tf 1 1 1 rg 1 0 0 1 50 790 Tm (PLUXCODE Enterprise Reporting) Tj ET");
      ops.push(`BT /F2 10 Tf 1 1 1 rg 1 0 0 1 50 772 Tm (${sanitize(reportTitle)}) Tj ET`);

      // Scope & generation box
      ops.push("q 0.95 0.96 0.98 rg 0.85 0.88 0.92 RG 0.5 w 36 724 523 26 re B Q");
      ops.push(`BT /F1 8 Tf 0.25 0.3 0.4 rg 1 0 0 1 48 737 Tm (SCOPE: ${sanitize(scopeSummary || "All")}) Tj ET`);
      ops.push(`BT /F2 7.5 Tf 0.4 0.45 0.5 rg 1 0 0 1 48 728 Tm (Generated: ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} | Confidential) Tj ET`);

      // Key metrics box
      if (metricsSummary) {
        ops.push("q 0.93 0.96 1.0 rg 0.75 0.85 0.98 RG 0.75 w 36 690 523 26 re B Q");
        ops.push(`BT /F1 8.5 Tf 0.12 0.3 0.65 rg 1 0 0 1 48 701 Tm (KEY METRICS: ${sanitize(metricsSummary)}) Tj ET`);
      }
    } else {
      // Top banner on subsequent pages
      ops.push("q 0.145 0.388 0.921 rg 36 785 523 28 re f Q");
      ops.push(`BT /F1 10 Tf 1 1 1 rg 1 0 0 1 50 795 Tm (${sanitize(reportTitle)} - Page ${p + 1} of ${totalPages}) Tj ET`);
    }

    // Table
    const tableTop = p === 0 ? (metricsSummary ? 678 : 712) : 772;
    const colCount = Math.max(headers.length, 1);
    const colW = Math.floor(523 / colCount);

    // Header row
    ops.push(`q 0.2 0.28 0.42 rg 36 ${tableTop - 20} 523 20 re f Q`);
    for (let c = 0; c < headers.length; c++) {
      const colX = 36 + c * colW + 4;
      const text = sanitize(String(headers[c] || "").slice(0, 20));
      ops.push(`BT /F1 7.5 Tf 1 1 1 rg 1 0 0 1 ${colX} ${tableTop - 14} Tm (${text}) Tj ET`);
    }

    // Data rows
    let curY = tableTop - 20;
    pageRows.forEach((row, rIdx) => {
      curY -= 18;
      const bg = rIdx % 2 === 0 ? "1 1 1" : "0.96 0.97 0.99";
      ops.push(`q ${bg} rg 36 ${curY} 523 18 re f Q`);
      ops.push(`q 0.88 0.9 0.93 RG 0.5 w 36 ${curY} m 559 ${curY} l S Q`);

      for (let c = 0; c < headers.length; c++) {
        const colX = 36 + c * colW + 4;
        const cellText = sanitize(String(row[c] ?? "").slice(0, 22));
        ops.push(`BT /F2 7 Tf 0.15 0.18 0.22 rg 1 0 0 1 ${colX} ${curY + 5} Tm (${cellText}) Tj ET`);
      }
    });

    // Page footer
    ops.push("q 0.85 0.88 0.92 RG 0.5 w 36 38 m 559 38 l S Q");
    ops.push("BT /F2 7.5 Tf 0.5 0.55 0.6 rg 1 0 0 1 36 26 Tm (Confidential -- PLUXCODE Enterprise Analytics) Tj ET");
    ops.push(`BT /F2 7.5 Tf 0.5 0.55 0.6 rg 1 0 0 1 480 26 Tm (Page ${p + 1} of ${totalPages}) Tj ET`);

    pages.push(ops.join("\n"));
  }

  const header = "%PDF-1.4\n";
  const numPages = pages.length;
  const pageObjStart = 3;
  const contentObjStart = pageObjStart + numPages;
  const fontF1Obj = contentObjStart + numPages;
  const fontF2Obj = fontF1Obj + 1;
  const totalObjs = fontF2Obj;
  const kidsArray = Array.from({ length: numPages }, (_, i) => `${pageObjStart + i} 0 R`).join(" ");

  const objects = [];
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj");
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kidsArray}] /Count ${numPages} >>\nendobj`);

  for (let i = 0; i < numPages; i++) {
    const pageId = pageObjStart + i;
    const contentId = contentObjStart + i;
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 ${fontF1Obj} 0 R /F2 ${fontF2Obj} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj`
    );
  }

  for (let i = 0; i < numPages; i++) {
    const contentId = contentObjStart + i;
    const stream = pages[i];
    const len = new TextEncoder().encode(stream).length;
    objects.push(`${contentId} 0 obj\n<< /Length ${len} >>\nstream\n${stream}\nendstream\nendobj`);
  }

  objects.push(`${fontF1Obj} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj`);
  objects.push(`${fontF2Obj} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj`);

  const xref = ["xref", `0 ${totalObjs + 1}`, "0000000000 65535 f "];
  let body = "";
  for (let i = 0; i < objects.length; i++) {
    const objOffset = header.length + body.length;
    xref.push(String(objOffset).padStart(10, "0") + " 00000 n ");
    body += objects[i] + "\n";
  }

  const xrefOffset = header.length + body.length;
  const trailer = `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  const pdfString = header + body + xref.join("\n") + "\n" + trailer;
  return new Blob([new TextEncoder().encode(pdfString)], { type: "application/pdf" });
};

const getReportExportBlob = async ({
  format = "pdf",
  rows = [],
  reportName = "report",
  reportTitle = "Report",
  scopeSummary = "",
  metricsSummary = "",
}) => {
  const baseName = getReportExportFilename(reportName);
  if (format === "excel") {
    const excelModule = await import("exceljs");
    const ExcelJS = excelModule.default || excelModule;
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Report");
    const headers = rows[0] || [];

    worksheet.columns = headers.map((header, index) => ({
      header: String(header ?? ""),
      key: `column${index}`,
      width: Math.min(Math.max(String(header ?? "").length + 4, 14), 36),
    }));
    worksheet.addRows(rows.slice(1));
    worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    worksheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };
    worksheet.views = [{ state: "frozen", ySplit: 1 }];
    if (headers.length) {
      worksheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: Math.max(rows.length, 1), column: headers.length },
      };
    }
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    return { blob, filename: `${baseName}.xlsx`, mimeType: blob.type, label: "Excel Spreadsheet" };
  }

  if (format === "csv") {
    const escapeValue = (value) => {
      const text = String(value ?? "");
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const csv = rows.map((row) => row.map(escapeValue).join(",")).join("\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    return { blob, filename: `${baseName}.csv`, mimeType: blob.type, label: "CSV File" };
  }

  // Default: PDF
  const blob = generatePdfBlob(rows, reportTitle, scopeSummary, metricsSummary);
  return { blob, filename: `${baseName}.pdf`, mimeType: blob.type, label: "PDF Document" };
};

const copyTextToClipboard = async (text) => {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const didCopy = document.execCommand("copy");
  textarea.remove();

  if (!didCopy) {
    throw new Error("Clipboard access is unavailable in this browser");
  }
};

const getStatusParts = (statusFilter) => {
  const match = STATUS_OPTIONS.find((option) => option.value === statusFilter);

  if (match?.statusGroup) {
    return { status: "all", statusGroup: match.statusGroup };
  }

  return { status: statusFilter || "all", statusGroup: "all" };
};

const ChartFrame = ({ children, className, height = 350 }) => {
  const frameRef = useRef(null);

  useEffect(() => {
    if (import.meta.env.DEV && frameRef.current) {
      console.debug("Reports chart frame dimensions:", {
        width: frameRef.current.offsetWidth,
        height: frameRef.current.offsetHeight,
      });
    }
  }, [height]);

  return (
    <div
      ref={frameRef}
      className={cn("min-w-0 w-full overflow-visible", className)}
      style={{ height, minHeight: height, minWidth: 0 }}
    >
      {children}
    </div>
  );
};

const KpiCard = ({ accent = "blue", helper, icon: Icon, label, onClick, trend, value }) => {
  const tones = {
    blue: "from-blue-600 to-cyan-400 text-white",
    emerald: "from-emerald-600 to-teal-400 text-white",
    amber: "from-amber-500 to-orange-500 text-white",
    rose: "from-rose-600 to-pink-500 text-white",
    violet: "from-violet-600 to-fuchsia-500 text-white",
    slate: "from-slate-800 to-slate-600 text-white",
  };

  return (
    <Card
      className={cn(
        "overflow-hidden rounded-[16px] border-white/10 bg-gradient-to-br shadow-[0_20px_48px_-30px_rgba(15,23,42,0.55)]",
        onClick ? "cursor-pointer transition hover:-translate-y-0.5 hover:shadow-[0_24px_54px_-28px_rgba(15,23,42,0.65)]" : "",
        tones[accent]
      )}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <CardContent className="relative p-4">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(155deg,rgba(255,255,255,0.24),transparent_46%,rgba(255,255,255,0.12))]" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/72">{label}</p>
            <p className="mt-2 text-3xl font-semibold text-white">{value}</p>
            <p className="mt-1 truncate text-xs text-white/74">{helper}</p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/16">
            <Icon className="h-5 w-5" />
          </span>
        </div>
        <div className="relative mt-3 flex items-center gap-1">
          {[32, 54, 42, 68, 56, 78, 62].map((height, index) => (
            <span
              key={`${label}-spark-${index}`}
              className="w-full rounded-full bg-white/28"
              style={{ height: `${height / 6}px` }}
            />
          ))}
        </div>
        {trend ? (
          <p className="relative mt-2 text-[11px] font-semibold text-white/82">{trend}</p>
        ) : null}
      </CardContent>
    </Card>
  );
};

const SectionTitle = ({ kicker, title, description }) => (
  <div className="flex flex-col gap-1">
    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-blue-600">{kicker}</p>
    <h2 className="text-xl font-semibold text-slate-950 dark:text-slate-100">{title}</h2>
    {description ? <p className="text-sm text-slate-500">{description}</p> : null}
  </div>
);

const ProgressRow = ({ label, meta, tone = "bg-blue-500", value }) => (
  <div className="rounded-[16px] border border-white/55 bg-white/58 p-3 shadow-[0_14px_34px_-28px_rgba(15,23,42,0.34)] backdrop-blur-xl">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-950">{label}</p>
        {meta ? <p className="mt-1 truncate text-xs text-slate-500">{meta}</p> : null}
      </div>
      <span className="text-sm font-semibold text-slate-700">{value}%</span>
    </div>
    <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200/80">
      <div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.max(value, 4)}%` }} />
    </div>
  </div>
);

const getDeveloperStatusTone = (status = "") => {
  const normalizedStatus = String(status || "").toLowerCase();

  if (
    [
      ISSUE_STATUS.DONE,
      ISSUE_STATUS.CLOSED,
      ISSUE_STATUS.FIXED,
      ISSUE_STATUS.READY_FOR_QA,
      ISSUE_STATUS.QA,
    ].includes(status)
  ) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }

  if ([ISSUE_STATUS.REOPEN, ISSUE_STATUS.BLOCKED, ISSUE_STATUS.REJECTED].includes(status)) {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }

  if (normalizedStatus.includes("progress") || status === ISSUE_STATUS.ASSIGNED) {
    return "border-blue-200 bg-blue-50 text-blue-700";
  }

  return "border-slate-200 bg-slate-50 text-slate-700";
};

const DeveloperInsightCard = ({
  accent = "blue",
  helper,
  itemsCount = 0,
  kicker,
  onClick,
  progress = 0,
  title,
  trend,
  value,
}) => {
  const themes = {
    blue: {
      bar: "from-blue-500 via-cyan-400 to-sky-300",
      border: "border-blue-100/80",
      chip: "bg-blue-50 text-blue-700",
      glow: "from-blue-500/20 via-cyan-400/10 to-transparent",
    },
    emerald: {
      bar: "from-emerald-500 via-teal-400 to-cyan-300",
      border: "border-emerald-100/80",
      chip: "bg-emerald-50 text-emerald-700",
      glow: "from-emerald-500/20 via-teal-400/10 to-transparent",
    },
    violet: {
      bar: "from-violet-500 via-fuchsia-400 to-pink-300",
      border: "border-violet-100/80",
      chip: "bg-violet-50 text-violet-700",
      glow: "from-violet-500/20 via-fuchsia-400/10 to-transparent",
    },
    rose: {
      bar: "from-rose-500 via-orange-400 to-amber-300",
      border: "border-rose-100/80",
      chip: "bg-rose-50 text-rose-700",
      glow: "from-rose-500/20 via-orange-400/10 to-transparent",
    },
  };
  const theme = themes[accent] || themes.blue;
  const normalizedProgress = clamp(Number(progress) || 0, 0, 100);

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ y: -6, scale: 1.01 }}
      whileTap={{ scale: 0.99 }}
      className={cn(
        "group relative overflow-hidden rounded-[24px] border bg-white/88 p-5 text-left shadow-[0_24px_54px_-34px_rgba(15,23,42,0.4)] backdrop-blur-xl transition",
        theme.border
      )}
    >
      <div className={cn("pointer-events-none absolute inset-0 bg-gradient-to-br opacity-90", theme.glow)} />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1.5">
        <motion.div
          className={cn("h-full rounded-full bg-gradient-to-r", theme.bar)}
          initial={{ width: 0 }}
          animate={{ width: `${Math.max(normalizedProgress, 10)}%` }}
          transition={{ duration: 0.7, ease: "easeOut" }}
        />
      </div>
      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-slate-500">
              {kicker}
            </p>
            <h3 className="mt-2 text-lg font-semibold text-slate-950">{title}</h3>
          </div>
          <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", theme.chip)}>
            {itemsCount} items
          </span>
        </div>
        <div className="mt-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-4xl font-semibold tracking-tight text-slate-950">{value}</p>
            <p className="mt-2 text-sm text-slate-500">{helper}</p>
          </div>
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/70 bg-white/75 shadow-inner">
            <span className="text-sm font-bold text-slate-700">{normalizedProgress}%</span>
          </div>
        </div>
        <div className="mt-5 space-y-2">
          <div className="h-2 overflow-hidden rounded-full bg-slate-200/80">
            <motion.div
              className={cn("h-full rounded-full bg-gradient-to-r", theme.bar)}
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(normalizedProgress, 10)}%` }}
              transition={{ duration: 0.8, delay: 0.05, ease: "easeOut" }}
            />
          </div>
          <div className="flex items-center justify-between gap-3 text-xs font-semibold">
            <span className="text-slate-400">Click to inspect source issues</span>
            <span className="text-slate-600">{trend}</span>
          </div>
        </div>
      </div>
    </motion.button>
  );
};

const DeveloperInsightDetails = ({ insight }) => (
  <AnimatePresence mode="wait">
    {insight ? (
      <motion.div
        key={insight.key}
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
      >
        <AnalyticsPanel
          title={insight.detailTitle}
          description={insight.detailDescription}
          className="overflow-hidden"
        >
          <div className="mb-4 grid gap-3 md:grid-cols-4">
            {insight.detailStats.map((stat) => (
              <MiniStat
                key={`${insight.key}-${stat.label}`}
                label={stat.label}
                tone={stat.tone}
                value={stat.value}
              />
            ))}
          </div>

          {insight.items.length ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {insight.items.map((item) => (
                <motion.article
                  key={`${insight.key}-${item._id}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                  className="rounded-[20px] border border-white/70 bg-white/76 p-4 shadow-[0_18px_38px_-30px_rgba(15,23,42,0.38)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-blue-600">{item.issueId}</p>
                      <h4 className="mt-1 line-clamp-2 text-sm font-semibold text-slate-950">
                        {item.title}
                      </h4>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em]",
                        item.type === ISSUE_TYPES.BUG
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : "border-blue-200 bg-blue-50 text-blue-700"
                      )}
                    >
                      {item.type === ISSUE_TYPES.BUG ? "Bug" : "Task"}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]",
                        getDeveloperStatusTone(item.status)
                      )}
                    >
                      {getIssueStatusLabel(item.status)}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-600">
                      {item.priority || "Medium"}
                    </span>
                    {item.severity ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-700">
                        {item.severity}
                      </span>
                    ) : null}
                    {item.moduleName ? (
                      <span className="rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-cyan-700">
                        {item.moduleName}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-xs text-slate-500">
                    <div>
                      <p className="font-semibold text-slate-700">Updated</p>
                      <p className="mt-1">{item.updatedAt ? formatDateTime(item.updatedAt) : "Unknown"}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-700">Due</p>
                      <p className="mt-1">{item.dueAt ? formatDateTime(item.dueAt) : "No due date"}</p>
                    </div>
                  </div>
                </motion.article>
              ))}
            </div>
          ) : (
            <AnalyticsEmptyState
              className="min-h-[220px]"
              icon={BarChart3}
              title="No source items"
              description="This insight will show matching task and bug records once they exist in the selected filter range."
            />
          )}
        </AnalyticsPanel>
      </motion.div>
    ) : null}
  </AnimatePresence>
);

const SegmentedToggle = ({ options, value, onChange }) => (
  <div className="inline-flex rounded-2xl border border-white/70 bg-white/72 p-1 shadow-[0_14px_32px_-26px_rgba(15,23,42,0.45)] backdrop-blur-xl">
    {options.map((option) => {
      const active = option.value === value;

      return (
        <button
          className={cn(
            "h-8 rounded-xl px-4 text-xs font-semibold transition-all duration-200",
            active
              ? "bg-blue-600 text-white shadow-[0_10px_24px_-14px_rgba(37,99,235,0.75)]"
              : "text-slate-600 hover:bg-white hover:text-slate-950"
          )}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
        </button>
      );
    })}
  </div>
);

const JIRA_REPORT_SELECT_CLASS =
  "field-select h-10 w-full min-w-0 rounded-2xl border border-gray-300 bg-white px-3.5 text-sm font-medium text-slate-800 shadow-sm transition hover:border-gray-400 focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600";

const DateField = ({ value, onChange, label, className }) => (
  <Input
    aria-label={label}
    className={cn(
      "h-10 w-full min-w-0 rounded-2xl border border-gray-300 bg-white px-3.5 text-sm text-slate-800 shadow-sm transition hover:border-gray-400 focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100",
      "date-picker-input",
      className
    )}
    type="date"
    value={value}
    onChange={onChange}
  />
);

const toDateInputValue = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const getReportDatePreset = (preset, now = new Date()) => {
  if (preset === "overall") {
    return {
      dateFrom: "",
      dateTo: "",
    };
  }

  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let start = new Date(end);

  if (preset === "week") {
    start.setDate(end.getDate() - 6);
  } else if (preset === "month") {
    start.setDate(end.getDate() - 29);
  } else if (preset === "quarterly") {
    start.setDate(end.getDate() - 89);
  }

  return {
    dateFrom: toDateInputValue(start),
    dateTo: toDateInputValue(end),
  };
};

const REPORT_DATE_PRESETS = [
  { value: "overall", label: "All Time", icon: Layers3 },
  { value: "today", label: "Today", icon: CalendarDays },
  { value: "week", label: "Last 7 Days", icon: TimerReset },
  { value: "month", label: "Last 30 Days", icon: BarChart3 },
  { value: "custom", label: "Custom Dates", icon: CalendarClock },
];

const toLocalDayBoundaryIso = (value, end = false) => {
  if (!value) {
    return "";
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(
    year,
    month - 1,
    day,
    end ? 23 : 0,
    end ? 59 : 0,
    end ? 59 : 0,
    end ? 999 : 0
  );

  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
};

const MiniStat = ({ label, tone = "slate", value }) => {
  const tones = {
    blue: "bg-blue-50 text-blue-700",
    emerald: "bg-emerald-50 text-emerald-700",
    rose: "bg-rose-50 text-rose-700",
    amber: "bg-amber-50 text-amber-700",
    violet: "bg-violet-50 text-violet-700",
    slate: "bg-slate-50 text-slate-600",
  };

  return (
    <div className={cn("rounded-xl px-2 py-2 text-center", tones[tone])}>
      <p className="text-[11px] font-semibold">{label}</p>
      <p className="mt-0.5 text-sm font-semibold text-slate-950">{value}</p>
    </div>
  );
};

const ChartSkeleton = () => (
  <Skeleton className="h-[320px] rounded-2xl bg-white/55" />
);

const EnterpriseChartPanel = ({ description, kind, data, title }) => (
  <AnalyticsPanel title={title} description={description}>
    <Suspense fallback={<ChartSkeleton />}>
      <EnterpriseChart data={data} kind={kind} />
    </Suspense>
  </AnalyticsPanel>
);

const EnterpriseActionButton = ({ children, icon: Icon, onClick }) => (
  <Button type="button" variant="outline" size="sm" className="h-10" onClick={onClick}>
    <Icon className="h-4 w-4" />
    {children}
  </Button>
);

const ReportExportDropdown = ({ onPdf, onExcel, onCsv }) => {
  const detailsRef = useRef(null);

  useEffect(() => {
    const closeOutside = (event) => {
      if (detailsRef.current && !detailsRef.current.contains(event.target)) {
        detailsRef.current.open = false;
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  const exportAs = (callback) => {
    detailsRef.current.open = false;
    callback();
  };

  return (
    <details
      ref={detailsRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key === "Escape" && detailsRef.current.open) {
          event.preventDefault();
          detailsRef.current.open = false;
          detailsRef.current.querySelector("summary")?.focus();
        }
      }}
    >
      <summary
        className="inline-flex h-10 cursor-pointer list-none items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden"
        onKeyDown={(event) => {
          if (["Enter", " ", "ArrowDown"].includes(event.key)) {
            event.preventDefault();
            detailsRef.current.open = event.key === "ArrowDown" || !detailsRef.current.open;
            if (event.key === "ArrowDown") detailsRef.current.querySelector("button")?.focus();
          }
        }}
      >
        <Download className="h-4 w-4" />
        Export
        <ChevronDown className="h-4 w-4" />
      </summary>
      <div className="absolute left-0 top-full z-40 mt-2 w-36 rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900" role="group" aria-label="Export formats">
        <Button type="button" variant="ghost" size="sm" className="h-10 w-full justify-start" onClick={() => exportAs(onPdf)}>PDF</Button>
        <Button type="button" variant="ghost" size="sm" className="h-10 w-full justify-start" onClick={() => exportAs(onExcel)}>Excel</Button>
        <Button type="button" variant="ghost" size="sm" className="h-10 w-full justify-start" onClick={() => exportAs(onCsv)}>CSV</Button>
      </div>
    </details>
  );
};

const DashboardSuiteNav = ({ active }) => {
  const dashboards = [
    "Overview",
    "Tasks",
    "Bugs",
    "Sprint",
    "Developer",
    "QA",
    "Release",
    "Project",
    "Performance",
  ];

  return (
    <div className="flex gap-2 overflow-x-auto pb-1 dashboard-scrollbar print:hidden">
      {dashboards.map((dashboard) => (
        <a
          className={cn(
            "shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold uppercase tracking-[0.12em] transition",
            active === dashboard
              ? "border-blue-500 bg-blue-600 text-white shadow-[0_14px_28px_-18px_rgba(37,99,235,0.8)]"
              : "border-white/70 bg-white/70 text-slate-600 hover:bg-white"
          )}
          href={`#reports-${dashboard.toLowerCase()}`}
          key={dashboard}
        >
          {dashboard}
        </a>
      ))}
    </div>
  );
};

const ReportsLoading = ({ title = "Reports", subtitle = "Preparing your report data…" }) => (
  <div className="space-y-5">
    <Card className="rounded-[16px] border-slate-200 bg-white">
      <CardContent className="p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">PLUXCODE Reports</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-950">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
      </CardContent>
    </Card>
    <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 6 }).map((_, index) => (
        <Skeleton key={`report-kpi-${index}`} className="h-[132px] rounded-[16px]" />
      ))}
    </div>
    <div className="grid gap-5 xl:grid-cols-2">
      <Skeleton className="h-[360px] rounded-[16px]" />
      <Skeleton className="h-[360px] rounded-[16px]" />
      <Skeleton className="h-[360px] rounded-[16px]" />
      <Skeleton className="h-[360px] rounded-[16px]" />
    </div>
  </div>
);

const ReportTabLoading = ({ label }) => (
  <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 rounded-lg border border-slate-200 bg-white text-center" role="status" aria-live="polite">
    <Cloud className="h-10 w-10 animate-[report-cloud_1.8s_ease-in-out_infinite] text-sky-500" aria-hidden="true" />
    <p className="text-sm font-medium text-slate-600">Loading {label}...</p>
    <style>{"@keyframes report-cloud{0%,100%{transform:translateY(0);opacity:.72}50%{transform:translateY(-7px);opacity:1}}"}</style>
  </div>
);

const QaMetricCard = ({ helper, label, onClick, tone = "blue", value }) => {
  const tones = {
    blue: "border-blue-100 bg-blue-50/35 text-blue-700",
    emerald: "border-emerald-100 bg-emerald-50/35 text-emerald-700",
    amber: "border-amber-100 bg-amber-50/35 text-amber-700",
    rose: "border-rose-100 bg-rose-50/35 text-rose-700",
  };

  return (
    <button
      className={cn(
        "rounded-[16px] border bg-white/90 p-4 text-left shadow-[0_18px_46px_-36px_rgba(37,99,235,0.45)] transition",
        onClick && "hover:-translate-y-0.5 hover:border-blue-200",
        tones[tone]
      )}
      disabled={!onClick}
      onClick={onClick}
      type="button"
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
      <p className="mt-1 text-xs font-medium text-slate-500">{helper}</p>
    </button>
  );
};

const QaEmptyState = ({ icon: Icon = ShieldCheck, title = "No QA activity yet", description }) => (
  <div className="flex min-h-[132px] flex-col items-center justify-center rounded-[14px] border border-dashed border-blue-100 bg-blue-50/35 px-4 py-5 text-center">
    <Icon className="h-6 w-6 text-blue-400" />
    <p className="mt-2 text-sm font-semibold text-slate-900">{title}</p>
    <p className="mt-1 max-w-md text-xs leading-5 text-slate-500">
      {description || "Testing and verification trends will appear here once QA activity is recorded."}
    </p>
  </div>
);

const getQaIssueTime = (issue) => new Date(issue?.closedAt || issue?.updatedAt || issue?.createdAt || 0).getTime();
const getIssueModuleName = (issue) =>
  issue?.module ||
  issue?.bugDetails?.module ||
  issue?.moduleName ||
  issue?.component ||
  (Array.isArray(issue?.labels) ? issue.labels[0] : "") ||
  "General";
const isRejectedOrInvalid = (issue) =>
  getNormalizedBugStatus(issue) === ISSUE_STATUS.REJECTED ||
  /invalid|duplicate/i.test(`${issue?.status || ""} ${issue?.resolution || ""} ${issue?.labels?.join(" ") || ""} ${issue?.title || ""}`);
const getQaEfficiencyMetrics = (bugs = [], tasks = []) => {
  const bugRows = asArray(bugs);
  const taskRows = asArray(tasks);
  const verifiedBugs = bugRows.filter((bug) => isClosed(bug) && !isRejectedOrInvalid(bug)).length;
  const rejectedBugs = bugRows.filter(isRejectedOrInvalid).length;
  const completedTests = taskRows.filter(isClosed).length;
  const completedWork = verifiedBugs + rejectedBugs + completedTests;
  const totalWork = bugRows.length + taskRows.length;

  return {
    verifiedBugs,
    rejectedBugs,
    completedTests,
    completedWork,
    totalWork,
    efficiency: percent(completedWork, totalWork),
  };
};
const hasGitPush = (activity = {}) =>
  Boolean(activity.commitSha || (activity.commitMessage && activity.commitMessage !== "No pushes recorded yet") || activity.filesChanged?.length);
const formatMaybePercent = (part, total) => (total ? `${percent(part, total)}%` : "—");
const formatMaybeDuration = (value, fallback = "Not enough data") => (value > 0 ? formatDuration(value) : "—");
const qaRiskTone = (risk) =>
  risk === "At Risk" || risk === "High" ? "rose" : risk === "Attention" || risk === "Medium" ? "amber" : "emerald";

const buildQaTrendRows = ({ bugs, tasks, days }) => {
  const today = new Date();
  const rows = Array.from({ length: days }).map((_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (days - index - 1));
    const key = date.toISOString().slice(0, 10);

    return { key, label: date.toLocaleDateString([], { month: "short", day: "numeric" }), completed: 0, passed: 0, failed: 0, bugs: 0 };
  });
  const rowByKey = new Map(rows.map((row) => [row.key, row]));

  tasks.filter(isClosed).forEach((task) => {
    const key = new Date(task.closedAt || task.updatedAt || task.createdAt).toISOString().slice(0, 10);
    if (rowByKey.has(key)) rowByKey.get(key).completed += 1;
  });
  bugs.forEach((bug) => {
    const createdKey = new Date(bug.createdAt || bug.updatedAt).toISOString().slice(0, 10);
    if (rowByKey.has(createdKey)) rowByKey.get(createdKey).bugs += 1;
    const closedKey = new Date(bug.closedAt || bug.updatedAt || bug.createdAt).toISOString().slice(0, 10);
    if (rowByKey.has(closedKey) && isClosed(bug)) {
      if (isRejectedOrInvalid(bug) || isReopened(bug)) rowByKey.get(closedKey).failed += 1;
      else rowByKey.get(closedKey).passed += 1;
    }
  });

  return rows;
};

const QaAnalyticsDashboard = ({ user }) => {
  const navigate = useNavigate();
  const isQaLead = user?.role === ROLE_QA_LEAD;
  const currentUserId = String(user?._id || user?.id || "");
  const [trendDays, setTrendDays] = useState(30);
  const [filters, setFilters] = useState({
    projectId: "all",
    environment: "all",
    status: "all",
    testerId: "all",
    severity: "all",
    dateRange: "all",
  });

  const updateFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const resetFilters = () => setFilters({ projectId: "all", environment: "all", status: "all", testerId: "all", severity: "all", dateRange: "all" });
  const dateRangeStart = useMemo(() => {
    if (filters.dateRange === "all") return "";
    const days = Number(filters.dateRange) || 30;
    const date = new Date();
    date.setDate(date.getDate() - days + 1);
    date.setHours(0, 0, 0, 0);
    return date.toISOString();
  }, [filters.dateRange]);

  const { data: projects = [], isLoading: projectsLoading, error: projectsError, refetch: refetchProjects } = useQuery({
    queryKey: ["projects", "qa-analytics", currentUserId],
    queryFn: fetchProjects,
    staleTime: 60_000,
  });
  const {
    data: reportedBugBoardIssues = [],
    isLoading: reportedBugsLoading,
    error: reportedBugsError,
    refetch: refetchReportedBugs,
  } = useQuery({
    queryKey: ["issues", "tester-bugs", "analytics", currentUserId],
    queryFn: () => fetchIssues({ type: ISSUE_TYPES.BUG }),
    enabled: Boolean(currentUserId),
    staleTime: 30_000,
    refetchInterval: 15_000,
    refetchIntervalInBackground: true,
  });

  const projectOptions = useMemo(() => projects.filter((project) => {
    if (isQaLead) return true;
    const projectMemberMatch = getProjectMembers(project).some(
      (member) => String(resolveUserId(member)) === currentUserId
    );
    const teamMemberMatch = getProjectTeams(project).some((team) =>
      (team?.members || []).some((member) => String(resolveUserId(member)) === currentUserId)
    );

    return projectMemberMatch || teamMemberMatch;
  }), [currentUserId, isQaLead, projects]);
  const testerOptions = useMemo(() => {
    const rows = new Map();
    projectOptions.forEach((project) => {
      getProjectMembers(project).forEach((member) => {
        if ([ROLE_TESTER, ROLE_QA_LEAD].includes(member?.role)) {
          const id = resolveUserId(member);
          if (id && !isPlaceholderTester(member)) rows.set(id, member);
        }
      });
    });
    return Array.from(rows.values()).sort((left, right) => resolveUserLabel(left).localeCompare(resolveUserLabel(right)));
  }, [projectOptions]);
  const environmentOptions = useMemo(
    () => Array.from(new Set(projectOptions.map((project) => project.environment || project.qaEnvironment).filter(Boolean))).sort(),
    [projectOptions]
  );

  const getScopedProjectId = (issue) => String(issue.project?._id || issue.project || issue.projectId?._id || issue.projectId || "");
  const selectedTesterId = isQaLead ? filters.testerId : currentUserId;
  const bugBoardProjectIds = useMemo(
    () =>
      asArray(reportedBugBoardIssues)
        .filter((issue) => !isDeletedIssue(issue))
        .filter((issue) => {
          if (isQaLead && selectedTesterId === "all") {
            return true;
          }

          return bugBelongsToTester(issue, selectedTesterId);
        })
        .map((issue) => getScopedProjectId(issue))
        .filter(Boolean),
    [isQaLead, reportedBugBoardIssues, selectedTesterId]
  );
  const scopedProjectIds = useMemo(
    () => new Set([
      ...projectOptions.filter((project) =>
        (filters.projectId === "all" || String(project._id) === String(filters.projectId)) &&
        (filters.environment === "all" || String(project.environment || project.qaEnvironment || "") === filters.environment)
      ).map((project) => String(project._id)),
      ...(filters.projectId === "all" && filters.environment === "all" ? bugBoardProjectIds : []),
    ]),
    [bugBoardProjectIds, filters.environment, filters.projectId, projectOptions]
  );
  const analyticsBaseFilters = {
    dateFrom: dateRangeStart,
    dateTo: "",
    projectId: filters.projectId,
    severity: filters.severity,
    status: filters.status,
  };
  const taskAnalyticsFilters = {
    ...analyticsBaseFilters,
    // Task assignment may be stored in assignees without a primary assignee;
    // fetch the accessible project rows and apply the complete assignment
    // check below so those testers' work is not omitted.
    assigneeId: "all",
    testerId: "all",
    type: ISSUE_TYPES.TASK,
  };
  const bugAnalyticsFilters = {
    ...analyticsBaseFilters,
    testerId: selectedTesterId,
    assigneeId: "all",
    type: ISSUE_TYPES.BUG,
  };
  const liveQaRefresh = { refetchInterval: 15_000, refetchIntervalInBackground: true };
  const taskAnalytics = useAnalytics(taskAnalyticsFilters, { includeIssues: true, enabled: Boolean(currentUserId), ...liveQaRefresh });
  const bugAnalytics = useAnalytics(bugAnalyticsFilters, { includeIssues: true, enabled: Boolean(currentUserId), ...liveQaRefresh });
  // Load scoped QA history for all testers so reviews performed on bugs owned
  // by someone else still count toward the current tester's accuracy.
  const qaMetricsQuery = useQAMetrics({ ...bugAnalyticsFilters, testerId: "all" }, { enabled: Boolean(currentUserId), ...liveQaRefresh });
  const rawTasks = asArray(taskAnalytics.issues?.issues).filter((issue) => !isDeletedIssue(issue));
  const rawAnalyticsBugs = asArray(bugAnalytics.issues?.issues).filter((issue) => !isDeletedIssue(issue));
  // The tester bug board includes assigned bugs that the analytics endpoint
  // can omit for tester roles. Prefer that authorized list and use analytics
  // rows as a fallback while it loads or when no board bugs exist.
  const reportedBoardBugs = asArray(reportedBugBoardIssues)
    .filter((issue) => !isDeletedIssue(issue))
    .filter((issue) => isQaLead && selectedTesterId === "all" || bugBelongsToTester(issue, selectedTesterId));
  const rawBugs = reportedBoardBugs.length ? reportedBoardBugs : rawAnalyticsBugs;
  const tasks = rawTasks.filter((issue) =>
    scopedProjectIds.has(getScopedProjectId(issue)) &&
    (selectedTesterId === "all" || [issue.assignee, ...(issue.assignees || [])]
      .map(resolveUserId)
      .includes(String(selectedTesterId)))
  );
  const bugs = rawBugs.filter((issue) => {
    if (!scopedProjectIds.has(getScopedProjectId(issue))) {
      return false;
    }

    if (dateRangeStart && new Date(issue.createdAt || 0) < new Date(dateRangeStart)) {
      return false;
    }

    if (filters.status !== "all" && getNormalizedBugStatus(issue) !== filters.status) {
      return false;
    }

    if (filters.severity !== "all" && getBugSeverityValue(issue) !== filters.severity) {
      return false;
    }

    return true;
  });
  const completedTests = tasks.filter(isClosed);
  const pendingQaBugs = bugs.filter(isReadyForQa);
  const bugsVerified = bugs.filter((bug) => isClosed(bug) && !isRejectedOrInvalid(bug));
  const reopenedBugs = bugs.filter((bug) => isReopened(bug) || Number(bug.reopenedCount || 0) > 0);
  const rejectedBugs = bugs.filter(isRejectedOrInvalid);
  const selectedQaMetrics = selectedTesterId !== "all"
    ? qaMetricsQuery.data?.byTester?.[selectedTesterId] || qaMetricsQuery.data?.metrics
    : qaMetricsQuery.data?.metrics;
  // QA accuracy is based on completed verification transitions, rather than
  // the current status of bugs. A later pickup or reassignment must not alter
  // a tester's already-recorded QA outcome.
  const verificationDecisions = Number(
    selectedQaMetrics?.qaReviewsCompleted ??
      (bugsVerified.length + reopenedBugs.length + rejectedBugs.length)
  );
  const verifiedDecisions = Number(
    selectedQaMetrics?.qaAccepted ?? bugsVerified.length
  );
  const unsuccessfulDecisions = Number(
    selectedQaMetrics?.qaRejected ??
      (reopenedBugs.length + rejectedBugs.length)
  );
  const qaAccuracy = verificationDecisions
    ? percent(verifiedDecisions, verificationDecisions)
    : null;
  const qaAccuracyDisplay = qaAccuracy === null ? (bugs.length ? "0%" : "—") : `${qaAccuracy}%`;
  const qaAccuracyHelper = verificationDecisions
    ? `${verifiedDecisions} verified · ${unsuccessfulDecisions} rework/invalid`
    : bugs.length
      ? "No verification decisions yet"
      : "No reported bugs yet";
  const reopenRate = bugsVerified.length ? percent(reopenedBugs.length, bugsVerified.length) : null;
  const falsePositiveRate = bugs.length ? percent(rejectedBugs.length, bugs.length) : null;
  const qaEfficiencyBuckets = getTesterBugBuckets(bugs);
  const qaEfficiency = percent(qaEfficiencyBuckets.closed + qaEfficiencyBuckets.rejected, bugs.length);
  const cycleSamples = [...completedTests, ...bugsVerified].map((issue) => toNumber(issue.resolutionTimeMs)).filter((value) => value > 0);
  const avgQaTime = cycleSamples.length ? cycleSamples.reduce((sum, value) => sum + value, 0) / cycleSamples.length : 0;
  const buildRows = projectOptions
    .filter((project) => scopedProjectIds.has(String(project._id)))
    .map((project) => {
      const activity = getLatestGitActivity(project);
      const modules = normalizeDeliveryModules(project);
      const projectBugs = bugs.filter((bug) => getScopedProjectId(bug) === String(project._id));
      const projectTasks = tasks.filter((task) => getScopedProjectId(task) === String(project._id));
      const passed = projectBugs.some((bug) => isClosed(bug) && !isRejectedOrInvalid(bug));
      const failed = projectBugs.some((bug) => isRejectedOrInvalid(bug) || isReopened(bug));
      const tested = projectTasks.some(isClosed) || passed || failed;

      return {
        id: String(project._id),
        project,
        build: project.currentBuild || project.buildVersion || project.version || "Build",
        commit: String(activity.commitSha || "").slice(0, 7) || "-",
        branch: activity.branch || project.git?.defaultBranch || "main",
        pushedBy: activity.pushedByName || "GitHub",
        pushedAt: activity.pushedAt,
        modules,
        status: failed ? "Failed QA" : passed ? "Passed QA" : tested ? "Testing Complete" : hasGitPush(activity) ? "Ready for Testing" : "No Push",
        durationMs: avgQaTime,
        hasPush: hasGitPush(activity),
      };
    })
    .filter((row) => row.hasPush)
    .sort((left, right) => new Date(right.pushedAt || 0) - new Date(left.pushedAt || 0));
  const buildsTested = buildRows.filter((row) => !["Ready for Testing", "No Push"].includes(row.status));
  const buildsFailed = buildRows.filter((row) => row.status === "Failed QA");
  const buildsPassed = buildRows.filter((row) => row.status === "Passed QA");
  const buildCoverage = buildRows.length ? percent(buildsTested.length, buildRows.length) : null;
  const trendRows = buildQaTrendRows({ bugs, tasks, days: trendDays });
  const hasTrend = trendRows.some((row) => row.completed || row.passed || row.failed || row.bugs);
  const pipelineRows = [
    ["Git Pushes", buildRows.length],
    ["Builds Available", buildRows.length],
    ["Ready for QA", pendingQaBugs.length],
    ["Testing Started", tasks.filter((task) => task.status === ISSUE_STATUS.IN_PROGRESS || isClosed(task)).length],
    ["Testing Completed", completedTests.length],
    ["QA Passed", buildsPassed.length || bugsVerified.length],
    ["Released", projectOptions.filter((project) => scopedProjectIds.has(String(project._id)) && project.isCompleted).length],
  ].map(([label, count], index, rows) => ({
    label,
    count,
    conversion: index === 0 ? 100 : rows[index - 1][1] ? percent(count, rows[index - 1][1]) : null,
  }));
  const severityRows = buildGroupedBugRows(bugs, BUG_SEVERITY_GROUPS, getBugSeverityValue, { key: "Unspecified", label: "Unspecified", color: "#64748b" });
  const moduleRows = Array.from([...tasks, ...bugs].reduce((rows, issue) => {
    const module = getIssueModuleName(issue);
    const row = rows.get(module) || { module, tests: 0, bugs: 0, high: 0, failed: 0 };
    if (issue.type === ISSUE_TYPES.BUG) {
      row.bugs += 1;
      if (isCriticalBug(issue)) row.high += 1;
      if (isRejectedOrInvalid(issue) || isReopened(issue)) row.failed += 1;
    } else {
      row.tests += 1;
    }
    rows.set(module, row);
    return rows;
  }, new Map()).values()).map((row) => ({
    ...row,
    failureRate: row.bugs ? percent(row.failed, row.bugs) : null,
    risk: row.high > 0 || row.failed >= 2 ? "High" : row.bugs > 0 ? "Medium" : "Low",
  })).sort((left, right) => right.high - left.high || right.bugs - left.bugs).slice(0, 8);
  const testerRows = testerOptions.map((tester) => {
    const id = resolveUserId(tester);
    const testerBugs = bugs.filter((bug) => bugBelongsToTester(bug, id));
    const testerTasks = tasks.filter((task) => [task.assignee, ...(task.assignees || [])].map(resolveUserId).includes(String(id)));
    const completed = testerTasks.filter(isClosed).length;
    const pending = testerTasks.length - completed;
    const verified = testerBugs.filter((bug) => isClosed(bug) && !isRejectedOrInvalid(bug)).length;
    const reopened = testerBugs.filter(isReopened).length;
    const testerBugBuckets = getTesterBugBuckets(testerBugs);
    const efficiency = percent(testerBugBuckets.closed + testerBugBuckets.rejected, testerBugs.length);
    const workload = pending >= 8 ? "High workload" : pending <= 1 ? "Underloaded" : "Balanced";
    return { id, name: resolveUserLabel(tester), assigned: testerTasks.length, completed, pending, bugs: testerBugs.length, verified, efficiency, avg: avgQaTime, workload };
  });
  const projectQualityRows = projectOptions.filter((project) => scopedProjectIds.has(String(project._id))).map((project) => {
    const projectBugs = bugs.filter((bug) => getScopedProjectId(bug) === String(project._id));
    const projectBuilds = buildRows.filter((row) => row.id === String(project._id));
    const projectReopened = projectBugs.filter(isReopened).length;
    const critical = projectBugs.filter(isCriticalBug).length;
    const coverage = projectBuilds.length ? percent(projectBuilds.filter((row) => row.status !== "Ready for Testing").length, projectBuilds.length) : null;
    const risk = critical || projectReopened ? "At Risk" : coverage !== null && coverage < 75 ? "Attention" : "Healthy";
    return { id: String(project._id), name: project.name, builds: projectBuilds.length, coverage, bugs: projectBugs.length, critical, reopenRate: projectBugs.length ? percent(projectReopened, projectBugs.length) : null, cycle: avgQaTime, risk };
  }).sort((left, right) => qaRiskTone(right.risk).localeCompare(qaRiskTone(left.risk)));
  const recentActivity = [
    ...buildRows.map((row) => ({ id: `build-${row.id}`, title: `${row.pushedBy} pushed build ${row.commit}`, meta: `${row.project.name} · ${row.branch}`, time: row.pushedAt })),
    ...bugs.slice(0, 30).map((bug) => ({ id: bug._id, title: `${getIssueDisplayKey(bug)} ${isClosed(bug) ? "verified" : isReopened(bug) ? "reopened" : "reported"}`, meta: bug.project?.name || "Unknown project", time: bug.updatedAt || bug.createdAt })),
  ].sort((left, right) => new Date(right.time || 0) - new Date(left.time || 0)).slice(0, 8);
  const error = projectsError || reportedBugsError || taskAnalytics.error || bugAnalytics.error || qaMetricsQuery.error;
  const isLoading = projectsLoading || reportedBugsLoading || taskAnalytics.isLoading || bugAnalytics.isLoading || qaMetricsQuery.isLoading;

  if (error) {
    return (
      <Card className="border-slate-200 bg-white">
        <CardContent className="flex items-center justify-between gap-3 p-5 text-sm text-rose-700">
          <span>Unable to load QA analytics</span>
          <Button size="sm" variant="outline" onClick={() => { refetchProjects(); refetchReportedBugs(); taskAnalytics.results.issues?.refetch?.(); bugAnalytics.results.issues?.refetch?.(); }}>Retry</Button>
        </CardContent>
      </Card>
    );
  }

  if (isLoading) return <ReportsLoading title="My QA Analytics" subtitle="Loading your testing activity and quality metrics." />;

  return (
    <>
    <div className="space-y-5 print:hidden">
      <Card className="rounded-[18px] border-blue-100 bg-white/92 shadow-[0_20px_50px_-40px_rgba(37,99,235,0.55)] dark:border-slate-800 dark:bg-slate-900/90">
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-blue-600 dark:text-blue-400">My QA Analytics</p>
              <h1 className="mt-1 text-2xl font-semibold text-slate-950 dark:text-slate-100">MY QA ANALYTICS</h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Monitor testing activity, defect quality, build coverage and QA performance.</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[160px_150px_150px_150px_150px_120px_auto] print:hidden">
              <select className={ANALYTICS_SELECT_CLASS} value={filters.projectId} onChange={(event) => updateFilter("projectId", event.target.value)}>
                <option value="all">Project</option>
                {projectOptions.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}
              </select>
              <select className={ANALYTICS_SELECT_CLASS} value={filters.environment} onChange={(event) => updateFilter("environment", event.target.value)}>
                <option value="all">Environment</option>
                {environmentOptions.map((environment) => <option key={environment} value={environment}>{environment}</option>)}
              </select>
              <select className={ANALYTICS_SELECT_CLASS} value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
                <option value="all">QA Status</option>
                {BUG_STATUS_OPTIONS.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
              </select>
              {isQaLead ? (
                <select className={ANALYTICS_SELECT_CLASS} value={filters.testerId} onChange={(event) => updateFilter("testerId", event.target.value)}>
                  <option value="all">Tester</option>
                  {testerOptions.map((tester) => <option key={resolveUserId(tester)} value={resolveUserId(tester)}>{resolveUserLabel(tester)}</option>)}
                </select>
              ) : <div className="hidden xl:block" />}
              <select className={ANALYTICS_SELECT_CLASS} value={filters.severity} onChange={(event) => updateFilter("severity", event.target.value)}>
                <option value="all">Severity</option>
                {BUG_SEVERITY_OPTIONS.map((severity) => <option key={severity} value={severity}>{severity}</option>)}
              </select>
              <select className={ANALYTICS_SELECT_CLASS} value={filters.dateRange} onChange={(event) => updateFilter("dateRange", event.target.value)}>
                <option value="all">All Time</option>
                <option value="7">7 Days</option>
                <option value="30">30 Days</option>
                <option value="90">90 Days</option>
              </select>
              <Button type="button" variant="outline" onClick={resetFilters}>Reset</Button>
              <Button type="button" variant="outline" onClick={() => window.print()}>
                <FileText className="mr-2 h-4 w-4" /> Export PDF
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <QaMetricCard label="Tests Completed" value={completedTests.length || "—"} helper="vs previous period" tone="emerald" />
        <QaMetricCard label="Pending QA" value={pendingQaBugs.length || "—"} helper="Waiting for verification" tone="amber" onClick={() => navigate("/bugs")} />
        <QaMetricCard label="Bugs Discovered" value={bugs.length || "—"} helper="Bugs reported during testing" tone="blue" />
        <QaMetricCard label="Bugs Verified" value={bugsVerified.length || "—"} helper="Successfully verified" tone="emerald" />
        <QaMetricCard label="My QA Accuracy" value={qaAccuracyDisplay} helper={qaAccuracyHelper} tone={qaAccuracy !== null && qaAccuracy < 75 ? "amber" : "emerald"} />
        <QaMetricCard label="Reopen Rate" value={reopenRate === null ? "—" : `${reopenRate}%`} helper={reopenRate === null ? "Not enough data" : "Verified bugs reopened"} tone={reopenRate !== null && reopenRate > 20 ? "rose" : "emerald"} />
        <QaMetricCard label="Avg QA Time" value={formatMaybeDuration(avgQaTime)} helper={avgQaTime ? "Average testing cycle" : "No completed QA sessions"} tone="blue" />
        <QaMetricCard label="QA Efficiency" value={`${qaEfficiency}%`} helper="Bugs with a completed QA outcome" tone={qaEfficiency < 70 ? "amber" : "emerald"} />
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
        <AnalyticsPanel title="QA Verification Trend" description="Testing and verification activity over time.">
          <div className="mb-3 flex gap-2">
            {[7, 30, 90].map((days) => (
              <Button key={days} size="sm" variant={trendDays === days ? "default" : "outline"} onClick={() => setTrendDays(days)}>{days} Days</Button>
            ))}
          </div>
          {hasTrend ? (
            <ChartFrame height={280}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendRows}>
                  <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Area type="monotone" dataKey="completed" name="Tests completed" stroke="#2563eb" fill="#bfdbfe" fillOpacity={0.55} isAnimationActive={false} />
                  <Line type="monotone" dataKey="passed" name="Tests passed" stroke="#10b981" strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="failed" name="Tests failed" stroke="#ef4444" strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="bugs" name="Bugs discovered" stroke="#f59e0b" strokeWidth={2} dot={false} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </ChartFrame>
          ) : <QaEmptyState icon={TrendingUp} title="No QA activity in this period." />}
        </AnalyticsPanel>

        <AnalyticsPanel title="QA Pipeline" description="Build movement through QA.">
          <div className="space-y-2">
            {pipelineRows.map((row, index) => (
              <div key={row.label} className="rounded-xl border border-slate-200 bg-white/78 px-3 py-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-slate-800">{row.label}</span>
                  <span className="text-lg font-semibold text-slate-950">{row.count}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{index === 0 ? "Source stage" : row.conversion === null ? "— conversion" : `${row.conversion}% from previous stage`}</p>
              </div>
            ))}
          </div>
        </AnalyticsPanel>
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <AnalyticsPanel title="Defect Discovery" description="Severity mix and defect discovery rate.">
          {bugs.length ? (
            <div className="grid gap-4 lg:grid-cols-[0.8fr_1fr]">
              <ChartFrame height={220}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={severityRows} dataKey="value" nameKey="name" innerRadius={54} outerRadius={86} paddingAngle={3}>
                      {severityRows.map((row) => <Cell key={row.key} fill={row.color} />)}
                    </Pie>
                    <Tooltip contentStyle={chartTooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </ChartFrame>
              <div className="grid gap-2">
                {severityRows.map((row) => <MiniStat key={row.key} label={row.name} value={row.value} />)}
                <MiniStat label="Duplicate / Invalid" tone="rose" value={rejectedBugs.length} />
                <MiniStat label="Discovery Rate" tone="blue" value={completedTests.length ? `${(bugs.length / completedTests.length).toFixed(1)} bugs/test` : "—"} />
              </div>
            </div>
          ) : <QaEmptyState icon={Bug} title="No defects discovered in this period." />}
        </AnalyticsPanel>

        <AnalyticsPanel title="QA Effectiveness" description="Verification quality and escaped-risk indicators.">
          <div className="grid gap-3 sm:grid-cols-2">
            <MiniStat label="My QA Accuracy" tone={qaAccuracy !== null && qaAccuracy < 75 ? "amber" : "emerald"} value={qaAccuracyDisplay} />
            <MiniStat label="Reopen Rate" tone={reopenRate !== null && reopenRate > 20 ? "rose" : "emerald"} value={reopenRate === null ? "—" : `${reopenRate}%`} />
            <MiniStat label="False Positive Rate" tone={falsePositiveRate !== null && falsePositiveRate > 20 ? "amber" : "blue"} value={falsePositiveRate === null ? "—" : `${falsePositiveRate}%`} />
            <MiniStat label="Defect Detection Rate" tone="blue" value={bugs.length ? `${percent(bugs.length - rejectedBugs.length, bugs.length)}%` : "—"} />
          </div>
        </AnalyticsPanel>
      </section>

      <AnalyticsPanel title="QA Cycle Time" description="Git to QA lifecycle timing based on available PLUXCODE timestamps.">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MiniStat label="Time to QA" tone="amber" value={buildRows.length && tasks.length ? formatDuration(Math.max(0, getQaIssueTime(tasks[0]) - new Date(buildRows[0].pushedAt || tasks[0].createdAt).getTime())) : "—"} />
          <MiniStat label="Testing Duration" tone="blue" value={formatMaybeDuration(avgQaTime)} />
          <MiniStat label="Verification Time" tone="emerald" value={formatMaybeDuration(avgQaTime)} />
          <MiniStat label="QA Completion" tone="violet" value={formatMaybeDuration(avgQaTime)} />
        </div>
      </AnalyticsPanel>

      <section className="grid gap-5 xl:grid-cols-[0.95fr_1.05fr]">
        <AnalyticsPanel title="Module Risk" description="Modules/features with the highest QA risk.">
          {moduleRows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="text-xs uppercase tracking-[0.14em] text-slate-500">
                  <tr><th className="px-3 py-2">Module</th><th className="px-3 py-2">Tests</th><th className="px-3 py-2">Bugs</th><th className="px-3 py-2">Critical/High</th><th className="px-3 py-2">Failure</th><th className="px-3 py-2">Risk</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {moduleRows.map((row) => (
                    <tr key={row.module} className="hover:bg-blue-50/40">
                      <td className="px-3 py-2 font-semibold text-slate-900">{row.module}</td><td className="px-3 py-2">{row.tests}</td><td className="px-3 py-2">{row.bugs}</td><td className="px-3 py-2">{row.high}</td><td className="px-3 py-2">{row.failureRate === null ? "—" : `${row.failureRate}%`}</td><td className="px-3 py-2"><Badge variant={qaRiskTone(row.risk) === "rose" ? "destructive" : "outline"}>{row.risk}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <QaEmptyState icon={Layers3} title="No module risk yet" />}
        </AnalyticsPanel>

        <AnalyticsPanel title="Build QA Coverage" description="Recent builds received from Git and their QA state.">
          <div className="grid gap-2 sm:grid-cols-5">
            <MiniStat label="Received" value={buildRows.length || "—"} />
            <MiniStat label="Tested" tone="blue" value={buildsTested.length || "—"} />
            <MiniStat label="Waiting" tone="amber" value={buildRows.length - buildsTested.length || "—"} />
            <MiniStat label="Failed" tone="rose" value={buildsFailed.length || "—"} />
            <MiniStat label="Passed" tone="emerald" value={buildsPassed.length || "—"} />
          </div>
          <div className="mt-4 overflow-x-auto">
            {buildRows.length ? (
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs uppercase tracking-[0.14em] text-slate-500"><tr><th className="px-3 py-2">Build</th><th className="px-3 py-2">Commit</th><th className="px-3 py-2">Branch</th><th className="px-3 py-2">Pushed By</th><th className="px-3 py-2">Push Time</th><th className="px-3 py-2">QA Status</th><th className="px-3 py-2">QA Duration</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {buildRows.slice(0, 8).map((row) => <tr key={row.id} className="hover:bg-blue-50/40"><td className="px-3 py-2 font-semibold">{row.build}</td><td className="px-3 py-2 font-mono text-xs">{row.commit}</td><td className="px-3 py-2">{row.branch}</td><td className="px-3 py-2">{row.pushedBy}</td><td className="px-3 py-2">{row.pushedAt ? formatDateTime(row.pushedAt) : "—"}</td><td className="px-3 py-2"><Badge variant="outline">{row.status}</Badge></td><td className="px-3 py-2">{formatMaybeDuration(row.durationMs)}</td></tr>)}
                </tbody>
              </table>
            ) : <QaEmptyState icon={GitBranch} title="No builds received yet" />}
          </div>
        </AnalyticsPanel>
      </section>

      {isQaLead ? (
        <>
          <AnalyticsPanel title="Team QA Performance" description="Workload balancing and QA throughput by tester.">
            <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="text-xs uppercase tracking-[0.14em] text-slate-500"><tr><th className="px-3 py-2">Tester</th><th className="px-3 py-2">Assigned</th><th className="px-3 py-2">Completed</th><th className="px-3 py-2">Pending</th><th className="px-3 py-2">Bugs Found</th><th className="px-3 py-2">Verified</th><th className="px-3 py-2">QA Efficiency</th><th className="px-3 py-2">Avg QA Time</th><th className="px-3 py-2">Workload</th></tr></thead><tbody className="divide-y divide-slate-100">{testerRows.map((row) => <tr key={row.id} className="hover:bg-blue-50/40"><td className="px-3 py-2 font-semibold">{row.name}</td><td className="px-3 py-2">{row.assigned}</td><td className="px-3 py-2">{row.completed}</td><td className="px-3 py-2">{row.pending}</td><td className="px-3 py-2">{row.bugs}</td><td className="px-3 py-2">{row.verified}</td><td className="px-3 py-2">{row.efficiency === null ? "—" : `${row.efficiency}%`}</td><td className="px-3 py-2">{formatMaybeDuration(row.avg)}</td><td className="px-3 py-2"><Badge variant="outline">{row.workload}</Badge></td></tr>)}</tbody></table></div>
          </AnalyticsPanel>
          <AnalyticsPanel title="Project Quality Overview" description="Project health, coverage, defects and QA risk.">
            <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="text-xs uppercase tracking-[0.14em] text-slate-500"><tr><th className="px-3 py-2">Project</th><th className="px-3 py-2">Builds</th><th className="px-3 py-2">QA Coverage</th><th className="px-3 py-2">Bugs</th><th className="px-3 py-2">Critical Bugs</th><th className="px-3 py-2">Reopen Rate</th><th className="px-3 py-2">QA Cycle Time</th><th className="px-3 py-2">Risk</th></tr></thead><tbody className="divide-y divide-slate-100">{projectQualityRows.map((row) => <tr key={row.id} className="cursor-pointer hover:bg-blue-50/40" onClick={() => updateFilter("projectId", row.id)}><td className="px-3 py-2 font-semibold">{row.name}</td><td className="px-3 py-2">{row.builds}</td><td className="px-3 py-2">{row.coverage === null ? "—" : `${row.coverage}%`}</td><td className="px-3 py-2">{row.bugs}</td><td className="px-3 py-2">{row.critical}</td><td className="px-3 py-2">{row.reopenRate === null ? "—" : `${row.reopenRate}%`}</td><td className="px-3 py-2">{formatMaybeDuration(row.cycle)}</td><td className="px-3 py-2"><Badge variant={qaRiskTone(row.risk) === "rose" ? "destructive" : "outline"}>{row.risk}</Badge></td></tr>)}</tbody></table></div>
          </AnalyticsPanel>
        </>
      ) : null}

      <AnalyticsPanel title="Recent QA Activity" description={isQaLead ? "Team activity across QA builds and verification." : "Your recent QA activity."}>
        {recentActivity.length ? <div className="space-y-3">{recentActivity.map((item) => <div key={item.id} className="flex gap-3 rounded-xl border border-slate-200 bg-white/80 p-3"><span className="mt-1 h-2.5 w-2.5 rounded-full bg-blue-500" /><div className="min-w-0"><p className="text-sm font-semibold text-slate-950">{item.title}</p><p className="mt-0.5 text-xs text-slate-500">{item.meta} · {item.time ? formatDateTime(item.time) : "—"}</p></div></div>)}</div> : <QaEmptyState icon={CalendarClock} title="No QA activity yet" />}
      </AnalyticsPanel>
    </div>
    <PrintedBugList rows={bugs} reportTitle="QA Bug Report" />
    </>
  );
};

const TesterReportsDashboard = ({ user }) => <QaAnalyticsDashboard user={user} />;

const LegacyTesterReportsDashboard = ({ user }) => {
  const currentTesterId = user?._id || user?.id || "";
  const [filters, setFilters] = useState({
    projectId: "all",
    severity: "all",
    status: "all",
    dateFrom: "",
    dateTo: "",
  });
  const statusParts = getStatusParts(filters.status);
  const sharedFilters = {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    projectId: filters.projectId,
    status: statusParts.status,
    statusGroup: statusParts.statusGroup,
  };
  const bugAnalytics = useAnalytics(
    {
      ...sharedFilters,
      type: ISSUE_TYPES.BUG,
      testerId: currentTesterId,
      severity: filters.severity,
    },
    { includeIssues: true, enabled: Boolean(currentTesterId) }
  );
  const taskAnalytics = useAnalytics(
    {
      ...sharedFilters,
      excludeType: ISSUE_TYPES.BUG,
      assigneeId: currentTesterId,
    },
    { includeIssues: true, enabled: Boolean(currentTesterId) }
  );
  const qaMetricsQuery = useQAMetrics(
    { ...sharedFilters, testerId: currentTesterId, severity: filters.severity },
    { enabled: Boolean(currentTesterId) }
  );
  const {
    data: projects = [],
    isLoading: isProjectsLoading,
    error: projectsError,
  } = useQuery({
    queryKey: ["projects", "tester-reports-legacy", currentTesterId],
    queryFn: fetchProjects,
    staleTime: 60_000,
  });

  const updateFilter = (key, value) =>
    setFilters((current) => ({
      ...current,
      [key]: value,
    }));
  const resetFilters = () =>
    setFilters({
      projectId: "all",
      severity: "all",
      status: "all",
      dateFrom: "",
      dateTo: "",
    });

  const bugIssues = asArray(bugAnalytics.issues?.issues).filter(
    (issue) => !isDeletedIssue(issue) && bugBelongsToTester(issue, currentTesterId)
  );
  const testingTasks = asArray(taskAnalytics.issues?.issues).filter(
    (issue) => String(issue.assignee?._id || "") === String(currentTesterId)
  );
  const bugTrend = asArray(bugAnalytics.trends?.issueTrend);
  const bugsVerified = bugIssues.filter((issue) => isClosed(issue) && !isRejectedOrInvalid(issue)).length;
  const bugsReopened = bugIssues.filter(isReopened).length;
  const readyForQa = bugIssues.filter(isReadyForQa).length;
  const falsePositiveCount = bugIssues.filter(isRejectedOrInvalid).length;
  const completedQaTasks = testingTasks.filter(isClosed).length;
  const pendingQaTasks = testingTasks.filter((issue) => !isClosed(issue)).length;
  const avgVerificationTime =
    bugIssues
      .map((issue) => toNumber(issue.resolutionTimeMs))
      .filter((value) => value > 0)
      .reduce((sum, value, _index, values) => sum + value / values.length, 0);
  const qaAccuracy = percent(bugsVerified, bugsVerified + bugsReopened + falsePositiveCount);
  const testerQaEfficiencyBuckets = getTesterBugBuckets(bugIssues);
  const qaEfficiency = percent(
    testerQaEfficiencyBuckets.closed + testerQaEfficiencyBuckets.rejected,
    bugIssues.length
  );
  const severityRows = buildGroupedBugRows(
    bugIssues,
    BUG_SEVERITY_GROUPS,
    getBugSeverityValue,
    { key: "Unspecified", label: "Unspecified", color: "#64748b" }
  );
  const priorityRows = buildGroupedBugRows(
    bugIssues,
    BUG_PRIORITY_GROUPS.map((group) => ({ ...group, labels: [group.source] })),
    getBugPriorityValue,
    { key: "Unspecified", label: "Unspecified", color: "#64748b" }
  );
  const timelineRows = bugTrend.slice(-30).map((row) => ({
    label: row.label || row.date || row._id || "",
    reported: toNumber(row.created),
    verified: toNumber(row.resolved || row.closed),
    reopened: toNumber(row.reopened),
  }));
  const hasTimelineRows =
    sumChartValues(timelineRows, "reported") +
      sumChartValues(timelineRows, "verified") +
      sumChartValues(timelineRows, "reopened") >
    0;

  if (import.meta.env.DEV) {
    console.log("Tester Bug Analytics Data:", bugAnalytics.results.overview?.data);
    console.log("Tester Bug Trend Data:", bugAnalytics.results.trends?.data);
    console.log("Tester Severity Rows:", severityRows);
    console.log("Tester Priority Rows:", priorityRows);
    console.log("Tester Timeline Rows:", timelineRows);
  }
  const error = projectsError || bugAnalytics.error || taskAnalytics.error || qaMetricsQuery.error;
  const isLoading = isProjectsLoading || bugAnalytics.isLoading || taskAnalytics.isLoading || qaMetricsQuery.isLoading;

  if (error) {
    return (
      <Card className={ANALYTICS_PANEL_CLASS}>
        <CardContent className="p-6 text-sm text-rose-700">
          {error.response?.data?.message || error.message || "Unable to load your QA reports."}
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return <ReportsLoading title="QA Analytics" subtitle="Loading bug verification and testing productivity." />;
  }

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden rounded-[16px] border-slate-200 bg-white shadow-md">
        <CardContent className="space-y-3 p-3 sm:p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-blue-600">QA Dashboard</p>
              <h1 className="mt-0.5 text-xl font-semibold text-slate-950 sm:text-2xl">QA Analytics</h1>
              <p className="mt-0.5 text-sm text-slate-500">
                Track your reported bugs, QA verification flow, and testing productivity.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={resetFilters}>Reset</Button>
          </div>

          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
            <select className={ANALYTICS_SELECT_CLASS} value={filters.projectId} onChange={(event) => updateFilter("projectId", event.target.value)}>
              <option value="all">All projects</option>
              {projects.map((project) => (
                <option key={project._id} value={project._id}>{project.name}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.severity} onChange={(event) => updateFilter("severity", event.target.value)}>
              <option value="all">All severities</option>
              {BUG_SEVERITY_OPTIONS.map((severity) => (
                <option key={severity} value={severity}>{severity}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
              {STATUS_OPTIONS.map((status) => (
                <option key={status.value} value={status.value}>{status.label}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2 md:col-span-2">
              <DateField label="Date from" value={filters.dateFrom} onChange={(event) => updateFilter("dateFrom", event.target.value)} />
              <DateField label="Date to" value={filters.dateTo} onChange={(event) => updateFilter("dateTo", event.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <KpiCard accent="rose" icon={Bug} label="Bugs Reported" value={formatCompactNumber(bugIssues.length)} helper="Created by you" />
        <KpiCard accent="emerald" icon={ShieldCheck} label="Bugs Verified" value={bugsVerified} helper={`${qaAccuracy}% QA accuracy`} />
        <KpiCard accent="amber" icon={RefreshCcw} label="Bugs Reopened" value={bugsReopened} helper="Your reopen flow" />
        <KpiCard accent="violet" icon={TimerReset} label="Ready For QA" value={readyForQa} helper="Awaiting verification" />
        <KpiCard accent="blue" icon={Gauge} label="Avg Verification" value={formatDuration(avgVerificationTime)} helper="Reported-to-close cycle" />
        <KpiCard accent="slate" icon={CheckCircle2} label="QA Accuracy" value={`${qaAccuracy}%`} helper={`${falsePositiveCount} false positives`} />
        <KpiCard accent="emerald" icon={Zap} label="QA Efficiency" value={`${qaEfficiency}%`} helper="Closed or rejected bugs ÷ total bugs" />
        <KpiCard accent="blue" icon={Layers3} label="Testing Tasks" value={testingTasks.length} helper={`${pendingQaTasks} pending`} />
      </section>

      <section className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <AnalyticsPanel title="Bug Analytics" description="Only bugs reported by you are included.">
          <div className="grid gap-4 lg:grid-cols-2">
            <BugDistributionWidget
              emptyDescription="Your bug risk breakdown appears after you report bugs."
              priorityRows={priorityRows}
              severityRows={severityRows}
              title="My Bug Risk Distribution"
              total={bugIssues.length}
            />
            <div className="rounded-[16px] border border-white/55 bg-white/50 p-3 lg:col-span-2">
              <SectionTitle kicker="Timeline" title="My Verification Timeline" />
              <ChartFrame height={300}>
                {hasTimelineRows ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={timelineRows}>
                      <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={chartTooltipStyle} />
                      <Area type="monotone" dataKey="reported" stroke="#ef4444" fill="#fecdd3" fillOpacity={0.72} isAnimationActive={false} />
                      <Area type="monotone" dataKey="verified" stroke="#10b981" fill="#bbf7d0" fillOpacity={0.55} isAnimationActive={false} />
                      <Line type="monotone" dataKey="reopened" stroke="#f97316" strokeWidth={2} dot={false} isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : <AnalyticsEmptyState icon={TrendingUp} title="No QA activity in this period." description="Verification trends appear over time." />}
              </ChartFrame>
            </div>
          </div>
        </AnalyticsPanel>

        <AnalyticsPanel title="My QA Performance" description="Personal scorecard based on your own bug verification and testing task flow.">
          <div className="grid gap-3 md:grid-cols-2">
            <ProgressRow label="Verification accuracy" value={qaAccuracy} meta={`${bugsVerified} verified, ${falsePositiveCount} false positives`} tone="bg-emerald-500" />
            <ProgressRow label="Reopen percentage" value={percent(bugsReopened, bugIssues.length)} meta={`${bugsReopened} reopened bugs`} tone="bg-rose-500" />
            <ProgressRow label="Verification completion" value={percent(completedQaTasks, testingTasks.length)} meta={`${completedQaTasks} completed QA tasks`} tone="bg-blue-500" />
            <ProgressRow label="QA efficiency score" value={qaEfficiency} meta={formatDuration(avgVerificationTime)} tone="bg-violet-500" />
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <MiniStat label="Completed QA tasks" tone="emerald" value={completedQaTasks} />
            <MiniStat label="Pending QA tasks" tone="amber" value={pendingQaTasks} />
            <MiniStat label="Avg testing time" tone="blue" value={formatDuration(avgVerificationTime)} />
            <MiniStat label="My reopened bugs" tone="rose" value={bugsReopened} />
          </div>
        </AnalyticsPanel>
      </section>


      <section className="grid gap-5 xl:grid-cols-2">
        <AnalyticsPanel title="My Testing Task Analytics" description="Only QA and testing work assigned to you.">
          <div className="grid gap-3 md:grid-cols-2">
            {testingTasks.slice(0, 20).map((task) => (
              <div key={task._id} className="rounded-[16px] border border-white/55 bg-white/58 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-950">{task.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{task.project?.name || "Unknown project"}</p>
                  </div>
                  <Badge variant={getIssueStatusVariant(task.status)}>{task.status}</Badge>
                </div>
              </div>
            ))}
            {!testingTasks.length ? (
              <AnalyticsEmptyState className="md:col-span-2" icon={Layers3} title="No assigned testing tasks" description="Testing tasks assigned to you will appear here." />
            ) : null}
          </div>
        </AnalyticsPanel>

        <AnalyticsPanel title="Recent QA Activity" description="Only bugs created by you.">
          <div className="max-h-[430px] overflow-auto pr-2 dashboard-scrollbar">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="sticky top-0 bg-white/95 text-xs uppercase tracking-[0.16em] text-slate-500 backdrop-blur">
                <tr>
                  <th className="px-3 py-3">Bug ID</th>
                  <th className="px-3 py-3">Project</th>
                  <th className="px-3 py-3">Severity</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Developer</th>
                  <th className="px-3 py-3">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bugIssues.slice(0, 80).map((bug) => (
                  <tr key={bug._id} className="hover:bg-blue-50/50">
                    <td className="px-3 py-3 font-mono text-xs font-semibold">{getIssueDisplayKey(bug)}</td>
                    <td className="px-3 py-3">{bug.project?.name || "Unknown"}</td>
                    <td className="px-3 py-3"><Badge variant="warning">{bug.severity || "Not set"}</Badge></td>
                    <td className="px-3 py-3"><Badge variant={getIssueStatusVariant(bug.status)}>{bug.status}</Badge></td>
                    <td className="px-3 py-3">{resolveUserLabel(bug.developerLead || bug.assignee, "Unassigned")}</td>
                    <td className="px-3 py-3">{formatDateTime(bug.closedAt || bug.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!bugIssues.length ? (
              <AnalyticsEmptyState icon={Bug} title="No bug activity" description="Your reported bugs will appear here." />
            ) : null}
          </div>
        </AnalyticsPanel>
      </section>
    </div>
  );
};

const DeveloperReportsDashboard = ({ user }) => {
  const currentDeveloperId = user?._id || user?.id || "";
  const defaultFilters = {
    projectId: "all",
    sprintId: "all",
    priority: "all",
    severity: "all",
    dateFrom: "",
    dateTo: "",
  };
  const [draftFilters, setDraftFilters] = useState(defaultFilters);
  const [filters, setFilters] = useState(defaultFilters);
  const [activeInsightKey, setActiveInsightKey] = useState("delivery");

  const { data: projects = [] } = useQuery({
    queryKey: ["projects", "developer-reports", currentDeveloperId],
    queryFn: fetchProjects,
    staleTime: 60_000,
  });

  const selectedProjectId = draftFilters.projectId !== "all" ? draftFilters.projectId : "";
  const { data: sprints = [] } = useQuery({
    queryKey: ["developer-reports", "sprints", selectedProjectId],
    queryFn: () => fetchSprints({ projectId: selectedProjectId }),
    enabled: Boolean(selectedProjectId),
  });

  const { data, isLoading, error } = useDeveloperDashboard(filters, {
    enabled: Boolean(currentDeveloperId),
    refetchInterval: 15_000,
    refetchIntervalInBackground: true,
  });
  const developerMetricsQuery = useDeveloperMetrics(
    { ...filters, developerId: currentDeveloperId },
    {
      enabled: Boolean(currentDeveloperId),
      refetchInterval: 15_000,
      refetchIntervalInBackground: true,
    }
  );

  const updateFilter = (key, value) =>
    setDraftFilters((current) => ({
      ...current,
      [key]: value,
      ...(key === "projectId" ? { sprintId: "all" } : {}),
    }));

  const applyFilters = () => setFilters(draftFilters);
  const resetFilters = () => {
    setDraftFilters(defaultFilters);
    setFilters(defaultFilters);
  };

  const sprintTrendData = useMemo(
    () =>
      (data?.charts?.sprintTrend || []).map((item) => ({
        ...item,
        tasks: toNumber(item.tasks),
        bugs: toNumber(item.bugs),
      })),
    [data?.charts?.sprintTrend]
  );
  const hasSprintTrendChart =
    hasChartValues(sprintTrendData, "tasks") || hasChartValues(sprintTrendData, "bugs");
  const sourceIssues = useMemo(
    () =>
      asArray(data?.sourceIssues).sort(
        (left, right) =>
          new Date(right.updatedAt || right.createdAt || 0) -
          new Date(left.updatedAt || left.createdAt || 0)
      ),
    [data?.sourceIssues]
  );
  const taskSourceIssues = useMemo(
    () => sourceIssues.filter((issue) => issue.type !== ISSUE_TYPES.BUG),
    [sourceIssues]
  );
  const bugSourceIssues = useMemo(
    () => sourceIssues.filter((issue) => issue.type === ISSUE_TYPES.BUG),
    [sourceIssues]
  );
  const completedSourceIssues = useMemo(
    () => sourceIssues.filter((issue) => isClosed(issue)),
    [sourceIssues]
  );
  const activeTaskSourceIssues = useMemo(
    () => taskSourceIssues.filter((issue) => !isClosed(issue)),
    [taskSourceIssues]
  );
  const activeBugSourceIssues = useMemo(
    () => bugSourceIssues.filter((issue) => !isClosed(issue)),
    [bugSourceIssues]
  );
  const readyForQaSourceIssues = useMemo(
    () => bugSourceIssues.filter((issue) => isReadyForQa(issue)),
    [bugSourceIssues]
  );
  const reopenedSourceIssues = useMemo(
    () =>
      bugSourceIssues.filter(
        (issue) => issue.status === ISSUE_STATUS.REOPEN || Number(issue.reopenedCount || 0) > 0
      ),
    [bugSourceIssues]
  );
  const overdueTaskSourceIssues = useMemo(
    () => taskSourceIssues.filter((issue) => isOverdue(issue)),
    [taskSourceIssues]
  );
  const criticalBugSourceIssues = useMemo(
    () =>
      bugSourceIssues.filter(
        (issue) =>
          ["Blocker", "Critical"].includes(issue.severity) || issue.priority === "Critical"
      ),
    [bugSourceIssues]
  );
  const riskSourceIssues = useMemo(() => {
    const seen = new Set();

    return [...criticalBugSourceIssues, ...overdueTaskSourceIssues].filter((issue) => {
      if (seen.has(issue._id)) {
        return false;
      }

      seen.add(issue._id);
      return true;
    });
  }, [criticalBugSourceIssues, overdueTaskSourceIssues]);

  if (error || developerMetricsQuery.error) {
    return (
      <Card className={ANALYTICS_PANEL_CLASS}>
        <CardContent className="p-6 text-sm text-rose-700">
          {error.response?.data?.message || error.message || "Unable to load your development reports."}
        </CardContent>
      </Card>
    );
  }

  if (
    isLoading ||
    developerMetricsQuery.isLoading ||
    !data
  ) {
    return <ReportsLoading title="Developer Analytics" subtitle="Loading delivery, bug resolution, and QA metrics." />;
  }

  const { summary, taskMetrics, bugMetrics, productivityScore, recentActivity, moduleStats } = data;
  const developerMetrics = developerMetricsQuery.data?.metrics;
  // The same event-based metrics power the admin/manager developer report.
  // Keep completed delivery and QA outcomes authoritative here as well.
  const taskDeliveryRows = [
    { label: "Assigned tasks", value: developerMetrics?.tasksAssigned ?? 0, helper: "Same developer metrics source as admin reports" },
    { label: "Tasks completed", value: developerMetrics?.tasksCompleted ?? 0, helper: "Confirmed task completion events" },
    { label: "Active tasks", value: developerMetrics?.tasksActive ?? 0, helper: "Tasks still in the workflow" },
    { label: "Overdue tasks", value: taskMetrics.overdue, helper: "Open tasks past their due date" },
    { label: "Story points delivered", value: developerMetrics?.taskStoryPointsDelivered ?? 0, helper: "Completed task story points" },
  ];
  const bugDeliveryRows = [
    { label: "Assigned bugs", value: developerMetrics?.bugsAssigned ?? 0, helper: "Same developer metrics source as admin reports" },
    { label: "Bugs resolved", value: developerMetrics?.bugsResolved ?? 0, helper: "Confirmed bug closure events" },
    { label: "Active bugs", value: developerMetrics?.bugsActive ?? 0, helper: "Bugs still in development or QA" },
    { label: "Ready for QA", value: developerMetrics?.bugsReadyForQA ?? 0, helper: "Awaiting QA verification" },
    { label: "First-pass fix", value: `${developerMetrics?.firstPassFixRate ?? 0}%`, helper: "Accepted without a QA return" },
    { label: "QA rejections", value: developerMetrics?.qaRejected ?? 0, helper: "Returned by QA for rework" },
    { label: "Reworked bugs", value: developerMetrics?.reworkedBugs ?? 0, helper: "Bugs with a QA return" },
    { label: "Avg resolution", value: formatMaybeDuration(developerMetrics?.averageBugResolutionTime ?? 0), helper: "Creation to confirmed closure" },
  ];
  const taskCardTones = [
    "border-sky-200 bg-gradient-to-br from-sky-50 to-blue-100/70 hover:border-sky-400 hover:shadow-sky-200/70",
    "border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-100/70 hover:border-blue-400 hover:shadow-blue-200/70",
    "border-cyan-200 bg-gradient-to-br from-cyan-50 to-teal-100/70 hover:border-cyan-400 hover:shadow-cyan-200/70",
    "border-amber-200 bg-gradient-to-br from-amber-50 to-orange-100/70 hover:border-amber-400 hover:shadow-amber-200/70",
    "border-emerald-200 bg-gradient-to-br from-emerald-50 to-green-100/70 hover:border-emerald-400 hover:shadow-emerald-200/70",
  ];
  const bugCardTones = [
    "border-violet-200 bg-gradient-to-br from-violet-50 to-fuchsia-100/70 hover:border-violet-400 hover:shadow-violet-200/70",
    "border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-100/70 hover:border-emerald-400 hover:shadow-emerald-200/70",
    "border-rose-200 bg-gradient-to-br from-rose-50 to-pink-100/70 hover:border-rose-400 hover:shadow-rose-200/70",
    "border-cyan-200 bg-gradient-to-br from-cyan-50 to-sky-100/70 hover:border-cyan-400 hover:shadow-cyan-200/70",
    "border-indigo-200 bg-gradient-to-br from-indigo-50 to-violet-100/70 hover:border-indigo-400 hover:shadow-indigo-200/70",
    "border-orange-200 bg-gradient-to-br from-orange-50 to-amber-100/70 hover:border-orange-400 hover:shadow-orange-200/70",
    "border-rose-200 bg-gradient-to-br from-rose-50 to-red-100/70 hover:border-rose-400 hover:shadow-rose-200/70",
    "border-slate-200 bg-gradient-to-br from-slate-50 to-blue-100/70 hover:border-slate-400 hover:shadow-slate-200/70",
  ];
  const developerMetricCardClass =
    "group cursor-default rounded-xl border p-4 transition-all duration-200 hover:-translate-y-1 hover:shadow-lg dark:border-slate-700 dark:from-slate-900 dark:to-slate-800 dark:hover:border-slate-500 dark:hover:shadow-black/20";

  const getWorkloadHealth = (assigned) => {
    if (assigned > 15) return { label: "Overloaded", tone: "bg-rose-500" };
    if (assigned > 10) return { label: "High", tone: "bg-orange-500" };
    if (assigned > 5) return { label: "Normal", tone: "bg-emerald-500" };
    return { label: "Low", tone: "bg-blue-500" };
  };

  const health = getWorkloadHealth(summary.openWork);
  const developerFilterControlClass =
    "h-11 w-full rounded-2xl border border-white/70 bg-white/90 px-4 text-sm font-semibold text-slate-700 shadow-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-slate-950/70 dark:text-slate-100";
  const qualitySourceIssues = [...readyForQaSourceIssues, ...reopenedSourceIssues]
    .sort(
      (left, right) =>
        new Date(right.updatedAt || right.createdAt || 0) -
        new Date(left.updatedAt || left.createdAt || 0)
    )
    .slice(0, 8);
  const developerInsights = [
    {
      key: "delivery",
      kicker: "Delivery Momentum",
      title: "Completed Throughput",
      value: `${summary.productivity}%`,
      progress: summary.productivity,
      helper: `${summary.completed} completed from ${summary.assignedWork} assigned items`,
      trend:
        productivityScore.trend >= 0
          ? `+${productivityScore.trend}% vs previous sprint window`
          : `${productivityScore.trend}% vs previous sprint window`,
      accent: "blue",
      items: completedSourceIssues.slice(0, 8),
      itemsCount: completedSourceIssues.length,
      detailTitle: "Completed Work Sources",
      detailDescription:
        "Closed tasks and bugs contributing to your current delivery progress.",
      detailStats: [
        { label: "Completed", value: summary.completed, tone: "emerald" },
        { label: "Assigned", value: summary.assignedWork, tone: "blue" },
        { label: "Velocity", value: productivityScore.velocity, tone: "violet" },
        { label: "Progress", value: `${summary.productivity}%`, tone: "amber" },
      ],
    },
    {
      key: "execution",
      kicker: "Execution Focus",
      title: "Active Task Flow",
      value: taskMetrics.open,
      progress: taskMetrics.completionRate,
      helper: `${taskMetrics.completed} completed, ${taskMetrics.overdue} overdue, ${taskMetrics.storyPointsCompleted} story points done`,
      trend: `${taskMetrics.completionRate}% completion rate in current filter scope`,
      accent: "emerald",
      items: activeTaskSourceIssues.slice(0, 8),
      itemsCount: activeTaskSourceIssues.length,
      detailTitle: "Task Execution Sources",
      detailDescription:
        "Open and in-flight developer task items pulled from the task workflow source data.",
      detailStats: [
        { label: "Open Tasks", value: taskMetrics.open, tone: "blue" },
        { label: "Done Tasks", value: taskMetrics.completed, tone: "emerald" },
        { label: "Overdue", value: taskMetrics.overdue, tone: "rose" },
        { label: "Story Points", value: taskMetrics.storyPointsCompleted, tone: "violet" },
      ],
    },
    {
      key: "quality",
      kicker: "Quality Signal",
      title: "Bug Quality Readiness",
      value: `${bugMetrics.fixSuccessRate}%`,
      progress: bugMetrics.fixSuccessRate,
      helper: `${bugMetrics.readyForQa} ready for QA, ${bugMetrics.reopenRate}% reopen risk`,
      trend: `${bugMetrics.closed} bugs closed with ${bugMetrics.inProgress} still moving`,
      accent: "violet",
      items: qualitySourceIssues,
      itemsCount: readyForQaSourceIssues.length + reopenedSourceIssues.length,
      detailTitle: "Bug Quality Sources",
      detailDescription:
        "Bugs currently moving toward QA along with reopened items that impact quality confidence.",
      detailStats: [
        { label: "Ready for QA", value: bugMetrics.readyForQa, tone: "violet" },
        { label: "Closed Bugs", value: bugMetrics.closed, tone: "emerald" },
        { label: "Reopen Risk", value: `${bugMetrics.reopenRate}%`, tone: "rose" },
        { label: "QA Pass", value: `${bugMetrics.fixSuccessRate}%`, tone: "blue" },
      ],
    },
    {
      key: "risk",
      kicker: "Risk Watch",
      title: "Critical Attention Queue",
      value: riskSourceIssues.length,
      progress: percent(riskSourceIssues.length, Math.max(sourceIssues.length, 1)),
      helper: `${criticalBugSourceIssues.length} critical bugs and ${overdueTaskSourceIssues.length} overdue tasks need attention`,
      trend: `${activeBugSourceIssues.length} active bugs remain in current scope`,
      accent: "rose",
      items: riskSourceIssues.slice(0, 8),
      itemsCount: riskSourceIssues.length,
      detailTitle: "Risk Queue Sources",
      detailDescription:
        "Critical bugs and overdue tasks sourced from your current bug and task assignments.",
      detailStats: [
        { label: "Critical Bugs", value: criticalBugSourceIssues.length, tone: "rose" },
        { label: "Overdue Tasks", value: overdueTaskSourceIssues.length, tone: "amber" },
        { label: "Open Work", value: summary.openWork, tone: "blue" },
        {
          label: "Risk Share",
          value: `${percent(riskSourceIssues.length, Math.max(sourceIssues.length, 1))}%`,
          tone: "violet",
        },
      ],
    },
  ];
  const activeInsight =
    developerInsights.find((insight) => insight.key === activeInsightKey) ||
    developerInsights[0];

  return (
    <>
    <div className="space-y-6 print:hidden">
      <div className="rounded-[18px] border border-white/65 bg-slate-50/95 p-3 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.45)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/92">
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_0.8fr_0.8fr_auto]">
          <select className={developerFilterControlClass} value={draftFilters.projectId} onChange={(e) => updateFilter("projectId", e.target.value)}>
            <option value="all">All Projects</option>
            {projects.map((project) => (
              <option key={project._id} value={project._id}>{project.name}</option>
            ))}
          </select>
          <select className={developerFilterControlClass} value={draftFilters.sprintId} disabled={!selectedProjectId} onChange={(e) => updateFilter("sprintId", e.target.value)}>
            <option value="all">All Sprints</option>
            <option value="backlog">Backlog</option>
            {sprints.map((sprint) => (
              <option key={sprint._id} value={sprint._id}>{sprint.name}</option>
            ))}
          </select>
          <Input aria-label="Date from" className={developerFilterControlClass} type="date" value={draftFilters.dateFrom} onChange={(e) => updateFilter("dateFrom", e.target.value)} />
          <Input aria-label="Date to" className={developerFilterControlClass} type="date" value={draftFilters.dateTo} onChange={(e) => updateFilter("dateTo", e.target.value)} />
          <select className={developerFilterControlClass} value={draftFilters.priority} onChange={(e) => updateFilter("priority", e.target.value)}>
            <option value="all">Priority</option>
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>{priority}</option>
            ))}
          </select>
          <select className={developerFilterControlClass} value={draftFilters.severity} onChange={(e) => updateFilter("severity", e.target.value)}>
            <option value="all">Severity</option>
            {BUG_SEVERITY_OPTIONS.map((severity) => (
              <option key={severity} value={severity}>{severity}</option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => window.print()}>
              <FileText className="mr-2 h-4 w-4" /> Export PDF
            </Button>
            <Button size="sm" onClick={applyFilters} className="h-11 px-4 text-sm">Apply</Button>
            <Button size="sm" variant="ghost" onClick={resetFilters} className="h-11 px-3 text-sm">Reset</Button>
          </div>
        </div>
      </div>

      <section className="space-y-4">
        <div className="grid gap-6 xl:grid-cols-2">
          <AnalyticsPanel title="Task Delivery Performance" description="Task workflow only — no bug or QA metrics are mixed into this section.">
            <div className="grid gap-3 sm:grid-cols-2">
              {taskDeliveryRows.map((metric, index) => <div key={metric.label} className={cn(developerMetricCardClass, taskCardTones[index % taskCardTones.length])}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500 transition-colors group-hover:text-slate-700">{metric.label}</p><p className="mt-1 text-2xl font-bold text-slate-950">{metric.value}</p><p className="mt-1 text-xs text-slate-500">{metric.helper}</p></div>)}
            </div>
          </AnalyticsPanel>
          <AnalyticsPanel title="Bug Delivery & QA Quality" description="Bug lifecycle and QA outcomes only — kept distinct from task performance.">
            <div className="grid gap-3 sm:grid-cols-2">
              {bugDeliveryRows.map((metric, index) => <div key={metric.label} className={cn(developerMetricCardClass, bugCardTones[index % bugCardTones.length])}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500 transition-colors group-hover:text-slate-700">{metric.label}</p><p className="mt-1 text-2xl font-bold text-slate-950">{metric.value}</p><p className="mt-1 text-xs text-slate-500">{metric.helper}</p></div>)}
            </div>
          </AnalyticsPanel>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <AnalyticsPanel title="Sprint Delivery Trend" description="Completed tasks and bugs across the last 6 completed sprints.">
          <ChartFrame height={320}>
            {hasSprintTrendChart ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={sprintTrendData}>
                  <defs>
                    <linearGradient id="developerReportsTasks" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="developerReportsBugs" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.24} />
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="sprint" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#64748b" }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#64748b" }} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Area type="monotone" dataKey="tasks" stroke="#2563eb" strokeWidth={2.5} fillOpacity={1} fill="url(#developerReportsTasks)" />
                  <Area type="monotone" dataKey="bugs" stroke="#ef4444" strokeWidth={2.5} fillOpacity={1} fill="url(#developerReportsBugs)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <AnalyticsEmptyState className="min-h-[320px]" icon={AreaChartIcon} title="No trend data" description="Sprint performance trends will appear here." />
            )}
          </ChartFrame>
        </AnalyticsPanel>

        <AnalyticsPanel title="Progress Signals" description="Fast read on workload mix, quality stability, and execution health.">
          <div className="space-y-4">
            <ProgressRow label="Task Completion Efficiency" value={taskMetrics.completionRate} meta={`${taskMetrics.completed} of ${taskMetrics.assigned} tasks completed`} tone="bg-blue-500" />
            <ProgressRow label="Bug Fix Success" value={bugMetrics.fixSuccessRate} meta={`${bugMetrics.closed} bugs closed without frequent reopen loops`} tone="bg-violet-500" />
            <ProgressRow label="QA Readiness" value={percent(bugMetrics.readyForQa, Math.max(bugMetrics.assigned, 1))} meta={`${bugMetrics.readyForQa} bugs are ready for QA handoff`} tone="bg-emerald-500" />
            <ProgressRow label="Risk Pressure" value={percent(riskSourceIssues.length, Math.max(sourceIssues.length, 1))} meta={`${riskSourceIssues.length} items need quick attention`} tone="bg-rose-500" />

            <div className="grid gap-3 sm:grid-cols-2">
              <MiniStat label="Avg Resolution" tone="amber" value={formatDuration(bugMetrics.avgResolutionTime || 0)} />
              <MiniStat label="Workload Health" tone={health.label === "Overloaded" ? "rose" : health.label === "High" ? "amber" : "emerald"} value={health.label} />
              <MiniStat label="Task vs Bug Mix" tone="blue" value={`${toNumber(taskMetrics.assigned)} / ${toNumber(bugMetrics.assigned)}`} />
              <MiniStat label="Critical Bugs" tone="rose" value={criticalBugSourceIssues.length} />
            </div>
          </div>
        </AnalyticsPanel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <AnalyticsPanel title="Recent Activity Timeline" description="Last 15 activities">
          <div className="max-h-[400px] overflow-y-auto pr-2 dashboard-scrollbar">
            <div className="space-y-4">
              {recentActivity.map((activity, idx) => (
                <div key={activity.id || idx} className="relative border-l border-slate-100 pb-4 pl-6 last:border-0 last:pb-0 dark:border-slate-800">
                  <div className={cn("absolute -left-1.5 top-0 h-3 w-3 rounded-full border-2 border-white dark:border-slate-900", activity.action.includes("Fixed") || activity.action.includes("Completed") ? "bg-emerald-500" : activity.action.includes("QA") ? "bg-violet-500" : activity.action.includes("Reopened") ? "bg-rose-500" : "bg-blue-500")} />
                  <div className="flex flex-col">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">{activity.action}</span>
                      <span className="text-[10px] font-medium text-slate-400">{formatDateTime(activity.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500"><span className="font-mono text-blue-600">{activity.issueId}</span>: {activity.issueTitle}</p>
                  </div>
                </div>
              ))}
              {recentActivity.length === 0 ? <AnalyticsEmptyState title="No recent activity" description="Activities will appear as you work on items." icon={AreaChartIcon} /> : null}
            </div>
          </div>
        </AnalyticsPanel>

        <AnalyticsPanel title="Top Modules Worked On">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:border-slate-800">
                <tr>
                  <th className="pb-3 pr-4">Module</th>
                  <th className="pb-3 pr-4 text-right">Tasks</th>
                  <th className="pb-3 pr-4 text-right">Bugs</th>
                  <th className="pb-3 text-right">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 dark:divide-slate-900">
                {moduleStats.map((stat, idx) => (
                  <tr key={idx}>
                    <td className="py-3 pr-4 font-medium text-slate-700 dark:text-slate-300">{stat.name}</td>
                    <td className="py-3 pr-4 text-right text-slate-600">{stat.tasks}</td>
                    <td className="py-3 pr-4 text-right text-slate-600">{stat.bugs}</td>
                    <td className="py-3 text-right"><Badge variant="success" className="text-[10px]">{stat.completed}</Badge></td>
                  </tr>
                ))}
                {moduleStats.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8"><AnalyticsEmptyState title="No module data" description="Start working on items to see module stats." icon={PieChartIcon} className="min-h-0 border-0 bg-transparent" /></td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </AnalyticsPanel>
      </div>
    </div>
    <PrintedBugList rows={bugSourceIssues} reportTitle="Developer Bug Report" />
    </>
  );
};
const KpiMiniCard = ({ title, value, icon: Icon, tone = "blue" }) => {
  const tones = {
    blue: "bg-blue-500",
    amber: "bg-amber-500",
    emerald: "bg-emerald-500",
    rose: "bg-rose-500",
    violet: "bg-violet-500",
  };

  return (
    <Card className="overflow-hidden border-none bg-white shadow-sm dark:bg-slate-950">
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{title}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{value}</p>
          </div>
          <div className={cn("flex h-8 w-8 items-center justify-center rounded-lg bg-opacity-10", tones[tone].replace("bg-", "text-"), tones[tone].replace("bg-", "bg-opacity-10 bg-"))}>
            <Icon className="h-4 w-4" />
          </div>
        </div>
        <div className={cn("mt-3 h-1 w-full rounded-full opacity-20", tones[tone])} />
      </CardContent>
    </Card>
  );
};

const OrganizationReportsDashboard = () => {
  const queryClient = useQueryClient();
  const defaultFilters = {
    projectId: "all",
    teamId: "all",
    sprintId: "all",
    epicId: "all",
    assigneeId: "all",
    developerId: "all",
    testerId: "all",
    priority: "all",
    severity: "all",
    status: "all",
    dateFrom: "",
    dateTo: "",
  };
  const initialReportState = useRef(null);
  if (!initialReportState.current) {
    let restoredState = null;
    if (typeof window !== "undefined") {
      try {
        const sharedFilters = new URLSearchParams(window.location.search).get("reportsFilters");
        restoredState = sharedFilters ? JSON.parse(sharedFilters) : null;
      } catch {
        restoredState = null;
      }

      if (!restoredState) {
        try {
          restoredState = JSON.parse(
            window.localStorage.getItem("enterprise-report-filters") || "null"
          );
        } catch {
          restoredState = null;
        }
      }
    }
    initialReportState.current =
      restoredState && typeof restoredState === "object" ? restoredState : {};
  }
  const [workflowView, setWorkflowView] = useState("all");
  const [developerTeamFilter, setDeveloperTeamFilter] = useState("all");
  const [qaTeamFilter, setQaTeamFilter] = useState("all");
  const [activeDashboard, setActiveDashboard] = useState("Overview");
  const [comparisonMode, setComparisonMode] = useState(
    initialReportState.current.comparisonMode || "sprint"
  );
  const [filters, setFilters] = useState({
    ...defaultFilters,
    ...(initialReportState.current.filters || {}),
  });
  const [toast, setToast] = useState(null);
  const showActionToast = (type, message) =>
    setToast({ id: Date.now(), type, message });
  const statusParts = getStatusParts(filters.status);
  const bugSummaryFilter =
    statusParts.statusGroup === "open"
      ? "open"
      : statusParts.statusGroup === "closed"
        ? "closed"
        : "all";
  const analyticsFilters = {
    dateFrom: toLocalDayBoundaryIso(filters.dateFrom),
    dateTo: toLocalDayBoundaryIso(filters.dateTo, true),
    projectId: filters.projectId,
    teamId: filters.teamId,
    assigneeId: filters.assigneeId,
    developerId: filters.developerId,
    testerId: filters.testerId,
    priority: filters.priority,
    severity: filters.severity,
    sprintId: filters.sprintId,
    epicId: filters.epicId,
    ...statusParts,
  };
  const taskAnalytics = useAnalytics(
    {
      ...analyticsFilters,
      excludeType: ISSUE_TYPES.BUG,
    },
    { includeIssues: true }
  );
  const bugAnalytics = useAnalytics(
    {
      ...analyticsFilters,
      type: ISSUE_TYPES.BUG,
    },
    { includeIssues: true }
  );
  const {
    data: projects = [],
    isLoading: isProjectsLoading,
    error: projectsError,
  } = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
    staleTime: 60_000,
  });
  const selectedProjectId = filters.projectId !== "all" ? filters.projectId : "";
  const { data: epics = [] } = useQuery({
    queryKey: ["reports-v2", "epics", selectedProjectId],
    queryFn: () => fetchEpics({ projectId: selectedProjectId }),
    enabled: Boolean(selectedProjectId),
  });
  const { data: sprints = [] } = useQuery({
    queryKey: ["reports-v2", "sprints", selectedProjectId],
    queryFn: () => fetchSprints({ projectId: selectedProjectId }),
    enabled: Boolean(selectedProjectId),
  });

  const teams = useMemo(() => {
    const rows = new Map();

    projects.forEach((project) => {
      if (filters.projectId !== "all" && String(project._id) !== String(filters.projectId)) {
        return;
      }

      getProjectTeams(project).forEach((team) => {
        const teamId = resolveTeamId(team);
        if (teamId && !rows.has(teamId)) {
          rows.set(teamId, team);
        }
      });
    });

    return Array.from(rows.values()).sort((left, right) =>
      (left.name || "").localeCompare(right.name || "")
    );
  }, [filters.projectId, projects]);

  const members = useMemo(() => {
    const rows = new Map();

    projects.forEach((project) => {
      if (filters.projectId !== "all" && String(project._id) !== String(filters.projectId)) {
        return;
      }

      getProjectMembers(project).forEach((member) => {
        const userId = resolveUserId(member);
        if (userId && !rows.has(userId)) {
          rows.set(userId, member);
        }
      });
    });

    return Array.from(rows.values()).sort((left, right) =>
      (left.name || "").localeCompare(right.name || "")
    );
  }, [filters.projectId, projects]);

  const developers = members.filter((member) => member.role === "Developer");
  const testers = members.filter((member) => member.role === "Tester" && !isPlaceholderTester(member));
  const taskIssues = asArray(taskAnalytics.issues?.issues);
  const bugIssues = asArray(bugAnalytics.issues?.issues);
  const taskSummary = taskAnalytics.overview?.summary || {};
  const bugSummary = bugAnalytics.overview?.summary || {};
  const taskTrend = asArray(taskAnalytics.trends?.issueTrend);
  const bugTrend = asArray(bugAnalytics.trends?.issueTrend);
  const taskProjects = asArray(taskAnalytics.projects?.projects);
  const bugProjects = asArray(bugAnalytics.projects?.projects);
  const taskTeams = asArray(taskAnalytics.teams?.teams);
  const bugTeams = asArray(bugAnalytics.teams?.teams);
  const allVisibleIssues = useMemo(() => [...taskIssues, ...bugIssues], [bugIssues, taskIssues]);
  const workflowIssues = useMemo(() => {
    if (workflowView === "tasks") {
      return allVisibleIssues.filter((issue) => TASK_ISSUE_TYPES.has(issue.type));
    }

    if (workflowView === "bugs") {
      return allVisibleIssues.filter((issue) => issue.type === ISSUE_TYPES.BUG);
    }

    return allVisibleIssues.filter(
      (issue) => TASK_ISSUE_TYPES.has(issue.type) || issue.type === ISSUE_TYPES.BUG
    );
  }, [allVisibleIssues, workflowView]);
  const taskMetrics = {
    total: toNumber(taskSummary.totalIssues),
    open: taskIssues.filter((issue) => !isClosed(issue)).length,
    active: taskIssues.filter(isActive).length,
    completed: taskIssues.filter(isClosed).length,
    overdue: taskIssues.filter(isOverdue).length,
    sprintCompletion: percent(taskIssues.filter(isClosed).length, taskIssues.length),
  };
  const taskScopeTotal = Math.max(taskMetrics.total, taskIssues.length);
  const bugMetrics = {
    total: toNumber(bugSummary.totalIssues),
    open: bugIssues.filter((issue) => !isClosed(issue)).length,
    critical: bugIssues.filter(isCriticalBug).length,
    reopened: bugIssues.filter(isReopened).length,
    readyForQa: bugIssues.filter(isReadyForQa).length,
    closed: bugIssues.filter((issue) => issue.status === ISSUE_STATUS.CLOSED).length,
  };
  const enterpriseTaskMetrics = useMemo(() => calculateTaskMetrics(taskIssues), [taskIssues]);
  const enterpriseBugMetrics = useMemo(
    () => calculateBugMetrics(bugIssues, enterpriseTaskMetrics.deliveredPoints),
    [bugIssues, enterpriseTaskMetrics.deliveredPoints]
  );
  const developerPerformance = useMemo(
    () => calculateDeveloperPerformance(taskIssues, bugIssues),
    [bugIssues, taskIssues]
  );
  const topDeveloper = developerPerformance[0] || null;
  const topDeveloperInsights = useMemo(
    () => buildPerformanceInsights(topDeveloper),
    [topDeveloper]
  );
  const taskDeveloperRanking = useMemo(
    () =>
      developerPerformance
        .map((developer) => ({
          ...developer,
          taskScore: Math.round(
            Math.min(
              100,
              developer.taskMetrics.completionRate * 0.55 +
                Math.min(developer.taskMetrics.deliveredPoints * 8, 35) +
                Math.min(developer.taskMetrics.completed * 3, 10)
            )
          ),
        }))
        .sort(
          (left, right) =>
            right.taskScore - left.taskScore ||
            right.taskMetrics.deliveredPoints - left.taskMetrics.deliveredPoints ||
            right.taskMetrics.completed - left.taskMetrics.completed
        )
        .map((developer, index) => ({ ...developer, taskRank: index + 1 })),
    [developerPerformance]
  );
  const bugDeveloperRanking = useMemo(
    () =>
      developerPerformance
        .map((developer) => ({
          ...developer,
          bugScore: Math.round(
            Math.min(
              100,
              developer.bugMetrics.fixRate * 0.58 +
                Math.min(developer.bugMetrics.resolved * 8, 32) +
                Math.max(0, 10 - developer.bugMetrics.reopened * 2)
            )
          ),
        }))
        .sort(
          (left, right) =>
            right.bugScore - left.bugScore ||
            right.bugMetrics.resolved - left.bugMetrics.resolved ||
            left.bugMetrics.reopened - right.bugMetrics.reopened
        )
        .map((developer, index) => ({ ...developer, bugRank: index + 1 })),
    [developerPerformance]
  );
  const teamMetrics = {
    productivity: percent(taskMetrics.completed + bugMetrics.closed, taskMetrics.total + bugMetrics.total),
    avgResolution: Math.max(
      toNumber(taskSummary.avgResolutionTimeMs),
      toNumber(bugSummary.avgResolutionTimeMs)
    ),
    velocity: taskMetrics.completed + bugMetrics.closed,
    qaRate: percent(bugMetrics.closed, bugMetrics.readyForQa + bugMetrics.closed),
    reopenRate: percent(bugMetrics.reopened, bugMetrics.total),
  };
  const taskStatusRows = buildRows(taskIssues, (issue) => issue.status, (issue) => getIssueStatusLabel(issue.status));
  const bugSeverityRows = buildGroupedBugRows(
    bugIssues,
    BUG_SEVERITY_GROUPS,
    getBugSeverityValue,
    { key: "Unspecified", label: "Unspecified", color: "#64748b" }
  );
  const taskAssigneeRows = buildRows(taskIssues, (issue) => issue.assignee?._id, (issue) => resolveUserLabel(issue.assignee));
  const bugDeveloperRows = buildRows(bugIssues, (issue) => issue.developerLead?._id || issue.assignee?._id, (issue) => resolveUserLabel(issue.developerLead || issue.assignee));
  const bugPriorityRows = buildGroupedBugRows(
    bugIssues,
    BUG_PRIORITY_GROUPS.map((group) => ({ ...group, labels: [group.source] })),
    getBugPriorityValue,
    { key: "Unspecified", label: "Unspecified", color: "#64748b" }
  );
  const taskTypeRows = buildRows(taskIssues, (issue) => issue.type, (issue) => issue.type);
  const taskLifecycleRows = [
    {
      key: "open",
      label: "Open tasks",
      count: taskMetrics.open,
      value: percent(taskMetrics.open, taskScopeTotal),
      tone: "bg-blue-500",
    },
    {
      key: "active",
      label: "Active work",
      count: taskMetrics.active,
      value: percent(taskMetrics.active, taskScopeTotal),
      tone: "bg-violet-500",
    },
    {
      key: "completed",
      label: "Completed",
      count: taskMetrics.completed,
      value: percent(taskMetrics.completed, taskScopeTotal),
      tone: "bg-emerald-500",
    },
    {
      key: "overdue",
      label: "Overdue",
      count: taskMetrics.overdue,
      value: percent(taskMetrics.overdue, taskScopeTotal),
      tone: "bg-amber-500",
    },
  ];
  const taskAttentionRows = useMemo(
    () =>
      [...taskIssues]
        .sort((left, right) => {
          const leftOverdue = isOverdue(left) ? 1 : 0;
          const rightOverdue = isOverdue(right) ? 1 : 0;

          if (leftOverdue !== rightOverdue) {
            return rightOverdue - leftOverdue;
          }

          const priorityRank = { Critical: 0, High: 1, Medium: 2, Low: 3 };
          const priorityDelta =
            (priorityRank[left.priority] ?? 4) - (priorityRank[right.priority] ?? 4);

          if (priorityDelta !== 0) {
            return priorityDelta;
          }

          return new Date(right.createdAt || 0) - new Date(left.createdAt || 0);
        })
        .slice(0, 6),
    [taskIssues]
  );
  const trendRows = useMemo(() => {
    const rows = new Map();
    taskTrend.forEach((row) => {
      const key = row.label || row.date || row._id || "";
      rows.set(key, {
        label: key,
        tasks: toNumber(row.created),
        bugs: 0,
        fixed: 0,
        reopened: 0,
        pending: toNumber(row.pending),
        resolved: toNumber(row.resolved || row.closed),
      });
    });
    bugTrend.forEach((row) => {
      const key = row.label || row.date || row._id || "";
      const existing = rows.get(key) || {
        label: key,
        tasks: 0,
        bugs: 0,
        fixed: 0,
        reopened: 0,
        pending: 0,
        resolved: 0,
      };
      existing.bugs = toNumber(row.created);
      existing.fixed = toNumber(row.resolved || row.closed);
      existing.reopened = toNumber(row.reopened);
      existing.pending = Math.max(existing.pending, toNumber(row.pending));
      existing.resolved += existing.fixed;
      rows.set(key, existing);
    });
    return Array.from(rows.values()).slice(-14);
  }, [bugTrend, taskTrend]);
  const bugTimelineRows = useMemo(
    () =>
      bugTrend.slice(-30).map((row) => ({
        label: row.label || row.date || row._id || "",
        created: toNumber(row.created),
        fixed: toNumber(row.resolved || row.closed),
        reopened: toNumber(row.reopened),
        pending: toNumber(row.pending),
      })),
    [bugTrend]
  );
  const hasBugTimelineRows =
    sumChartValues(bugTimelineRows, "created") +
      sumChartValues(bugTimelineRows, "fixed") +
      sumChartValues(bugTimelineRows, "reopened") +
      sumChartValues(bugTimelineRows, "pending") >
    0;
  const enterpriseChartRows = useMemo(() => {
    const base = trendRows.length ? trendRows : [{ label: "Current", tasks: taskMetrics.total, bugs: bugMetrics.total, resolved: taskMetrics.completed + bugMetrics.closed }];
    const totalScope = Math.max(taskMetrics.total + bugMetrics.total, 1);
    let remaining = totalScope;
    let completed = 0;

    return base.map((row, index) => {
      const created = toNumber(row.tasks) + toNumber(row.bugs);
      const done = toNumber(row.resolved) || toNumber(row.fixed);
      completed += done;
      remaining = Math.max(0, remaining - done);

      return {
        name: row.label || `P${index + 1}`,
        created,
        completed: done,
        committed: created || totalScope,
        delivered: done,
        ideal: Math.max(0, totalScope - Math.round((totalScope / Math.max(base.length, 1)) * (index + 1))),
        remaining,
        scope: Math.max(totalScope, completed + remaining),
        todo: Math.max(toNumber(row.pending), 0),
        active: Math.max(created - done, 0),
        done,
      };
    });
  }, [bugMetrics.closed, bugMetrics.total, taskMetrics.completed, taskMetrics.total, trendRows]);
  const enterpriseDistributionRows = useMemo(
    () => [
      { name: "Tasks", value: taskMetrics.total, color: "#2563eb" },
      { name: "Bugs", value: bugMetrics.total, color: "#ef4444" },
      { name: "Completed Tasks", value: taskMetrics.completed, color: "#10b981" },
      { name: "Closed Bugs", value: bugMetrics.closed, color: "#8b5cf6" },
    ].filter((row) => row.value > 0),
    [bugMetrics.closed, bugMetrics.total, taskMetrics.completed, taskMetrics.total]
  );
  const developerBubbleRows = useMemo(
    () =>
      developerPerformance.slice(0, 20).map((developer) => ({
        name: developer.name,
        x: developer.taskMetrics.deliveredPoints || developer.taskMetrics.completed,
        y: developer.score,
        z: developer.taskMetrics.total + developer.bugMetrics.total,
      })),
    [developerPerformance]
  );
  const releaseFunnelRows = useMemo(
    () => [
      { name: "Planned", value: taskMetrics.total + bugMetrics.total },
      { name: "In Progress", value: taskMetrics.active + bugMetrics.open },
      { name: "QA Ready", value: bugMetrics.readyForQa },
      { name: "Released", value: taskMetrics.completed + bugMetrics.closed },
    ].filter((row) => row.value > 0),
    [bugMetrics.closed, bugMetrics.open, bugMetrics.readyForQa, bugMetrics.total, taskMetrics.active, taskMetrics.completed, taskMetrics.total]
  );
  const bugLifecycleRows = [
    {
      key: "open",
      label: "Open bugs",
      count: bugMetrics.open,
      value: percent(bugMetrics.open, bugMetrics.total),
      tone: "bg-blue-500",
    },
    {
      key: "ready",
      label: "Ready for QA",
      count: bugMetrics.readyForQa,
      value: percent(bugMetrics.readyForQa, bugMetrics.total),
      tone: "bg-violet-500",
    },
    {
      key: "reopened",
      label: "Reopened",
      count: bugMetrics.reopened,
      value: teamMetrics.reopenRate,
      tone: "bg-rose-500",
    },
    {
      key: "closed",
      label: "Closed",
      count: bugMetrics.closed,
      value: percent(bugMetrics.closed, bugMetrics.total),
      tone: "bg-emerald-500",
    },
  ];
  const bugAttentionRows = useMemo(
    () =>
      [...bugIssues]
        .sort((left, right) => {
          const leftCritical = isCriticalBug(left) ? 1 : 0;
          const rightCritical = isCriticalBug(right) ? 1 : 0;

          if (leftCritical !== rightCritical) {
            return rightCritical - leftCritical;
          }

          return new Date(right.createdAt || 0) - new Date(left.createdAt || 0);
        })
        .slice(0, 6),
    [bugIssues]
  );
  const ganttRows = useMemo(
    () =>
      taskAttentionRows.concat(bugAttentionRows).slice(0, 10).map((issue, index) => ({
        id: issue._id,
        name: issue.title || getIssueDisplayKey(issue) || `Item ${index + 1}`,
        offset: index * 5,
        duration: issue.storyPoints ? Math.min(Number(issue.storyPoints) * 8, 70) : 18 + index * 3,
      })),
    [bugAttentionRows, taskAttentionRows]
  );

  if (import.meta.env.DEV) {
    console.log("Organization Task Analytics Overview:", taskAnalytics.results.overview?.data);
    console.log("Organization Bug Analytics Overview:", bugAnalytics.results.overview?.data);
    console.log("Organization Trend Rows:", trendRows);
    console.log("Organization Bug Timeline Rows:", bugTimelineRows);
  }
  const reopenHeatmapRows = useMemo(
    () =>
      bugTrend.slice(-35).map((row) => ({
        key: row.key || row.label || row.date || row._id || "",
        label: row.label || row.date || row._id || "",
        reopened: toNumber(row.reopened),
      })),
    [bugTrend]
  );
  const teamPerformance = useMemo(() => {
    const rows = new Map();
    const ensureRow = (team) => {
      const key = team.teamId || team.name;
      const row = rows.get(key) || {
        key,
        name: team.name || "Unassigned team",
        productivity: 0,
        tasks: 0,
        bugsFixed: 0,
        total: 0,
        reopened: 0,
      };
      rows.set(key, row);
      return row;
    };
    taskTeams.forEach((team) => {
      const row = ensureRow(team);
      row.tasks += toNumber(team.closedIssues);
      row.total += toNumber(team.totalIssues);
      row.productivity = Math.max(row.productivity, toNumber(team.productivity || team.completionRate));
    });
    bugTeams.forEach((team) => {
      const row = ensureRow(team);
      row.bugsFixed += toNumber(team.closedIssues);
      row.total += toNumber(team.totalIssues);
      row.productivity = Math.max(row.productivity, toNumber(team.productivity || team.completionRate));
    });
    return Array.from(rows.values()).sort((left, right) => right.productivity - left.productivity);
  }, [bugTeams, taskTeams]);
  const projectRows = useMemo(() => {
    const rows = new Map();
    taskProjects.forEach((project) => {
      rows.set(project.projectId, {
        key: project.projectId,
        name: project.name,
        tasks: toNumber(project.totalIssues),
        bugs: 0,
        openBugs: 0,
        closedBugs: 0,
        teamCount: toNumber(project.teamCount),
        developers: toNumber(project.teamCount),
        completion: toNumber(project.completionRate),
      });
    });
    bugProjects.forEach((project) => {
      const row = rows.get(project.projectId) || {
        key: project.projectId,
        name: project.name,
        tasks: 0,
        bugs: 0,
        openBugs: 0,
        closedBugs: 0,
        teamCount: toNumber(project.teamCount),
        developers: toNumber(project.teamCount),
        completion: 0,
      };
      row.bugs = toNumber(project.totalIssues);
      row.openBugs = toNumber(project.openIssues);
      row.closedBugs = toNumber(project.closedIssues);
      row.teamCount = Math.max(row.teamCount, toNumber(project.teamCount));
      row.completion = Math.max(row.completion, toNumber(project.completionRate));
      rows.set(project.projectId, row);
    });
    return Array.from(rows.values()).sort((left, right) => right.tasks + right.bugs - (left.tasks + left.bugs));
  }, [bugProjects, taskProjects]);
  const qaRows = useMemo(
    () =>
      buildRows(
        bugIssues,
        (issue) => issue.reporter?._id || issue.testerOwner?._id,
        (issue) => resolveUserLabel(issue.reporter || issue.testerOwner, "Unknown QA")
      ),
    [bugIssues]
  );
  const developerProductivity = useMemo(() => {
    const rows = new Map();
    [...taskIssues, ...bugIssues].forEach((issue) => {
      const user = issue.developerLead || issue.assignee;
      const key = user?._id || "unassigned";
      const row = rows.get(key) || {
        key,
        name: resolveUserLabel(user),
        assignedTasks: 0,
        completedTasks: 0,
        bugsFixed: 0,
        reopened: 0,
        total: 0,
        teamIds: new Set(),
        teamNames: new Set(),
      };
      row.teamIds.add(getTeamKey(issue));
      row.teamNames.add(getTeamName(issue));
      if (issue.type === ISSUE_TYPES.BUG) {
        row.bugsFixed += issue.status === ISSUE_STATUS.CLOSED ? 1 : 0;
        row.reopened += isReopened(issue) ? 1 : 0;
      } else {
        row.assignedTasks += 1;
        row.completedTasks += isClosed(issue) ? 1 : 0;
      }
      row.total += 1;
      rows.set(key, row);
    });
    return Array.from(rows.values())
      .map((row) => ({
        ...row,
        velocity: percent(row.completedTasks + row.bugsFixed, row.total),
        reopenRate: percent(row.reopened, row.total),
      }))
      .sort((left, right) => right.velocity - left.velocity);
  }, [bugIssues, taskIssues]);
  const filteredDeveloperProductivity = useMemo(
    () => developerProductivity.filter((developer) => matchesTeam(developer, developerTeamFilter)),
    [developerProductivity, developerTeamFilter]
  );
  const qaPerformanceRows = useMemo(
    () =>
      qaRows
        .map((qa) => {
          const qaIssues = bugIssues.filter(
            (issue) => (issue.reporter?._id || issue.testerOwner?._id || "unassigned") === qa.key
          );
          const teamIds = new Set(qaIssues.map(getTeamKey));
          const teamNames = new Set(qaIssues.map(getTeamName));
          const verified = qaIssues.filter((issue) => issue.status === ISSUE_STATUS.CLOSED).length;
          const reopened = qaIssues.filter(isReopened).length;
          const rejected = qaIssues.filter((issue) => issue.status === ISSUE_STATUS.REJECTED).length;

          return {
            ...qa,
            teamIds,
            teamNames,
            verified,
            reopened,
            rejected,
            efficiency: percent(verified, qaIssues.length),
          };
        })
        .filter((qa) => matchesTeam(qa, qaTeamFilter)),
    [bugIssues, qaRows, qaTeamFilter]
  );
  const isLoading = isProjectsLoading || taskAnalytics.isLoading || bugAnalytics.isLoading;
  const error = projectsError || taskAnalytics.error || bugAnalytics.error;

  const updateFilter = (key, value) => {
    setFilters((current) => ({
      ...current,
      [key]: value,
      ...(key === "projectId"
        ? { teamId: "all", assigneeId: "all", developerId: "all", testerId: "all", sprintId: "all", epicId: "all" }
        : {}),
    }));
  };
  const resetFilters = () => {
    setWorkflowView("all");
    setDeveloperTeamFilter("all");
    setQaTeamFilter("all");
    setComparisonMode("sprint");
    setFilters(defaultFilters);
    try {
      localStorage.removeItem("enterprise-report-filters");
      const url = new URL(window.location.href);
      url.searchParams.delete("reportsFilters");
      window.history.replaceState(window.history.state, "", url);
      showActionToast("success", "Report filters reset.");
    } catch (error) {
      showActionToast(
        "error",
        error?.message || "Filters were reset, but saved report filters could not be cleared."
      );
    }
  };
  const refresh = async () => {
    try {
      await Promise.all([
        queryClient.refetchQueries({
          queryKey: ["analytics"],
          type: "active",
          throwOnError: true,
        }),
        queryClient.refetchQueries({
          queryKey: ["projects"],
          exact: true,
          type: "active",
          throwOnError: true,
        }),
      ]);
      showActionToast("success", "Report data refreshed.");
    } catch (error) {
      showActionToast("error", error?.message || "Unable to refresh report data.");
    }
  };
  const getAnalyticsExportRows = () => [
      ["Workflow", "ID", "Title", "Project", "Team", "Tester", "Owner", "Status", "Priority", "Severity", "Created", "Resolution ms"],
      ...workflowIssues.map((issue) => [
        issue.type === ISSUE_TYPES.BUG ? "Bug" : "Task",
        getIssueDisplayKey(issue),
        issue.title,
        issue.project?.name || "",
        issue.team?.name || "",
        resolveUserLabel(issue.reporter || issue.testerOwner, ""),
        resolveUserLabel(issue.developerLead || issue.assignee, ""),
        issue.status,
        issue.priority,
        issue.severity || "",
        issue.createdAt || "",
        issue.resolutionTimeMs || "",
      ]),
  ];
  const exportAnalytics = () => {
    try {
      exportCsv(getAnalyticsExportRows(), "enterprise-analytics");
      showActionToast("success", "CSV report downloaded.");
    } catch (error) {
      showActionToast("error", error?.message || "Unable to export the CSV report.");
    }
  };
  const exportExcelReport = async () => {
    try {
      await exportExcel(getAnalyticsExportRows(), "enterprise-analytics");
      showActionToast("success", "Excel report downloaded.");
    } catch (error) {
      showActionToast("error", error?.message || "Unable to export the Excel report.");
    }
  };
  const saveFilter = () => {
    try {
      localStorage.setItem(
        "enterprise-report-filters",
        JSON.stringify({ filters, comparisonMode, savedAt: new Date().toISOString() })
      );
      showActionToast("success", "Current report filters were saved in this browser.");
    } catch (error) {
      showActionToast("error", error?.message || "Unable to save report filters.");
    }
  };
  const scheduleReport = () => {
    try {
      const scheduledAt = new Date();
      const nextRunAt = new Date(scheduledAt);
      nextRunAt.setDate(nextRunAt.getDate() + 7);
      const reportUrl = new URL(window.location.href);
      reportUrl.searchParams.set("reportsFilters", JSON.stringify({ filters, comparisonMode }));
      localStorage.setItem(
        "enterprise-report-schedule",
        JSON.stringify({
          filters,
          comparisonMode,
          cadence: "weekly",
          scheduledAt: scheduledAt.toISOString(),
          nextRunAt: nextRunAt.toISOString(),
          reportUrl: reportUrl.toString(),
        })
      );
      showActionToast(
        "success",
        "Weekly report schedule saved in this browser. Automatic email delivery is not configured."
      );
    } catch (error) {
      showActionToast("error", error?.message || "Unable to save the report schedule.");
    }
  };
  const shareReport = async () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("reportsFilters", JSON.stringify({ filters, comparisonMode }));
      await copyTextToClipboard(url.toString());
      showActionToast("success", "A link to this filtered report was copied.");
    } catch (error) {
      showActionToast("error", error?.message || "Unable to copy the report link.");
    }
  };
  const enterFullscreen = () => document.documentElement.requestFullscreen?.();
  const drillTo = (view) => {
    setWorkflowView(view);
    document.getElementById("reports-detailed")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (error) {
    return (
      <Card className={ANALYTICS_PANEL_CLASS}>
        <CardContent className="p-6 text-sm text-rose-700">
          {error.response?.data?.message || error.message || "Unable to load reports analytics."}
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return <ReportsLoading title="Enterprise Reporting" subtitle="Loading workflow analytics and report data." />;
  }

  return (
    <div className="space-y-5">
      <ToastNotice toast={toast} onDismiss={() => setToast(null)} />
      <Card className="overflow-hidden rounded-[16px] border-slate-200 bg-white shadow-md">
        <CardContent className="space-y-3 p-3 sm:p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-blue-600">Reports Dashboard</p>
              <h1 className="mt-0.5 text-xl font-semibold text-slate-950 sm:text-2xl">Workflow Analytics Command Center</h1>
              <p className="mt-0.5 text-sm text-slate-500">
                Task flow and bug flow are measured independently with a combined performance view.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              <EnterpriseActionButton icon={FileText} onClick={() => window.print()}>Export PDF</EnterpriseActionButton>
              <EnterpriseActionButton icon={Download} onClick={exportExcelReport}>Excel</EnterpriseActionButton>
              <EnterpriseActionButton icon={Download} onClick={exportAnalytics}>CSV</EnterpriseActionButton>
              <EnterpriseActionButton icon={Share2} onClick={shareReport}>Share</EnterpriseActionButton>
              <EnterpriseActionButton icon={Maximize2} onClick={enterFullscreen}>Fullscreen</EnterpriseActionButton>
            </div>
          </div>

          <DashboardSuiteNav active={activeDashboard} />

          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-5 print:hidden">
            <select className={ANALYTICS_SELECT_CLASS} value={filters.projectId} onChange={(event) => updateFilter("projectId", event.target.value)}>
              <option value="all">All projects</option>
              {projects.map((project) => (
                <option key={project._id} value={project._id}>{project.name}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.teamId} onChange={(event) => updateFilter("teamId", event.target.value)}>
              <option value="all">All teams</option>
              {teams.map((team) => (
                <option key={resolveTeamId(team)} value={resolveTeamId(team)}>{team.name}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.sprintId} disabled={!selectedProjectId} onChange={(event) => updateFilter("sprintId", event.target.value)}>
              <option value="all">All sprints</option>
              <option value="backlog">Backlog</option>
              {sprints.map((sprint) => (
                <option key={sprint._id} value={sprint._id}>{sprint.name}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.epicId} disabled={!selectedProjectId} onChange={(event) => updateFilter("epicId", event.target.value)}>
              <option value="all">All epics</option>
              <option value="unassigned">No epic</option>
              {epics.map((epic) => (
                <option key={epic._id} value={epic._id}>{epic.name}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.assigneeId} onChange={(event) => updateFilter("assigneeId", event.target.value)}>
              <option value="all">All assignees</option>
              {members.map((member) => (
                <option key={resolveUserId(member)} value={resolveUserId(member)}>{member.name}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.developerId} onChange={(event) => updateFilter("developerId", event.target.value)}>
              <option value="all">All developers</option>
              {developers.map((developer) => (
                <option key={resolveUserId(developer)} value={resolveUserId(developer)}>{developer.name}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.testerId} onChange={(event) => updateFilter("testerId", event.target.value)}>
              <option value="all">All testers</option>
              {testers.map((tester) => (
                <option key={resolveUserId(tester)} value={resolveUserId(tester)}>{tester.name}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.priority} onChange={(event) => updateFilter("priority", event.target.value)}>
              <option value="all">All priorities</option>
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>{priority}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.severity} onChange={(event) => updateFilter("severity", event.target.value)}>
              <option value="all">All severities</option>
              {BUG_SEVERITY_OPTIONS.map((severity) => (
                <option key={severity} value={severity}>{severity}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
              {STATUS_OPTIONS.map((status) => (
                <option key={status.value} value={status.value}>{status.label}</option>
              ))}
            </select>
            <select className={ANALYTICS_SELECT_CLASS} value={comparisonMode} onChange={(event) => setComparisonMode(event.target.value)}>
              <option value="sprint">Compare: Sprint vs Sprint</option>
              <option value="month">Compare: Month vs Month</option>
              <option value="project">Compare: Project vs Project</option>
            </select>
            <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(10rem,1fr)_auto_minmax(10rem,1fr)] sm:items-center md:col-span-2 xl:col-span-2">
              <DateField label="Date from" value={filters.dateFrom} onChange={(event) => updateFilter("dateFrom", event.target.value)} />
              <span className="hidden text-center text-xs font-semibold uppercase tracking-[0.14em] text-slate-400 sm:block">
                to
              </span>
              <DateField label="Date to" value={filters.dateTo} onChange={(event) => updateFilter("dateTo", event.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      <section id="reports-overview" className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard accent="blue" icon={Layers3} label="Total Tasks" value={formatCompactNumber(taskMetrics.total)} helper={`${taskMetrics.completed} completed`} trend="Task flow" onClick={() => drillTo("tasks")} />
        <KpiCard accent="amber" icon={TimerReset} label="Open Tasks" value={formatCompactNumber(taskMetrics.open)} helper={`${taskMetrics.active} in progress`} onClick={() => drillTo("tasks")} />
        <KpiCard accent="emerald" icon={CheckCircle2} label="Completed Tasks" value={formatCompactNumber(taskMetrics.completed)} helper={`${taskMetrics.sprintCompletion}% sprint completion`} onClick={() => drillTo("tasks")} />
        <KpiCard accent="rose" icon={Bug} label="Total Bugs" value={formatCompactNumber(bugMetrics.total)} helper={`${bugMetrics.open} open`} trend="Bug flow" onClick={() => drillTo("bugs")} />
        <KpiCard accent="violet" icon={ShieldCheck} label="Ready For QA" value={formatCompactNumber(bugMetrics.readyForQa)} helper={`${teamMetrics.qaRate}% QA verification`} onClick={() => drillTo("bugs")} />
        <KpiCard accent="slate" icon={Gauge} label="Productivity" value={`${teamMetrics.productivity}%`} helper={`${teamMetrics.reopenRate}% reopen rate`} />
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <KpiCard accent="amber" icon={Flame} label="Overdue Tasks" value={taskMetrics.overdue} helper="Due date risk" onClick={() => drillTo("tasks")} />
        <KpiCard accent="rose" icon={AlertTriangle} label="Critical Bugs" value={bugMetrics.critical} helper="Severity or high priority" onClick={() => drillTo("bugs")} />
        <KpiCard accent="rose" icon={RefreshCcw} label="Reopened Bugs" value={bugMetrics.reopened} helper={`${teamMetrics.reopenRate}% of bugs`} onClick={() => drillTo("bugs")} />
        <KpiCard accent="emerald" icon={Zap} label="Velocity" value={teamMetrics.velocity} helper="Closed tasks + bugs" />
        <KpiCard accent="blue" icon={TimerReset} label="Avg Resolution" value={formatDuration(teamMetrics.avgResolution)} helper="Cycle time signal" />
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <KpiCard accent="blue" icon={Gauge} label="Task Completion Rate" value={`${Math.round(enterpriseTaskMetrics.completionRate)}%`} helper={`${enterpriseTaskMetrics.deliveredPoints} story points delivered`} onClick={() => drillTo("tasks")} />
        <KpiCard accent="violet" icon={TimerReset} label="Lead / Cycle Time" value={formatDuration(enterpriseTaskMetrics.leadTimeMs)} helper={`Cycle ${formatDuration(enterpriseTaskMetrics.cycleTimeMs)}`} onClick={() => drillTo("tasks")} />
        <KpiCard accent="rose" icon={ShieldCheck} label="MTTR / MTTD" value={formatDuration(enterpriseBugMetrics.mttrMs)} helper={`Detect ${formatDuration(enterpriseBugMetrics.mttdMs)}`} onClick={() => drillTo("bugs")} />
        <KpiCard accent="emerald" icon={CheckCircle2} label="Quality Score" value={`${Math.round(enterpriseBugMetrics.qualityScore)}/100`} helper={`${Math.round(enterpriseBugMetrics.slaCompliance)}% SLA, ${Math.round(enterpriseBugMetrics.defectDensity)} defect density`} onClick={() => drillTo("bugs")} />
      </section>

      <section id="reports-performance" className="grid gap-5 xl:grid-cols-3">
        <EnterpriseChartPanel kind="burndown" title="Burndown" description="Remaining scope against ideal delivery trend." data={enterpriseChartRows} />
        <EnterpriseChartPanel kind="burnup" title="Burnup" description="Completed work compared with total scope." data={enterpriseChartRows} />
        <EnterpriseChartPanel kind="cfd" title="Cumulative Flow Diagram" description="To do, active, and done flow stability." data={enterpriseChartRows} />
        <EnterpriseChartPanel kind="velocity" title="Velocity" description="Committed versus delivered work by period." data={enterpriseChartRows} />
        <EnterpriseChartPanel kind="trend" title="Trend" description={`Created versus completed, ${comparisonMode.replace("-", " ")} comparison mode.`} data={enterpriseChartRows} />
        <EnterpriseChartPanel kind="pie" title="Task / Bug Mix" description="Separated work type and completion distribution." data={enterpriseDistributionRows} />
        <EnterpriseChartPanel kind="treemap" title="Project Treemap" description="Project workload by tasks, bugs, and delivery volume." data={projectRows.map((project) => ({ name: project.name, value: project.tasks + project.bugs }))} />
        <EnterpriseChartPanel kind="bubble" title="Developer Bubble" description="Delivered work, score, and workload size." data={developerBubbleRows} />
        <EnterpriseChartPanel kind="funnel" title="Release Funnel" description="Planned, in-progress, QA-ready, and released flow." data={releaseFunnelRows} />
        <EnterpriseChartPanel kind="heatmap" title="Bug Reopen Heatmap" description="Reopen concentration across recent periods." data={reopenHeatmapRows.map((row) => ({ name: row.label, value: row.reopened }))} />
        <EnterpriseChartPanel kind="gantt" title="Delivery Gantt" description="Attention queue timeline approximation from live work." data={ganttRows} />
        <EnterpriseChartPanel kind="scatter" title="Quality Scatter" description="Developer delivery versus quality score." data={developerBubbleRows} />
      </section>

      <section id="reports-tasks" className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <AnalyticsPanel title="Task Delivery Control" description="Task, story, epic, and sub-task workload, ownership, risk, and completion health. Bugs are excluded.">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MiniStat label="Open Tasks" tone="blue" value={formatCompactNumber(taskMetrics.open)} />
            <MiniStat label="Active Work" tone="violet" value={formatCompactNumber(taskMetrics.active)} />
            <MiniStat label="Completed" tone="emerald" value={formatCompactNumber(taskMetrics.completed)} />
            <MiniStat label="Overdue" tone="amber" value={formatCompactNumber(taskMetrics.overdue)} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
              <SectionTitle kicker="Flow" title="Task Lifecycle Health" />
              <div className="mt-4 space-y-3">
                {taskLifecycleRows.map((row) => (
                  <ProgressRow
                    key={row.key}
                    label={row.label}
                    meta={`${row.count} tasks`}
                    tone={row.tone}
                    value={row.value}
                  />
                ))}
              </div>
            </div>

            <div>
              <SectionTitle kicker="Queue" title="Needs Attention" />
              <div className="mt-4 max-h-[315px] space-y-2 overflow-y-auto pr-2 dashboard-scrollbar">
                {taskAttentionRows.length ? taskAttentionRows.map((task) => (
                  <div key={task._id} className="rounded-[14px] border border-white/60 bg-white/62 p-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-950">{task.title}</p>
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {task.project?.name || "Unknown project"} Ã‚Â· {resolveUserLabel(task.assignee)}
                        </p>
                      </div>
                      <Badge variant={getIssuePriorityVariant(task.priority)}>
                        {task.priority || "Medium"}
                      </Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <Badge variant={getIssueStatusVariant(task.status)}>
                        {getIssueStatusLabel(task.status)}
                      </Badge>
                      <span className="rounded-full bg-slate-100 px-2 py-1 font-semibold text-slate-600">
                        {task.type || "Task"}
                      </span>
                      <span>{task.dueAt ? `Due ${formatDateTime(task.dueAt)}` : formatDateTime(task.createdAt)}</span>
                    </div>
                  </div>
                )) : (
                  <AnalyticsEmptyState className="min-h-[240px]" icon={Layers3} title="No tasks in scope" description="Task workload details will appear after tasks match the current filters." />
                )}
              </div>
            </div>

            <div>
              <SectionTitle kicker="Ownership" title="Tasks By Assignee" />
              <div className="mt-4 max-h-[360px] space-y-3 overflow-y-auto pr-2 dashboard-scrollbar">
                {taskAssigneeRows.map((row) => (
                  <ProgressRow key={row.key} label={row.label} value={percent(row.count, taskScopeTotal)} meta={`${row.count} tasks`} tone="bg-blue-500" />
                ))}
                {!taskAssigneeRows.length ? (
                  <AnalyticsEmptyState className="min-h-[180px]" icon={UserCheck} title="No assignee data" description="Task ownership appears once tasks are assigned." />
                ) : null}
              </div>
            </div>

            <div>
              <SectionTitle kicker="Breakdown" title="Story vs Task Mix" />
              <div className="mt-4 max-h-[360px] space-y-3 overflow-y-auto pr-2 dashboard-scrollbar">
                {taskTypeRows.map((row) => (
                  <ProgressRow key={row.key} label={row.label} value={percent(row.count, taskScopeTotal)} meta={`${row.count} items`} tone="bg-violet-500" />
                ))}
                {!taskTypeRows.length ? (
                  <AnalyticsEmptyState className="min-h-[180px]" icon={Layers3} title="No type data" description="Task type mix appears once non-bug work exists." />
                ) : null}
              </div>
            </div>
          </div>
        </AnalyticsPanel>

        <AnalyticsPanel title="Sprint / Epic Analytics" description="Progress signals for sprint forecasting, burnup, and epic delivery.">
          <div className="space-y-3">
            {projectRows.slice(0, 7).map((project) => (
              <ProgressRow key={project.key} label={project.name} value={project.completion} meta={`${project.tasks} tasks, ${project.bugs} bugs, ${project.teamCount} teams`} tone="bg-cyan-500" />
            ))}
            {!projectRows.length ? (
              <AnalyticsEmptyState icon={GitBranch} title="No project analytics" description="Project and epic analytics appear once work exists in scope." />
            ) : null}
          </div>
        </AnalyticsPanel>
      </section>

      <section id="reports-bugs" className="grid gap-5 xl:grid-cols-[0.95fr_1.05fr]">
        <AnalyticsPanel title="Bug Analytics" description="Bug lifecycle only: tester report, developer fix, QA verification, close.">
          <div className="grid gap-4 lg:grid-cols-2">
            <BugDistributionWidget
              emptyDescription="Bug risk distribution appears when bugs exist in scope."
              priorityRows={bugPriorityRows}
              severityRows={bugSeverityRows}
              total={bugMetrics.total || bugIssues.length}
            />
            <div className="rounded-[16px] border border-white/55 bg-white/50 p-3">
              <SectionTitle kicker="Reopen Heatmap" title="Weekly Reopen Trends" />
              <div className="mt-4 grid grid-cols-7 gap-1.5">
                {reopenHeatmapRows.length ? reopenHeatmapRows.map((row) => (
                  <div
                    className={cn(
                      "h-8 rounded-lg border border-white/60 transition-all duration-200",
                      row.reopened >= 4 ? "bg-rose-600" : row.reopened >= 2 ? "bg-rose-400" : row.reopened === 1 ? "bg-rose-200" : "bg-slate-100"
                    )}
                    key={row.key}
                    title={`${row.label}: ${row.reopened} reopened`}
                  />
                )) : (
                  <AnalyticsEmptyState className="col-span-7 min-h-[180px]" icon={RefreshCcw} title="No reopen trend" description="Reopen spikes appear after bug status changes." />
                )}
              </div>
            </div>
            <div className="rounded-[16px] border border-white/55 bg-white/50 p-3">
              <SectionTitle kicker="Fix Rate" title="Developer Fix Rate" />
              <div className="mt-4 max-h-[220px] space-y-3 overflow-y-auto pr-2 dashboard-scrollbar">
                {bugDeveloperRows.slice(0, 8).map((row) => (
                  <ProgressRow key={row.key} label={row.label} value={percent(row.count, Math.max(bugMetrics.total, 1))} meta={`${row.count} assigned/fixed bugs`} tone="bg-rose-500" />
                ))}
                {!bugDeveloperRows.length ? (
                  <AnalyticsEmptyState className="min-h-[180px]" icon={UserCheck} title="No developer data" description="Fix ownership appears once bugs are assigned." />
                ) : null}
              </div>
            </div>
          </div>
        </AnalyticsPanel>

        <AnalyticsPanel title="Bug Lifecycle Control" description="Operational bug queue, QA handoff, reopen risk, and the issues that need attention now.">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MiniStat label="Open Bugs" tone="blue" value={formatCompactNumber(bugMetrics.open)} />
            <MiniStat label="Ready for QA" tone="violet" value={formatCompactNumber(bugMetrics.readyForQa)} />
            <MiniStat label="Reopen Rate" tone="rose" value={`${teamMetrics.reopenRate}%`} />
            <MiniStat label="Close Rate" tone="emerald" value={`${percent(bugMetrics.closed, bugMetrics.total)}%`} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="space-y-3">
              <SectionTitle kicker="Flow" title="Lifecycle Health" />
              {bugLifecycleRows.map((row) => (
                <ProgressRow
                  key={row.key}
                  label={row.label}
                  meta={`${row.count} bugs`}
                  tone={row.tone}
                  value={row.value}
                />
              ))}
            </div>

            <div>
              <SectionTitle kicker="Queue" title="Needs Attention" />
              <div className="mt-4 max-h-[330px] space-y-2 overflow-y-auto pr-2 dashboard-scrollbar">
                {bugAttentionRows.length ? bugAttentionRows.map((bug) => (
                  <div key={bug._id} className="rounded-[14px] border border-white/60 bg-white/62 p-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-950">{bug.title}</p>
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {bug.project?.name || "Unknown project"} Ã‚Â· {resolveUserLabel(bug.developerLead || bug.assignee)}
                        </p>
                      </div>
                      <Badge variant={getIssuePriorityVariant(bug.priority)}>
                        {bug.priority || "Medium"}
                      </Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <Badge variant={getIssueStatusVariant(bug.status)}>
                        {getIssueStatusLabel(bug.status)}
                      </Badge>
                      <span className="rounded-full bg-slate-100 px-2 py-1 font-semibold text-slate-600">
                        {bug.severity || "Not set"}
                      </span>
                      <span>{formatDateTime(bug.closedAt || bug.createdAt)}</span>
                    </div>
                  </div>
                )) : (
                  <AnalyticsEmptyState className="min-h-[240px]" icon={Bug} title="No bugs in scope" description="Bug lifecycle details will appear after bugs match the current filters." />
                )}
              </div>
            </div>
          </div>
        </AnalyticsPanel>
      </section>

      <section id="reports-project" className="grid gap-5 xl:grid-cols-2">
        <AnalyticsPanel title="Team Performance" description="Leaderboard across task completion, bug fixes, QA pass rate, reopen rate, and contribution.">
          <div className="space-y-3">
            {teamPerformance.slice(0, 8).map((team, index) => (
              <div key={team.key} className="grid gap-3 rounded-[16px] border border-white/55 bg-white/58 p-3 md:grid-cols-[42px_1fr_90px_90px_120px] md:items-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-sm font-semibold text-blue-700">{index + 1}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-950">{team.name}</p>
                  <p className="text-xs text-slate-500">Productivity {team.productivity}%</p>
                </div>
                <span className="text-sm font-semibold text-slate-700">{team.tasks} tasks</span>
                <span className="text-sm font-semibold text-slate-700">{team.bugsFixed} bugs</span>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.max(team.productivity, 4)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </AnalyticsPanel>

        <AnalyticsPanel title="Issues By Projects" description="Project-wise split of tasks and bugs with team count, developers, and completion percentage.">
          <div className="max-h-[430px] overflow-auto pr-2">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="sticky top-0 bg-white/95 text-xs uppercase tracking-[0.16em] text-slate-500 backdrop-blur">
                <tr>
                  <th className="px-3 py-3">Project</th>
                  <th className="px-3 py-3">Tasks</th>
                  <th className="px-3 py-3">Bugs</th>
                  <th className="px-3 py-3">Open Bugs</th>
                  <th className="px-3 py-3">Closed Bugs</th>
                  <th className="px-3 py-3">Teams</th>
                  <th className="px-3 py-3">Completion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {projectRows.map((project) => (
                  <tr key={project.key} className="hover:bg-blue-50/50">
                    <td className="px-3 py-3 font-semibold text-slate-950">{project.name}</td>
                    <td className="px-3 py-3">{project.tasks}</td>
                    <td className="px-3 py-3">{project.bugs}</td>
                    <td className="px-3 py-3">{project.openBugs}</td>
                    <td className="px-3 py-3">{project.closedBugs}</td>
                    <td className="px-3 py-3">{project.teamCount}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(project.completion, 4)}%` }} />
                        </div>
                        <span className="text-xs font-semibold">{project.completion}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AnalyticsPanel>
      </section>

      <section id="reports-developer" className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <AnalyticsPanel
          title="Developer Performance Dashboard"
          description="Overall rating from task completion, story points, bug fixes, resolution time, review completion, QA rejection, reopened bugs, SLA, trend, sprint contribution, deployment success, and collaboration."
        >
          {topDeveloper ? (
            <div className="space-y-4">
              <div className="rounded-[18px] border border-white/60 bg-gradient-to-br from-slate-950 to-blue-950 p-4 text-white shadow-[0_20px_48px_-28px_rgba(15,23,42,0.65)]">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <Trophy className="h-5 w-5 text-amber-300" />
                      <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-100">Top Performer Badge</p>
                    </div>
                    <h3 className="mt-2 text-2xl font-semibold">{topDeveloper.name}</h3>
                    <p className="mt-1 text-sm text-blue-100">{topDeveloper.label} Â· overall rank #{topDeveloper.rank}</p>
                  </div>
                  <div className="rounded-2xl border border-white/15 bg-white/10 p-3 text-right backdrop-blur">
                    <div className="flex justify-end gap-0.5 text-amber-300">
                      {Array.from({ length: 5 }).map((_, index) => (
                        <Star key={index} className={cn("h-4 w-4", index < topDeveloper.rating ? "fill-current" : "opacity-30")} />
                      ))}
                    </div>
                    <p className="mt-2 text-3xl font-bold">{topDeveloper.score}/100</p>
                    <p className="text-xs text-blue-100">Overall Rating</p>
                  </div>
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-4">
                  <MiniStat label="Tasks" tone="blue" value={topDeveloper.taskMetrics.completed} />
                  <MiniStat label="Points" tone="emerald" value={topDeveloper.taskMetrics.deliveredPoints} />
                  <MiniStat label="Bug Fix" tone="rose" value={`${Math.round(topDeveloper.bugMetrics.fixRate)}%`} />
                  <MiniStat label="SLA" tone="violet" value={`${Math.round(topDeveloper.dimensions.slaCompliance)}%`} />
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-white/60 bg-white/60 p-3">
                  <SectionTitle kicker="Strengths" title="Best Signals" />
                  <div className="mt-3 flex flex-wrap gap-2">
                    {topDeveloper.strengths.map((strength) => (
                      <Badge key={strength} variant="success">{metricLabel(strength)}</Badge>
                    ))}
                  </div>
                </div>
                <div className="rounded-2xl border border-white/60 bg-white/60 p-3">
                  <SectionTitle kicker="Improve" title="Focus Areas" />
                  <div className="mt-3 flex flex-wrap gap-2">
                    {topDeveloper.improvements.map((improvement) => (
                      <Badge key={improvement} variant="warning">{metricLabel(improvement)}</Badge>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/60 bg-white/60 p-3">
                <SectionTitle kicker="AI Insights" title="Performance Recommendations" />
                <ul className="mt-3 space-y-2 text-sm text-slate-600">
                  {topDeveloperInsights.map((insight) => (
                    <li key={insight} className="rounded-xl bg-white/70 px-3 py-2">{insight}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <AnalyticsEmptyState icon={Users2} title="No developer performance yet" description="Assign tasks or bugs to developers to calculate ratings." />
          )}
        </AnalyticsPanel>

        <AnalyticsPanel
          title="Developer Rankings / Leaderboards"
          description="Task delivery and bug resolution are ranked separately, not combined."
          action={(
            <select
              aria-label="Filter developer rankings by project"
              className={cn(ANALYTICS_SELECT_CLASS, "h-9 min-w-[220px] rounded-xl px-3")}
              value={filters.projectId}
              onChange={(event) => updateFilter("projectId", event.target.value)}
            >
              <option value="all">All projects</option>
              {projects.map((project) => (
                <option key={project._id} value={project._id}>{project.name}</option>
              ))}
            </select>
          )}
        >
          <div className="grid gap-4 xl:grid-cols-2">
            <div className="rounded-2xl border border-white/60 bg-white/55 p-3">
              <SectionTitle kicker="Tasks" title="Task Delivery Ranking" description="Sorted by task completion, story points delivered, and completed task count." />
              <div className="mt-4 max-h-[520px] space-y-3 overflow-y-auto pr-2 dashboard-scrollbar">
                {taskDeveloperRanking.slice(0, 20).map((developer) => (
                  <div key={`task-${developer.id}`} className="grid grid-cols-[42px_minmax(0,1fr)] gap-3 rounded-[16px] border border-white/55 bg-white/70 p-3 min-[1500px]:grid-cols-[42px_minmax(180px,1fr)_90px_110px] min-[1500px]:items-center">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-sm font-semibold text-blue-700">{developer.taskRank}</span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-950" title={developer.name}>{developer.name}</p>
                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        {developer.taskMetrics.completed} tasks Â· {developer.taskMetrics.deliveredPoints} points Â· {Math.round(developer.taskMetrics.completionRate)}% completion
                      </p>
                    </div>
                    <span className="col-start-2 text-sm font-bold text-blue-700 min-[1500px]:col-start-auto">{developer.taskScore}/100</span>
                    <div className="col-start-2 h-2 overflow-hidden rounded-full bg-slate-200 min-[1500px]:col-start-auto">
                      <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.max(developer.taskScore, 4)}%` }} />
                    </div>
                  </div>
                ))}
                {!taskDeveloperRanking.length ? (
                  <AnalyticsEmptyState icon={Users2} title="No task ranking data" description="Task rankings appear when developers have assigned tasks." />
                ) : null}
              </div>
            </div>

            <div className="rounded-2xl border border-white/60 bg-white/55 p-3">
              <SectionTitle kicker="Bugs" title="Bug Resolution Ranking" description="Sorted by bug fix rate, resolved bugs, and lower reopen count." />
              <div className="mt-4 max-h-[520px] space-y-3 overflow-y-auto pr-2 dashboard-scrollbar">
                {bugDeveloperRanking.slice(0, 20).map((developer) => (
                  <div key={`bug-${developer.id}`} className="grid grid-cols-[42px_minmax(0,1fr)] gap-3 rounded-[16px] border border-white/55 bg-white/70 p-3 min-[1500px]:grid-cols-[42px_minmax(180px,1fr)_90px_110px] min-[1500px]:items-center">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-50 text-sm font-semibold text-rose-700">{developer.bugRank}</span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-950" title={developer.name}>{developer.name}</p>
                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        {developer.bugMetrics.resolved} bugs resolved Â· {Math.round(developer.bugMetrics.fixRate)}% fix rate Â· {developer.bugMetrics.reopened} reopened
                      </p>
                    </div>
                    <span className="col-start-2 text-sm font-bold text-rose-700 min-[1500px]:col-start-auto">{developer.bugScore}/100</span>
                    <div className="col-start-2 h-2 overflow-hidden rounded-full bg-slate-200 min-[1500px]:col-start-auto">
                      <div className="h-full rounded-full bg-rose-500" style={{ width: `${Math.max(developer.bugScore, 4)}%` }} />
                    </div>
                  </div>
                ))}
                {!bugDeveloperRanking.length ? (
                  <AnalyticsEmptyState icon={Bug} title="No bug ranking data" description="Bug rankings appear when developers resolve bugs." />
                ) : null}
              </div>
            </div>
          </div>
        </AnalyticsPanel>
      </section>

      <section id="reports-qa" className="grid gap-5 xl:grid-cols-2">
        <AnalyticsPanel
          title="Developer Productivity"
          description="Assigned tasks, completed work, bugs fixed, reopen rate, and velocity score."
          action={(
            <select className={cn(ANALYTICS_SELECT_CLASS, "h-9 min-w-[180px] rounded-xl px-3")} value={developerTeamFilter} onChange={(event) => setDeveloperTeamFilter(event.target.value)}>
              <option value="all">All Teams</option>
              {teams.map((team) => (
                <option key={resolveTeamId(team)} value={resolveTeamId(team)}>{team.name}</option>
              ))}
            </select>
          )}
        >
          <div className="max-h-[650px] overflow-y-auto pr-2 dashboard-scrollbar">
            <div className="grid gap-3 md:grid-cols-2">
              {filteredDeveloperProductivity.slice(0, 60).map((developer) => (
              <div key={developer.key} className="rounded-[16px] border border-white/55 bg-white/58 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-950">{developer.name}</p>
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {developer.assignedTasks} tasks, {developer.bugsFixed} bugs fixed
                    </p>
                  </div>
                  <Badge variant={developer.reopenRate > 20 ? "danger" : "success"}>{developer.velocity}% velocity</Badge>
                </div>
                <p className="mt-2 truncate text-[11px] font-semibold uppercase text-slate-400">{Array.from(developer.teamNames).join(", ")}</p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <MiniStat label="Done" value={developer.completedTasks} />
                  <MiniStat label="Fixed" tone="emerald" value={developer.bugsFixed} />
                  <MiniStat label="Reopen" tone="rose" value={`${developer.reopenRate}%`} />
                </div>
              </div>
              ))}
              {!filteredDeveloperProductivity.length ? (
                <AnalyticsEmptyState className="md:col-span-2" icon={Users2} title="No developers in scope" description="Adjust team or project filters to show developer productivity." />
              ) : null}
            </div>
          </div>
        </AnalyticsPanel>

        <AnalyticsPanel
          title="QA Performance Analytics"
          description="Bugs reported, verified fixes, reopened bugs, verification rate, efficiency, and false-positive signals."
          action={(
            <select className={cn(ANALYTICS_SELECT_CLASS, "h-9 min-w-[180px] rounded-xl px-3")} value={qaTeamFilter} onChange={(event) => setQaTeamFilter(event.target.value)}>
              <option value="all">All Teams</option>
              {teams.map((team) => (
                <option key={resolveTeamId(team)} value={resolveTeamId(team)}>{team.name}</option>
              ))}
            </select>
          )}
        >
          <div className="max-h-[650px] overflow-y-auto pr-2 dashboard-scrollbar">
            <div className="space-y-3">
            {qaPerformanceRows.slice(0, 60).map((qa) => (
                <div key={qa.key} className="rounded-[16px] border border-white/55 bg-white/58 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-950">{qa.label}</p>
                      <p className="mt-1 text-xs text-slate-500">{qa.count} bugs reported</p>
                    </div>
                    <Badge variant={qa.efficiency >= 70 ? "success" : "warning"}>{qa.efficiency}% efficiency</Badge>
                  </div>
                  <p className="mt-2 truncate text-[11px] font-semibold uppercase text-slate-400">{Array.from(qa.teamNames).join(", ")}</p>
                  <div className="mt-3 grid grid-cols-4 gap-2">
                    <MiniStat label="Reported" tone="blue" value={qa.count} />
                    <MiniStat label="Verified" tone="emerald" value={qa.verified} />
                    <MiniStat label="Reopened" tone="rose" value={qa.reopened} />
                    <MiniStat label="False +" tone="amber" value={qa.rejected} />
                  </div>
                </div>
            ))}
            {!qaPerformanceRows.length ? (
              <AnalyticsEmptyState icon={UserCheck} title="No QA users in scope" description="Adjust team or tester filters to show QA performance." />
            ) : null}
            </div>
          </div>
        </AnalyticsPanel>
      </section>

      <div id="reports-detailed">
      <AnalyticsPanel title="Detailed Workflow Analytics" description="Separated task and bug rows for audit, export, and operational review.">
        <div className="sticky top-0 z-10 mb-3 flex flex-col gap-2 rounded-2xl border border-white/60 bg-white/82 p-2 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
          <SegmentedToggle options={WORKFLOW_VIEW_OPTIONS} value={workflowView} onChange={setWorkflowView} />
          <p className="px-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
            {workflowIssues.length} rows in view
          </p>
        </div>
        {workflowIssues.length ? (
          <div className="max-h-[560px] overflow-auto dashboard-scrollbar">
            <table className="w-full min-w-[1120px] text-left text-sm">
              <thead className="sticky top-0 bg-white/95 text-xs uppercase tracking-[0.16em] text-slate-500 backdrop-blur">
                <tr>
                  <th className="px-3 py-3">Flow</th>
                  <th className="px-3 py-3">ID</th>
                  <th className="px-3 py-3">Title</th>
                  <th className="px-3 py-3">Project</th>
                  <th className="px-3 py-3">Epic</th>
                  <th className="px-3 py-3">Story</th>
                  <th className="px-3 py-3">Sprint</th>
                  <th className="px-3 py-3">Tester</th>
                  <th className="px-3 py-3">Owner</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Priority</th>
                  <th className="px-3 py-3">Created</th>
                  <th className="px-3 py-3">Resolution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workflowIssues.slice(0, 250).map((issue) => (
                  <tr key={issue._id} className="hover:bg-blue-50/50">
                    <td className="px-3 py-3"><Badge variant={issue.type === ISSUE_TYPES.BUG ? "danger" : "default"}>{issue.type === ISSUE_TYPES.BUG ? "Bug" : "Task"}</Badge></td>
                    <td className="px-3 py-3 font-mono text-xs font-semibold">{getIssueDisplayKey(issue)}</td>
                    <td className="max-w-[280px] truncate px-3 py-3 font-semibold text-slate-950">{issue.title}</td>
                    <td className="px-3 py-3">{issue.project?.name || "Unknown"}</td>
                    <td className="px-3 py-3">{issue.epic?.name || ""}</td>
                    <td className="px-3 py-3">{getIssueDisplayKey(issue.story || issue.parentStoryId) || issue.story?.title || issue.parentStoryId?.title || ""}</td>
                    <td className="px-3 py-3">{issue.sprint?.name || ""}</td>
                    <td className="px-3 py-3 font-medium text-slate-600">{resolveUserLabel(issue.reporter || issue.testerOwner)}</td>
                    <td className="px-3 py-3 font-medium text-slate-600">{resolveReportOwner(issue)}</td>
                    <td className="px-3 py-3"><Badge variant={getIssueStatusVariant(issue.status)}>{issue.status}</Badge></td>
                    <td className="px-3 py-3"><Badge variant={getIssuePriorityVariant(issue.priority)}>{issue.priority}</Badge></td>
                    <td className="px-3 py-3">{formatDateTime(issue.createdAt)}</td>
                    <td className="px-3 py-3">{formatDuration(issue.resolutionTimeMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <AnalyticsEmptyState icon={AreaChartIcon} title="No analytics rows" description="Adjust filters or create task/bug records to populate reports." />
        )}
      </AnalyticsPanel>
      </div>
    </div>
  );
};

const REPORT_PAGES = [
  { key: "overview", label: "Overview" },
  { key: "tasks", label: "Task Reports" },
  { key: "bugs", label: "Bug Reports" },
  { key: "sprints", label: "Sprint Reports" },
  { key: "developers", label: "Developer Reports" },
  { key: "qa", label: "QA Reports" },
  { key: "releases", label: "Release Reports" },
];

const REPORT_PAGE_KEYS = new Set(REPORT_PAGES.map((page) => page.key));
const EMPTY_REPORT_ISSUES = [];
const REPORT_NAV_STORAGE_KEY = "jira-report-last-path";
const DEFAULT_REPORT_DATE_PRESET = "overall";
const DEFAULT_REPORT_COMPARISON_MODE = "sprint";
const REPORT_FILTER_KEYS = [
  "projectId",
  "sprintId",
  "teamId",
  "developerId",
  "testerId",
  "priority",
  "severity",
  "status",
  "releaseId",
  "dateFrom",
  "dateTo",
];
const REPORT_DEFAULT_FILTER_VALUES = {
  projectId: "all",
  sprintId: "all",
  teamId: "all",
  developerId: "all",
  testerId: "all",
  priority: "all",
  severity: "all",
  status: "all",
  releaseId: "all",
};
const buildDefaultJiraReportFilters = () => ({
  ...REPORT_DEFAULT_FILTER_VALUES,
  ...getReportDatePreset(DEFAULT_REPORT_DATE_PRESET),
});

const normalizeCustomReportDateRange = (filters = {}, datePreset = DEFAULT_REPORT_DATE_PRESET) => {
  if (datePreset !== "custom") {
    return filters;
  }

  const dateFrom = filters?.dateFrom || "";
  const dateTo = filters?.dateTo || "";

  if (dateFrom && dateTo && String(dateFrom) > String(dateTo)) {
    return {
      ...filters,
      dateFrom: dateTo,
      dateTo: dateFrom,
    };
  }

  return filters;
};

const isValidReportDatePreset = (value) =>
  REPORT_DATE_PRESETS.some((preset) => preset.value === value);

const readJiraReportStateFromSearchParams = (searchParams, activePage = "") => {
  const hasExplicitReportState =
    searchParams.has("datePreset") ||
    searchParams.has("comparison") ||
    REPORT_FILTER_KEYS.some((key) => searchParams.has(key));

  if (!hasExplicitReportState && typeof window !== "undefined") {
    try {
      const savedState = JSON.parse(
        window.localStorage.getItem("jira-report-filters") || "null"
      );

      if (
        savedState &&
        savedState.activePage === activePage &&
        savedState.filters &&
        typeof savedState.filters === "object"
      ) {
        const savedDatePreset = isValidReportDatePreset(savedState.datePreset)
          ? savedState.datePreset
          : DEFAULT_REPORT_DATE_PRESET;
        const filters = {
          ...REPORT_DEFAULT_FILTER_VALUES,
          ...getReportDatePreset(savedDatePreset),
          ...savedState.filters,
        };

        return {
          comparisonMode:
            savedState.comparisonMode || DEFAULT_REPORT_COMPARISON_MODE,
          datePreset: savedDatePreset,
          filters: normalizeCustomReportDateRange(filters, savedDatePreset),
        };
      }
    } catch {
      // Ignore an invalid saved report state and continue with URL/default filters.
    }
  }

  const hasCustomDateRange = Boolean(searchParams.get("dateFrom") || searchParams.get("dateTo"));
  const datePreset = isValidReportDatePreset(searchParams.get("datePreset"))
    ? searchParams.get("datePreset")
    : hasCustomDateRange
      ? "custom"
      : DEFAULT_REPORT_DATE_PRESET;
  const filters = {
    ...REPORT_DEFAULT_FILTER_VALUES,
    ...getReportDatePreset(datePreset),
  };

  REPORT_FILTER_KEYS.forEach((key) => {
    const value = searchParams.get(key);

    if (value !== null) {
      filters[key] = value;
    }
  });

  return {
    comparisonMode: searchParams.get("comparison") || DEFAULT_REPORT_COMPARISON_MODE,
    datePreset,
    filters: normalizeCustomReportDateRange(filters, datePreset),
  };
};

const buildJiraReportSearchParams = (filters, datePreset, comparisonMode) => {
  const defaults = buildDefaultJiraReportFilters();
  const normalizedFilters = normalizeCustomReportDateRange(filters, datePreset);
  const nextParams = new URLSearchParams();

  REPORT_FILTER_KEYS.forEach((key) => {
    if (datePreset === "overall" && ["dateFrom", "dateTo"].includes(key)) {
      return;
    }

    const value = normalizedFilters?.[key] || "";
    const isCustomDateField =
      datePreset === "custom" && ["dateFrom", "dateTo"].includes(key);

    if (value && (isCustomDateField || String(value) !== String(defaults[key] || ""))) {
      nextParams.set(key, value);
    }
  });

  if (datePreset !== DEFAULT_REPORT_DATE_PRESET) {
    nextParams.set("datePreset", datePreset);
  }

  if (comparisonMode !== DEFAULT_REPORT_COMPARISON_MODE) {
    nextParams.set("comparison", comparisonMode);
  }

  return nextParams;
};

const appendSearchToPath = (path, search) => (search ? `${path}?${search}` : path);

const getIssueReleaseId = (issue) =>
  String(issue?.release?._id || issue?.releaseId || issue?.fixVersion?._id || issue?.version?._id || "");

const getIssueReleaseName = (issue) =>
  issue?.release?.name || issue?.fixVersion?.name || issue?.version?.name || "Unassigned release";

const getIssueClosedTime = (issue) =>
  new Date(issue?.closedAt || issue?.resolvedAt || issue?.updatedAt || issue?.createdAt || 0).getTime();

const buildIssueTrendRows = (issues = []) => {
  const rows = new Map();

  issues.forEach((issue) => {
    const createdKey = issue.createdAt ? issue.createdAt.slice(0, 10) : "Unknown";
    const createdRow = rows.get(createdKey) || { label: createdKey, created: 0, completed: 0, reopened: 0 };
    createdRow.created += 1;
    createdRow.reopened += Number(issue.reopenedCount || 0) > 0 || isReopened(issue) ? 1 : 0;
    rows.set(createdKey, createdRow);

    if (isClosed(issue)) {
      const completedKey = (issue.closedAt || issue.updatedAt || issue.createdAt || "").slice(0, 10) || createdKey;
      const completedRow = rows.get(completedKey) || { label: completedKey, created: 0, completed: 0, reopened: 0 };
      completedRow.completed += 1;
      rows.set(completedKey, completedRow);
    }
  });

  return Array.from(rows.values()).sort((left, right) => left.label.localeCompare(right.label)).slice(-14);
};

const averageDuration = (issues = [], startKey = "createdAt", endKey = "closedAt") => {
  const durations = issues
    .map((issue) => {
      const start = issue?.[startKey] ? new Date(issue[startKey]).getTime() : NaN;
      const end = issue?.[endKey] ? new Date(issue[endKey]).getTime() : NaN;

      return Number.isFinite(start) && Number.isFinite(end) && end >= start ? end - start : null;
    })
    .filter(Number.isFinite);

  return durations.length ? durations.reduce((sum, value) => sum + value, 0) / durations.length : 0;
};

const compareCurrentPrevious = (rows = [], key = "completed") => {
  const midpoint = Math.max(Math.floor(rows.length / 2), 1);
  const previous = rows.slice(0, midpoint).reduce((sum, row) => sum + toNumber(row[key]), 0);
  const current = rows.slice(midpoint).reduce((sum, row) => sum + toNumber(row[key]), 0);

  return {
    current,
    previous,
    delta: previous ? Math.round(((current - previous) / previous) * 100) : current ? 100 : 0,
  };
};

const buildDeveloperRankingRows = (developers = [], getValues) =>
  developers
    .map((developer) => {
      const values = getValues(developer);
      const total = toNumber(values.total);
      const closed = toNumber(values.closed);

      return {
        id: developer.id,
        name: developer.name,
        total,
        closed,
        rate: percent(closed, total),
        meta: values.meta,
      };
    })
    .filter((row) => row.total > 0)
    .sort(
      (left, right) =>
        right.closed - left.closed ||
        right.rate - left.rate ||
        right.total - left.total ||
        left.name.localeCompare(right.name)
    )
    .slice(0, 10);

const PERFORMANCE_SCORE_WEIGHTS = [
  {
    key: "taskCompletion",
    category: "Task Completion",
    weight: 30,
    description: "Percentage of assigned tasks completed.",
    formula: "(Completed Tasks / Assigned Tasks) x 100",
  },
  {
    key: "bugResolution",
    category: "Bug Resolution",
    weight: 25,
    description: "Number of bugs resolved successfully.",
    formula: "(Resolved Bugs / Assigned Bugs) x 100",
  },
  {
    key: "onTimeDelivery",
    category: "On-Time Delivery",
    weight: 20,
    description: "Tasks completed before the due date.",
    formula: "(Tasks Completed On Time / Completed Tasks) x 100",
  },
  {
    key: "bugQuality",
    category: "Bug Quality",
    weight: 15,
    description: "Bugs reopened, code quality, and fix effectiveness.",
    formula: "100 - (Reopened Bugs / Resolved Bugs x 100)",
  },
  {
    key: "productivity",
    category: "Productivity",
    weight: 10,
    description: "Overall work output based on completed work.",
    formula: "Based on completed tasks and bugs during the review period",
  },
];

const PerformanceReportCardWidget = ({ rows = [] }) => (
  <JiraPanel
    title="Bug Tracker Performance Report Card"
    description="Metric card used for the dashboard score weights."
  >
    <div
      aria-label="Bug Tracker Performance Report Card"
      role="img"
      className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
    >
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h3 className="text-lg font-semibold text-slate-950">Bug Tracker Performance Report Card</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Performance Category</th>
              <th className="px-4 py-3 text-right">Weight</th>
              <th className="px-4 py-3">Description</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={row.key}>
                <td className="px-4 py-3 font-medium text-slate-950">{row.category}</td>
                <td className="px-4 py-3 text-right font-semibold text-slate-900">{row.weight}%</td>
                <td className="px-4 py-3 text-slate-600">{row.description}</td>
              </tr>
            ))}
            <tr className="bg-slate-50">
              <td className="px-4 py-3 font-semibold text-slate-950">Total</td>
              <td className="px-4 py-3 text-right font-semibold text-slate-950">100%</td>
              <td className="px-4 py-3" />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </JiraPanel>
);

const PerformanceFormulaWidget = ({ rows = [] }) => (
  <JiraPanel
    title="Automatic Calculation from Bug Tracker"
    description="Live formulas used to calculate the weighted performance score."
  >
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] text-left text-sm">
        <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Metric</th>
            <th className="px-3 py-2">Formula</th>
            <th className="px-3 py-2 text-right">Current</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.key}>
              <td className="px-3 py-3 font-medium text-slate-950">{row.category}</td>
              <td className="px-3 py-3 text-slate-600">{row.formula}</td>
              <td className="px-3 py-3 text-right font-semibold text-slate-950">{Math.round(row.score)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </JiraPanel>
);

const PerformanceWeightWidget = ({ rows = [] }) => (
  <JiraPanel
    title="Weighted Score Breakdown"
    description="Each metric contributes according to the configured report-card weight."
  >
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.key}>
          <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
            <span className="font-medium text-slate-900">{row.category}</span>
            <span className="text-xs font-semibold text-slate-500">
              {Math.round(row.score)}% x {row.weight}%
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-blue-600" style={{ width: `${clamp(row.score)}%` }} />
          </div>
        </div>
      ))}
    </div>
  </JiraPanel>
);

const JiraKpi = ({ label, value, helper, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="rounded-lg border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md print:shadow-none print:border-slate-300 print:p-2.5 print:break-inside-avoid"
  >
    <p className="text-xs font-medium uppercase tracking-wide text-slate-500 print:text-[10px] print:text-slate-600">{label}</p>
    <p className="mt-2 text-2xl font-semibold text-slate-950 print:mt-1 print:text-xl print:font-bold">{value}</p>
    {helper ? <p className="mt-1 truncate text-xs text-slate-500 print:text-[9px] print:text-slate-500">{helper}</p> : null}
  </button>
);

const JiraPanel = ({ children, className, title, description }) => (
  <section className={cn("rounded-lg border border-slate-200 bg-white shadow-sm print:shadow-none print:border-slate-300 print:break-inside-avoid", className)}>
    {title ? (
      <div className="border-b border-slate-200 px-4 py-3 print:px-3 print:py-2 print:border-slate-300">
        <h2 className="text-sm font-semibold text-slate-950 print:text-xs print:font-bold">{title}</h2>
        {description ? <p className="mt-1 text-sm text-slate-500 print:text-[10px] print:text-slate-600">{description}</p> : null}
      </div>
    ) : null}
    <div className="p-4 print:p-3">{children}</div>
  </section>
);

const PerformanceRankingCard = ({ description, emptyTitle, rows = [], title }) => (
  <JiraPanel title={title} description={description}>
    {rows.length ? (
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div
            className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
            key={row.id}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-50 text-sm font-semibold text-blue-700">
              {index + 1}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-slate-950">{row.name}</span>
              <span className="block truncate text-xs text-slate-500">{row.meta}</span>
            </span>
            <span className="text-right">
              <span className="block text-sm font-semibold text-slate-950">{row.rate}%</span>
              <span className="block text-xs text-slate-500">{row.closed}/{row.total}</span>
            </span>
          </div>
        ))}
      </div>
    ) : (
      <AnalyticsEmptyState
        className="min-h-[180px] border-0 bg-transparent"
        icon={Users2}
        title={emptyTitle}
        description="No developer work is available for the current filters."
      />
    )}
  </JiraPanel>
);

const QaTopPerformersCard = ({ rows = [] }) => (
  <JiraSection title="Top QA Performers">
    {rows.length ? (
      <div className="space-y-3">
        {rows.map((row, index) => (
          <div
            className="rounded-lg border border-slate-200 bg-white px-3 py-3"
            key={row.key}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-sm font-semibold text-emerald-700">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-950">{row.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {row.closed} verified of {row.totalBugs} bugs · {row.doneTasks} done of {row.testerTasks} tasks
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-lg font-semibold text-slate-950">{row.qaEfficiency}%</p>
                <p className="text-xs text-slate-500">QA efficiency</p>
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${Math.max(row.qaEfficiency, row.qaEfficiency ? 6 : 0)}%` }}
              />
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <MiniStat label="Verified Bugs" tone="emerald" value={row.closed} />
              <MiniStat label="Done Tasks" tone="blue" value={row.doneTasks} />
              <MiniStat label="Active Work" tone={row.activeWork > 0 ? "amber" : "emerald"} value={row.activeWork} />
            </div>
          </div>
        ))}
      </div>
    ) : (
      <AnalyticsEmptyState
        className="min-h-[220px] border-0 bg-transparent"
        icon={Trophy}
        title="No QA performers"
        description="QA performer ranking appears once testers have bug or task report data."
      />
    )}
  </JiraSection>
);

const JiraSection = ({ children, defaultOpen = true, title }) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <JiraPanel>
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 text-left"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="text-sm font-semibold text-slate-950 print:text-xs print:font-bold">{title}</span>
        <ChevronDown className={cn("h-4 w-4 text-slate-500 transition print:hidden", open ? "rotate-180" : "")} />
      </button>
      {open ? <div className="mt-4 print:mt-2">{children}</div> : null}
    </JiraPanel>
  );
};

const JIRA_CHART_WIDTH = 640;
const JIRA_CHART_HEIGHT = 280;
const JIRA_CHART_PADDING = { top: 18, right: 22, bottom: 42, left: 42 };
const JIRA_CHART_PLOT_WIDTH =
  JIRA_CHART_WIDTH - JIRA_CHART_PADDING.left - JIRA_CHART_PADDING.right;
const JIRA_CHART_PLOT_HEIGHT =
  JIRA_CHART_HEIGHT - JIRA_CHART_PADDING.top - JIRA_CHART_PADDING.bottom;

const getChartLabel = (row, index) => row?.label || row?.name || `Point ${index + 1}`;
const getChartMax = (data = [], keys = []) =>
  Math.max(1, ...data.flatMap((row) => keys.map((key) => toNumber(row?.[key]))));
const getChartX = (index, length) =>
  JIRA_CHART_PADDING.left +
  (length > 1 ? (index / (length - 1)) * JIRA_CHART_PLOT_WIDTH : JIRA_CHART_PLOT_WIDTH / 2);
const getChartY = (value, max) =>
  JIRA_CHART_PADDING.top + JIRA_CHART_PLOT_HEIGHT - (toNumber(value) / max) * JIRA_CHART_PLOT_HEIGHT;
const getLinePoints = (data, key, max) =>
  data.map((row, index) => ({
    label: getChartLabel(row, index),
    row,
    value: toNumber(row?.[key]),
    x: getChartX(index, data.length),
    y: getChartY(row?.[key], max),
  }));

const JiraChartShell = ({ children, data, emptyIcon: EmptyIcon, emptyTitle }) => (
  <ChartFrame height={280}>
    {data.length ? (
      <div className="h-full w-full rounded-md border border-slate-100 bg-white px-1 py-2">
        {children}
      </div>
    ) : (
      <AnalyticsEmptyState
        className="min-h-[260px]"
        icon={EmptyIcon}
        title={emptyTitle}
        description="Create work items or adjust filters to populate this report."
      />
    )}
  </ChartFrame>
);

const JiraChartLegend = ({ items = [] }) => (
  <div className="mt-2 flex flex-wrap gap-3 px-2 text-xs font-medium text-slate-500">
    {items.map((item) => (
      <span className="inline-flex items-center gap-1.5" key={item.key}>
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
        {item.label || item.key}
      </span>
    ))}
  </div>
);

const JiraChartDetails = ({ data = [], items = [], mode = "trend" }) => {
  if (!data.length) {
    return null;
  }

  const total = data.reduce(
    (sum, row) => sum + items.reduce((itemSum, item) => itemSum + toNumber(row?.[item.key]), 0),
    0
  );
  const rows = mode === "trend" ? data.slice(-8) : data.slice(0, 8);

  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {mode === "trend" ? "Date details" : "Category details"}
        </p>
        <div className="flex flex-wrap gap-2 text-xs text-slate-500">
          {items.map((item) => (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-1" key={item.key}>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
              {item.label || item.key}:{" "}
              <span className="font-semibold text-slate-700">
                {data.reduce((sum, row) => sum + toNumber(row?.[item.key]), 0)}
              </span>
            </span>
          ))}
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map((row, index) => {
          const label = getChartLabel(row, index);
          const rowTotal = items.reduce((sum, item) => sum + toNumber(row?.[item.key]), 0);

          return (
            <div className="rounded-md border border-slate-200 bg-white px-3 py-2" key={`${label}-${index}`}>
              <div className="flex items-center justify-between gap-3">
                <p className="truncate text-xs font-semibold text-slate-800">{label}</p>
                {mode === "category" ? (
                  <span className="text-[11px] font-semibold text-slate-500">
                    {percent(rowTotal, total)}%
                  </span>
                ) : null}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                {items.map((item) => (
                  <span key={item.key}>
                    {item.label || item.key}:{" "}
                    <span className="font-semibold text-slate-700">{toNumber(row?.[item.key])}</span>
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {data.length > rows.length ? (
        <p className="mt-2 text-[11px] text-slate-400">
          Showing {mode === "trend" ? "latest" : "top"} {rows.length} of {data.length} points.
        </p>
      ) : null}
    </div>
  );
};

const JiraChartSvg = ({ children, data, max }) => {
  const tickValues = [max, Math.round(max / 2), 0];

  return (
    <svg
      className="block h-[236px] w-full overflow-visible"
      preserveAspectRatio="none"
      role="img"
      viewBox={`0 0 ${JIRA_CHART_WIDTH} ${JIRA_CHART_HEIGHT}`}
    >
      {tickValues.map((tick) => {
        const y = getChartY(tick, max);

        return (
          <g key={tick}>
            <line
              stroke={CHART_GRID_COLOR}
              strokeDasharray="4 6"
              strokeWidth="1"
              x1={JIRA_CHART_PADDING.left}
              x2={JIRA_CHART_WIDTH - JIRA_CHART_PADDING.right}
              y1={y}
              y2={y}
            />
            <text fill="#64748b" fontSize="11" textAnchor="end" x="34" y={y + 4}>
              {tick}
            </text>
          </g>
        );
      })}
      <line
        stroke="#cbd5e1"
        strokeWidth="1.5"
        x1={JIRA_CHART_PADDING.left}
        x2={JIRA_CHART_WIDTH - JIRA_CHART_PADDING.right}
        y1={JIRA_CHART_HEIGHT - JIRA_CHART_PADDING.bottom}
        y2={JIRA_CHART_HEIGHT - JIRA_CHART_PADDING.bottom}
      />
      {data.map((row, index) => {
        if (data.length > 8 && index % Math.ceil(data.length / 7) !== 0 && index !== data.length - 1) {
          return null;
        }

        return (
          <text
            fill="#64748b"
            fontSize="10"
            key={`${getChartLabel(row, index)}-${index}`}
            textAnchor="middle"
            x={getChartX(index, data.length)}
            y={JIRA_CHART_HEIGHT - 16}
          >
            {getChartLabel(row, index).slice(5) || getChartLabel(row, index)}
          </text>
        );
      })}
      {children}
    </svg>
  );
};

const JiraLineChart = ({ data = [], lines = [{ key: "completed", color: "#2563eb" }], onDrill, interactive = false, chartLabel }) => {
  const max = getChartMax(data, lines.map((line) => line.key));
  const renderChart = (activeIndex = null) => (
    <JiraChartSvg data={data} max={max}>
      {activeIndex != null ? (
        <line x1={getChartX(activeIndex, data.length)} x2={getChartX(activeIndex, data.length)}
          y1={JIRA_CHART_PADDING.top} y2={JIRA_CHART_HEIGHT - JIRA_CHART_PADDING.bottom}
          stroke="#94a3b8" strokeWidth="1" strokeDasharray="4 4" pointerEvents="none" />
      ) : null}
      {lines.map((line, lineIndex) => {
        const points = getLinePoints(data, line.key, max);
        const path = points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
        const areaPath = [
          `M ${points[0]?.x || JIRA_CHART_PADDING.left} ${JIRA_CHART_HEIGHT - JIRA_CHART_PADDING.bottom}`,
          ...points.map((point) => `L ${point.x} ${point.y}`),
          `L ${points.at(-1)?.x || JIRA_CHART_PADDING.left} ${JIRA_CHART_HEIGHT - JIRA_CHART_PADDING.bottom} Z`,
        ].join(" ");

        return (
          <g key={line.key}>
            <path d={areaPath} fill={line.fill || line.color} fillOpacity="0.12" />
            <path d={path} fill="none" stroke={line.color} strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
            {points.map((point, index) => (
              <circle
                className={onDrill ? "cursor-pointer" : ""}
                cx={point.x}
                cy={point.y}
                fill={index === activeIndex ? line.color : "#fff"}
                key={`${line.key}-${point.label}`}
                onClick={() => onDrill?.(point.row)}
                r={index === activeIndex ? 6 + (lines.length - 1 - lineIndex) * 3 : 4.5}
                stroke={line.color}
                strokeWidth="2.5"
              >
                {!interactive ? <title>{`${point.label}: ${line.label || line.key} ${point.value}`}</title> : null}
              </circle>
            ))}
          </g>
        );
      })}
    </JiraChartSvg>
  );

  return (
    <>
      <JiraChartShell data={data} emptyIcon={AreaChartIcon} emptyTitle="No chart data">
        {interactive ? (
          <ReportTrendInteraction data={data} lines={lines} onDrill={onDrill} label={chartLabel}
            geometry={{ width: JIRA_CHART_WIDTH, left: JIRA_CHART_PADDING.left, right: JIRA_CHART_PADDING.right }}>
            {renderChart}
          </ReportTrendInteraction>
        ) : renderChart()}
        <JiraChartLegend items={lines} />
      </JiraChartShell>
      <JiraChartDetails data={data} items={lines} mode="trend" />
    </>
  );
};

const JiraBarChart = ({ data = [], bars = [{ key: "value", color: "#2563eb" }], onDrill }) => {
  const max = getChartMax(data, bars.map((bar) => bar.key));
  const groupWidth = JIRA_CHART_PLOT_WIDTH / Math.max(data.length, 1);
  const barWidth = Math.max(6, Math.min(28, groupWidth / (bars.length + 1.2)));

  return (
    <>
      <JiraChartShell data={data} emptyIcon={BarChart3} emptyTitle="No chart data">
        <JiraChartSvg data={data} max={max}>
          {data.map((row, rowIndex) =>
            bars.map((bar, barIndex) => {
              const value = toNumber(row?.[bar.key]);
              const height = (value / max) * JIRA_CHART_PLOT_HEIGHT;
              const x =
                JIRA_CHART_PADDING.left +
                rowIndex * groupWidth +
                (groupWidth - barWidth * bars.length) / 2 +
                barIndex * barWidth;
              const y = JIRA_CHART_HEIGHT - JIRA_CHART_PADDING.bottom - height;

              return (
                <rect
                  className={onDrill ? "cursor-pointer" : ""}
                  fill={bar.color}
                  height={height}
                  key={`${getChartLabel(row, rowIndex)}-${bar.key}`}
                  onClick={() => onDrill?.(row)}
                  rx="5"
                  width={Math.max(4, barWidth - 3)}
                  x={x}
                  y={y}
                >
                  <title>{`${getChartLabel(row, rowIndex)}: ${bar.label || bar.key} ${value}`}</title>
                </rect>
              );
            })
          )}
        </JiraChartSvg>
        <JiraChartLegend items={bars} />
      </JiraChartShell>
      <JiraChartDetails data={data} items={bars} mode="category" />
    </>
  );
};

const PrintedBugList = ({ rows, reportTitle }) => (
  <div className="hidden print:block print:mt-4">
    {reportTitle ? (
      <div className="mb-4 border-b border-slate-300 pb-3">
        <h1 className="text-xl font-bold text-slate-950">{reportTitle}</h1>
        <p className="mt-1 text-sm text-slate-600">Total bugs {rows.length} · Closed {rows.filter(isClosed).length} · Ready for QA {rows.filter(isReadyForQa).length}</p>
      </div>
    ) : null}
    <h2 className="mb-2 text-sm font-bold text-slate-950">All bugs</h2>
    <p className="mb-2 text-xs text-slate-600">{rows.length} matching records</p>
    <table className="w-full table-fixed text-left text-xs text-slate-950">
      <thead>
        <tr className="border-b border-slate-300">
          <th>Key</th><th>Title</th><th>Project</th><th>Owner</th>
          <th>Tester</th><th>Status</th><th>Priority</th><th>Updated</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((issue) => (
          <tr key={issue._id} className="border-b border-slate-200 align-top [overflow-wrap:anywhere]">
            <td>{getIssueDisplayKey(issue)}</td>
            <td>{issue.title}</td>
            <td>{issue.project?.name || "Unknown"}</td>
            <td>{resolveReportOwner(issue)}</td>
            <td>{resolveBugTesterLabel(issue)}</td>
            <td>{getIssueStatusLabel(issue.status)}</td>
            <td>{issue.priority || "None"}</td>
            <td>{formatDateTime(issue.updatedAt || issue.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const JiraDrilldown = ({ rows = [], title, onClear }) => (
  <JiraPanel title={title || "Drill-down"}>
    <div className="mb-3 flex items-center justify-between gap-3">
      <p className="text-sm text-slate-500">{rows.length} matching records</p>
      <Button type="button" variant="outline" size="sm" onClick={onClear}>Clear</Button>
    </div>
    <div className="max-h-[360px] overflow-auto">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="sticky top-0 bg-white text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Key</th>
            <th className="px-3 py-2">Title</th>
            <th className="px-3 py-2">Project</th>
            <th className="px-3 py-2">Owner</th>
            <th className="px-3 py-2">Tester</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Priority</th>
            <th className="px-3 py-2">Updated</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.slice(0, 100).map((issue) => (
            <tr className="hover:bg-blue-50/40" key={issue._id}>
              <td className="px-3 py-2 font-mono text-xs font-semibold">{getIssueDisplayKey(issue)}</td>
              <td className="max-w-[320px] truncate px-3 py-2 font-medium text-slate-950">{issue.title}</td>
              <td className="px-3 py-2">{issue.project?.name || "Unknown"}</td>
              <td className="px-3 py-2">{resolveReportOwner(issue)}</td>
              <td className="px-3 py-2">{issue.type === ISSUE_TYPES.BUG ? resolveBugTesterLabel(issue) : "-"}</td>
              <td className="px-3 py-2"><Badge variant={getIssueStatusVariant(issue.status)}>{getIssueStatusLabel(issue.status)}</Badge></td>
              <td className="px-3 py-2">{issue.priority || "None"}</td>
              <td className="px-3 py-2">{formatDateTime(issue.updatedAt || issue.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </JiraPanel>
);

const FORMAT_OPTIONS = [
  {
    id: "pdf",
    label: "PDF",
    extension: ".pdf",
    icon: FileText,
    badge: "Executive",
    badgeColor: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
    description: "Print-ready PDF report document",
  },
  {
    id: "excel",
    label: "Excel",
    extension: ".xlsx",
    icon: FileSpreadsheet,
    badge: "Spreadsheet",
    badgeColor: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
    description: "Microsoft Excel table with styling",
  },
  {
    id: "csv",
    label: "CSV",
    extension: ".csv",
    icon: Table,
    badge: "Data File",
    badgeColor: "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
    description: "Standard tabular data spreadsheet",
  },
];

const ShareReportModal = ({
  open,
  onOpenChange,
  reportTitle,
  scopeSummary,
  metricsSummary,
  onToast,
  getExportRows,
  reportKey,
  onPrintPdf,
}) => {
  const [selectedFormat, setSelectedFormat] = useState("pdf");
  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const generateCurrentFile = async (format = selectedFormat) => {
    const rows = typeof getExportRows === "function" ? getExportRows() : [];
    return getReportExportBlob({
      format,
      rows,
      reportName: reportKey || "report",
      reportTitle,
      scopeSummary,
      metricsSummary,
    });
  };

  const handleDownloadFile = async () => {
    if (selectedFormat === "pdf") {
      handlePrintPdfTemplate();
      return;
    }
    setIsGenerating(true);
    try {
      const { blob, filename } = await generateCurrentFile(selectedFormat);
      downloadBlob(blob, filename);
      onToast("success", `${filename} downloaded successfully!`);
    } catch (err) {
      onToast("error", err?.message || "Failed to generate report file.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePrintPdfTemplate = () => {
    onOpenChange(false);
    setTimeout(() => {
      if (typeof onPrintPdf === "function") {
        onPrintPdf();
      } else {
        window.print();
      }
    }, 250);
  };

  const handleNativeShare = async () => {
    if (selectedFormat === "pdf") {
      handlePrintPdfTemplate();
      return;
    }
    setIsGenerating(true);
    try {
      const { blob, filename, mimeType, label } = await generateCurrentFile(selectedFormat);
      const file = new File([blob], filename, { type: mimeType });

      if (canNativeShare && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: reportTitle,
          text: `PLUXCODE Report: ${reportTitle} (${label})\nScope: ${scopeSummary || "All"}`,
        });
        onToast("success", `${filename} shared successfully.`);
        onOpenChange(false);
        return;
      }

      downloadBlob(blob, filename);
      onToast("success", `${filename} downloaded! You can now send it to your apps.`);
    } catch (err) {
      if (err?.name !== "AbortError") {
        onToast("error", err?.message || "System share failed.");
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleWhatsAppShare = async () => {
    if (selectedFormat === "pdf") {
      const text = encodeURIComponent(
        `*PLUXCODE Report - ${reportTitle}*\nFormat: PDF Executive Report\n${scopeSummary ? `Scope: ${scopeSummary}\n` : ""}${metricsSummary ? `Metrics: ${metricsSummary}\n` : ""}\n📎 Attached Document: ${reportTitle}.pdf`
      );
      window.open(`https://api.whatsapp.com/send?text=${text}`, "_blank", "noopener,noreferrer");
      handlePrintPdfTemplate();
      onToast("success", "Executive PDF template opened! Save as PDF and attach to your WhatsApp message.");
      return;
    }
    setIsGenerating(true);
    try {
      const { blob, filename, mimeType, label } = await generateCurrentFile(selectedFormat);
      downloadBlob(blob, filename);

      const file = new File([blob], filename, { type: mimeType });
      if (canNativeShare && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: reportTitle,
            text: `*PLUXCODE Report - ${reportTitle}*\nFormat: ${label} (${filename})\n${scopeSummary ? `Scope: ${scopeSummary}\n` : ""}${metricsSummary ? `Metrics: ${metricsSummary}\n` : ""}`,
          });
          onToast("success", "Report shared to WhatsApp!");
          onOpenChange(false);
          return;
        } catch (shareErr) {
          if (shareErr?.name === "AbortError") return;
        }
      }

      const text = encodeURIComponent(
        `*PLUXCODE Report - ${reportTitle}*\nFormat: ${label} (${filename})\n${scopeSummary ? `Scope: ${scopeSummary}\n` : ""}${metricsSummary ? `Metrics: ${metricsSummary}\n` : ""}\n📎 Attached Document: ${filename}`
      );
      window.open(`https://api.whatsapp.com/send?text=${text}`, "_blank", "noopener,noreferrer");
      onToast("success", `${filename} downloaded! Ready to attach in WhatsApp.`);
    } catch (err) {
      onToast("error", err?.message || "Unable to prepare report for WhatsApp.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleTeamsShare = async () => {
    if (selectedFormat === "pdf") {
      const text = encodeURIComponent(
        `PLUXCODE Report: ${reportTitle}\nFormat: PDF Executive Report\n${scopeSummary ? `Scope: ${scopeSummary}\n` : ""}${metricsSummary ? `Metrics: ${metricsSummary}\n` : ""}\nAttached Document: ${reportTitle}.pdf`
      );
      window.open(`https://teams.microsoft.com/share?msgText=${text}`, "_blank", "noopener,noreferrer");
      handlePrintPdfTemplate();
      onToast("success", "Executive PDF template opened! Save as PDF and attach to MS Teams.");
      return;
    }
    setIsGenerating(true);
    try {
      const { blob, filename, label } = await generateCurrentFile(selectedFormat);
      downloadBlob(blob, filename);
      const text = encodeURIComponent(
        `PLUXCODE Report: ${reportTitle}\nFormat: ${label} (${filename})\n${scopeSummary ? `Scope: ${scopeSummary}\n` : ""}${metricsSummary ? `Metrics: ${metricsSummary}\n` : ""}\nAttached Document: ${filename}`
      );
      window.open(`https://teams.microsoft.com/share?msgText=${text}`, "_blank", "noopener,noreferrer");
      onToast("success", `${filename} downloaded! Ready to attach in MS Teams.`);
    } catch (err) {
      onToast("error", err?.message || "Unable to prepare report for Teams.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleEmailShare = async () => {
    if (selectedFormat === "pdf") {
      const subject = encodeURIComponent(`PLUXCODE Report [PDF]: ${reportTitle}`);
      const body = encodeURIComponent(
        `Hi team,\n\nPlease find the ${reportTitle} attached.\n\nScope: ${scopeSummary || "All"}\n${metricsSummary ? `Key Metrics: ${metricsSummary}\n` : ""}\nBest regards,\nPLUXCODE`
      );
      window.location.href = `mailto:?subject=${subject}&body=${body}`;
      handlePrintPdfTemplate();
      onToast("success", "Executive PDF template opened! Save as PDF and attach to your email.");
      return;
    }
    setIsGenerating(true);
    try {
      const { blob, filename, label } = await generateCurrentFile(selectedFormat);
      downloadBlob(blob, filename);
      const subject = encodeURIComponent(`PLUXCODE Report [${label}]: ${reportTitle}`);
      const body = encodeURIComponent(
        `Hi team,\n\nPlease find the ${reportTitle} (${label}) attached as ${filename}.\n\nScope: ${scopeSummary || "All"}\n${metricsSummary ? `Key Metrics: ${metricsSummary}\n` : ""}\nBest regards,\nPLUXCODE`
      );
      window.location.href = `mailto:?subject=${subject}&body=${body}`;
      onToast("success", `${filename} downloaded! Attach it to your email.`);
    } catch (err) {
      onToast("error", err?.message || "Unable to prepare report for email.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopySummary = async () => {
    try {
      const summaryText = [
        `📊 PLUXCODE Report: ${reportTitle}`,
        scopeSummary ? `🔍 Scope: ${scopeSummary}` : null,
        metricsSummary ? `📈 Key Metrics: ${metricsSummary}` : null,
        `📄 Document: ${reportTitle} (${selectedFormat.toUpperCase()})`,
      ]
        .filter(Boolean)
        .join("\n");
      await copyTextToClipboard(summaryText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
      onToast("success", "Formatted report summary copied to clipboard!");
    } catch {
      onToast("error", "Unable to copy summary.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 print:hidden">
        <DialogHeader className="space-y-1 text-left">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
            <Share2 className="h-5 w-5" />
            <span className="text-xs font-bold uppercase tracking-wider">Share Report Document</span>
          </div>
          <DialogTitle className="text-xl font-bold text-slate-950 dark:text-slate-100">
            {reportTitle}
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-500 dark:text-slate-400">
            Choose a format (PDF, Excel, or CSV) to share directly with your team.
          </DialogDescription>
        </DialogHeader>

        {scopeSummary ? (
          <div className="mt-2 rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-xs text-slate-600 dark:border-slate-800/80 dark:bg-slate-800/50 dark:text-slate-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Active Scope: <span className="font-normal text-slate-600 dark:text-slate-400">{scopeSummary}</span>
              </span>
              {metricsSummary ? (
                <span className="truncate max-w-xs text-slate-500 dark:text-slate-400">{metricsSummary}</span>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="mt-4 space-y-4">
          <div>
            <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              1. Select File Format
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {FORMAT_OPTIONS.map((format) => {
                const isSelected = selectedFormat === format.id;
                const FormatIcon = format.icon;
                return (
                  <button
                    key={format.id}
                    type="button"
                    onClick={() => setSelectedFormat(format.id)}
                    className={cn(
                      "flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition",
                      isSelected
                        ? "border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/30 dark:border-blue-500 dark:bg-blue-950/40"
                        : "border-slate-200 bg-slate-50/40 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-slate-700"
                    )}
                  >
                    <div className="flex w-full items-center justify-between">
                      <FormatIcon className={cn("h-5 w-5", isSelected ? "text-blue-600 dark:text-blue-400" : "text-slate-600 dark:text-slate-400")} />
                      <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-bold uppercase", format.badgeColor)}>
                        {format.extension}
                      </span>
                    </div>
                    <span className="mt-1 text-xs font-bold text-slate-900 dark:text-slate-100">{format.label}</span>
                    <span className="text-[10px] text-slate-500 line-clamp-1 dark:text-slate-400">{format.description}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              2. Share File Directly
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={handleWhatsAppShare}
                disabled={isGenerating}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-center transition hover:border-emerald-500 hover:bg-emerald-50/60 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-emerald-400 dark:hover:bg-emerald-950/30 disabled:opacity-60"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-sm">
                  <Send className="h-4 w-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={handleTeamsShare}
                disabled={isGenerating}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-center transition hover:border-[#464EB8] hover:bg-[#464EB8]/10 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-[#7B83EB] dark:hover:bg-[#464EB8]/20 disabled:opacity-60"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#464EB8] text-white shadow-sm">
                  <Users2 className="h-4 w-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">MS Teams</span>
              </button>

              <button
                type="button"
                onClick={handleEmailShare}
                disabled={isGenerating}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-center transition hover:border-blue-500 hover:bg-blue-50/60 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-blue-400 dark:hover:bg-blue-950/30 disabled:opacity-60"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
                  <Mail className="h-4 w-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">Email</span>
              </button>

              <button
                type="button"
                onClick={handleNativeShare}
                disabled={isGenerating}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-center transition hover:border-violet-500 hover:bg-violet-50/60 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-violet-400 dark:hover:bg-violet-950/30 disabled:opacity-60"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-600 text-white shadow-sm">
                  <Laptop className="h-4 w-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">Device Share</span>
              </button>
            </div>
          </div>

          <div className="pt-1">
            {selectedFormat === "pdf" ? (
              <div className="space-y-2">
                <Button
                  type="button"
                  onClick={handlePrintPdfTemplate}
                  className="h-11 w-full gap-2 rounded-xl bg-blue-600 font-semibold text-white shadow-sm hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Printer className="h-4 w-4" />
                  <span>Download / Print PDF (Executive Template)</span>
                </Button>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Opens the full visual report template (select "Save as PDF" in destination to save), identical to the Export button.
                </p>
              </div>
            ) : (
              <Button
                type="button"
                onClick={handleDownloadFile}
                disabled={isGenerating}
                className={cn(
                  "h-11 w-full gap-2 rounded-xl font-semibold text-white shadow-sm transition",
                  selectedFormat === "excel"
                    ? "bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    : "bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                )}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Preparing {selectedFormat.toUpperCase()}...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>Download {selectedFormat.toUpperCase()} ({selectedFormat === "excel" ? ".xlsx" : ".csv"})</span>
                  </>
                )}
              </Button>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Need summary text for chat or notes?
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleCopySummary}
              className="h-8 gap-1 text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400"
            >
              {copiedSummary ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedSummary ? "Copied!" : "Copy Summary Text"}</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

const JiraReportsDashboard = () => {
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const { reportKey = "overview" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const activePage = reportKey || "overview";
  const initialReportState = useRef(null);
  const [toast, setToast] = useState(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const showActionToast = (type, message) =>
    setToast({ id: Date.now(), type, message });

  if (!initialReportState.current) {
    initialReportState.current = readJiraReportStateFromSearchParams(
      searchParams,
      activePage
    );
  }

  const [comparisonMode, setComparisonMode] = useState(
    initialReportState.current.comparisonMode
  );
  const [datePreset, setDatePreset] = useState(initialReportState.current.datePreset);
  const [drilldown, setDrilldown] = useState(null);
  const [filters, setFilters] = useState(initialReportState.current.filters);
  const reportSearch = useMemo(
    () => buildJiraReportSearchParams(filters, datePreset, comparisonMode).toString(),
    [comparisonMode, datePreset, filters]
  );
  const reportPath = (pageKey = activePage) =>
    appendSearchToPath(pageKey === "overview" ? "/reports" : `/reports/${pageKey}`, reportSearch);

  useEffect(() => {
    if (!REPORT_PAGE_KEYS.has(activePage)) {
      return;
    }

    localStorage.setItem(REPORT_NAV_STORAGE_KEY, reportPath(activePage));
  }, [activePage, reportSearch]);

  useEffect(() => {
    const nextState = readJiraReportStateFromSearchParams(
      searchParams,
      activePage
    );
    const nextSearch = buildJiraReportSearchParams(
      nextState.filters,
      nextState.datePreset,
      nextState.comparisonMode
    ).toString();

    if (nextSearch === reportSearch) {
      return;
    }

    setDrilldown(null);
    setComparisonMode(nextState.comparisonMode);
    setDatePreset(nextState.datePreset);
    setFilters(nextState.filters);
  }, [reportSearch, searchParams]);

  const replaceReportSearch = (nextFilters, nextDatePreset, nextComparisonMode) => {
    setSearchParams(
      buildJiraReportSearchParams(nextFilters, nextDatePreset, nextComparisonMode),
      { replace: true }
    );
  };

  const { data: projects = [], isLoading: projectsLoading, error: projectsError } = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
    staleTime: 60_000,
  });
  const { data: workspaceUsers = [] } = useQuery({
    queryKey: ["workspace-users", "reports"],
    queryFn: fetchUsers,
    staleTime: 60_000,
  });
  const selectedProjectId = filters.projectId !== "all" ? filters.projectId : "";
  const { data: sprints = [] } = useQuery({
    queryKey: ["jira-reports", "sprints", selectedProjectId],
    queryFn: () => fetchSprints({ projectId: selectedProjectId }),
    enabled: Boolean(selectedProjectId),
  });
  const statusParts = getStatusParts(filters.status);

  const teams = useMemo(() => {
    const rows = new Map();
    projects.forEach((project) => {
      if (filters.projectId !== "all" && String(project._id) !== String(filters.projectId)) return;
      getProjectTeams(project).forEach((team) => {
        const teamId = resolveTeamId(team);
        if (teamId) rows.set(teamId, team);
      });
    });
    return Array.from(rows.values()).sort((left, right) => (left.name || "").localeCompare(right.name || ""));
  }, [filters.projectId, projects]);

  const members = useMemo(() => {
    const rows = new Map();
    projects.forEach((project) => {
      if (filters.projectId !== "all" && String(project._id) !== String(filters.projectId)) return;
      getProjectMembers(project).forEach((member) => {
        const userId = resolveUserId(member);
        if (userId) rows.set(userId, member);
      });
    });
    return Array.from(rows.values()).sort((left, right) => (left.name || "").localeCompare(right.name || ""));
  }, [filters.projectId, projects]);

  const analyticsFilters = {
    dateFrom: toLocalDayBoundaryIso(filters.dateFrom),
    dateTo: toLocalDayBoundaryIso(filters.dateTo, true),
    projectId: filters.projectId,
    teamId: filters.teamId,
    assigneeId: filters.developerId,
    developerId: filters.developerId,
    testerId: filters.testerId,
    priority: filters.priority,
    severity: filters.severity,
    sprintId: filters.sprintId,
    ...statusParts,
  };
  const reportCacheScope = JSON.stringify([
    user?._id || user?.id || "",
    user?.tenantId || user?.companyId || "",
    user?.workspaceId || user?.activeWorkspaceId || "",
  ]);
  const needsTaskIssues = ["overview", "tasks", "sprints", "developers", "qa", "releases"].includes(activePage);
  const needsBugIssues = ["overview", "bugs", "developers", "qa", "releases"].includes(activePage);
  const taskIssuesQuery = useAnalyticsIssues(
    { ...analyticsFilters, type: ISSUE_TYPES.TASK },
    { enabled: needsTaskIssues, cacheScope: reportCacheScope, ...(activePage === "qa" ? { staleTime: 15_000, refetchInterval: 15_000, refetchIntervalInBackground: true } : {}) }
  );
  const bugIssuesQuery = useAnalyticsIssues(
    { ...analyticsFilters, type: ISSUE_TYPES.BUG },
    { enabled: needsBugIssues, cacheScope: reportCacheScope, ...(activePage === "qa" ? { staleTime: 15_000, refetchInterval: 15_000, refetchIntervalInBackground: true } : {}) }
  );
  const needsQaMetrics = activePage === "qa";
  const needsDeveloperMetrics = activePage === "developers";
  const qaMetricsQuery = useQAMetrics(analyticsFilters, {
    enabled: needsQaMetrics,
    cacheScope: reportCacheScope,
    staleTime: needsQaMetrics ? 15_000 : 5 * 60_000,
    ...(needsQaMetrics ? { refetchInterval: 15_000, refetchIntervalInBackground: true } : {}),
  });
  const developerMetricsQuery = useDeveloperMetrics(analyticsFilters, {
    enabled: needsDeveloperMetrics,
    cacheScope: reportCacheScope,
    staleTime: 5 * 60_000,
  });
  const rawTaskIssues = asArray(taskIssuesQuery.data?.issues);
  const rawBugIssues = asArray(bugIssuesQuery.data?.issues);
  const taskIssues = useMemo(
    () => needsTaskIssues ? rawTaskIssues.filter((issue) => !isDeletedIssue(issue) && (filters.releaseId === "all" || getIssueReleaseId(issue) === filters.releaseId)) : EMPTY_REPORT_ISSUES,
    [filters.releaseId, needsTaskIssues, rawTaskIssues]
  );
  const bugIssues = useMemo(
    () => needsBugIssues ? rawBugIssues.filter((issue) => !isDeletedIssue(issue) && (filters.releaseId === "all" || getIssueReleaseId(issue) === filters.releaseId)) : EMPTY_REPORT_ISSUES,
    [filters.releaseId, needsBugIssues, rawBugIssues]
  );
  const needsCombinedIssues = ["overview", "releases"].includes(activePage);
  const allIssues = useMemo(() => needsCombinedIssues ? [...taskIssues, ...bugIssues] : EMPTY_REPORT_ISSUES, [bugIssues, needsCombinedIssues, taskIssues]);
  const reportExportIssues = activePage === "tasks"
    ? taskIssues
    : activePage === "bugs"
      ? bugIssues
      : allIssues;
  const taskMetrics = useMemo(() => needsTaskIssues ? calculateTaskMetrics(taskIssues) : null, [needsTaskIssues, taskIssues]);
  const bugMetrics = useMemo(() => needsBugIssues ? calculateBugMetrics(bugIssues, taskMetrics?.deliveredPoints || 0) : null, [bugIssues, needsBugIssues, taskMetrics?.deliveredPoints]);
  const needsDeveloperPerformance = ["overview", "developers"].includes(activePage);
  const developerPerformance = useMemo(() => needsDeveloperPerformance ? calculateDeveloperPerformance(taskIssues, bugIssues) : EMPTY_REPORT_ISSUES, [bugIssues, needsDeveloperPerformance, taskIssues]);
  const taskTrendRows = useMemo(() => ["overview", "tasks", "sprints"].includes(activePage) ? buildIssueTrendRows(taskIssues) : EMPTY_REPORT_ISSUES, [activePage, taskIssues]);
  const bugTrendRows = useMemo(() => ["overview", "bugs"].includes(activePage) ? buildIssueTrendRows(bugIssues) : EMPTY_REPORT_ISSUES, [activePage, bugIssues]);
  const taskComparison = useMemo(() => compareCurrentPrevious(taskTrendRows, "completed"), [taskTrendRows]);
  const bugComparison = useMemo(() => compareCurrentPrevious(bugTrendRows, "completed"), [bugTrendRows]);
  const releaseOptions = useMemo(() => {
    const rows = new Map();
    [...rawTaskIssues, ...rawBugIssues].forEach((issue) => {
      const id = getIssueReleaseId(issue);
      if (id) rows.set(id, getIssueReleaseName(issue));
    });
    return Array.from(rows.entries()).map(([id, name]) => ({ id, name }));
  }, [rawBugIssues, rawTaskIssues]);
  const reportTesterSourceIssues = useMemo(() => needsBugIssues
    ? bugIssues
    : rawBugIssues.filter((issue) => !isDeletedIssue(issue) && (filters.releaseId === "all" || getIssueReleaseId(issue) === filters.releaseId)),
  [bugIssues, filters.releaseId, needsBugIssues, rawBugIssues]);
  // The tester filter remains available on every report. Keep its option list
  // independent of the selected report and avoid rebuilding it on tab changes.
  const reportTesters = useMemo(() => Array.from(
    [
      ...workspaceUsers.filter((user) => [ROLE_TESTER, ROLE_QA_LEAD].includes(user.role)),
      ...members.filter((member) => [ROLE_TESTER, ROLE_QA_LEAD].includes(member.role)),
      ...reportTesterSourceIssues.map(resolveBugTester),
    ]
      .filter((tester) => tester && !isPlaceholderTester(tester))
      .reduce((rows, tester) => {
        const testerId = resolveUserId(tester);
        if (!rows.has(testerId)) rows.set(testerId, tester);
        return rows;
      }, new Map())
      .values()
  ).sort((left, right) => resolveUserLabel(left).localeCompare(resolveUserLabel(right))), [members, reportTesterSourceIssues, workspaceUsers]);
  const reportDerivedData = useMemo(() => {
    const taskStatusRows = ["tasks", "sprints"].includes(activePage) ? buildRows(taskIssues, (issue) => issue.status, (issue) => getIssueStatusLabel(issue.status)) : EMPTY_REPORT_ISSUES;
    const bugSeverityRows = activePage === "bugs" ? buildGroupedBugRows(bugIssues, BUG_SEVERITY_GROUPS, getBugSeverityValue, { key: "Unspecified", label: "Unspecified", color: "#64748b" }) : EMPTY_REPORT_ISSUES;
    const bugPriorityRows = activePage === "bugs" ? buildGroupedBugRows(bugIssues, BUG_PRIORITY_GROUPS.map((group) => ({ ...group, labels: [group.source] })), getBugPriorityValue, { key: "Unspecified", label: "Unspecified", color: "#64748b" }) : EMPTY_REPORT_ISSUES;
    const workloadRows = activePage === "tasks" ? buildRows(taskIssues, (issue) => issue.assignee?._id, (issue) => resolveUserLabel(issue.assignee)).map((row) => ({ ...row, label: row.name })) : EMPTY_REPORT_ISSUES;
    const developerMetricsByDeveloper = activePage === "developers" ? developerMetricsQuery.data?.byDeveloper || {} : {};
    const developerMetricRows = Object.entries(developerMetricsByDeveloper)
      .map(([id, metrics]) => ({
        id,
        name: resolveUserLabel(members.find((member) => String(resolveUserId(member)) === id), "Unknown developer"),
        ...metrics,
      }))
      .sort((left, right) => right.totalCompleted - left.totalCompleted || left.name.localeCompare(right.name));
    const qaIssueGroups = activePage === "qa" ? (() => {
      const bugsByTester = new Map();
      const tasksByTester = new Map();
      bugIssues.forEach((issue) => {
        getIssueTesterIds(issue).forEach((testerId) => {
          const key = String(testerId);
          if (!bugsByTester.has(key)) bugsByTester.set(key, new Map());
          bugsByTester.get(key).set(String(issue._id), issue);
        });
      });
      taskIssues.forEach((issue) => {
        new Set([issue.assignee, ...(issue.assignees || [])].map(resolveUserId).filter(Boolean).map(String)).forEach((testerId) => {
          if (!tasksByTester.has(testerId)) tasksByTester.set(testerId, []);
          tasksByTester.get(testerId).push(issue);
        });
      });
      return { bugsByTester, tasksByTester };
    })() : null;
    const availableTesterRows = activePage === "qa" ? reportTesters
      .filter((tester) => !isPlaceholderTester(tester))
      .map((tester) => {
        const testerId = resolveUserId(tester);
        const testerBugs = Array.from(qaIssueGroups.bugsByTester.get(String(testerId))?.values() || []);
        const testerTasks = qaIssueGroups.tasksByTester.get(String(testerId)) || EMPTY_REPORT_ISSUES;
        const bugBuckets = getTesterBugBuckets(testerBugs);
        const doneTasks = testerTasks.filter(isClosed).length;
        const activeTasks = testerTasks.length - doneTasks;
        const inProgressTasks = testerTasks.filter((issue) => issue.status === ISSUE_STATUS.IN_PROGRESS).length;
        const activeWork = bugBuckets.active + activeTasks;

        return {
          key: testerId,
          name: resolveUserLabel(tester),
          totalBugs: testerBugs.length,
          testerTasks: testerTasks.length,
          activeWork,
          activeTasks,
          inProgressTasks,
          doneTasks,
          active: bugBuckets.active,
          readyForQa: bugBuckets.readyForQa,
          closed: bugBuckets.closed,
          rejected: bugBuckets.rejected,
          otherBugs: bugBuckets.other,
          availability: activeWork === 0 ? "Available" : "Assigned",
          qaEfficiency: percent(bugBuckets.closed + bugBuckets.rejected, testerBugs.length),
        };
      })
      .sort((left, right) => left.activeWork - right.activeWork || left.name.localeCompare(right.name)) : EMPTY_REPORT_ISSUES;
    const topQaPerformerRows = activePage === "qa" ? [...availableTesterRows]
      .filter((row) => row.totalBugs > 0 || row.testerTasks > 0)
      .sort((left, right) =>
        right.closed - left.closed ||
        right.doneTasks - left.doneTasks ||
        right.qaEfficiency - left.qaEfficiency ||
        left.name.localeCompare(right.name)
      )
      .slice(0, 10) : EMPTY_REPORT_ISSUES;
    // Rank each QA report by its own completed work so the leading performer
    // is consistently first instead of inheriting the availability ordering.
    const bugReportRows = activePage === "qa" ? [...availableTesterRows].sort((left, right) =>
      right.closed - left.closed ||
      right.qaEfficiency - left.qaEfficiency ||
      right.totalBugs - left.totalBugs ||
      left.name.localeCompare(right.name)
    ) : EMPTY_REPORT_ISSUES;
    const taskReportRows = activePage === "qa" ? [...availableTesterRows].sort((left, right) =>
      right.doneTasks - left.doneTasks ||
      right.testerTasks - left.testerTasks ||
      left.name.localeCompare(right.name)
    ) : EMPTY_REPORT_ISSUES;
    const qaReportBugBuckets = activePage === "qa" ? getTesterBugBuckets(bugIssues) : getTesterBugBuckets(EMPTY_REPORT_ISSUES);
    const qaEfficiency = activePage === "qa" ? percent(qaReportBugBuckets.closed + qaReportBugBuckets.rejected, bugIssues.length) : 0;
    const releaseRows = activePage === "releases" ? buildRows(allIssues, getIssueReleaseId, getIssueReleaseName).map((row) => ({ ...row, label: row.name })) : EMPTY_REPORT_ISSUES;
    const completedTasks = ["tasks", "sprints", "qa", "releases"].includes(activePage) ? taskIssues.filter(isClosed) : EMPTY_REPORT_ISSUES;
    const inProgressTasks = activePage === "tasks" ? taskIssues.filter(isActive) : EMPTY_REPORT_ISSUES;
    const closedBugs = ["bugs", "releases"].includes(activePage) ? bugIssues.filter(isClosed) : EMPTY_REPORT_ISSUES;
    const reopenedBugs = activePage === "bugs" ? bugIssues.filter(isReopened) : EMPTY_REPORT_ISSUES;
    const rejectedBugs = activePage === "bugs" ? bugIssues.filter((issue) => getNormalizedBugStatus(issue) === ISSUE_STATUS.REJECTED) : EMPTY_REPORT_ISSUES;
    const regressionBugs = activePage === "bugs" ? bugIssues.filter((issue) => /regression/i.test(`${issue.title || ""} ${issue.labels?.join(" ") || ""}`)) : EMPTY_REPORT_ISSUES;
    const escapedDefects = activePage === "bugs" ? bugIssues.filter((issue) => issue.severity === "Critical" && isClosed(issue)) : EMPTY_REPORT_ISSUES;
    const qaAccepted = activePage === "bugs" ? bugIssues.filter((issue) => issue.status !== ISSUE_STATUS.REJECTED && isClosed(issue)).length : 0;
    const workQueueBugs = activePage === "bugs" ? bugIssues.filter(isBugWorkQueue) : EMPTY_REPORT_ISSUES;
    const assignedBugs = activePage === "bugs" ? bugIssues.filter(isBugAssigned) : EMPTY_REPORT_ISSUES;
    const inProgressBugs = activePage === "bugs" ? bugIssues.filter(isBugInProgress) : EMPTY_REPORT_ISSUES;
    const readyForQaBugs = activePage === "bugs" ? bugIssues.filter(isReadyForQa) : EMPTY_REPORT_ISSUES;
    const currentReopenedBugs = reopenedBugs;
    const closedReportBugs = activePage === "bugs" ? bugIssues.filter(isBugClosed) : EMPTY_REPORT_ISSUES;
    const testerBoardMetrics = activePage === "qa" ? {
      reported: bugIssues.filter((issue) => getBugColumnKey(issue, TESTER_BUG_COLUMNS) === "reported"),
      active: bugIssues.filter((issue) => ["reported", "assigned", "inProgress", "readyForQa"].includes(getBugColumnKey(issue, TESTER_BUG_COLUMNS))),
      readyForQa: bugIssues.filter((issue) => getBugColumnKey(issue, TESTER_BUG_COLUMNS) === "readyForQa"),
      rejected: bugIssues.filter((issue) => getBugColumnKey(issue, TESTER_BUG_COLUMNS) === "rejected"),
      closed: bugIssues.filter((issue) => getBugColumnKey(issue, TESTER_BUG_COLUMNS) === "closed"),
    } : { reported: EMPTY_REPORT_ISSUES, active: EMPTY_REPORT_ISSUES, readyForQa: EMPTY_REPORT_ISSUES, rejected: EMPTY_REPORT_ISSUES, closed: EMPTY_REPORT_ISSUES };
    const otherBugs = activePage === "bugs" ? bugIssues.filter((issue) =>
      !isBugWorkQueue(issue) && !isBugAssigned(issue) && !isBugInProgress(issue) &&
      !isReadyForQa(issue) && !isReopened(issue) && !isBugClosed(issue)
    ) : EMPTY_REPORT_ISSUES;
    const taskPerformanceRows = ["developers", "performance"].includes(activePage) ? buildDeveloperRankingRows(developerPerformance, (developer) => ({
      closed: developer.taskMetrics.completed,
      total: developer.taskMetrics.total,
      meta: `${developer.taskMetrics.completed} closed tasks`,
    })) : EMPTY_REPORT_ISSUES;
    const bugPerformanceRows = ["developers", "performance"].includes(activePage) ? buildDeveloperRankingRows(developerPerformance, (developer) => ({
      closed: developer.bugMetrics.resolved,
      total: developer.bugMetrics.total,
      meta: `${developer.bugMetrics.resolved} closed bugs`,
    })) : EMPTY_REPORT_ISSUES;
    const combinedPerformanceRows = ["developers", "performance"].includes(activePage) ? buildDeveloperRankingRows(developerPerformance, (developer) => ({
      closed: developer.taskMetrics.completed + developer.bugMetrics.resolved,
      total: developer.taskMetrics.total + developer.bugMetrics.total,
      meta: `${developer.taskMetrics.completed} tasks, ${developer.bugMetrics.resolved} bugs closed`,
    })) : EMPTY_REPORT_ISSUES;
    const completedTasksOnTime = activePage === "performance" ? completedTasks.filter((issue) => {
      const closedAt = issue?.closedAt ? new Date(issue.closedAt).getTime() : NaN;
      const dueAt = issue?.dueAt ? new Date(issue.dueAt).getTime() : NaN;
      return Number.isFinite(closedAt) && Number.isFinite(dueAt) && closedAt <= dueAt;
    }) : EMPTY_REPORT_ISSUES;
    const performanceMetricRows = activePage === "performance" ? PERFORMANCE_SCORE_WEIGHTS.map((metric) => {
      const scoreByMetric = {
        taskCompletion: taskMetrics?.completionRate || 0,
        bugResolution: bugMetrics?.fixRate || 0,
        onTimeDelivery: percent(completedTasksOnTime.length, completedTasks.length),
        bugQuality: closedBugs.length ? clamp(100 - (reopenedBugs.length / closedBugs.length) * 100) : 100,
        productivity: percent(completedTasks.length + closedBugs.length, taskIssues.length + bugIssues.length),
      };
      const score = clamp(scoreByMetric[metric.key]);
      return { ...metric, score, contribution: (score * metric.weight) / 100 };
    }) : EMPTY_REPORT_ISSUES;

    return {
      taskStatusRows, bugSeverityRows, bugPriorityRows, workloadRows,
      developerMetricRows, availableTesterRows, topQaPerformerRows, bugReportRows, taskReportRows, qaReportBugBuckets,
      qaEfficiency, releaseRows, completedTasks, inProgressTasks, closedBugs, reopenedBugs,
      rejectedBugs, regressionBugs, escapedDefects, qaAccepted, workQueueBugs, assignedBugs,
      inProgressBugs, readyForQaBugs, currentReopenedBugs, closedReportBugs, testerBoardMetrics,
      otherBugs, taskPerformanceRows, bugPerformanceRows, combinedPerformanceRows,
      completedTasksOnTime, performanceMetricRows,
      performanceScore: Math.round(performanceMetricRows.reduce((sum, metric) => sum + metric.contribution, 0)),
    };
  }, [activePage, allIssues, bugIssues, bugMetrics, developerMetricsQuery.data, developerPerformance, members, reportTesters, taskIssues, taskMetrics]);
  const {
    taskStatusRows, bugSeverityRows, bugPriorityRows, workloadRows,
    developerMetricRows, availableTesterRows, topQaPerformerRows, bugReportRows, taskReportRows, qaReportBugBuckets,
    qaEfficiency, releaseRows, completedTasks, inProgressTasks, closedBugs, reopenedBugs,
    rejectedBugs, regressionBugs, escapedDefects, qaAccepted, workQueueBugs, assignedBugs,
    inProgressBugs, readyForQaBugs, currentReopenedBugs, closedReportBugs, testerBoardMetrics,
    otherBugs, taskPerformanceRows, bugPerformanceRows, combinedPerformanceRows,
    completedTasksOnTime, performanceMetricRows, performanceScore,
  } = reportDerivedData;
  if (!REPORT_PAGE_KEYS.has(activePage)) {
    return <Navigate to="/reports" replace />;
  }

  const isLoading =
    projectsLoading ||
    (needsTaskIssues && taskIssuesQuery.isLoading) ||
    (needsBugIssues && bugIssuesQuery.isLoading) ||
    (needsQaMetrics && qaMetricsQuery.isLoading) ||
    (needsDeveloperMetrics && developerMetricsQuery.isLoading);
  const error =
    projectsError ||
    (needsTaskIssues && taskIssuesQuery.error) ||
    (needsBugIssues && bugIssuesQuery.error) ||
    (needsQaMetrics && qaMetricsQuery.error) ||
    (needsDeveloperMetrics && developerMetricsQuery.error);
  const activeReport = REPORT_PAGES.find((page) => page.key === activePage);
  const retryActiveReport = () => {
    const retries = [];
    if (projectsError) retries.push(queryClient.refetchQueries({ queryKey: ["projects"] }));
    if (needsTaskIssues && taskIssuesQuery.error) retries.push(taskIssuesQuery.refetch());
    if (needsBugIssues && bugIssuesQuery.error) retries.push(bugIssuesQuery.refetch());
    if (needsQaMetrics && qaMetricsQuery.error) retries.push(qaMetricsQuery.refetch());
    if (needsDeveloperMetrics && developerMetricsQuery.error) retries.push(developerMetricsQuery.refetch());
    return Promise.all(retries);
  };
  const updateFilter = (key, value) => {
    setDrilldown(null);
    let nextFilters = {
      ...filters,
      [key]: value,
      ...(key === "projectId" ? { sprintId: "all", teamId: "all", developerId: "all", testerId: "all" } : {}),
    };

    if (datePreset === "custom" && (key === "dateFrom" || key === "dateTo")) {
      nextFilters = normalizeCustomReportDateRange(nextFilters, datePreset);
    }

    setFilters(nextFilters);
    replaceReportSearch(nextFilters, datePreset, comparisonMode);
  };
  const updateDatePreset = (preset) => {
    setDatePreset(preset);
    setDrilldown(null);

    if (preset !== "custom") {
      const nextFilters = {
        ...filters,
        ...getReportDatePreset(preset),
      };
      setFilters(nextFilters);
      replaceReportSearch(nextFilters, preset, comparisonMode);
      return;
    }

    replaceReportSearch(filters, preset, comparisonMode);
  };
  const updateComparisonMode = (value) => {
    setComparisonMode(value);
    replaceReportSearch(filters, datePreset, value);
  };
  const resetFilters = () => {
    const nextFilters = buildDefaultJiraReportFilters();

    setDrilldown(null);
    setDatePreset(DEFAULT_REPORT_DATE_PRESET);
    setComparisonMode(DEFAULT_REPORT_COMPARISON_MODE);
    setFilters(nextFilters);
    replaceReportSearch(nextFilters, DEFAULT_REPORT_DATE_PRESET, DEFAULT_REPORT_COMPARISON_MODE);
    try {
      window.localStorage.removeItem("jira-report-filters");
      showActionToast("success", "Report filters reset.");
    } catch (error) {
      showActionToast(
        "error",
        error?.message || "Filters were reset, but saved report filters could not be cleared."
      );
    }
  };
  const showAllResults = () => {
    const nextFilters = {
      ...REPORT_DEFAULT_FILTER_VALUES,
      ...getReportDatePreset("overall"),
    };

    setDrilldown(null);
    setDatePreset("overall");
    setFilters(nextFilters);
    replaceReportSearch(nextFilters, "overall", comparisonMode);
  };
  const drillTo = (title, rows) => setDrilldown({ title, rows });
  const statusFilterOptions =
    activePage === "tasks"
      ? [{ value: "all", label: "All statuses" }, ...TASK_WORKFLOW_STATUS_OPTIONS]
      : activePage === "bugs" || activePage === "qa"
        ? [{ value: "all", label: "All statuses" }, ...BUG_STATUS_OPTIONS]
        : STATUS_OPTIONS;
  const buildIssueExportRows = (rows) => [
    ["Type", "Key", "Title", "Project", "Epic", "Story", "Sprint", "Owner", "Tester", "Status", "Priority", "Created", "Closed"],
      ...rows.map((issue) => [
        issue.type === ISSUE_TYPES.BUG ? "Bug" : "Task",
        getIssueDisplayKey(issue),
        issue.title,
        issue.project?.name || "",
        issue.epic?.name || "",
        getIssueDisplayKey(issue.story || issue.parentStoryId) || issue.story?.title || issue.parentStoryId?.title || "",
        issue.sprint?.name || "",
        resolveReportOwner(issue, ""),
        issue.type === ISSUE_TYPES.BUG ? resolveBugTesterLabel(issue, "") : "",
        issue.status,
        issue.priority || "",
        issue.createdAt || "",
        issue.closedAt || "",
      ]),
  ];
  const getCurrentReportExportRows = () => {
    if (activePage === "developers") {
      if (developerMetricRows.length > 0) {
        return [
          [
            "Developer",
            "Tasks Done",
            "Bugs Resolved",
            "Total Completed",
            "First-Pass Fix (%)",
            "QA Rejections",
            "Rework Rate (%)",
            "Escapes",
            "Avg Resolution",
            "Active Work",
          ],
          ...developerMetricRows.map((row) => [
            row.name,
            row.tasksCompleted ?? 0,
            row.bugsResolved ?? 0,
            row.totalCompleted ?? 0,
            row.qaSubmissions ? `${row.firstPassFixRate}%` : "—",
            row.qaRejected ?? 0,
            row.qaSubmissions ? `${row.reworkRate}%` : "—",
            row.productionEscapes ?? 0,
            formatMaybeDuration(row.averageBugResolutionTime),
            row.activeWork ?? 0,
          ]),
        ];
      }
      if (developerPerformance.length > 0) {
        return [
          [
            "Developer",
            "Tasks Completed",
            "Total Tasks",
            "Task Completion (%)",
            "Bugs Resolved",
            "Total Bugs",
            "Bug Fix Rate (%)",
            "Performance Score",
          ],
          ...developerPerformance.map((dev) => [
            dev.name,
            dev.taskMetrics?.completed ?? 0,
            dev.taskMetrics?.total ?? 0,
            `${Math.round(dev.taskMetrics?.completionRate ?? 0)}%`,
            dev.bugMetrics?.resolved ?? 0,
            dev.bugMetrics?.total ?? 0,
            `${Math.round(dev.bugMetrics?.fixRate ?? 0)}%`,
            `${dev.score ?? 0}/100`,
          ]),
        ];
      }
      return buildIssueExportRows(reportExportIssues);
    }

    if (activePage === "qa") {
      return [
        [
          "Tester",
          "Availability",
          "Total Bugs",
          "Active Bugs",
          "Ready For QA",
          "Rejected / Invalid",
          "Closed Bugs",
          "QA Efficiency (%)",
          "Total Tasks",
          "Active Tasks",
          "In Progress Tasks",
          "Done Tasks",
        ],
        ...availableTesterRows.map((tester) => [
          tester.name,
          tester.availability,
          tester.totalBugs,
          tester.active,
          tester.readyForQa,
          tester.rejected,
          tester.closed,
          `${tester.qaEfficiency}%`,
          tester.testerTasks,
          tester.activeTasks,
          tester.inProgressTasks,
          tester.doneTasks,
        ]),
      ];
    }

    if (activePage === "tasks") {
      if (workloadRows.length > 0) {
        return [
          ["Assignee", "Active Tasks", "Done Tasks", "Total Tasks", "Workload (%)"],
          ...workloadRows.map((row) => {
            const assigneeTasks = taskIssues.filter((t) => String(t.assignee?._id || "unassigned") === String(row.key));
            const done = assigneeTasks.filter(isClosed).length;
            const active = assigneeTasks.length - done;
            const total = row.count || row.value || assigneeTasks.length;
            return [
              row.label || row.name,
              active,
              done,
              total,
              `${Math.round(percent(total, Math.max(taskIssues.length, 1)))}%`,
            ];
          }),
        ];
      }
      return buildIssueExportRows(taskIssues);
    }

    if (activePage === "bugs") {
      if (bugSeverityRows.length > 0 || bugPriorityRows.length > 0) {
        return [
          ["Category", "Classification / Group", "Bug Count", "Distribution (%)"],
          ...bugSeverityRows.map((row) => [
            "Severity",
            row.name,
            row.count,
            `${Math.round(percent(row.count, Math.max(bugIssues.length, 1)))}%`,
          ]),
          ...bugPriorityRows.map((row) => [
            "Priority",
            row.name,
            row.count,
            `${Math.round(percent(row.count, Math.max(bugIssues.length, 1)))}%`,
          ]),
        ];
      }
      return buildIssueExportRows(bugIssues);
    }

    if (activePage === "sprints") {
      if (taskStatusRows.length > 0) {
        return [
          ["Sprint Status Split", "Task Count", "Percentage (%)"],
          ...taskStatusRows.map((row) => [
            row.name,
            row.count,
            `${Math.round(percent(row.count, Math.max(taskIssues.length, 1)))}%`,
          ]),
        ];
      }
      return buildIssueExportRows(taskIssues);
    }

    if (activePage === "releases") {
      if (releaseRows.length > 0) {
        return [
          ["Release", "Total Scope", "Completed Tasks", "Closed Bugs", "Readiness (%)"],
          ...releaseRows.map((row) => {
            const relIssues = allIssues.filter((issue) => String(getIssueReleaseId(issue) || "unassigned") === String(row.key));
            const relCompleted = relIssues.filter(isClosed).length;
            return [
              row.label || row.name,
              relIssues.length,
              relIssues.filter((i) => i.type !== ISSUE_TYPES.BUG && isClosed(i)).length,
              relIssues.filter((i) => i.type === ISSUE_TYPES.BUG && isClosed(i)).length,
              `${Math.round(percent(relCompleted, Math.max(relIssues.length, 1)))}%`,
            ];
          }),
        ];
      }
      return buildIssueExportRows(allIssues);
    }

    if (activePage === "overview") {
      return [
        ["Report Metric", "Value", "Scope / Details"],
        ["Task Completion Rate", `${Math.round(taskMetrics?.completionRate || 0)}%`, `${taskMetrics?.completed || 0} of ${taskMetrics?.total || 0} tasks completed`],
        ["Bug Fix Rate", `${Math.round(bugMetrics?.fixRate || 0)}%`, `${bugMetrics?.resolved || 0} of ${bugMetrics?.total || 0} bugs fixed`],
        ["Sprint Velocity", `${taskMetrics?.velocity || 0} story points`, "Delivered velocity"],
        ["Top Developer", topDeveloper?.name || "N/A", topDeveloper ? `${topDeveloper.score}/100 delivery score` : "No data"],
        ["Total Filtered Tasks", `${taskIssues.length}`, activeDatePresetLabel],
        ["Total Filtered Bugs", `${bugIssues.length}`, activeDatePresetLabel],
      ];
    }

    return buildIssueExportRows(reportExportIssues);
  };
  const exportCurrentReport = () => {
    try {
      exportCsv(getCurrentReportExportRows(), activePage);
      showActionToast("success", `${activeReport?.label || "Report"} CSV downloaded.`);
    } catch (error) {
      showActionToast("error", error?.message || "Unable to export this report.");
    }
  };
  const exportCurrentExcel = async () => {
    try {
      await exportExcel(getCurrentReportExportRows(), activePage);
      showActionToast("success", `${activeReport?.label || "Report"} Excel file downloaded.`);
    } catch (error) {
      showActionToast("error", error?.message || "Unable to export this report to Excel.");
    }
  };
  const shareReport = () => {
    setIsShareModalOpen(true);
  };
  const refreshReport = async () => {
    try {
      await Promise.all([
        queryClient.refetchQueries({
          queryKey: ["analytics"],
          type: "active",
          throwOnError: true,
        }),
        queryClient.refetchQueries({
          queryKey: ["projects"],
          exact: true,
          type: "active",
          throwOnError: true,
        }),
        queryClient.refetchQueries({
          queryKey: ["workspace-users", "reports"],
          exact: true,
          type: "active",
          throwOnError: true,
        }),
        selectedProjectId
          ? queryClient.refetchQueries({
              queryKey: ["jira-reports", "sprints", selectedProjectId],
              exact: true,
              type: "active",
              throwOnError: true,
            })
          : Promise.resolve(),
      ]);
      showActionToast("success", "Report data refreshed.");
    } catch (error) {
      showActionToast("error", error?.message || "Unable to refresh report data.");
    }
  };
  const saveFilter = () => {
    try {
      window.localStorage.setItem(
        "jira-report-filters",
        JSON.stringify({
          filters,
          datePreset,
          comparisonMode,
          activePage,
          savedAt: new Date().toISOString(),
        })
      );
      showActionToast("success", "Current report filters were saved in this browser.");
    } catch (error) {
      showActionToast("error", error?.message || "Unable to save report filters.");
    }
  };
  const scheduleReport = () => {
    try {
      const scheduledAt = new Date();
      const nextRunAt = new Date(scheduledAt);
      nextRunAt.setDate(nextRunAt.getDate() + 7);
      window.localStorage.setItem(
        "jira-report-schedule",
        JSON.stringify({
          filters,
          datePreset,
          comparisonMode,
          activePage,
          cadence: "weekly",
          scheduledAt: scheduledAt.toISOString(),
          nextRunAt: nextRunAt.toISOString(),
          reportUrl: new URL(reportPath(), window.location.origin).toString(),
        })
      );
      showActionToast(
        "success",
        "Weekly report schedule saved in this browser. Automatic email delivery is not configured."
      );
    } catch (error) {
      showActionToast("error", error?.message || "Unable to save the report schedule.");
    }
  };
  const hasDrilldown = Boolean(drilldown);
  const renderDrilldownPanel = () =>
    drilldown ? (
      <JiraDrilldown rows={drilldown.rows} title={drilldown.title} onClear={() => setDrilldown(null)} />
    ) : null;

  const topDeveloper = developerPerformance[0] || null;
  const renderPage = () => {
    if (activePage === "tasks") {
      return (
        <>
          <div className="grid gap-3 md:grid-cols-3 print:grid-cols-3 print:gap-2.5">
            <JiraKpi label="Total Tasks" value={formatCompactNumber(taskIssues.length)} helper="Task records only" onClick={() => drillTo("All tasks", taskIssues)} />
            <JiraKpi label="In Progress" value={formatCompactNumber(inProgressTasks.length)} helper="Active task work" onClick={() => drillTo("In progress tasks", inProgressTasks)} />
            <JiraKpi label="Done" value={formatCompactNumber(completedTasks.length)} helper="Completed tasks" onClick={() => drillTo("Done tasks", completedTasks)} />
          </div>
          {renderDrilldownPanel()}
          {!hasDrilldown ? (
          <div className="grid gap-4 xl:grid-cols-2 print:grid-cols-2 print:gap-3">
            <JiraSection title="Burndown / Burnup">
              <JiraLineChart data={taskTrendRows} lines={[{ key: "created", color: "#94a3b8" }, { key: "completed", color: "#2563eb" }]} onDrill={(row) => drillTo(`Tasks on ${row.label}`, taskIssues.filter((issue) => issue.createdAt?.startsWith(row.label) || issue.closedAt?.startsWith(row.label)))} />
            </JiraSection>
            <JiraSection title="Throughput and Task Trends">
              <JiraBarChart data={taskTrendRows} bars={[{ key: "completed", color: "#2563eb" }]} onDrill={(row) => drillTo(`Completed on ${row.label}`, taskIssues.filter((issue) => issue.closedAt?.startsWith(row.label)))} />
            </JiraSection>
            <JiraSection title="Workload Distribution">
              <JiraBarChart data={workloadRows} onDrill={(row) => drillTo(row.label, taskIssues.filter((issue) => String(issue.assignee?._id || "unassigned") === String(row.key)))} />
            </JiraSection>
            <JiraSection title="Capacity Planning">
              <div className="grid gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-2">
                <MiniStat label="Story Points" value={taskMetrics.committedPoints} />
                <MiniStat label="Delivered" tone="emerald" value={taskMetrics.deliveredPoints} />
                <MiniStat label="SLA" tone="blue" value={`${Math.round(taskMetrics.slaCompliance)}%`} />
                <MiniStat label="Cycle Time" value={formatDuration(taskMetrics.cycleTimeMs)} />
                <MiniStat label="Aging" tone="amber" value={taskIssues.filter((issue) => !isClosed(issue) && getIssueClosedTime(issue) < Date.now() - 7 * 86400000).length} />
                <MiniStat label="Overdue" tone="rose" value={taskMetrics.overdue} />
              </div>
            </JiraSection>
          </div>
          ) : null}
        </>
      );
    }

    if (activePage === "bugs") {
      return (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-8 print:grid-cols-4 print:gap-2">
            <JiraKpi label="Work Queue" value={formatCompactNumber(workQueueBugs.length)} helper="Unassigned bugs ready for pickup" onClick={() => drillTo("Work queue bugs", workQueueBugs)} />
            <JiraKpi label="Assigned Bugs" value={formatCompactNumber(assignedBugs.length)} helper="Assigned to developers" onClick={() => drillTo("Assigned bugs", assignedBugs)} />
            <JiraKpi label="Closed Bugs" value={formatCompactNumber(closedReportBugs.length)} helper="Verified and closed" onClick={() => drillTo("Closed bugs", closedReportBugs)} />
            <JiraKpi label="In Progress" value={formatCompactNumber(inProgressBugs.length)} helper="Active bug fixes" onClick={() => drillTo("In progress bugs", inProgressBugs)} />
            <JiraKpi label="Ready For QA" value={formatCompactNumber(readyForQaBugs.length)} helper="Awaiting tester verification" onClick={() => drillTo("Ready For QA", readyForQaBugs)} />
            <JiraKpi label="Reopen" value={formatCompactNumber(currentReopenedBugs.length)} helper="Returned for follow-up" onClick={() => drillTo("Reopened bugs", currentReopenedBugs)} />
            <JiraKpi label="Other Bugs" value={formatCompactNumber(otherBugs.length)} helper="Outside main workflow buckets" onClick={() => drillTo("Other bugs", otherBugs)} />
            <JiraKpi label="Total Bugs" value={formatCompactNumber(bugIssues.length)} helper="All filtered bugs" onClick={() => drillTo("All bugs", bugIssues)} />
          </div>
          {renderDrilldownPanel()}
          {!hasDrilldown ? (
          <div className="grid gap-4 xl:grid-cols-2 print:grid-cols-2 print:gap-3">
            <JiraSection title="Resolution Trends">
              <JiraLineChart data={bugTrendRows} lines={[{ key: "created", color: "#94a3b8" }, { key: "completed", color: "#dc2626" }, { key: "reopened", color: "#f97316" }]} onDrill={(row) => drillTo(`Bugs on ${row.label}`, bugIssues.filter((issue) => issue.createdAt?.startsWith(row.label) || issue.closedAt?.startsWith(row.label)))} />
            </JiraSection>
            <JiraSection title="Severity Distribution">
              <JiraBarChart data={bugSeverityRows.map((row) => ({ ...row, label: row.name }))} onDrill={(row) => drillTo(row.name, bugIssues.filter((issue) => row.labels?.map(normalizeAnalyticsValue).includes(normalizeAnalyticsValue(getBugSeverityValue(issue)))))} />
            </JiraSection>
            <JiraSection title="Priority Distribution">
              <JiraBarChart data={bugPriorityRows.map((row) => ({ ...row, label: row.name }))} onDrill={(row) => drillTo(row.name, bugIssues.filter((issue) => row.labels?.map(normalizeAnalyticsValue).includes(normalizeAnalyticsValue(getBugPriorityValue(issue)))))} />
            </JiraSection>
            <JiraSection title="Quality Signals">
              <div className="grid gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-2">
                <MiniStat label="MTTD" value={formatDuration(bugMetrics.mttdMs)} />
                <MiniStat label="Regression" tone="amber" value={regressionBugs.length} />
                <MiniStat label="Escaped" tone="rose" value={escapedDefects.length} />
                <MiniStat label="QA Acceptance" tone="emerald" value={`${percent(qaAccepted, closedBugs.length)}%`} />
                <MiniStat label="Bug Aging" tone="amber" value={bugIssues.filter((issue) => !isClosed(issue) && getIssueClosedTime(issue) < Date.now() - 7 * 86400000).length} />
                <MiniStat label="Critical Open" tone="rose" value={bugMetrics.criticalOpen} />
              </div>
            </JiraSection>
          </div>
          ) : null}
        </>
      );
    }

    if (activePage === "developers") {
      return (
        <>
          <div className="grid gap-4 xl:grid-cols-2 print:grid-cols-2 print:gap-3">
            <PerformanceRankingCard
              title="Task Delivery"
              description="Completion volume and rate; not an overall performance score."
              rows={taskPerformanceRows}
              emptyTitle="No task performers"
            />
            <PerformanceRankingCard
              title="Bug Delivery"
              description="Resolved bug volume and rate; fix quality is shown separately below."
              rows={bugPerformanceRows}
              emptyTitle="No bug performers"
            />
          </div>
          <JiraSection title="Developer Fix Quality" description="QA returns are developer rework. They do not affect QA efficiency and are not combined into an overall developer score.">
            {developerMetricRows.length ? <div className="overflow-x-auto print:overflow-visible"><table className="w-full min-w-[1120px] text-left text-sm print:min-w-0 print:text-xs"><thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2">Developer</th><th className="px-3 py-2 text-right">Tasks Done</th><th className="px-3 py-2 text-right">Bugs Resolved</th><th className="px-3 py-2 text-right">Total Completed</th><th className="px-3 py-2 text-right">First-Pass Fix</th><th className="px-3 py-2 text-right">QA Rejections</th><th className="px-3 py-2 text-right">Rework Rate</th><th className="px-3 py-2 text-right">Escapes</th><th className="px-3 py-2 text-right">Avg Resolution</th><th className="px-3 py-2 text-right">Active Work</th></tr></thead><tbody className="divide-y divide-slate-100">{developerMetricRows.map((row) => <tr key={row.id} className="hover:bg-slate-50"><td className="px-3 py-3 font-medium text-slate-900">{row.name}</td><td className="px-3 py-3 text-right">{row.tasksCompleted}</td><td className="px-3 py-3 text-right">{row.bugsResolved}</td><td className="px-3 py-3 text-right font-semibold">{row.totalCompleted}</td><td className="px-3 py-3 text-right">{row.qaSubmissions ? `${row.firstPassFixRate}%` : "—"}</td><td className="px-3 py-3 text-right">{row.qaRejected}</td><td className="px-3 py-3 text-right">{row.qaSubmissions ? `${row.reworkRate}%` : "—"}</td><td className="px-3 py-3 text-right">{row.productionEscapes}</td><td className="px-3 py-3 text-right">{formatMaybeDuration(row.averageBugResolutionTime)}</td><td className="px-3 py-3 text-right">{row.activeWork}</td></tr>)}</tbody></table></div> : <AnalyticsEmptyState icon={Users2} title="No developer metrics" description="Developer delivery and QA-fix activity will appear here for the selected filters." />}
          </JiraSection>
        </>
      );
    }

    if (activePage === "qa") {
      return (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5 print:grid-cols-5 print:gap-2">
            <JiraKpi label="Reported" value={formatCompactNumber(testerBoardMetrics.reported.length)} helper="Waiting for developer pickup" onClick={() => drillTo("Reported bugs", testerBoardMetrics.reported)} />
            <JiraKpi label="Active" value={formatCompactNumber(testerBoardMetrics.active.length)} helper="All non-terminal tester-board bugs" onClick={() => drillTo("Active bugs", testerBoardMetrics.active)} />
            <JiraKpi label="Ready For QA" value={formatCompactNumber(testerBoardMetrics.readyForQa.length)} helper="Awaiting verification" onClick={() => drillTo("Ready for QA", testerBoardMetrics.readyForQa)} />
            <JiraKpi label="Rejected" value={formatCompactNumber(testerBoardMetrics.rejected.length)} helper="Rejected or invalid bugs" onClick={() => drillTo("Rejected bugs", testerBoardMetrics.rejected)} />
            <JiraKpi label="Closed" value={formatCompactNumber(testerBoardMetrics.closed.length)} helper="Verified and closed" onClick={() => drillTo("Closed bugs", testerBoardMetrics.closed)} />
          </div>
          {renderDrilldownPanel()}
          {!hasDrilldown ? (
          <div className="grid gap-4 print:gap-3">
            <JiraSection title="Bug Report">
              {availableTesterRows.length ? (
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="w-full min-w-[620px] text-left text-sm print:min-w-0 print:text-xs">
                    <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Tester</th>
                        <th className="border-l border-slate-200 px-3 py-2 text-right">Total Bugs</th>
                        <th className="px-3 py-2 text-right">Active Bugs</th>
                        <th className="px-3 py-2 text-right">Ready For QA</th>
                        <th className="px-3 py-2 text-right">Rejected / Invalid</th>
                        <th className="px-3 py-2 text-right">Closed Bugs</th>
                        <th className="px-3 py-2 text-right">Deferred / Other</th>
                        <th className="px-3 py-2 text-right">QA Efficiency</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bugReportRows.map((tester) => (
                        <tr className="hover:bg-slate-50" key={tester.key}>
                          <td className="px-3 py-3 font-medium text-slate-900">{tester.name}</td>
                          <td className="border-l border-slate-100 px-3 py-3 text-right">{tester.totalBugs}</td>
                          <td className="px-3 py-3 text-right">{tester.active}</td>
                          <td className="px-3 py-3 text-right">{tester.readyForQa}</td>
                          <td className="px-3 py-3 text-right">{tester.rejected}</td>
                          <td className="px-3 py-3 text-right">{tester.closed}</td>
                          <td className="px-3 py-3 text-right">{tester.otherBugs}</td>
                          <td className="px-3 py-3 text-right">{tester.qaEfficiency}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <AnalyticsEmptyState icon={Users2} title="No testers available" description="No tester members are assigned to the selected project scope." />
              )}
            </JiraSection>
            <JiraSection title="Task Report">
              {availableTesterRows.length ? (
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="w-full min-w-[620px] text-left text-sm print:min-w-0 print:text-xs">
                    <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Tester</th>
                        <th className="border-l border-slate-200 px-3 py-2 text-right">Total Tasks</th>
                        <th className="px-3 py-2 text-right">Active Tasks</th>
                        <th className="px-3 py-2 text-right">In-Progress Tasks</th>
                        <th className="px-3 py-2 text-right">Done Tasks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {taskReportRows.map((tester) => (
                        <tr className="hover:bg-slate-50" key={tester.key}>
                          <td className="px-3 py-3 font-medium text-slate-900">{tester.name}</td>
                          <td className="border-l border-slate-100 px-3 py-3 text-right">{tester.testerTasks}</td>
                          <td className="px-3 py-3 text-right">{tester.activeTasks}</td>
                          <td className="px-3 py-3 text-right">{tester.inProgressTasks}</td>
                          <td className="px-3 py-3 text-right">{tester.doneTasks}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <AnalyticsEmptyState icon={Users2} title="No testers available" description="No tester members are assigned to the selected project scope." />
              )}
            </JiraSection>
          </div>
          ) : null}
        </>
      );
    }

    if (activePage === "sprints") {
      return (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 print:grid-cols-4 print:gap-2.5">
            <JiraKpi label="Sprint Completion" value={`${Math.round(taskMetrics.completionRate)}%`} helper="Task scope only" onClick={() => drillTo("Sprint tasks", taskIssues)} />
            <JiraKpi label="Sprint Velocity" value={taskMetrics.velocity} helper="Delivered points" />
            <JiraKpi label="Scope Change" value={taskMetrics.total - completedTasks.length} helper="Open work" />
            <JiraKpi label="Sprint SLA" value={`${Math.round(taskMetrics.slaCompliance)}%`} helper="Task SLA only" />
          </div>
          {renderDrilldownPanel()}
          {!hasDrilldown ? (
          <div className="grid gap-4 xl:grid-cols-2 print:grid-cols-2 print:gap-3">
            <JiraSection title="Sprint Burnup">
              <JiraLineChart data={taskTrendRows} lines={[{ key: "created", color: "#94a3b8" }, { key: "completed", color: "#2563eb" }]} />
            </JiraSection>
            <JiraSection title="Sprint Status Split">
              <JiraBarChart data={taskStatusRows.map((row) => ({ ...row, label: row.name }))} onDrill={(row) => drillTo(row.label, taskIssues.filter((issue) => String(issue.status || "unassigned") === String(row.key)))} />
            </JiraSection>
          </div>
          ) : null}
        </>
      );
    }

    if (activePage === "releases") {
      return (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 print:grid-cols-4 print:gap-2.5">
            <JiraKpi label="Release Scope" value={allIssues.length} helper="Filtered release items" onClick={() => drillTo("Release scope", allIssues)} />
            <JiraKpi label="Completed Tasks" value={completedTasks.length} helper="Task release readiness" />
            <JiraKpi label="Closed Bugs" value={closedBugs.length} helper="Bug release readiness" />
            <JiraKpi label="Open Critical Bugs" value={bugMetrics.criticalOpen} helper="Release blocker signal" onClick={() => drillTo("Critical bugs", bugIssues.filter(isCriticalBug))} />
          </div>
          {renderDrilldownPanel()}
          {!hasDrilldown ? (
          <div className="grid gap-4 xl:grid-cols-2 print:grid-cols-2 print:gap-3">
            <JiraSection title="Release Distribution">
              <JiraBarChart data={releaseRows} onDrill={(row) => drillTo(row.label, allIssues.filter((issue) => String(getIssueReleaseId(issue) || "unassigned") === String(row.key)))} />
            </JiraSection>
            <JiraSection title="Release Readiness">
              <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2 print:gap-2">
                <ProgressRow label="Task readiness" value={Math.round(taskMetrics.completionRate)} meta={`${completedTasks.length} completed tasks`} />
                <ProgressRow label="Bug closure" value={Math.round(bugMetrics.fixRate)} meta={`${closedBugs.length} closed bugs`} tone="bg-rose-500" />
              </div>
            </JiraSection>
          </div>
          ) : null}
        </>
      );
    }

    if (activePage === "performance") {
      return (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5 print:grid-cols-5 print:gap-2">
            <JiraKpi label="Performance Score" value={`${performanceScore}/100`} helper="Weighted report-card score" />
            <JiraKpi label="Task Completion" value={`${Math.round(taskMetrics.completionRate)}%`} helper={`${completedTasks.length}/${taskIssues.length} tasks`} onClick={() => drillTo("Task completion", taskIssues)} />
            <JiraKpi label="Bug Resolution" value={`${Math.round(bugMetrics.fixRate)}%`} helper={`${closedBugs.length}/${bugIssues.length} bugs`} onClick={() => drillTo("Bug resolution", bugIssues)} />
            <JiraKpi label="On-Time Delivery" value={`${percent(completedTasksOnTime.length, completedTasks.length)}%`} helper={`${completedTasksOnTime.length} tasks on time`} onClick={() => drillTo("On-time completed tasks", completedTasksOnTime)} />
            <JiraKpi label="Bug Quality" value={`${Math.round(performanceMetricRows.find((row) => row.key === "bugQuality")?.score || 0)}%`} helper={`${reopenedBugs.length} reopened bugs`} onClick={() => drillTo("Reopened bugs", reopenedBugs)} />
          </div>
          {renderDrilldownPanel()}
          {!hasDrilldown ? (
          <div className="grid gap-4 xl:grid-cols-2 print:grid-cols-2 print:gap-3">
            <PerformanceReportCardWidget rows={performanceMetricRows} />
            <PerformanceFormulaWidget rows={performanceMetricRows} />
            <PerformanceWeightWidget rows={performanceMetricRows} />
            <JiraSection title="Performance Trend">
              <JiraLineChart
                data={taskTrendRows.map((row, index) => ({
                  label: row.label,
                  tasks: row.completed,
                  bugs: bugTrendRows[index]?.completed || 0,
                  reopened: bugTrendRows[index]?.reopened || 0,
                }))}
                lines={[
                  { key: "tasks", label: "Completed tasks", color: "#2563eb" },
                  { key: "bugs", label: "Resolved bugs", color: "#10b981" },
                  { key: "reopened", label: "Reopened bugs", color: "#f97316" },
                ]}
              />
            </JiraSection>
            <PerformanceRankingCard
              title="Top Combined Performers"
              description="Ranked by completed tasks and resolved bugs for the selected period."
              rows={combinedPerformanceRows}
              emptyTitle="No performance rows"
            />
            <JiraSection title="Productivity Summary">
              <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2 print:gap-2">
                <MiniStat label="Completed Tasks" tone="blue" value={completedTasks.length} />
                <MiniStat label="Resolved Bugs" tone="emerald" value={closedBugs.length} />
                <MiniStat label="Reopened Bugs" tone="rose" value={reopenedBugs.length} />
                <MiniStat label="Review Period Output" tone="violet" value={completedTasks.length + closedBugs.length} />
              </div>
            </JiraSection>
          </div>
          ) : null}
        </>
      );
    }

    return (
      <>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 print:grid-cols-4 print:gap-2.5">
          <JiraKpi label="Task Completion" value={`${Math.round(taskMetrics.completionRate)}%`} helper={`${taskMetrics.completed}/${taskMetrics.total} tasks`} onClick={() => navigate(reportPath("tasks"))} />
          <JiraKpi label="Bug Fix Rate" value={`${Math.round(bugMetrics.fixRate)}%`} helper={`${bugMetrics.resolved}/${bugMetrics.total} bugs`} onClick={() => navigate(reportPath("bugs"))} />
          <JiraKpi label="Sprint Velocity" value={taskMetrics.velocity} helper="Task points delivered" onClick={() => navigate(reportPath("sprints"))} />
          <JiraKpi label="Top Developer" value={topDeveloper ? `${topDeveloper.score}/100` : "--"} helper={topDeveloper?.name || "No developer data"} onClick={() => navigate(reportPath("developers"))} />
        </div>
        <div className="grid gap-4 xl:grid-cols-2 print:grid-cols-2 print:gap-3">
          <JiraSection title="Task Trend">
            <JiraLineChart interactive chartLabel="Task trend date" data={taskTrendRows} lines={[{ key: "created", color: "#94a3b8" }, { key: "completed", color: "#2563eb" }]} />
          </JiraSection>
          <JiraSection title="Bug Trend">
            <JiraLineChart interactive chartLabel="Bug trend date" data={bugTrendRows} lines={[{ key: "created", color: "#94a3b8" }, { key: "completed", color: "#dc2626" }]} />
          </JiraSection>
        </div>
      </>
    );
  };

  const selectedProject = projects.find((project) => String(project._id) === String(filters.projectId));
  const selectedProjectLabel = selectedProject?.name || "All projects";
  const selectedSprint = sprints.find((sprint) => String(sprint._id) === String(filters.sprintId));
  const selectedSprintLabel = selectedSprint?.name || (filters.sprintId === "backlog" ? "Backlog" : "All sprints");
  const selectedTeam = teams.find((team) => String(resolveTeamId(team)) === String(filters.teamId));
  const selectedTeamLabel = selectedTeam?.name || "All teams";
  const activeDatePresetObj = REPORT_DATE_PRESETS.find((preset) => preset.value === datePreset);
  const activeDatePresetLabel = datePreset === "custom"
    ? `${filters.dateFrom || "Start"} to ${filters.dateTo || "End"}`
    : (activeDatePresetObj?.label || "All Time");

  const advancedFilterKeys = ["developerId", "testerId", "priority", "severity", "status", "releaseId"];
  const activeAdvancedFilterCount = advancedFilterKeys.filter((key) => filters[key] !== REPORT_DEFAULT_FILTER_VALUES[key]).length
    + Number(comparisonMode !== DEFAULT_REPORT_COMPARISON_MODE);
  const findOptionLabel = (options, value, getValue = (option) => option._id, getLabel = (option) => option.name) =>
    getLabel(options.find((option) => String(getValue(option)) === String(value)) || {}) || value;
  const filterLabels = {
    projectId: ["Project", selectedProjectLabel],
    sprintId: ["Sprint", selectedSprintLabel],
    teamId: ["Team", selectedTeamLabel],
    developerId: ["Developer", findOptionLabel(members, filters.developerId, resolveUserId)],
    testerId: ["Tester", findOptionLabel(reportTesters, filters.testerId, resolveUserId, resolveUserLabel)],
    priority: ["Priority", filters.priority],
    severity: ["Severity", filters.severity],
    status: ["Status", findOptionLabel(statusFilterOptions, filters.status, (option) => option.value, (option) => option.label)],
    releaseId: ["Release", findOptionLabel(releaseOptions, filters.releaseId, (option) => option.id)],
  };
  const appliedFilters = Object.entries(filterLabels)
    .filter(([key]) => filters[key] !== REPORT_DEFAULT_FILTER_VALUES[key])
    .map(([key, [label, value]]) => ({ key, label, value, remove: () => updateFilter(key, REPORT_DEFAULT_FILTER_VALUES[key]) }));
  if (datePreset !== DEFAULT_REPORT_DATE_PRESET) {
    appliedFilters.push({ key: "dateRange", label: "Date Range", value: activeDatePresetLabel,
      remove: () => updateDatePreset(DEFAULT_REPORT_DATE_PRESET) });
  }
  if (comparisonMode !== DEFAULT_REPORT_COMPARISON_MODE) {
    appliedFilters.push({ key: "comparison", label: "Sprint Comparison",
      value: comparisonMode === "month" ? "Current vs Previous Month" : "Current vs Previous Release",
      remove: () => updateComparisonMode(DEFAULT_REPORT_COMPARISON_MODE) });
  }

  const REPORT_METAS = {
    overview: {
      title: "Executive Delivery & Quality Overview",
      subtitle: "Enterprise health metrics, task velocity, bug fix cadence, and cross-functional quality trends",
    },
    tasks: {
      title: "Task Delivery & Engineering Capacity Report",
      subtitle: "Workload distribution, throughput velocity, burndown cadence, and delivery SLA compliance",
    },
    bugs: {
      title: "Defect Quality & Resolution Health Report",
      subtitle: "Bug funnel metrics, severity distribution, resolution trends, and quality risk signals",
    },
    sprints: {
      title: "Sprint Performance & Velocity Report",
      subtitle: "Sprint burnup tracking, velocity delivery, scope change stability, and task SLA adherence",
    },
    developers: {
      title: "Developer Delivery & Code Quality Audit",
      subtitle: "Task completion volume, bug resolution count, first-pass fix rates, and QA rework rates",
    },
    qa: {
      title: "QA Testing & Defect Verification Report",
      subtitle: "Tester pipeline status, defect verification breakdown, and QA testing efficiency",
    },
    releases: {
      title: "Release Readiness & Deployment Sign-Off Report",
      subtitle: "Feature release readiness, bug closure rate, blocker audit, and deployment readiness status",
    },
  };

  const currentReportMeta = REPORT_METAS[activePage] || {
    title: `${activeReport?.label || "Analytics"} Report`,
    subtitle: "Enterprise analytics and delivery data",
  };

  return (
    <div className="min-h-screen min-w-0 bg-slate-50/70 text-slate-950 dark:bg-slate-950 dark:text-slate-100 print:min-h-0 print:bg-white print:text-slate-950">
      <ToastNotice toast={toast} onDismiss={() => setToast(null)} />
      <ShareReportModal
        open={isShareModalOpen}
        onOpenChange={setIsShareModalOpen}
        reportTitle={currentReportMeta?.title || `Enterprise Reporting — ${activeReport?.label || "Overview"}`}
        scopeSummary={[
          selectedProjectLabel && selectedProjectLabel !== "All projects" ? selectedProjectLabel : null,
          selectedSprintLabel && selectedSprintLabel !== "All sprints" ? selectedSprintLabel : null,
          selectedTeamLabel && selectedTeamLabel !== "All teams" ? selectedTeamLabel : null,
          activeDatePresetLabel,
        ].filter(Boolean).join(" · ")}
        metricsSummary={`Task Completion: ${Math.round(taskMetrics?.completionRate || 0)}% · Bug Fix Rate: ${Math.round(bugMetrics?.fixRate || 0)}% · Sprint Velocity: ${taskMetrics?.velocity || 0}`}
        onToast={showActionToast}
        getExportRows={getCurrentReportExportRows}
        reportKey={activePage}
        onPrintPdf={() => window.print()}
      />
      <div className="space-y-4 print:space-y-3">
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/90 print:hidden">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">Reports</p>
              <h1 className="mt-1 text-2xl font-semibold">Enterprise Reporting</h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Jira-style analytics with dedicated report pages and drill-down data.</p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              <EnterpriseActionButton icon={Share2} onClick={shareReport}>Share</EnterpriseActionButton>
            </div>
          </div>
          <nav className="mt-4 flex min-w-0 gap-1 overflow-x-auto border-b border-slate-200 pb-0 dashboard-scrollbar dark:border-slate-800 print:hidden">
            {REPORT_PAGES.map((page) => (
              <NavLink
                className={({ isActive }) => cn(
                  "shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition",
                  isActive || (page.key === "overview" && activePage === "overview")
                    ? "border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-400"
                    : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-200"
                )}
                end={page.key === "overview"}
                key={page.key}
                to={reportPath(page.key)}
              >
                {page.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="min-w-0 space-y-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/90 print:hidden">
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
            <select aria-label="Project" className={JIRA_REPORT_SELECT_CLASS} value={filters.projectId} onChange={(event) => updateFilter("projectId", event.target.value)}>
              <option value="all">All projects</option>
              {projects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}
            </select>
            <select aria-label="Sprint" className={JIRA_REPORT_SELECT_CLASS} value={filters.sprintId} disabled={!selectedProjectId} onChange={(event) => updateFilter("sprintId", event.target.value)}>
              <option value="all">All sprints</option>
              <option value="backlog">Backlog</option>
              {sprints.map((sprint) => <option key={sprint._id} value={sprint._id}>{sprint.name}</option>)}
            </select>
            <select aria-label="Team" className={JIRA_REPORT_SELECT_CLASS} value={filters.teamId} onChange={(event) => updateFilter("teamId", event.target.value)}>
              <option value="all">All teams</option>
              {teams.map((team) => <option key={resolveTeamId(team)} value={resolveTeamId(team)}>{team.name}</option>)}
            </select>
            <select aria-label="Date Range" className={JIRA_REPORT_SELECT_CLASS} value={datePreset} onChange={(event) => updateDatePreset(event.target.value)}>
              {REPORT_DATE_PRESETS.map((preset) => <option key={preset.value} value={preset.value}>{preset.label}</option>)}
            </select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 rounded-2xl border border-gray-300 bg-white px-3.5 font-medium text-slate-700 shadow-sm hover:border-gray-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800"
              aria-expanded={showAdvancedFilters}
              aria-controls="reports-advanced-filters"
              onClick={() => setShowAdvancedFilters((open) => !open)}
            >
              More Filters
              {activeAdvancedFilterCount > 0 ? <span className="rounded-full bg-blue-100 px-1.5 text-xs text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">{activeAdvancedFilterCount}</span> : null}
              <ChevronDown className={cn("h-4 w-4 transition-transform", showAdvancedFilters && "rotate-180")} />
            </Button>
          </div>
          {datePreset === "custom" ? (
            <div className="grid gap-2 sm:max-w-lg sm:grid-cols-2">
              <DateField label="Date from" className="h-10 rounded-2xl border border-gray-300 px-3.5" value={filters.dateFrom} onChange={(event) => updateFilter("dateFrom", event.target.value)} />
              <DateField label="Date to" className="h-10 rounded-2xl border border-gray-300 px-3.5" value={filters.dateTo} onChange={(event) => updateFilter("dateTo", event.target.value)} />
            </div>
          ) : null}
          {showAdvancedFilters ? (
            <div id="reports-advanced-filters" role="region" aria-label="Advanced filters" className="grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
              <select aria-label="Developer" className={JIRA_REPORT_SELECT_CLASS} value={filters.developerId} onChange={(event) => updateFilter("developerId", event.target.value)}>
                <option value="all">All developers</option>
                {members.filter((member) => member.role === "Developer").map((member) => <option key={resolveUserId(member)} value={resolveUserId(member)}>{member.name}</option>)}
              </select>
              <select aria-label="Tester" className={JIRA_REPORT_SELECT_CLASS} value={filters.testerId} onChange={(event) => updateFilter("testerId", event.target.value)}>
                <option value="all">All testers</option>
                {reportTesters.map((tester) => <option key={resolveUserId(tester)} value={resolveUserId(tester)}>{resolveUserLabel(tester)}</option>)}
              </select>
              <select aria-label="Priority" className={JIRA_REPORT_SELECT_CLASS} value={filters.priority} onChange={(event) => updateFilter("priority", event.target.value)}>
                <option value="all">All priorities</option>
                {PRIORITIES.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
              </select>
              <select aria-label="Severity" className={JIRA_REPORT_SELECT_CLASS} value={filters.severity} onChange={(event) => updateFilter("severity", event.target.value)}>
                <option value="all">All severities</option>
                {BUG_SEVERITY_OPTIONS.map((severity) => <option key={severity} value={severity}>{severity}</option>)}
              </select>
              <select aria-label="Status" className={JIRA_REPORT_SELECT_CLASS} value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
                {statusFilterOptions.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
              </select>
              <select aria-label="Release" className={JIRA_REPORT_SELECT_CLASS} value={filters.releaseId} onChange={(event) => updateFilter("releaseId", event.target.value)}>
                <option value="all">All releases</option>
                {releaseOptions.map((release) => <option key={release.id} value={release.id}>{release.name}</option>)}
              </select>
              <select aria-label="Sprint Comparison" className={JIRA_REPORT_SELECT_CLASS} value={comparisonMode} onChange={(event) => updateComparisonMode(event.target.value)}>
                <option value="sprint">Current vs Previous Sprint</option>
                <option value="month">Current vs Previous Month</option>
                <option value="release">Current vs Previous Release</option>
              </select>
            </div>
          ) : null}
          {appliedFilters.length > 0 ? (
            <div className="flex min-w-0 flex-wrap gap-1.5" aria-label="Applied filters">
              {appliedFilters.map((filter) => (
                <button key={filter.key} type="button" onClick={filter.remove} aria-label={`Remove ${filter.label} filter`} className="inline-flex max-w-full items-center gap-1 rounded-md border border-blue-100 bg-blue-50 px-2 py-1 text-xs text-blue-800 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                  <span className="min-w-0 break-words [overflow-wrap:anywhere]">{filter.label}: {filter.value}</span>
                  <X className="h-3 w-3 shrink-0" />
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400" role="status">
              {isLoading ? "Loading results…" : error ? "Results unavailable" : [needsTaskIssues && `${taskIssues.length} tasks`, needsBugIssues && `${bugIssues.length} bugs`].filter(Boolean).join(" · ")}
              <span className="ml-2">{activeDatePresetLabel}</span>
            </p>
            <Button type="button" variant="ghost" size="sm" className="h-10 px-2 text-xs" onClick={showAllResults}>All Results</Button>
          </div>
        </div>

        {/* ======================================================== */}
        {/* EXECUTIVE PRINT TEMPLATE HEADER (Rendered only on Print/PDF) */}
        {/* ======================================================== */}
        <div className="hidden print:block print:mb-4 print:pb-3 print:border-b-2 print:border-slate-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img src={pirnavLogo} alt="PLUXCODE" className="h-9 w-auto object-contain" />
              <div>
                <h1 className="text-xl font-black tracking-tight text-slate-950">
                  {currentReportMeta.title}
                </h1>
                <p className="text-[11px] font-medium text-slate-600">{currentReportMeta.subtitle}</p>
              </div>
            </div>
            <div className="text-right text-[10px] text-slate-600 space-y-0.5 leading-tight">
              <p className="font-bold text-slate-900">Workspace: {user?.workspaceId || "PLUXCODE"}</p>
              <p>Generated: {new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
              <p>Author: {user?.name || "Workspace Member"}</p>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 text-[10px] text-slate-700">
            <span className="font-bold uppercase tracking-wider text-slate-500 text-[9px]">Active Filters:</span>
            <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 border border-slate-300">
              Project: {selectedProjectLabel}
            </span>
            {filters.sprintId !== "all" && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 border border-slate-300">
                Sprint: {selectedSprintLabel}
              </span>
            )}
            {filters.teamId !== "all" && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 border border-slate-300">
                Team: {selectedTeamLabel}
              </span>
            )}
            <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 border border-slate-300">
              Timeframe: {activeDatePresetLabel}
            </span>
            {filters.priority !== "all" && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 border border-slate-300">
                Priority: {filters.priority}
              </span>
            )}
            {filters.severity !== "all" && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 border border-slate-300">
                Severity: {filters.severity}
              </span>
            )}
            {filters.status !== "all" && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 border border-slate-300">
                Status: {filters.status}
              </span>
            )}
          </div>
        </div>

        {error ? (
          <Card className="border-rose-200 bg-white">
            <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
              <p className="text-sm text-rose-700">{error.response?.data?.message || error.message || `Unable to load ${activeReport?.label || "report"}.`}</p>
              <Button type="button" variant="outline" size="sm" onClick={retryActiveReport}><RotateCcw className="mr-2 h-4 w-4" />Retry</Button>
            </CardContent>
          </Card>
        ) : isLoading ? (
          <ReportTabLoading label={activeReport?.label || "report"} />
        ) : (
          renderPage()
        )}

        {!isLoading && !error && activePage === "bugs" ? <PrintedBugList rows={bugIssues} /> : null}

        {/* ======================================================== */}
        {/* EXECUTIVE PRINT TEMPLATE FOOTER (Rendered only on Print/PDF) */}
        {/* ======================================================== */}
        <div className="hidden print:flex items-center justify-between border-t border-slate-300 pt-2.5 mt-6 text-[9px] text-slate-500">
          <span>Confidential — CureCode Enterprise Analytics</span>
          <span>https://pluxcode.com/reports</span>
          <span>Generated Automatically</span>
        </div>
      </div>
    </div>
  );
};

const ReportsPage = () => {
  const { role, user } = useAuth();

  if (hasTesterPanelAccess(role)) {
    return <TesterReportsDashboard user={user} />;
  }

  if (role === ROLE_DEVELOPER || role === ROLE_TEAM_LEAD) {
    return <DeveloperReportsDashboard user={user} />;
  }

  if (role === ROLE_ADMIN || role === ROLE_MANAGER) {
    return <JiraReportsDashboard />;
  }

  return <JiraReportsDashboard />;
};

export default ReportsPage;


