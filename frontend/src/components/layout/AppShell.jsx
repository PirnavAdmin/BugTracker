import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { ChevronDown, MessageCircle, PanelLeftClose, UsersRound, Video } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { hasAdminPanelAccess } from "@/lib/roles";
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
  const { theme } = useTheme();
  const { user } = useAuth();
  const [collaborationOpen, setCollaborationOpen] = useState(true);
  const isDashboard = ["/admin/dashboard", "/dev/dashboard", "/tester/dashboard"].includes(location.pathname);
  const isChatPage = location.pathname === "/chat";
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
        <Navbar />
        {isDashboard && (
          <aside className={cn(
            "print:hidden fixed bottom-0 left-0 top-[var(--app-navbar-height)] z-30 border-r border-slate-200 bg-slate-50 px-3 py-5 dark:border-slate-800 dark:bg-slate-900",
            collaborationOpen ? "w-56" : "w-14"
          )}>
            <button
              type="button"
              aria-expanded={collaborationOpen}
              aria-label="Toggle collaboration"
              onClick={() => setCollaborationOpen((open) => !open)}
              className="flex w-full items-center justify-between rounded-xl bg-blue-100 px-3 py-3 text-sm font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-200"
            >
              {collaborationOpen ? <><span>Collaboration</span><ChevronDown className="h-4 w-4 rotate-180" /></> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            {collaborationOpen && (
              <nav aria-label="Collaboration" className="mt-3 space-y-1">
                {[
                  { label: "Chat", href: "/chat", icon: MessageCircle },
                  { label: "Meetings", href: "/chat?module=meetings", icon: Video },
                  ...(hasAdminPanelAccess(user?.role) ? [{ label: "Teams", href: "/projects?tab=teams", icon: UsersRound }] : []),
                ].map(({ label, href, icon: Icon }) => (
                  <NavLink key={label} to={href} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800">
                    <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" />{label}
                  </NavLink>
                ))}
              </nav>
            )}
          </aside>
        )}
        <main
          className={cn(
            "app-main-content",
            isDashboard && (collaborationOpen
              ? "left-56 w-[calc(100%_-_14rem)]"
              : "left-14 w-[calc(100%_-_3.5rem)]"),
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
