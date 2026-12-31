import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Copy,
  Hash,
  Mail,
  MessageCircle,
  Phone,
  Search,
  Sparkles,
  UsersRound,
  Video,
  X,
} from "lucide-react";
import StatusIndicator from "@/components/presence/StatusIndicator";
import EmptyState from "@/components/shared/EmptyState";
import UserAvatar from "@/components/shared/UserAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchTeams, fetchUsers } from "@/lib/api";
import { cn } from "@/lib/utils";
import { getWorkspaceScope } from "@/lib/workspace";

const getId = (value) => String(value?._id || value?.id || value || "");

const ROLE_BADGE_MAP = {
  admin:
    "border-violet-200/80 bg-violet-50 text-violet-700 dark:border-violet-800/60 dark:bg-violet-950/40 dark:text-violet-300",
  "team lead":
    "border-indigo-200/80 bg-indigo-50 text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300",
  "q/a lead":
    "border-amber-200/80 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300",
  developer:
    "border-blue-200/80 bg-blue-50 text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-300",
  tester:
    "border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300",
};

const getRoleBadgeClass = (role) =>
  ROLE_BADGE_MAP[String(role || "").trim().toLowerCase()] ||
  "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";

const getChannelTitle = (conversation) =>
  conversation?.name ||
  conversation?.projectId?.name ||
  conversation?.teamId?.name ||
  "Group chat";

const ChatPeoplePanel = ({
  activeCall,
  callPresence = {},
  conversations = [],
  currentUser,
  onlineUsers = [],
  onBackToChats,
  onCreateDirect,
  onOpenConversation,
  onStartCall,
}) => {
  const currentUserId = getId(currentUser);
  const workspaceScope = getWorkspaceScope(currentUser);
  const [search, setSearch] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("all");
  const [selectedPersonId, setSelectedPersonId] = useState("");
  const [busyActionKey, setBusyActionKey] = useState("");
  const [copiedEmailId, setCopiedEmailId] = useState("");

  const { data: workspaceUsers = [], isLoading: isLoadingUsers } = useQuery({
    queryKey: ["chat-people-users", workspaceScope],
    queryFn: fetchUsers,
    enabled: Boolean(currentUserId),
    staleTime: 60 * 1000,
  });

  const { data: workspaceTeams = [] } = useQuery({
    queryKey: ["chat-people-teams", workspaceScope],
    queryFn: () => fetchTeams(workspaceScope),
    enabled: Boolean(currentUserId),
    staleTime: 60 * 1000,
  });

  const onlineUserSet = useMemo(
    () => new Set(onlineUsers.map((id) => String(id))),
    [onlineUsers]
  );

  // Merge directory users with any participants visible in conversations as fallback
  const people = useMemo(() => {
    const userMap = new Map();

    const registerUser = (rawUser) => {
      const id = getId(rawUser);
      if (!id || id === currentUserId) return;
      const existing = userMap.get(id) || {};
      userMap.set(id, {
        ...existing,
        ...rawUser,
        _id: id,
        name: rawUser?.name || existing.name || "Teammate",
        email: rawUser?.email || existing.email || "",
        role: rawUser?.role || existing.role || "Member",
        designation: rawUser?.designation || existing.designation || "",
        avatarUrl: rawUser?.avatarUrl || existing.avatarUrl || "",
      });
    };

    workspaceUsers.forEach(registerUser);
    conversations.forEach((conversation) => {
      (conversation.participants || []).forEach(registerUser);
    });

    // Index direct conversations, shared group channels, and PLUXCODE squads
    const directByUserId = new Map();
    const sharedChannelsByUserId = new Map();

    conversations.forEach((conversation) => {
      const participantIds = (conversation.participants || []).map(getId);
      if (conversation.type === "direct") {
        const otherId = participantIds.find((id) => id && id !== currentUserId);
        if (otherId) {
          directByUserId.set(otherId, conversation);
        }
        return;
      }

      participantIds.forEach((id) => {
        if (!id || id === currentUserId) return;
        const list = sharedChannelsByUserId.get(id) || [];
        list.push(conversation);
        sharedChannelsByUserId.set(id, list);
      });
    });

    const teamsByUserId = new Map();
    workspaceTeams.forEach((team) => {
      const teamId = getId(team);
      const leadId = getId(team.lead);
      const addTeamForUser = (userId, isLead = false) => {
        if (!userId || userId === currentUserId) return;
        const list = teamsByUserId.get(userId) || [];
        if (!list.some((item) => item.id === teamId)) {
          list.push({ id: teamId, name: team.name || "Team", isLead });
        }
        teamsByUserId.set(userId, list);
      };

      if (leadId) addTeamForUser(leadId, true);
      (team.members || []).forEach((member) => {
        const memberId = getId(member);
        addTeamForUser(memberId, memberId === leadId);
      });
    });

    return Array.from(userMap.values())
      .map((person) => {
        const id = person._id;
        const directConversation = directByUserId.get(id) || null;
        const callStatus = callPresence[id] || "";
        const isInCall = callStatus === "in-call" || callStatus === "in-group-call";
        const isOnline = onlineUserSet.has(id) || isInCall;
        const isPinned = Boolean(directConversation?.isPinned);

        return {
          ...person,
          directConversation,
          sharedChannels: sharedChannelsByUserId.get(id) || [],
          teams: teamsByUserId.get(id) || [],
          isOnline,
          isInCall,
          presenceStatus: isInCall ? callStatus : isOnline ? "active" : "offline",
          isPinned,
        };
      })
      .sort((left, right) => {
        if (left.isPinned !== right.isPinned) return left.isPinned ? -1 : 1;
        if (left.isOnline !== right.isOnline) return left.isOnline ? -1 : 1;
        return String(left.name).localeCompare(String(right.name));
      });
  }, [callPresence, conversations, currentUserId, onlineUserSet, workspaceTeams, workspaceUsers]);

  const roleFilters = useMemo(() => {
    const roles = new Set();
    people.forEach((person) => {
      if (person.role) roles.add(person.role);
    });
    return Array.from(roles).sort((a, b) => a.localeCompare(b));
  }, [people]);

  const onlineCount = useMemo(
    () => people.filter((person) => person.isOnline).length,
    [people]
  );

  const pinnedCount = useMemo(
    () => people.filter((person) => person.isPinned).length,
    [people]
  );

  const visiblePeople = useMemo(() => {
    const needle = search.trim().toLowerCase();

    return people.filter((person) => {
      if (selectedFilter === "online" && !person.isOnline) return false;
      if (selectedFilter === "pinned" && !person.isPinned) return false;
      if (
        !["all", "online", "pinned"].includes(selectedFilter) &&
        String(person.role || "").toLowerCase() !== selectedFilter.toLowerCase()
      ) {
        return false;
      }

      if (!needle) return true;
      const haystack = [
        person.name,
        person.email,
        person.role,
        person.designation,
        ...person.teams.map((team) => team.name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [people, search, selectedFilter]);

  const selectedPerson = useMemo(
    () =>
      visiblePeople.find((person) => person._id === selectedPersonId) || null,
    [selectedPersonId, visiblePeople]
  );

  const currentUserInCall =
    Boolean(activeCall) || callPresence[currentUserId] === "in-call";

  const handleOpenChat = async (person) => {
    if (!person || busyActionKey) return;
    setBusyActionKey(`chat:${person._id}`);
    try {
      if (person.directConversation) {
        await onOpenConversation?.(getId(person.directConversation));
        return;
      }
      const conversation = await onCreateDirect?.(person._id, { activate: true });
      if (conversation) {
        await onOpenConversation?.(getId(conversation));
      }
    } finally {
      setBusyActionKey("");
    }
  };

  const handleQuickCall = async (person, callType) => {
    if (
      !person ||
      busyActionKey ||
      currentUserInCall ||
      ["pending", "requested"].includes(person.directConversation?.directStatus)
    ) return;
    setBusyActionKey(`${callType}:${person._id}`);
    try {
      const conversation =
        person.directConversation ||
        (await onCreateDirect?.(person._id, { activate: false }));
      if (conversation) {
        await onStartCall?.({ conversation, callType });
      }
    } finally {
      setBusyActionKey("");
    }
  };

  const handleCopyEmail = async (person) => {
    if (!person?.email || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(person.email);
      setCopiedEmailId(person._id);
      window.setTimeout(() => {
        setCopiedEmailId((current) => (current === person._id ? "" : current));
      }, 1800);
    } catch {
      // Ignore clipboard permission denials.
    }
  };

  return (
    <section className="flex h-full flex-1 overflow-hidden rounded-[28px] border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* PLUXCODE People Header */}
        <div className="border-b border-slate-200 bg-white/88 px-5 py-4 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-start gap-3">
              {onBackToChats ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-0.5 lg:hidden"
                  onClick={onBackToChats}
                  aria-label="Back to chats"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
              ) : null}
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-xl font-extrabold text-slate-950 dark:text-slate-100">
                    People
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full border border-blue-200/80 bg-blue-50/90 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-300">
                    <Sparkles className="h-3 w-3" />
                    Workspace Directory
                  </span>
                </div>
                <p className="mt-1 text-sm font-medium text-slate-500 dark:text-slate-400">
                  Browse teammates by role or squad, see live presence, and jump straight into a chat or call.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start xl:self-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 px-3 py-1 text-xs font-bold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {onlineCount} online
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <UsersRound className="h-3.5 w-3.5 text-slate-500" />
                {people.length} {people.length === 1 ? "person" : "people"}
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 xl:flex-row xl:items-center">
            <div className="relative w-full shrink-0 xl:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className={cn("pl-10", search && "pr-9")}
                placeholder="Search by name, role, email, or team"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  aria-label="Clear people search"
                  title="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              {[
                { id: "all", label: `All (${people.length})` },
                { id: "online", label: `Online (${onlineCount})` },
                { id: "pinned", label: `Pinned (${pinnedCount})` },
                ...roleFilters.map((role) => ({ id: role, label: role })),
              ].map((filter) => {
                const isActive = selectedFilter === filter.id;
                return (
                  <Button
                    key={filter.id}
                    type="button"
                    variant={isActive ? "default" : "outline"}
                    size="sm"
                    className={cn(
                      "rounded-full text-xs font-bold",
                      isActive
                        ? "bg-gradient-to-r from-blue-500 to-blue-600 text-white shadow-sm hover:from-blue-600 hover:to-blue-700"
                        : "border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    )}
                    onClick={() => setSelectedFilter(filter.id)}
                  >
                    {filter.label}
                  </Button>
                );
              })}
            </div>
          </div>
        </div>

        {/* People Directory Grid */}
        <div className="dashboard-scrollbar min-h-0 flex-1 overflow-y-auto bg-slate-50 p-5 dark:bg-slate-950/60">
          {isLoadingUsers && !people.length ? (
            <div className="grid gap-3.5 md:grid-cols-2">
              {[1, 2, 3, 4, 5, 6].map((item) => (
                <Skeleton key={item} className="h-36 w-full rounded-[24px]" />
              ))}
            </div>
          ) : visiblePeople.length ? (
            <div
              className={cn(
                "grid gap-3.5 md:grid-cols-2",
                !selectedPerson && "xl:grid-cols-3"
              )}
            >
              <AnimatePresence initial={false}>
                {visiblePeople.map((person) => {
                  const isSelected = selectedPerson?._id === person._id;
                  const isBusy = busyActionKey.endsWith(`:${person._id}`);

                  return (
                    <motion.article
                      key={person._id}
                      layout
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.97 }}
                      transition={{ duration: 0.18, ease: "easeOut" }}
                      onClick={() => setSelectedPersonId(person._id)}
                      className={cn(
                        "group cursor-pointer rounded-[24px] border bg-white p-4 transition-all duration-200 dark:bg-slate-900",
                        isSelected
                          ? "border-blue-500 ring-2 ring-blue-500/15 shadow-[0_20px_48px_-32px_rgba(37,99,235,0.45)] dark:border-blue-500"
                          : "border-slate-200/90 shadow-[0_18px_40px_-34px_rgba(15,23,42,0.18)] hover:-translate-y-0.5 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700"
                      )}
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="relative shrink-0">
                          <UserAvatar
                            user={person}
                            name={person.name}
                            className="h-12 w-12 rounded-2xl border border-slate-200/80 dark:border-slate-700"
                            fallbackClassName="text-sm"
                          />
                          <StatusIndicator
                            userId={person._id}
                            status={person.presenceStatus}
                            className="absolute -bottom-0.5 -right-0.5"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-100">
                              {person.name}
                            </p>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold",
                                getRoleBadgeClass(person.role)
                              )}
                            >
                              {person.role}
                            </span>
                            {person.designation ? (
                              <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                                {person.designation}
                              </span>
                            ) : null}
                          </div>

                          {person.email ? (
                            <p className="mt-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
                              {person.email}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {/* Teams & Quick Actions Row */}
                      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <div className="flex min-w-0 flex-wrap items-center gap-1">
                          {person.teams.slice(0, 2).map((team) => (
                            <span
                              key={team.id}
                              className="inline-flex max-w-[110px] items-center truncate rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {team.name}
                            </span>
                          ))}
                          {person.teams.length > 2 ? (
                            <span className="text-[11px] font-bold text-slate-400">
                              +{person.teams.length - 2}
                            </span>
                          ) : null}
                          {!person.teams.length ? (
                            <span className="text-[11px] font-medium text-slate-400">
                              {person.isInCall
                                ? "In a call"
                                : person.isOnline
                                ? "Available now"
                                : "Offline"}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isBusy}
                            onClick={(event) => {
                              event.stopPropagation();
                              handleOpenChat(person);
                            }}
                            className="h-8 gap-1.5 rounded-xl bg-blue-50 px-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"
                            title={`Chat with ${person.name}`}
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>Chat</span>
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={
                              isBusy ||
                              currentUserInCall ||
                              ["pending", "requested"].includes(person.directConversation?.directStatus)
                            }
                            onClick={(event) => {
                              event.stopPropagation();
                              handleQuickCall(person, "audio");
                            }}
                            className="h-8 w-8 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                            title={`Audio call ${person.name}`}
                            aria-label={`Audio call ${person.name}`}
                          >
                            <Phone className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={
                              isBusy ||
                              currentUserInCall ||
                              ["pending", "requested"].includes(person.directConversation?.directStatus)
                            }
                            onClick={(event) => {
                              event.stopPropagation();
                              handleQuickCall(person, "video");
                            }}
                            className="h-8 w-8 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                            title={`Video call ${person.name}`}
                            aria-label={`Video call ${person.name}`}
                          >
                            <Video className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </AnimatePresence>
            </div>
          ) : (
            <EmptyState
              icon={<UsersRound className="h-6 w-6" />}
              title="No matching people found"
              description="Try another name, role, or filter to find your teammates."
              action={
                <Button
                  type="button"
                  className="bg-gradient-to-r from-blue-500 to-blue-600 text-white shadow-sm hover:from-blue-600 hover:to-blue-700"
                  onClick={() => {
                    setSearch("");
                    setSelectedFilter("all");
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          )}
        </div>
      </div>

      {/* PLUXCODE Contact Spotlight Sidebar (Teams People detail pane) */}
      {selectedPerson ? (
        <aside className="dashboard-scrollbar hidden w-[340px] shrink-0 flex-col overflow-y-auto border-l border-slate-200 bg-white p-5 xl:flex dark:border-slate-800 dark:bg-slate-900">
          <div className="flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setSelectedPersonId("")}
              className="h-8 w-8 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Close profile panel"
              title="Close profile"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="-mt-2 flex flex-col items-center text-center">
            <div className="relative">
              <UserAvatar
                user={selectedPerson}
                name={selectedPerson.name}
                className="h-20 w-20 rounded-[26px] border border-slate-200 shadow-sm dark:border-slate-700"
                fallbackClassName="text-xl"
              />
              <StatusIndicator
                userId={selectedPerson._id}
                status={selectedPerson.presenceStatus}
                className="absolute -bottom-0.5 -right-0.5"
              />
            </div>

            <h2 className="mt-4 text-lg font-extrabold text-slate-950 dark:text-slate-100">
              {selectedPerson.name}
            </h2>

            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold",
                  getRoleBadgeClass(selectedPerson.role)
                )}
              >
                {selectedPerson.role}
              </span>
              <StatusIndicator
                userId={selectedPerson._id}
                status={selectedPerson.presenceStatus}
                showLabel
              />
            </div>

            {selectedPerson.designation ? (
              <p className="mt-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                {selectedPerson.designation}
              </p>
            ) : null}
          </div>

          {/* Primary Actions */}
          <div className="mt-5 space-y-2.5">
            <Button
              type="button"
              disabled={busyActionKey.endsWith(`:${selectedPerson._id}`)}
              onClick={() => handleOpenChat(selectedPerson)}
              className="h-10 w-full rounded-xl bg-gradient-to-r from-blue-500 to-blue-600 font-bold text-white shadow-sm hover:from-blue-600 hover:to-blue-700"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Send Message</span>
            </Button>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={
                  busyActionKey.endsWith(`:${selectedPerson._id}`) ||
                  currentUserInCall ||
                  ["pending", "requested"].includes(selectedPerson.directConversation?.directStatus)
                }
                onClick={() => handleQuickCall(selectedPerson, "audio")}
                className="h-9 rounded-xl font-semibold"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>Audio Call</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={
                  busyActionKey.endsWith(`:${selectedPerson._id}`) ||
                  currentUserInCall ||
                  ["pending", "requested"].includes(selectedPerson.directConversation?.directStatus)
                }
                onClick={() => handleQuickCall(selectedPerson, "video")}
                className="h-9 rounded-xl font-semibold"
              >
                <Video className="h-3.5 w-3.5" />
                <span>Video Call</span>
              </Button>
            </div>
          </div>

          {/* Contact Email */}
          {selectedPerson.email ? (
            <div className="mt-6 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Contact
              </p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">{selectedPerson.email}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyEmail(selectedPerson)}
                  className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-white hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  title="Copy email"
                  aria-label="Copy email"
                >
                  {copiedEmailId === selectedPerson._id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          ) : null}

          {/* PLUXCODE Teams */}
          <div className="mt-5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Teams & Squads ({selectedPerson.teams.length})
            </p>
            {selectedPerson.teams.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedPerson.teams.map((team) => (
                  <span
                    key={team.id}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <UsersRound className="h-3 w-3 text-blue-500" />
                    <span>{team.name}</span>
                    {team.isLead ? (
                      <span className="rounded bg-blue-100 px-1 text-[10px] text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        Lead
                      </span>
                    ) : null}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No squad memberships listed.
              </p>
            )}
          </div>

          {/* Mutual Channels / Shared Groups */}
          <div className="mt-5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Shared Channels ({selectedPerson.sharedChannels.length})
            </p>
            {selectedPerson.sharedChannels.length ? (
              <div className="mt-2 space-y-1.5">
                {selectedPerson.sharedChannels.slice(0, 6).map((channel) => (
                  <button
                    key={getId(channel)}
                    type="button"
                    onClick={() => onOpenConversation?.(getId(channel))}
                    className="flex w-full items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3 py-2 text-left text-xs font-bold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:border-blue-800 dark:hover:bg-blue-950/40"
                  >
                    <Hash className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{getChannelTitle(channel)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No shared group channels yet.
              </p>
            )}
          </div>
        </aside>
      ) : null}
    </section>
  );
};

export default ChatPeoplePanel;
