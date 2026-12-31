import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  Activity,
  BookOpen,
  Bug,
  ChevronRight,
  FolderKanban,
  House,
  KanbanSquare,
  LayoutDashboard,
  Layers3,
  ListTodo,
  LogOut,
  Menu,
  MessageCircle,
  Users2,
  X,
} from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import pirnavLogo from "@/assets/pirnav-logo.png";
import UserAvatar from "@/components/shared/UserAvatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { fetchProjects, fetchScreenPermissions } from "@/lib/api";
import { useChatStore } from "@/lib/chatStore";
import { filterRoleNavigation, getRoleNavigation, ROLE_DEVELOPER, ROLE_TEAM_LEAD } from "@/lib/roles";
import { cn } from "@/lib/utils";
import NotificationButton from "./NotificationButton";
import ThemeToggle from "./ThemeToggle";
import UserProfileDropdown from "./UserProfileDropdown";

const iconMap = {
  dashboard: LayoutDashboard,
  projects: FolderKanban,
  teams: Users2,
  backlog: Layers3,
  stories: BookOpen,
  issues: KanbanSquare,
  bugs: Bug,
  tasks: ListTodo,
  reports: BarChart3,
  chat: MessageCircle,
  activity: Activity,
};

const navItemClassName =
  "group inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition duration-200 ease-out whitespace-nowrap";

const desktopNavClassName = ({ isActive }) =>
  cn(
    navItemClassName,
    isActive
      ? "border-blue-200/70 bg-gradient-to-r from-blue-500/80 via-sky-400/75 to-cyan-300/70 font-semibold text-white shadow-[0_10px_24px_rgba(37,99,235,0.25)]"
      : "border-white/30 bg-white/32 text-slate-700 hover:-translate-y-0.5 hover:border-blue-200/60 hover:bg-white/48 hover:text-slate-900 dark:border-white/10 dark:bg-slate-950/30 dark:text-slate-200 dark:hover:border-blue-400/40 dark:hover:bg-slate-800/80 dark:hover:text-white"
  );

const mobileNavClassName = ({ isActive }) =>
  cn(
    "group flex w-full items-center gap-3 rounded-lg border px-4 py-2.5 text-sm font-medium transition-all duration-200",
    isActive
      ? "border-blue-200/60 bg-blue-50 text-blue-700 shadow-sm"
      : "border-slate-200 bg-white text-slate-700 hover:border-blue-200/50 hover:bg-blue-50/70 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-500/40 dark:hover:bg-slate-800 dark:hover:text-blue-300"
  );

const REPORT_NAV_STORAGE_KEY = "jira-report-last-path";

const formatBreadcrumb = (value) => value.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");

const breadcrumbRoutes = [
  { path: "/admin/dashboard", label: "Dashboard" },
  { path: "/dev/dashboard", label: "Dashboard" },
  { path: "/tester/dashboard", label: "Dashboard" },
  { path: "/projects", label: "Projects" },
  { path: "/sprint-planning", label: "Sprint Planning" },
  { path: "/stories", label: "Stories" },
  { path: "/tasks", label: "Tasks" },
  { path: "/bugs", label: "Bugs" },
  { path: "/issues", label: "Issues" },
  { path: "/reports", label: "Reports" },
  { path: "/analytics", label: "Analytics" },
  { path: "/admin/team-activity", label: "Team Activity" },
  { path: "/chat", label: "Chat", parent: "Collaboration" },
];

const resolveNavigationHref = (item, location) => {
  if (item.icon !== "reports" || typeof window === "undefined") {
    return item.href;
  }

  if (item.href?.startsWith("/analytics")) {
    return location.pathname.startsWith("/analytics")
      ? `${location.pathname}${location.search}`
      : item.href;
  }

  if (location.pathname.startsWith("/reports")) {
    return `${location.pathname}${location.search}`;
  }

  const storedHref = window.localStorage.getItem(REPORT_NAV_STORAGE_KEY);

  return storedHref?.startsWith("/reports") ? storedHref : item.href;
};

const Navbar = ({ sidebarMode = false, sidebarOpen = true, onToggleSidebar }) => {
  const location = useLocation();
  const { user, logout } = useAuth();
  const showPasswordShortcut = user?.role === ROLE_DEVELOPER || user?.role === ROLE_TEAM_LEAD;
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { data: screenPermissions = null } = useQuery({
    queryKey: ["screen-permissions", user?._id || "anonymous"],
    queryFn: fetchScreenPermissions,
    enabled: Boolean(user),
    staleTime: 5 * 60 * 1000,
  });
  const navigation = useMemo(
    () =>
      filterRoleNavigation(
        getRoleNavigation(user?.role),
        user?.role,
        screenPermissions
      ),
    [screenPermissions, user?.role]
  );
  const navigationItems = useMemo(
    () =>
      navigation.map((item) => ({
        ...item,
        href: resolveNavigationHref(item, location),
      })),
    [location.pathname, location.search, navigation]
  );
  const isProjectsPage = location.pathname === "/projects" || location.pathname.startsWith("/projects/");
  const params = new URLSearchParams(location.search);
  const projectId = isProjectsPage ? params.get("projectId") || location.pathname.match(/^\/projects\/([^/]+)\/ai-assist$/)?.[1] : null;
  const projectView = projectId ? params.get("view") || (location.pathname.endsWith("/ai-assist") ? "ai-assist" : null) : null;
  const { data: projects = [] } = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
    enabled: Boolean(projectId && user),
    staleTime: 60_000,
  });
  const selectedProject = projectId ? projects.find((project) => String(project._id) === projectId) : null;
  const currentNavigation = navigationItems.find((item) => {
    const path = item.href?.split("?")[0];
    return path && (location.pathname === path || location.pathname.startsWith(`${path}/`));
  });
  const breadcrumbRoute = breadcrumbRoutes.find(({ path }) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`)
  );
  const pageLabel = breadcrumbRoute?.label || currentNavigation?.label || formatBreadcrumb(location.pathname.split("/").filter(Boolean).at(-1) || "Dashboard");
  const collaborationLabel = location.pathname === "/chat" && params.get("module") === "meetings"
    ? "Meetings" : pageLabel;
  const reportSubpage = location.pathname.match(/^\/reports\/([^/]+)$/)?.[1];
  const conversations = useChatStore((state) => state.conversations);
  const chatUnreadCount = useMemo(
    () =>
      conversations.reduce(
        (total, conversation) => total + Number(conversation.unreadCount || 0),
        0
      ),
    [conversations]
  );
  const hasLoadedConversations = useChatStore(
    (state) => state.hasLoadedConversations
  );
  const loadConversations = useChatStore((state) => state.loadConversations);

  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 1024px)");
    const closeDesktopMenu = (event) => {
      if (event.matches) {
        setIsMenuOpen(false);
      }
    };

    closeDesktopMenu(mediaQuery);

    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", closeDesktopMenu);
      return () => mediaQuery.removeEventListener("change", closeDesktopMenu);
    }

    mediaQuery.addListener(closeDesktopMenu);
    return () => mediaQuery.removeListener(closeDesktopMenu);
  }, []);

  useEffect(() => {
    if (!user || hasLoadedConversations) {
      return;
    }

    loadConversations();
  }, [hasLoadedConversations, loadConversations, user]);

  // Prevent body scroll when mobile menu is open
  useEffect(() => {
    if (isMenuOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }

    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isMenuOpen]);

  const toggleMenu = useCallback(() => {
    setIsMenuOpen((current) => !current);
  }, []);
  const closeMenu = useCallback(() => setIsMenuOpen(false), []);
  const handleLogout = useCallback(() => {
    setIsMenuOpen(false);
    logout();
  }, [logout]);

  return (
    <header className="print:hidden fixed inset-x-0 top-0 z-40 h-[var(--app-navbar-height)] overflow-visible border-b border-white/40 bg-gradient-to-r from-white/78 via-blue-50/72 to-sky-100/68 shadow-[0_8px_24px_rgba(15,23,42,0.06)] backdrop-blur-2xl dark:border-white/10 dark:from-slate-950/95 dark:via-slate-900/95 dark:to-indigo-950/90 dark:shadow-black/25">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(96,165,250,0.14),transparent_32%),radial-gradient(circle_at_top_right,_rgba(186,230,253,0.20),transparent_40%)]" />

      <div className={cn("relative z-10 mx-auto h-full w-full max-w-screen-2xl overflow-visible px-4 sm:px-6 lg:px-8", sidebarMode && (sidebarOpen ? "lg:pl-60" : "lg:pl-24"))}>
        <div className="flex h-full items-center gap-2 overflow-visible lg:gap-3">
          {sidebarMode && <Button type="button" variant="outline" size="icon" className="hidden lg:inline-flex" aria-label="Toggle sidebar" onClick={onToggleSidebar}><Menu className="h-4 w-4" /></Button>}
          {sidebarMode && (
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400">
              <Link to={navigationItems[0]?.href || "/"} className="inline-flex shrink-0 items-center gap-1.5 hover:text-blue-600" aria-label="PLUXCODE home">
                <House className="h-4 w-4" /> <span>PLUXCODE</span>
              </Link>
              <ChevronRight className="h-4 w-4 shrink-0" />
              {breadcrumbRoute?.parent && <>
                <Link to="/chat" className="shrink-0 hover:text-blue-600">{breadcrumbRoute.parent}</Link>
                <ChevronRight className="h-4 w-4 shrink-0" />
              </>}
              {projectId ? (
                <Link to="/projects" className="shrink-0 hover:text-blue-600">Projects</Link>
              ) : reportSubpage ? (
                <>
                  <Link to="/reports" className="shrink-0 hover:text-blue-600">Reports</Link>
                  <ChevronRight className="h-4 w-4 shrink-0" />
                  <span aria-current="page" className="truncate text-slate-900 dark:text-slate-100">{formatBreadcrumb(reportSubpage)}</span>
                </>
              ) : (
                <span aria-current="page" className="truncate text-slate-900 dark:text-slate-100">{collaborationLabel}</span>
              )}
              {projectId && <>
                <ChevronRight className="h-4 w-4 shrink-0" />
                {projectView ? (
                  <Link to={`/projects?projectId=${encodeURIComponent(projectId)}`} className="truncate hover:text-blue-600">{selectedProject?.name || "Project"}</Link>
                ) : <span aria-current="page" className="truncate text-slate-900 dark:text-slate-100">{selectedProject?.name || "Project"}</span>}
                {projectView && <><ChevronRight className="h-4 w-4 shrink-0" /><span aria-current="page" className="truncate text-slate-900 dark:text-slate-100">{formatBreadcrumb(projectView)}</span></>}
              </>}
            </nav>
          )}
          <NavLink
            to={navigationItems[0]?.href || "/"}
            className={cn("flex min-w-0 items-center gap-3", sidebarMode && "lg:hidden")}
          >
            <img
              src={pirnavLogo}
              alt="PLUXCODE logo"
              className="h-auto max-h-[72px] w-auto max-w-[300px] object-contain sm:max-h-[84px] sm:max-w-[360px] dark:[filter:brightness(1.75)_contrast(1.15)_drop-shadow(0_0_1px_rgba(255,255,255,0.45))]"
            />
          </NavLink>

          <nav className={cn("hidden items-center gap-1 lg:flex", sidebarMode && "lg:hidden")}>
            {navigationItems.map((item) => {
              const Icon = iconMap[item.icon] || LayoutDashboard;

              return (
                <NavLink
                  key={item.href}
                  to={item.href}
                  className={desktopNavClassName}
                >
                  <Icon className="h-4 w-4 transition-transform duration-300 group-hover:scale-105" />
                  <span>{item.label}</span>
                  {item.icon === "chat" && chatUnreadCount ? (
                    <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1.5 text-[11px] font-extrabold text-blue-600 shadow-sm">
                      {chatUnreadCount > 99 ? "99+" : chatUnreadCount}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>

          <div className="relative z-[100] ml-auto hidden items-center gap-2 overflow-visible lg:flex">
            <ThemeToggle />
            <NotificationButton user={user} />
            <UserProfileDropdown />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2 lg:hidden">
            <ThemeToggle />
            <Button
              variant="outline"
              size="icon"
              type="button"
              aria-label={isMenuOpen ? "Close menu" : "Open menu"}
              onClick={toggleMenu}
            >
              {isMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </div>

      {/* Mobile drawer menu */}
      <AnimatePresence>
        {isMenuOpen && (
          <>
            {/* Backdrop overlay - dark semi-transparent with blur */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-[9998] bg-black/50 backdrop-blur-sm lg:hidden"
              onClick={closeMenu}
            />

            {/* Mobile drawer - slides from RIGHT */}
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 350, damping: 35 }}
              className="fixed right-0 top-0 z-[9999] flex h-screen w-[80%] max-w-[320px] flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950 lg:hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Drawer header with close button */}
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4 sm:px-5 sm:py-5">
                <img
                  src={pirnavLogo}
                  alt="PLUXCODE logo"
                  className="h-auto max-h-10 w-auto max-w-[152px] object-contain dark:[filter:brightness(1.75)_contrast(1.15)_drop-shadow(0_0_1px_rgba(255,255,255,0.45))]"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={closeMenu}
                  className="shrink-0 -mr-2 hover:bg-slate-100"
                >
                  <X className="h-5 w-5 text-slate-600" />
                </Button>
              </div>

              {/* Drawer content - scrollable */}
              <div className="flex-1 overflow-y-auto space-y-3 px-3 py-4 sm:space-y-4 sm:px-4 sm:py-5">
                {/* Navigation items */}
                <nav className="space-y-2">
                  {navigationItems.map((item) => {
                    const Icon = iconMap[item.icon] || LayoutDashboard;

                    return (
                      <NavLink
                        key={item.href}
                        to={item.href}
                        onClick={closeMenu}
                        className={mobileNavClassName}
                      >
                        <Icon className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:scale-110" />
                        <span className="flex-1 text-left">{item.label}</span>
                        {item.icon === "chat" && chatUnreadCount ? (
                          <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-extrabold text-white shadow-sm">
                            {chatUnreadCount > 99 ? "99+" : chatUnreadCount}
                          </span>
                        ) : null}
                      </NavLink>
                    );
                  })}
                </nav>

                {/* Divider */}
                <div className="my-3 h-px bg-slate-200" />

                {/* User info with quick actions */}
                <div className="space-y-2.5">
                  <div className="flex justify-end">
                    <NotificationButton user={user} />
                  </div>
                  <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                    <UserAvatar
                      user={user}
                      className="h-10 w-10 shrink-0 ring-2 ring-blue-100"
                      fallbackClassName="font-bold"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {user?.name}
                      </p>
                      <p className="truncate text-xs text-slate-600 dark:text-slate-400">{user?.email}</p>
                    </div>
                  </div>

                  {/* Quick profile actions */}
                  <NavLink
                    to="/profile"
                    onClick={closeMenu}
                    className="block w-full rounded-lg border border-blue-200/60 bg-blue-50 px-4 py-2.5 text-center text-sm font-medium text-blue-700 transition-all duration-200 hover:bg-blue-100 hover:border-blue-300"
                  >
                    {showPasswordShortcut ? "Profile" : "View Profile"}
                  </NavLink>
                  {showPasswordShortcut ? (
                    <NavLink
                      to="/settings?tab=password"
                      onClick={closeMenu}
                      className="block w-full rounded-lg border border-blue-200/60 bg-blue-50 px-4 py-2.5 text-center text-sm font-medium text-blue-700 transition-all duration-200 hover:bg-blue-100 hover:border-blue-300"
                    >
                      Change Password
                    </NavLink>
                  ) : null}
                </div>
              </div>

              {/* Drawer footer with logout */}
              <div className="border-t border-slate-200 px-3 py-3 sm:px-4 sm:py-3.5">
                <button
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-500 px-4 py-2.5 text-sm font-medium text-white transition-all duration-200 hover:bg-red-600 active:bg-red-700"
                  type="button"
                  onClick={handleLogout}
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span>Logout</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </header>
  );
};

export default Navbar;
