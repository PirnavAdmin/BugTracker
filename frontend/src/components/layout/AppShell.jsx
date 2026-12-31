import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Activity, BarChart3, BookOpen, Bug, ChevronDown, FolderKanban, LayoutDashboard, Layers3, ListTodo, MessageCircle, UsersRound, Video } from "lucide-react";
import logo from "@/assets/pirnav-logo.png";
import { useAuth } from "@/hooks/use-auth";
import { fetchScreenPermissions } from "@/lib/api";
import { filterRoleNavigation, getRoleNavigation, hasAdminPanelAccess } from "@/lib/roles";
import { CallProvider } from "@/components/chat/CallProvider";
import ChatRealtimeBridge from "@/components/chat/ChatRealtimeBridge";
import Navbar from "@/components/layout/Navbar";
import { Skeleton } from "@/components/ui/skeleton";
import { useBugWorkflowRealtime } from "@/hooks/useBugWorkflowRealtime";
import useScrollRestoration from "@/hooks/use-scroll-restoration";
import { useTheme } from "@/context/ThemeContext";
import { cn } from "@/lib/utils";

const RouteContentFallback = () => (
  <div className="space-y-5">
    <Skeleton className="h-[180px] w-full rounded-[32px]" />
    <div className="grid gap-4 md:grid-cols-2">
      <Skeleton className="h-[260px] w-full rounded-[32px]" />
      <Skeleton className="h-[260px] w-full rounded-[32px]" />
    </div>
    <Skeleton className="h-[320px] w-full rounded-[32px]" />
  </div>
);

const AppShell = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [planningOpen, setPlanningOpen] = useState(false);
  const { theme } = useTheme();
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try { return localStorage.getItem("sidebar-open") !== "false"; }
    catch { return true; }
  });
  const [collaborationOpen, setCollaborationOpen] = useState(() => {
    try { return localStorage.getItem("collaboration-open") !== "false"; }
    catch { return true; }
  });
  useEffect(() => {
    try {
      localStorage.setItem("sidebar-open", String(sidebarOpen));
      localStorage.setItem("collaboration-open", String(collaborationOpen));
    } catch {
      // Navigation still works when storage is unavailable.
    }
  }, [sidebarOpen, collaborationOpen]);
  const sidebarMode = true;
  const { data: permissions = null } = useQuery({
    queryKey: ["screen-permissions", user?._id || "anonymous"],
    queryFn: fetchScreenPermissions,
    enabled: Boolean(user) && sidebarMode,
    staleTime: 5 * 60 * 1000,
  });
  const workspaceLinks = filterRoleNavigation(getRoleNavigation(user?.role), user?.role, permissions)
    .filter((item) => item.id !== "chat");
  const sidebarIcons = { dashboard: LayoutDashboard, projects: FolderKanban, backlog: Layers3, stories: BookOpen, tasks: ListTodo, bugs: Bug, reports: BarChart3, activity: Activity };
  const isChatPage = location.pathname === "/chat";
  const isCollaborationActive = isChatPage;
  const isProjectsPage =
    location.pathname === "/projects" || location.pathname.startsWith("/projects/");
  const usesInternalScroll = isChatPage || isProjectsPage;
  useBugWorkflowRealtime();
  useScrollRestoration();

  useEffect(() => {
    if (usesInternalScroll) {
      document.documentElement.style.height = "100%";
      document.documentElement.style.overflow = "hidden";
      document.body.style.height = "100%";
      document.body.style.overflow = "hidden";
    }

    return () => {
      document.documentElement.style.height = "";
      document.documentElement.style.overflow = "";
      document.body.style.height = "";
      document.body.style.overflow = "";
    };
  }, [usesInternalScroll]);

  return (
    <div
      data-theme={theme}
      className={cn(
        "app-theme-root relative h-full overflow-hidden bg-[var(--app-page-background)] text-[var(--app-text-primary)]",
        theme === "dark" && "dark"
      )}
    >
      <CallProvider>
        <ChatRealtimeBridge />
        <Navbar sidebarMode={sidebarMode} sidebarOpen={sidebarOpen} onToggleSidebar={() => setSidebarOpen((open) => !open)} />
        {sidebarMode && (
          <aside className={cn("fixed bottom-0 left-0 top-0 z-50 hidden overflow-y-auto border-r border-slate-200 bg-slate-50 py-4 dark:border-slate-800 dark:bg-slate-900 lg:block print:hidden", sidebarOpen ? "w-56 px-3" : "w-20 px-2")}>
            <img src={logo} alt="PLUXCODE" className="mb-6 h-16 w-full object-contain" />
            {sidebarOpen && <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">Workspace</p>}
            <nav aria-label="Workspace" className="space-y-1">
              {workspaceLinks.map((item) => {
                const Icon = sidebarIcons[item.icon] || LayoutDashboard;
                if (item.id === "backlog") return (
                  <div key={item.id}>
                    <div className={cn("flex items-center rounded-xl", location.pathname === "/sprint-planning" && "bg-blue-100 text-blue-700")}>
                      <NavLink to={item.href} title={item.label} aria-label={item.label} className={cn("flex flex-1 items-center gap-3 px-3 py-2.5 text-sm font-semibold", !sidebarOpen && "justify-center px-0")}><Icon className="h-4 w-4" />{sidebarOpen && item.label}</NavLink>
                      {sidebarOpen && <button type="button" aria-label="Toggle Sprint Planning menu" aria-expanded={planningOpen} onClick={() => setPlanningOpen(open => !open)} className="p-2"><ChevronDown className={cn("h-4 w-4", planningOpen && "rotate-180")} /></button>}
                    </div>
                    {sidebarOpen && planningOpen && <div className="ml-4 space-y-1 border-l border-slate-200 pl-2 dark:border-slate-700">
                      {[["Overview", "overview"], ["Sprint Planning", "planning"], ["Active Sprint", "active"], ["Upcoming Sprints", "upcoming"], ["Completed Sprints", "completed"], ["My Work", "my-work"], ["Add Work Item", "add-work"]].map(([label, view]) => (
                        <NavLink key={view} to={view === "add-work" ? "/sprint-planning?action=add-work" : `/sprint-planning?view=${view}`} className="block rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800">{label}</NavLink>
                      ))}
                    </div>}
                  </div>
                );
                if (item.id === "projects") return (
                  <div key={item.id}>
                    <div className={cn("flex items-center rounded-xl", location.pathname.startsWith("/projects") && "bg-blue-100 text-blue-700")}>
                      <NavLink to={item.href} title={item.label} aria-label={item.label} className={cn("flex flex-1 items-center gap-3 px-3 py-2.5 text-sm font-semibold", !sidebarOpen && "justify-center px-0")}><Icon className="h-4 w-4" />{sidebarOpen && item.label}</NavLink>
                      {sidebarOpen && <button type="button" aria-label="Toggle Projects menu" aria-expanded={projectsOpen} onClick={() => setProjectsOpen(open => !open)} className="p-2"><ChevronDown className={cn("h-4 w-4", projectsOpen && "rotate-180")} /></button>}
                    </div>
                    {sidebarOpen && projectsOpen && <div className="ml-4 space-y-1 border-l border-slate-200 pl-2 dark:border-slate-700">
                      {[["Create Project", "create"], ["All Projects", "all-projects", "all"], ["Active", "active", "Active"], ["On Hold", "on-hold", "On Hold"], ["Completed", "completed", "Completed"], ["Epics", "epics"], ["AI Assist", "ai-assist"], ["Teams", "teams"]].filter(([label]) => label !== "Teams" || hasAdminPanelAccess(user?.role)).map(([label, action, status]) => (
                        <button key={action} type="button" className="block w-full rounded-lg px-3 py-2 text-left text-sm text-slate-600 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800" onClick={() => navigate(action === "teams" ? "/projects?tab=teams" : "/projects", { state: { activeSidebarItem: action, projectStatusFilter: status || "all", projectMode: action === "epics" ? "planning" : "overview", projectMenuAction: action } })}>{label}</button>
                      ))}
                    </div>}
                  </div>
                );
                return <NavLink key={item.id} to={item.href} title={item.label} aria-label={item.label} className={({ isActive }) => cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold", !sidebarOpen && "justify-center px-0", isActive ? "bg-blue-100 text-blue-700" : "text-slate-600 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800")}><Icon className="h-4 w-4 shrink-0" />{sidebarOpen && item.label}</NavLink>;
              })}
            </nav>
            <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-700">
              {sidebarOpen && <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">Collaboration</p>}
              <button type="button" title="Collaboration" aria-label="Collaboration" aria-expanded={collaborationOpen} onClick={() => setCollaborationOpen((open) => !open)} className={cn("flex w-full items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold", isCollaborationActive ? "bg-blue-100 text-blue-700" : "text-slate-600 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800")}>
                <UsersRound className="h-4 w-4" />{sidebarOpen && <>Collaboration<ChevronDown className={cn("ml-auto h-4 w-4", collaborationOpen && "rotate-180")} /></>}
              </button>
              {collaborationOpen && <nav aria-label="Collaboration" className={cn("mt-1 space-y-1", sidebarOpen && "pl-2")}>
                {[{ label: "Chat", href: "/chat", icon: MessageCircle }, { label: "Meetings", href: "/chat?module=meetings", icon: Video }, ...(hasAdminPanelAccess(user?.role) ? [{ label: "Teams", href: "/projects?tab=teams", icon: UsersRound }] : [])].map(({ label, href, icon: Icon }) => (
                  <NavLink key={label} to={href} title={label} aria-label={label} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800", !sidebarOpen && "justify-center px-0")}><Icon className="h-4 w-4 text-blue-600" />{sidebarOpen && label}</NavLink>
                ))}
              </nav>}
            </div>
          </aside>
        )}
        <main
          className={cn(
            "app-main-content",
            sidebarMode && (sidebarOpen ? "lg:left-56 lg:w-[calc(100%_-_14rem)]" : "lg:left-20 lg:w-[calc(100%_-_5rem)]"),
            usesInternalScroll
              ? "overflow-hidden pb-0"
              : "dashboard-scrollbar overflow-y-auto pb-6"
          )}
        >
          <Suspense fallback={<RouteContentFallback />}>
            <div
              key={location.pathname}
              className={cn(
                "page-shell-enter w-full",
                usesInternalScroll ? "h-full overflow-hidden" : "min-h-full"
              )}
            >
              <Outlet />
            </div>
          </Suspense>
        </main>
      </CallProvider>
    </div>
  );
};

export default AppShell;
