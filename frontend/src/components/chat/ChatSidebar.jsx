import { memo, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  ChevronRight,
  Hash,
  MessageCircle,
  Pin,
  Plus,
  Search,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import UserAvatar from "@/components/shared/UserAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import StatusIndicator from "@/components/presence/StatusIndicator";
import { useChatStore } from "@/lib/chatStore";
import { cn } from "@/lib/utils";

const getId = (value) => String(value?._id || value?.id || value || "");

const getConversationName = (conversation, currentUserId) => {
  if (conversation.type === "direct") {
    const user = (conversation.participants || []).find(
      (participant) => getId(participant) !== String(currentUserId)
    );
    return user?.name || "Direct message";
  }

  return conversation.name || conversation.projectId?.name || conversation.teamId?.name || "Group chat";
};

const getConversationSubtitle = (conversation, currentUserId) => {
  if (conversation.type === "direct") {
    if (
      ["pending", "requested"].includes(conversation.directStatus) &&
      getId(conversation.createdBy) === String(currentUserId)
    ) {
      return conversation.directStatus === "requested"
        ? "Message request · Waiting for reply"
        : "Message request · Send your first message";
    }
    const user = (conversation.participants || []).find(
      (participant) => getId(participant) !== String(currentUserId)
    );
    return user?.role || user?.email || "Teammate";
  }

  if (conversation.channelType === "project") {
    return "Project channel";
  }

  if (conversation.channelType === "team") {
    return "Team channel";
  }

  return `${conversation.participants?.length || 0} participants`;
};

const ConversationButton = memo(
  ({ conversation, currentUserId, isActive, onlineUsers, onDelete, onSelect }) => {
    const toggleConversationPreference = useChatStore(
      (state) => state.toggleConversationPreference
    );
    const title = getConversationName(conversation, currentUserId);
    const subtitle = getConversationSubtitle(conversation, currentUserId);
    const directUser = (conversation.participants || []).find(
      (participant) => getId(participant) !== String(currentUserId)
    );
    const isOnline =
      conversation.type === "direct" && onlineUsers.includes(getId(directUser));
    const canDelete =
      !["project", "team"].includes(conversation.channelType) &&
      !["pending", "requested"].includes(conversation.directStatus);

    const handleDelete = async (event) => {
      event.stopPropagation();
      const actionLabel = conversation.type === "direct" ? "delete this chat" : "remove this group chat";

      if (!window.confirm(`Are you sure you want to ${actionLabel}?`)) {
        return;
      }

      await onDelete(getId(conversation));
    };

    return (
      <div
        className={cn(
          "group flex w-full items-center gap-3 rounded-[22px] border px-3 py-3 text-left transition-all duration-200",
          isActive
            ? "border-slate-900 bg-slate-950 text-white shadow-[0_16px_36px_-24px_rgba(15,23,42,0.42)]"
            : "border-slate-200 bg-white text-slate-700 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50"
        )}
      >
        <button
          type="button"
          onClick={() => onSelect(getId(conversation))}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <div className="relative shrink-0">
            {conversation.type === "direct" ? (
              <UserAvatar
                user={directUser}
                name={directUser?.name || title}
                className="h-11 w-11 rounded-2xl"
                fallbackClassName="text-xs"
              />
            ) : (
              <span
                className={cn(
                  "flex h-11 w-11 items-center justify-center rounded-2xl border",
                  isActive
                    ? "border-white/30 bg-white/10"
                    : "border-slate-200 bg-slate-100 text-slate-700"
                )}
              >
                {conversation.channelType === "project" ? (
                  <Hash className="h-3.5 w-3.5" />
                ) : (
                  <UsersRound className="h-3.5 w-3.5" />
                )}
              </span>
            )}
            {conversation.type === "direct" ? (
              <StatusIndicator
                userId={getId(directUser)}
                status={isOnline ? "active" : "offline"}
                className="absolute -bottom-0.5 -right-0.5"
              />
            ) : null}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <p className="truncate text-sm font-extrabold">{title}</p>
                {conversation.isPinned ? (
                  <Pin className="h-3 w-3 shrink-0 text-blue-500" />
                ) : null}
              </div>
              {conversation.unreadCount ? (
                <span
                  className={cn(
                    "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-extrabold",
                    isActive
                      ? "bg-white text-slate-950"
                      : "bg-slate-950 text-white"
                  )}
                >
                  {conversation.unreadCount}
                </span>
              ) : null}
            </div>
            <p
              className={cn(
                "mt-0.5 truncate text-xs font-medium",
                isActive ? "text-white/82" : "text-slate-500"
              )}
            >
              {conversation.lastMessage || subtitle}
            </p>
          </div>
        </button>

        {/* Hover Quick Actions */}
        <div className="flex items-center gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
          <button
            type="button"
            title={conversation.isPinned ? "Unpin chat" : "Pin chat"}
            aria-label={conversation.isPinned ? "Unpin chat" : "Pin chat"}
            onClick={(e) => {
              e.stopPropagation();
              toggleConversationPreference(getId(conversation), "isPinned");
            }}
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-full transition hover:bg-blue-500/10 hover:text-blue-600",
              conversation.isPinned
                ? "text-blue-500"
                : isActive
                ? "text-white/80 hover:text-white"
                : "text-slate-400"
            )}
          >
            <Pin className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={conversation.isArchived ? "Unarchive chat" : "Archive chat"}
            aria-label={conversation.isArchived ? "Unarchive chat" : "Archive chat"}
            onClick={(e) => {
              e.stopPropagation();
              toggleConversationPreference(getId(conversation), "isArchived");
            }}
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-full transition hover:bg-slate-200 dark:hover:bg-slate-800",
              conversation.isArchived
                ? "text-blue-500"
                : isActive
                ? "text-white/80 hover:text-white"
                : "text-slate-400"
            )}
          >
            {conversation.isArchived ? (
              <ArchiveRestore className="h-3.5 w-3.5" />
            ) : (
              <Archive className="h-3.5 w-3.5" />
            )}
          </button>
          {canDelete ? (
            <button
              type="button"
              title={conversation.type === "direct" ? "Delete chat" : "Remove group chat"}
              aria-label={conversation.type === "direct" ? "Delete chat" : "Remove group chat"}
              onClick={handleDelete}
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full transition hover:bg-rose-500/10 hover:text-rose-600",
                isActive ? "text-white/80 hover:text-white" : "text-slate-400"
              )}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>
    );
  }
);

ConversationButton.displayName = "ConversationButton";

const Section = ({ title, items, children }) => (
  <section className="space-y-2">
    <div className="flex items-center justify-between px-1">
      <h2 className="text-xs font-extrabold uppercase tracking-[0.18em] text-slate-500">
        {title}
      </h2>
      <span className="text-xs font-bold text-slate-400">{items.length}</span>
    </div>
    <div className="space-y-2">{children}</div>
  </section>
);

const ChatSidebar = memo(
  ({
    activeModule = "chats",
    activeConversationId,
    conversations,
    currentUserId,
    messageRequests = [],
    messageRequestError = "",
    isOpen,
    onlineUsers,
    onClose,
    onCreateDirect,
    onCreateGroup,
    onDelete,
    onAcceptRequest,
    onDeclineRequest,
    onSearch,
    onSelect,
    onSelectModule,
    searchResults,
  }) => {
    const [query, setQuery] = useState("");
    const [activeFilter, setActiveFilter] = useState("all");
    const [isViewingArchived, setIsViewingArchived] = useState(false);
    const [isCreatingGroup, setIsCreatingGroup] = useState(false);
    const [groupName, setGroupName] = useState("");
    const [selectedMembers, setSelectedMembers] = useState([]);
    const [isSubmittingGroup, setIsSubmittingGroup] = useState(false);
    const selectedMemberIds = useMemo(
      () => new Set(selectedMembers.map((member) => getId(member))),
      [selectedMembers]
    );

    useEffect(() => {
      const timer = setTimeout(() => onSearch(query), 260);
      return () => clearTimeout(timer);
    }, [activeModule, onSearch, query]);

    const resetGroupComposer = () => {
      setIsCreatingGroup(false);
      setGroupName("");
      setSelectedMembers([]);
      setQuery("");
    };

    const handleCreateGroup = async (event) => {
      event.preventDefault();

      if (!groupName.trim() || selectedMembers.length < 1) {
        return;
      }

      setIsSubmittingGroup(true);

      try {
        await onCreateGroup({
          name: groupName.trim(),
          participants: selectedMembers.map((member) => getId(member)),
        });
        resetGroupComposer();
      } finally {
        setIsSubmittingGroup(false);
      }
    };

    // Archived conversations
    const archivedConversations = useMemo(
      () => conversations.filter((conversation) => Boolean(conversation.isArchived)),
      [conversations]
    );

    const archivedUnreadCount = useMemo(
      () =>
        archivedConversations.reduce(
          (sum, c) => sum + Number(c.unreadCount || 0),
          0
        ),
      [archivedConversations]
    );

    // Active (non-archived) conversations
    const activeConversations = useMemo(
      () => conversations.filter((conversation) => !conversation.isArchived),
      [conversations]
    );

    // Unread conversations for filter pill
    const unreadConversations = useMemo(
      () => activeConversations.filter((c) => Number(c.unreadCount || 0) > 0),
      [activeConversations]
    );
    const totalUnreadChats = unreadConversations.length;

    // Filtered active conversations based on activeFilter
    const filteredActiveConversations = useMemo(() => {
      if (activeFilter === "unread") {
        return unreadConversations;
      }
      if (activeFilter === "meetings") {
        return activeConversations.filter(
          (c) => c.hasMeetings || c.channelType === "project" || c.type === "group"
        );
      }
      if (activeFilter === "channels") {
        return activeConversations.filter(
          (c) => ["project", "team"].includes(c.channelType) || c.type !== "direct"
        );
      }
      return activeConversations;
    }, [activeConversations, activeFilter, unreadConversations]);

    const pinnedConversations = useMemo(
      () =>
        filteredActiveConversations.filter(
          (conversation) =>
            Boolean(conversation.isPinned) &&
            !["pending", "requested"].includes(conversation.directStatus)
        ),
      [filteredActiveConversations]
    );

    // Unpinned
    const unpinnedConversations = useMemo(
      () =>
        filteredActiveConversations.filter(
          (conversation) =>
            !conversation.isPinned ||
            ["pending", "requested"].includes(conversation.directStatus)
        ),
      [filteredActiveConversations]
    );

    const groupedConversations = useMemo(
      () => ({
        pinned: pinnedConversations,
        outgoingRequests: unpinnedConversations.filter(
          (conversation) =>
            conversation.type === "direct" &&
            ["pending", "requested"].includes(conversation.directStatus) &&
            getId(conversation.createdBy) === String(currentUserId)
        ),
        direct: unpinnedConversations.filter(
          (conversation) =>
            conversation.type === "direct" &&
            !["pending", "requested"].includes(conversation.directStatus)
        ),
        projects: unpinnedConversations.filter(
          (conversation) => conversation.channelType === "project"
        ),
        groups: unpinnedConversations.filter(
          (conversation) =>
            conversation.type !== "direct" && conversation.channelType !== "project"
        ),
      }),
      [currentUserId, pinnedConversations, unpinnedConversations]
    );

    const sidebarContent = (
      <aside className="flex h-full w-full flex-col overflow-hidden border-r border-slate-200 bg-white shadow-none">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-4">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-slate-500">
              Realtime
            </p>
            <h1 className="mt-1 text-xl font-extrabold text-slate-950">Chat</h1>
          </div>
          <div className="flex items-center gap-1">
            <Button
                type="button"
                variant="ghost"
                size="icon"
                title="New group"
                aria-label="New group"
                onClick={() => setIsCreatingGroup((current) => !current)}
              >
                {isCreatingGroup ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={onClose}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {onSelectModule ? (
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-slate-100 px-4 py-2 lg:hidden no-scrollbar">
            {[
              { id: "chats", label: "Chats" },
              { id: "meetings", label: "Meetings" },
              { id: "people", label: "People" },
              { id: "activity", label: "Activity" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectModule(item.id)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1 text-xs font-bold transition",
                  activeModule === item.id
                    ? "bg-gradient-to-r from-blue-500 to-blue-600 text-white shadow-xs"
                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="shrink-0 border-b border-white/60 p-4">
          {isCreatingGroup ? (
            <form className="mb-4 space-y-3" onSubmit={handleCreateGroup}>
              <Input
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                className="bg-white/78"
                maxLength={120}
                placeholder="Group name"
              />
              {selectedMembers.length ? (
                <div className="flex flex-wrap gap-2">
                  {selectedMembers.map((member) => (
                    <button
                      key={getId(member)}
                      type="button"
                    className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800"
                      onClick={() =>
                        setSelectedMembers((current) =>
                          current.filter((item) => getId(item) !== getId(member))
                        )
                      }
                    >
                      <span className="truncate">{member.name}</span>
                      <X className="h-3 w-3 shrink-0" />
                    </button>
                  ))}
                </div>
              ) : null}
              <Button
                type="submit"
                className="h-10 w-full rounded-xl bg-slate-950 text-white hover:bg-slate-800"
                disabled={!groupName.trim() || selectedMembers.length < 1 || isSubmittingGroup}
              >
                <UsersRound className="h-4 w-4" />
                Create group
              </Button>
            </form>
          ) : null}

          <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="bg-white/78 pl-10"
                placeholder={isCreatingGroup ? "Add teammates" : "Search teammates"}
              />
          </div>

          {/* Teams Filter Pills Row */}
          {!isViewingArchived ? (
            <div className="flex items-center gap-1.5 overflow-x-auto pt-3 pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveFilter("all")}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1 text-xs font-bold transition-all",
                  activeFilter === "all"
                    ? "bg-slate-900 text-white shadow-xs dark:bg-slate-100 dark:text-slate-900"
                    : "border border-slate-200/90 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400 dark:hover:bg-slate-800"
                )}
              >
                All
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("unread")}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-all",
                  activeFilter === "unread"
                    ? "bg-slate-900 text-white shadow-xs dark:bg-slate-100 dark:text-slate-900"
                    : "border border-slate-200/90 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400 dark:hover:bg-slate-800"
                )}
              >
                <span>Unread</span>
                {totalUnreadChats > 0 ? (
                  <span
                    className={cn(
                      "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-black",
                      activeFilter === "unread"
                        ? "bg-white text-slate-900 dark:bg-slate-900 dark:text-white"
                        : "bg-blue-600 text-white"
                    )}
                  >
                    {totalUnreadChats}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("meetings")}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1 text-xs font-bold transition-all",
                  activeFilter === "meetings"
                    ? "bg-slate-900 text-white shadow-xs dark:bg-slate-100 dark:text-slate-900"
                    : "border border-slate-200/90 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400 dark:hover:bg-slate-800"
                )}
              >
                Meeting chats
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("channels")}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1 text-xs font-bold transition-all",
                  activeFilter === "channels"
                    ? "bg-slate-900 text-white shadow-xs dark:bg-slate-100 dark:text-slate-900"
                    : "border border-slate-200/90 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400 dark:hover:bg-slate-800"
                )}
              >
                Channels
              </button>
            </div>
          ) : null}
          <AnimatePresence>
            {query.trim().length >= 2 && searchResults.length ? (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="dashboard-scrollbar mt-3 max-h-60 space-y-1 overflow-y-auto rounded-[22px] border border-white/70 bg-white/85 p-2 shadow-lg"
              >
                {searchResults.map((user) => (
                  <button
                    key={getId(user)}
                    type="button"
                    onClick={() => {
                      if (isCreatingGroup) {
                        setSelectedMembers((current) =>
                          selectedMemberIds.has(getId(user))
                            ? current.filter((member) => getId(member) !== getId(user))
                            : [...current, user]
                        );
                        return;
                      }

                      onCreateDirect(getId(user));
                      setQuery("");
                    }}
                    className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-sm transition hover:bg-slate-100"
                  >
                    <span className="relative">
                      <UserAvatar
                        user={user}
                        className="h-9 w-9 rounded-2xl"
                        fallbackClassName="text-xs"
                      />
                      <StatusIndicator userId={getId(user)} className="absolute -bottom-0.5 -right-0.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-slate-800">
                        {user.name}
                      </span>
                      <span className="block truncate text-xs font-medium text-slate-500">
                        {user.role}
                      </span>
                    </span>
                    {isCreatingGroup && selectedMemberIds.has(getId(user)) ? (
                      <Check className="ml-auto h-4 w-4 text-slate-950" />
                    ) : null}
                  </button>
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        <div className="dashboard-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {isViewingArchived ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={() => setIsViewingArchived(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to chats</span>
                </button>
                <span className="text-xs font-bold text-slate-400">
                  {archivedConversations.length} archived
                </span>
              </div>

              <div className="space-y-2">
                {archivedConversations.map((conversation) => (
                  <ConversationButton
                    key={getId(conversation)}
                    conversation={conversation}
                    currentUserId={currentUserId}
                    isActive={activeConversationId === getId(conversation)}
                    onlineUsers={onlineUsers}
                    onDelete={onDelete}
                    onSelect={onSelect}
                  />
                ))}
                {!archivedConversations.length ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
                    No archived chats
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              {/* WhatsApp-Style Top Archived Row */}
              {archivedConversations.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setIsViewingArchived(true)}
                  className="group flex w-full items-center justify-between rounded-2xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-2.5 text-left transition hover:border-slate-300 hover:bg-slate-100/90 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-200/80 text-slate-700 transition group-hover:bg-blue-100 group-hover:text-blue-700 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-blue-950 dark:group-hover:text-blue-400">
                      <Archive className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Archived
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {archivedConversations.length} {archivedConversations.length === 1 ? "chat" : "chats"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {archivedUnreadCount > 0 ? (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white">
                        {archivedUnreadCount}
                      </span>
                    ) : null}
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              ) : null}

              {/* Pinned conversations */}
              {groupedConversations.pinned.length ? (
                <Section title="Pinned" items={groupedConversations.pinned}>
                  {groupedConversations.pinned.map((conversation) => (
                    <ConversationButton
                      key={getId(conversation)}
                      conversation={conversation}
                      currentUserId={currentUserId}
                      isActive={activeConversationId === getId(conversation)}
                      onlineUsers={onlineUsers}
                      onDelete={onDelete}
                      onSelect={onSelect}
                    />
                  ))}
                </Section>
              ) : null}

              {/* Direct Messages */}
              {messageRequestError ? (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {messageRequestError}
                </p>
              ) : null}
              {messageRequests.length ? (
                <Section title="Message Requests" items={messageRequests}>
                  {messageRequests.map((request) => {
                    const sender = request.sender || request.message?.senderId;
                    const messagePreview =
                      request.message?.message ||
                      (request.message?.attachments?.length
                        ? "Sent an attachment"
                        : "Sent a message");
                    return (
                      <article
                        key={request.conversationId}
                        className="rounded-2xl border border-blue-100 bg-blue-50/70 p-3 dark:border-blue-900/50 dark:bg-blue-950/25"
                      >
                        <div className="flex items-center gap-2.5">
                          <UserAvatar
                            user={sender}
                            className="h-9 w-9 rounded-xl"
                            fallbackClassName="text-xs"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                              {sender?.name || "Workspace member"}
                            </p>
                            <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                              {messagePreview}
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 flex-1"
                            onClick={() => onDeclineRequest?.(request.conversationId)}
                          >
                            Decline
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 flex-1"
                            onClick={() => onAcceptRequest?.(request.conversationId)}
                          >
                            <Check className="h-3.5 w-3.5" />
                            Accept
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </Section>
              ) : null}
              {groupedConversations.outgoingRequests.length ? (
                <Section
                  title="Sent Message Requests"
                  items={groupedConversations.outgoingRequests}
                >
                  {groupedConversations.outgoingRequests.map((conversation) => (
                    <ConversationButton
                      key={getId(conversation)}
                      conversation={conversation}
                      currentUserId={currentUserId}
                      isActive={activeConversationId === getId(conversation)}
                      onlineUsers={onlineUsers}
                      onDelete={onDelete}
                      onSelect={onSelect}
                    />
                  ))}
                </Section>
              ) : null}
              {groupedConversations.direct.length ? (
                <Section title="Direct Messages" items={groupedConversations.direct}>
                  {groupedConversations.direct.map((conversation) => (
                    <ConversationButton
                      key={getId(conversation)}
                      conversation={conversation}
                      currentUserId={currentUserId}
                      isActive={activeConversationId === getId(conversation)}
                      onlineUsers={onlineUsers}
                      onDelete={onDelete}
                      onSelect={onSelect}
                    />
                  ))}
                </Section>
              ) : null}

              {/* Project Teams */}
              {groupedConversations.projects.length ? (
                <Section title="Project Teams" items={groupedConversations.projects}>
                  {groupedConversations.projects.map((conversation) => (
                    <ConversationButton
                      key={getId(conversation)}
                      conversation={conversation}
                      currentUserId={currentUserId}
                      isActive={activeConversationId === getId(conversation)}
                      onlineUsers={onlineUsers}
                      onDelete={onDelete}
                      onSelect={onSelect}
                    />
                  ))}
                </Section>
              ) : null}

              {/* Group Channels */}
              {groupedConversations.groups.length ? (
                <Section title="Group Channels" items={groupedConversations.groups}>
                  {groupedConversations.groups.map((conversation) => (
                    <ConversationButton
                      key={getId(conversation)}
                      conversation={conversation}
                      currentUserId={currentUserId}
                      isActive={activeConversationId === getId(conversation)}
                      onlineUsers={onlineUsers}
                      onDelete={onDelete}
                      onSelect={onSelect}
                    />
                  ))}
                </Section>
              ) : null}

              {!activeConversations.length && !messageRequests.length ? (
                <div className="rounded-[24px] border border-white/70 bg-white/58 px-4 py-8 text-center dark:border-slate-800 dark:bg-slate-900/50">
                  <MessageCircle className="mx-auto h-8 w-8 text-slate-700 dark:text-slate-400" />
                  <p className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-200">
                    No conversations yet
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                    Search for a teammate to start a direct chat.
                  </p>
                </div>
              ) : activeConversations.length > 0 && !filteredActiveConversations.length ? (
                <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  No {activeFilter} conversations found
                </div>
              ) : null}
            </>
          )}
        </div>
      </aside>
    );

    return (
      <>
        <div className="hidden h-full w-[380px] shrink-0 lg:block">{sidebarContent}</div>
        <AnimatePresence>
          {isOpen ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-slate-950/30 p-3 backdrop-blur-sm lg:hidden"
              onClick={onClose}
            >
              <motion.div
                initial={{ x: -24, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -24, opacity: 0 }}
                className="h-full max-w-[360px]"
                onClick={(event) => event.stopPropagation()}
              >
                {sidebarContent}
              </motion.div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </>
    );
  }
);

ChatSidebar.displayName = "ChatSidebar";

export default ChatSidebar;
