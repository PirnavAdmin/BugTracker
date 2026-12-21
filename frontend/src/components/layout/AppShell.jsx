import { Suspense, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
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
        <main
          className={cn(
            "app-main-content",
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
