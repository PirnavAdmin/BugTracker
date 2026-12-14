const PAGE_TITLE_ROUTES = [
  [/^\/(?:admin\/|dev\/|tester\/)?dashboard\/?$/, "Dashboard"],
  [/^\/(?:admin\/|dev\/)?bugs\/?$/, "Bugs"],
  [/^\/(?:admin\/)?sprint-planning\/?$/, "Sprint Planning"],
  [/^\/backlog\/?$/, "Sprint Planning"],
  [/^\/projects(?:\/|$)/, "Projects"],
  [/^\/(?:tasks|issues)(?:\/|$)/, "Tasks"],
  [/^\/stories(?:\/|$)/, "Stories"],
  [/^\/chat\/?$/, "Chat"],
  [/^\/(?:reports|analytics)(?:\/|$)/, "Reports"],
  [/^\/teams(?:\/|$)/, "Teams"],
  [/^\/settings\/billing\/?$/, "Billing"],
  [/^\/settings\/users\/?$/, "Users"],
  [/^\/settings(?:\/|$)|^\/dev\/settings\/?$/, "Settings"],
  [/^\/profile\/?$/, "Profile"],
  [/^\/admin\/team-activity\/?$/, "Team Activity"],
  [/^\/platform\/login\/?$/, "Platform Login"],
  [/^\/platform\/dashboard\/?$/, "Platform Dashboard"],
  [/^\/platform\/companies(?:\/|$)/, "Platform Companies"],
  [/^\/platform\/subscriptions\/?$/, "Platform Subscriptions"],
  [/^\/platform\/storage\/?$/, "Platform Storage"],
  [/^\/platform\/payments\/?$/, "Platform Payments"],
  [/^\/platform\/ai-usage\/?$/, "Platform AI Usage"],
  [/^\/platform\/([^/]+)\/?$/, null],
  [/^\/platform\/?$/, "Platform Dashboard"],
  [/^\/login\/?$/, "Login"],
  [/^\/register\/?$/, "Register"],
  [/^\/(?:auth|admin)\/?$/, "Sign In"],
  [/^\/auth\/callback\/?$/, "Authentication Callback"],
  [/^\/pricing\/?$/, "Pricing"],
  [/^\/features\/?$/, "Features"],
  [/^\/resources\/?$/, "Resources"],
  [/^\/enterprise\/?$/, "Enterprise"],
  [/^\/contact\/?$/, "Contact"],
  [/^\/subscribe\/?$/, "Subscribe"],
  [/^\/$/, "Home"],
];

const formatRouteName = (value) =>
  value
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");

export const getPageTitle = (pathname) => {
  const route = PAGE_TITLE_ROUTES.find(([pattern]) => pattern.test(pathname));

  if (route) {
    const [, title] = route;
    if (title) {
      return `PLUXCODE | ${title}`;
    }

    const platformModule = pathname.match(route[0])?.[1];
    return `PLUXCODE | Platform ${formatRouteName(platformModule || "Dashboard")}`;
  }

  const page = pathname.split("/").filter(Boolean).pop();
  return `PLUXCODE | ${formatRouteName(page || "Home")}`;
};
