// Only account-specific navigation is discarded; remembered login and other
// browser preferences remain intact, as does the separate platform-admin cache.
export const clearAccountNavigation = () => {
  if (typeof window === "undefined") return;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try { storage?.removeItem("jira-report-last-path"); } catch { /* Storage may be unavailable. */ }
  }
};

export const clearAccountQueries = (queryClient) => {
  const filters = { predicate: (query) => !String(query.queryKey[0] || "").startsWith("platform") };
  // Cancellation and removal happen before the next account can mount a module.
  void queryClient.cancelQueries(filters).catch(() => {});
  queryClient.removeQueries(filters);
};

export const shouldClearSessionAfterUnauthorized = (authorization, session) =>
  !session?.token || authorization === `Bearer ${session.token}`;
