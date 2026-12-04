import { useEffect, useId, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Activity, RefreshCw, Search, Users2 } from "lucide-react";
import { fetchTeamActivity } from "@/lib/api";
import { cn, formatDateTime, getInitials } from "@/lib/utils";
import { formatRelativeActivity } from "@/lib/team-activity-presentation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const statusMeta = {
  active: {
    label: "Active",
    variant: "success",
    dotClassName: "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.35)]",
    cardClass:
      "border-emerald-200 bg-emerald-50/70 hover:border-emerald-400 hover:bg-emerald-100/60 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:hover:border-emerald-600 dark:hover:bg-emerald-950/60",
    activeCardClass:
      "border-emerald-600 bg-emerald-100/70 ring-2 ring-emerald-500/20 dark:border-emerald-400 dark:bg-emerald-950/60",
  },
  idle: {
    label: "Idle",
    variant: "warning",
    dotClassName: "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.35)]",
    cardClass:
      "border-amber-200 bg-amber-50/70 hover:border-amber-400 hover:bg-amber-100/60 dark:border-amber-900/70 dark:bg-amber-950/30 dark:hover:border-amber-600 dark:hover:bg-amber-950/60",
    activeCardClass:
      "border-amber-600 bg-amber-100/70 ring-2 ring-amber-500/20 dark:border-amber-400 dark:bg-amber-950/60",
  },
  offline: {
    label: "Offline",
    variant: "secondary",
    dotClassName: "bg-slate-400",
    cardClass:
      "border-slate-200 bg-slate-50 hover:border-slate-400 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-slate-500 dark:hover:bg-slate-800",
    activeCardClass:
      "border-slate-500 bg-slate-100 ring-2 ring-slate-400/20 dark:border-slate-400 dark:bg-slate-800",
  },
};

const ActivityTime = ({ value, now }) => {
  const tooltipId = useId();
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return <span>No activity recorded</span>;
  const fullTimestamp = `${formatDateTime(date)} IST`;
  return (
    <span className="group relative inline-flex">
      <time dateTime={date.toISOString()} tabIndex={0} aria-describedby={tooltipId}
        className="rounded-sm underline decoration-dotted decoration-slate-300 underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 dark:decoration-slate-600">
        {formatRelativeActivity(value, now)}
      </time>
      <span id={tooltipId} role="tooltip"
        className="pointer-events-none invisible absolute right-0 top-1/2 z-20 -translate-y-1/2 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 shadow-md group-hover:visible group-focus-within:visible dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
        {fullTimestamp}
      </span>
    </span>
  );
};

const getPageItems = (currentPage, totalPages) => {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const items = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) items.push("start-ellipsis");
  for (let pageNumber = start; pageNumber <= end; pageNumber += 1) {
    items.push(pageNumber);
  }
  if (end < totalPages - 1) items.push("end-ellipsis");
  items.push(totalPages);

  return items;
};

const TeamActivityPage = () => {
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    // Refresh only display labels; presence data keeps its existing query lifecycle.
    const timer = window.setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [searchInput]);

  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: [
      "team-activity",
      "today",
      page,
      pageSize,
      selectedStatus,
      search,
    ],
    queryFn: () =>
      fetchTeamActivity({
        range: "today",
        page,
        limit: pageSize,
        status: selectedStatus,
        search,
      }),
    refetchInterval: 60 * 1000,
    retry: 1,
    placeholderData: keepPreviousData,
  });
  const users = useMemo(() => (Array.isArray(data?.users) ? data.users : []), [data]);
  const summary = data?.summary || { active: 0, idle: 0, offline: 0 };
  const totalUsers = data?.totalUsers ?? users.length;
  const totalPages = data?.totalPages ?? Math.max(1, Math.ceil(totalUsers / pageSize));
  const currentPage = data?.currentPage ?? page;
  const workspaceUserCount =
    summary.active + summary.idle + summary.offline;
  const pageItems = useMemo(
    () => getPageItems(currentPage, totalPages),
    [currentPage, totalPages]
  );

  const handleCardClick = (status) => {
    setSelectedStatus((current) => (current === status ? "all" : status));
    setPage(1);
  };

  if (isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-[420px] w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="rounded-xl border-white/60 bg-white/45 shadow-sm backdrop-blur-2xl">
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50/60 px-2.5 py-1 text-[10px] font-bold uppercase text-blue-700 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-400">
                <Activity className="h-3.5 w-3.5" />
                Team Activity
              </div>
              <h1 className="mt-1 text-lg font-bold text-slate-950 dark:text-slate-100">Presence Overview</h1>
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isFetching}
              >
                <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
                Refresh
              </Button>
              {selectedStatus !== "all" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedStatus("all")}
                >
                  Clear filter
                </Button>
              )}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {["active", "idle", "offline"].map((status) => {
              const meta = statusMeta[status];
              const isSelected = selectedStatus === status;

              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => handleCardClick(status)}
                  className={cn(
                    "group relative cursor-pointer rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900",
                    isSelected ? meta.activeCardClass : meta.cardClass
                  )}
                  aria-pressed={isSelected}
                  title={`Filter by ${meta.label} members`}
                >
                  <div className="flex min-h-5 items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
                      <span className={cn("h-2.5 w-2.5 rounded-full transition-transform group-hover:scale-110", meta.dotClassName)} />
                      <span>{meta.label}</span>
                    </div>
                    {isSelected && (
                      <span className="rounded-full border border-slate-200/80 bg-white/95 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-700 shadow-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        Selected
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950 dark:text-slate-100">
                    {summary[status] || 0}
                  </p>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-xl border-white/60 bg-white/45 shadow-sm backdrop-blur-2xl">
        <CardHeader className="flex-col items-stretch justify-between gap-2 space-y-0 p-3 sm:flex-row sm:items-center sm:px-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            Users
          </CardTitle>
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
            <label className="relative min-w-40 flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                aria-label="Search users"
                className="h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-500/15 sm:w-56 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400"
                placeholder="Search users"
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </label>
            <Badge variant="outline" className="shrink-0 whitespace-nowrap">
              {selectedStatus !== "all" || search
                ? `${totalUsers} of ${workspaceUserCount} members`
                : `${totalUsers} members`}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {error ? (
            <div className="flex flex-col items-center justify-center gap-3 p-8 text-center text-sm text-rose-600 dark:text-rose-400">
              <p>{error.response?.data?.message || error.message || "Unable to load team activity."}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isFetching}
              >
                <RefreshCw className={cn("mr-2 h-4 w-4", isFetching && "animate-spin")} />
                Try again
              </Button>
            </div>
          ) : users.length ? (
            <div className="max-h-[min(60vh,32rem)] overflow-auto overscroll-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500/50"
              role="region" aria-label="Team activity users" tabIndex={0}>
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-[11px] uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  <tr>
                    <th scope="col" className="sticky top-0 z-10 min-w-56 border-y border-slate-200 bg-slate-50 px-4 py-2 font-semibold dark:border-slate-700 dark:bg-slate-900">User Name</th>
                    <th scope="col" className="sticky top-0 z-10 border-y border-slate-200 bg-slate-50 px-3 py-2 font-semibold dark:border-slate-700 dark:bg-slate-900">Role</th>
                    <th scope="col" className="sticky top-0 z-10 border-y border-slate-200 bg-slate-50 px-3 py-2 font-semibold dark:border-slate-700 dark:bg-slate-900">Status</th>
                    <th scope="col" className="sticky top-0 z-10 min-w-48 border-y border-slate-200 bg-slate-50 px-4 py-2 font-semibold dark:border-slate-700 dark:bg-slate-900">Last Active Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((row, index) => {
                    const user = row.user || {};
                    const status = row.status || "offline";
                    const meta = statusMeta[status] || statusMeta.offline;

                    return (
                      <tr key={user._id || index} className="bg-white/35 transition-colors hover:bg-slate-50/80 focus-within:bg-slate-50/80 dark:bg-slate-900/40 dark:hover:bg-slate-800/60 dark:focus-within:bg-slate-800/60">
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-2.5">
                            <span aria-hidden="true" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700 ring-1 ring-inset ring-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:ring-blue-800">
                              {getInitials(user.name || user.email || "Unknown user")}
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold leading-5 text-slate-900 dark:text-slate-100">
                                {user.name || user.email || "Unknown user"}
                              </div>
                              <div className="text-xs leading-4 text-slate-500 dark:text-slate-400">{user.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-slate-700 dark:text-slate-300">{user.role || "Member"}</td>
                        <td className="px-3 py-2">
                          <Badge variant={meta.variant} className="gap-1.5 whitespace-nowrap px-2 py-0.5">
                            <span className={cn("h-2 w-2 rounded-full", meta.dotClassName)} />
                            {meta.label}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-600 dark:text-slate-300">
                          <ActivityTime value={row.lastSeen} now={now} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              {selectedStatus !== "all" || search ? (
                <div className="space-y-3">
                  <p>
                    No users found
                    {selectedStatus !== "all" ? ` with ${selectedStatus} status` : ""}
                    {search ? ` matching "${search}"` : ""}.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedStatus("all");
                      setSearch("");
                      setSearchInput("");
                      setPage(1);
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              ) : (
                "No users found for this workspace."
              )}
            </div>
          )}
          {!error ? (
            <div className="flex flex-col gap-3 border-t border-slate-200/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span>
                  Showing{" "}
                  {totalUsers
                    ? `${(currentPage - 1) * pageSize + 1}-${Math.min(
                        currentPage * pageSize,
                        totalUsers
                      )} of ${totalUsers}`
                    : "0 users"}
                </span>
                <label className="flex items-center gap-2">
                  Users per page
                  <select
                    aria-label="Users per page"
                    className="h-8 rounded-md border border-slate-200 bg-white px-2 text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-500/15 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                    value={pageSize}
                    onChange={(event) => {
                      setPageSize(Number(event.target.value));
                      setPage(1);
                    }}
                  >
                    {[5, 10, 50, 100].map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <nav
                aria-label="Users pagination"
                className="flex flex-wrap items-center gap-1"
              >
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1 || isFetching}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </Button>
                {pageItems.map((item) =>
                  typeof item === "number" ? (
                    <Button
                      key={item}
                      type="button"
                      variant={item === currentPage ? "default" : "outline"}
                      size="sm"
                      aria-current={item === currentPage ? "page" : undefined}
                      aria-label={`Page ${item}`}
                      disabled={isFetching}
                      onClick={() => setPage(item)}
                    >
                      {item}
                    </Button>
                  ) : (
                    <span
                      key={item}
                      aria-hidden="true"
                      className="px-1 text-slate-400"
                    >
                      …
                    </span>
                  )
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages || isFetching}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </Button>
              </nav>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
};

export default TeamActivityPage;
