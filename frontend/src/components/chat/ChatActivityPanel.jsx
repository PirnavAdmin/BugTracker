import { useMemo, useState } from "react";
import { AtSign, Bell, LoaderCircle, MessageCircle, Smile } from "lucide-react";
import { cn } from "@/lib/utils";

const formatActivityDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
};

const FILTERS = [
  { id: "all", label: "All" },
  { id: "mention", label: "Mentions" },
  { id: "reaction", label: "Reactions" },
];

const ChatActivityPanel = ({ activities = [], isLoading = false, error = "", onSelect, selectedActivityId }) => {
  const [filter, setFilter] = useState("all");
  const visibleActivities = useMemo(
    () => activities.filter((activity) => filter === "all" || activity.type === filter),
    [activities, filter]
  );

  return (
    <section className="flex h-full min-h-0 w-full shrink-0 flex-col border-r border-slate-200 bg-white lg:w-[350px] xl:w-[390px] dark:border-slate-800 dark:bg-slate-950">
      <header className="border-b border-slate-200 px-5 pb-4 pt-5 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Activity</h1>
        </div>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Reactions and mentions from your chats</p>
        <div className="mt-4 flex gap-2" role="tablist" aria-label="Activity filters">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                filter === item.id
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {isLoading && !activities.length ? (
          <div className="flex h-40 items-center justify-center text-slate-400" aria-label="Loading activity">
            <LoaderCircle className="h-5 w-5 animate-spin" />
          </div>
        ) : error && !activities.length ? (
          <div className="flex h-56 items-center justify-center px-6 text-center text-sm text-rose-600" role="alert">
            {error}
          </div>
        ) : visibleActivities.length ? (
          <div className="space-y-1">
            {visibleActivities.map((activity) => {
              const isMention = activity.type === "mention";
              const Icon = isMention ? AtSign : Smile;
              return (
                <button
                  key={activity.id}
                  type="button"
                  onClick={() => onSelect?.(activity)}
                  className={cn(
                    "flex w-full gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-slate-100 dark:hover:bg-slate-900",
                    selectedActivityId === activity.id && "bg-blue-50 dark:bg-blue-950/40"
                  )}
                >
                  <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700 dark:bg-blue-900 dark:text-blue-200">
                    {activity.actorAvatar ? (
                      <img src={activity.actorAvatar} alt="" className="h-full w-full rounded-full object-cover" />
                    ) : String(activity.actorName || "?").split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}
                    <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-white text-sm dark:border-slate-950 dark:bg-slate-950">
                      {isMention ? <Icon className="h-3 w-3 text-blue-600" /> : activity.emoji || <Icon className="h-3 w-3 text-amber-500" />}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 text-sm leading-5 text-slate-800 dark:text-slate-100">
                        <strong>{activity.actorName || "A teammate"}</strong>{" "}
                        {isMention ? "mentioned you" : "reacted to your message"}
                      </span>
                      <time className="shrink-0 text-[11px] text-slate-400">{formatActivityDate(activity.createdAt)}</time>
                    </span>
                    <span className="mt-1 block truncate text-sm text-slate-600 dark:text-slate-300">{activity.messagePreview || "Attachment"}</span>
                    <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-400">
                      <MessageCircle className="h-3 w-3" />
                      <span className="truncate">{activity.conversationName || "Chat"}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex h-56 flex-col items-center justify-center px-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300">
              <Bell className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Nothing new here</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Mentions and reactions to your messages will show up here.</p>
          </div>
        )}
      </div>
    </section>
  );
};

export default ChatActivityPanel;
