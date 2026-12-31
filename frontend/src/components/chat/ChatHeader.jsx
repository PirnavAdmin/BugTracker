import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ChevronDown,
  ChevronUp,
  Video,
  Check,
  CirclePlus,
  Hash,
  ImageIcon,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Phone,
  PhoneOff,
  Pencil,
  Plus,
  FileText,
  Pin,
  Search,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import ChatActionsMenu from "@/components/chat/ChatActionsMenu";
import UserAvatar from "@/components/shared/UserAvatar";
import ChatPresenceIndicator, { PresentationIndicator } from "@/components/chat/ChatPresenceIndicator";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCall } from "@/components/chat/CallProvider";
import { searchChatUsers } from "@/lib/api";
import { useChatStore } from "@/lib/chatStore";
import { cn } from "@/lib/utils";

const getId = (value) => String(value?._id || value?.id || value || "");

const getConversationName = (conversation, currentUserId) => {
  if (!conversation) {
    return "Chat";
  }

  if (conversation.type === "direct") {
    const teammate = (conversation.participants || []).find(
      (participant) => getId(participant) !== String(currentUserId)
    );
    return teammate?.name || "Direct message";
  }

  return conversation.name || conversation.projectId?.name || conversation.teamId?.name || "Group chat";
};

const ChatHeader = memo(
  ({
    conversation,
    currentUserId,
    activeTab = "chat",
    onChangeTab,
    nextMeeting,
    onlineUsers,
    onJoinMeeting,
    onOpenMeetingDialog,
    onToggleConversationPreference,
    onToggleSidebar,
    isSearchOpen = false,
    setIsSearchOpen,
    searchQuery = "",
    onSearchChange,
    onSearchPrev,
    onSearchNext,
    searchMatchIndex = 0,
    searchMatchTotal = 0,
  }) => {
    const { activeCall, callPresence, presentingUsers, channelCalls, joinCall, startCall, canAdminEndGroupCallForAll, endGroupCallForAll } = useCall();
    const renameConversation = useChatStore((state) => state.renameConversation);
    const [renameDialog, setRenameDialog] = useState(null);
    const [renameDraft, setRenameDraft] = useState("");
    const [renameError, setRenameError] = useState("");
    const [isRenaming, setIsRenaming] = useState(false);
    const renamePendingRef = useRef(false);
    const canRename = conversation?.type === "group" && conversation?.canRename === true;
    const handleRename = async (event) => {
      event.preventDefault();
      if (!renameDialog || !canRename || renamePendingRef.current) return;
      const name = renameDraft.trim();
      if (!name || name.length > 120) {
        setRenameError("Chat name must contain 1 to 120 characters");
        return;
      }
      renamePendingRef.current = true;
      setIsRenaming(true);
      setRenameError("");
      try {
        await renameConversation(renameDialog.id, name);
        setRenameDialog(null);
      } catch (error) {
        setRenameError(error?.response?.data?.message || error?.message || "Unable to rename chat. Please try again.");
      } finally {
        renamePendingRef.current = false;
        setIsRenaming(false);
      }
    };
    const addParticipantsToConversation = useChatStore(
      (state) => state.addParticipantsToConversation
    );
    const removeParticipantFromConversation = useChatStore(
      (state) => state.removeParticipantFromConversation
    );
    const clearConversationHistory = useChatStore((state) => state.clearConversationHistory);
    const isClearing = useChatStore((state) => Boolean(state.clearingByConversation[getId(conversation)]));
    const hasVisibleHistory = useChatStore((state) => Boolean(
      state.messagesByConversation[getId(conversation)]?.some((message) => !message.pending) || conversation?.lastMessageAt));
    const [clearDialogConversation, setClearDialogConversation] = useState(null);
    const [clearError, setClearError] = useState("");
    const canClear = Boolean(currentUserId && conversation &&
      conversation.participants?.some((participant) => getId(participant) === String(currentUserId)) && hasVisibleHistory);
    const handleClear = async () => {
      if (!clearDialogConversation || isClearing) return;
      setClearError("");
      try {
        if (await clearConversationHistory(clearDialogConversation)) setClearDialogConversation(null);
      } catch (error) {
        setClearError(error?.response?.data?.message || error?.message || "Unable to clear conversation. Please try again.");
      }
    };
    const [isParticipantsOpen, setIsParticipantsOpen] = useState(false);
    const [isAddingParticipantsOpen, setIsAddingParticipantsOpen] = useState(false);
    const participantsTriggerRef = useRef(null);
    const participantsPanelRef = useRef(null);
    const [isMeetMenuOpen, setIsMeetMenuOpen] = useState(false);
    const meetTriggerRef = useRef(null);
    const [participantQuery, setParticipantQuery] = useState("");
    const [participantResults, setParticipantResults] = useState([]);
    const [selectedParticipantIds, setSelectedParticipantIds] = useState([]);
    const [isSearchingParticipants, setIsSearchingParticipants] = useState(false);
    const [isSavingParticipants, setIsSavingParticipants] = useState(false);
    const [removingParticipantId, setRemovingParticipantId] = useState("");
    const [participantActionError, setParticipantActionError] = useState("");
    const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);
    const actionsTriggerRef = useRef(null);
    const actionsInitialFocusRef = useRef("first");
    const participants = conversation?.participants || [];
    const title = getConversationName(conversation, currentUserId);
    const directUser = participants.find(
      (participant) => getId(participant) !== String(currentUserId)
    );
    const isOnline =
      conversation?.type === "direct" && onlineUsers.includes(getId(directUser));
    const currentUserPresence = callPresence[String(currentUserId)] || "";
    const isDirectCallAvailable =
      conversation?.type === "direct" &&
      directUser &&
      !["pending", "requested"].includes(conversation.directStatus) &&
      !activeCall &&
      currentUserPresence !== "in-call";
    const activeChannelCall = channelCalls[getId(conversation)] || null;
    const isJoiningActiveCall = Boolean(activeChannelCall && !activeCall);
    const groupJoinedCount = activeChannelCall?.activeParticipantIds?.length || 0;
    const presentingParticipants = participants.filter((participant) =>
      presentingUsers[getId(participant)] &&
      activeChannelCall?.activeParticipantIds?.some((id) => getId(id) === getId(participant))
    );
    const isGroupCallAvailable =
      conversation?.type !== "direct" && conversation && !activeCall && !activeChannelCall;
    const canManageParticipants =
      conversation?.type === "group" && conversation?.channelType === "custom";
    const isPinned = Boolean(conversation?.isPinned);
    const isArchived = Boolean(conversation?.isArchived);
    const participantIds = useMemo(
      () => new Set(participants.map((participant) => getId(participant))),
      [participants]
    );
    const availableParticipantResults = useMemo(
      () =>
        participantResults.filter(
          (user) =>
            getId(user) &&
            !participantIds.has(getId(user)) &&
            getId(user) !== String(currentUserId)
        ),
      [currentUserId, participantIds, participantResults]
    );
    const handleTogglePreference = (field) => {
      if (!conversation || !onToggleConversationPreference) {
        return;
      }

      onToggleConversationPreference(field);
      setIsActionsMenuOpen(false);
      actionsTriggerRef.current?.focus({ preventScroll: true });
    };

    const handleToggleActionsMenu = () => {
      actionsInitialFocusRef.current = "first";
      setIsActionsMenuOpen((current) => !current);
    };

    useEffect(() => {
      setIsActionsMenuOpen(false);
      setIsParticipantsOpen(false);
      setIsAddingParticipantsOpen(false);
      setRenameDialog(null);
      setRenameError("");
      setClearDialogConversation(null);
      setClearError("");
    }, [conversation?._id]);

    useEffect(() => {
      if (!isParticipantsOpen) return undefined;

      const handlePointerDown = (event) => {
        if (
          participantsPanelRef.current?.contains(event.target) ||
          participantsTriggerRef.current?.contains(event.target)
        ) return;
        setIsParticipantsOpen(false);
        setIsAddingParticipantsOpen(false);
      };
      const handleKeyDown = (event) => {
        if (event.key === "Escape") {
          setIsParticipantsOpen(false);
          setIsAddingParticipantsOpen(false);
          participantsTriggerRef.current?.focus({ preventScroll: true });
        }
      };

      document.addEventListener("pointerdown", handlePointerDown);
      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.removeEventListener("pointerdown", handlePointerDown);
        document.removeEventListener("keydown", handleKeyDown);
      };
    }, [isParticipantsOpen]);

    useEffect(() => {
      if (!isParticipantsOpen) {
        setParticipantQuery("");
        setParticipantResults([]);
        setSelectedParticipantIds([]);
        setParticipantActionError("");
        setIsSearchingParticipants(false);
        return undefined;
      }

      if (!canManageParticipants) {
        return undefined;
      }

      const normalizedQuery = participantQuery.trim();
      if (normalizedQuery.length < 2) {
        setParticipantResults([]);
        setIsSearchingParticipants(false);
        return undefined;
      }

      let isActive = true;
      setIsSearchingParticipants(true);
      const timeoutId = window.setTimeout(async () => {
        try {
          const users = await searchChatUsers(normalizedQuery);
          if (isActive) {
            setParticipantResults(users);
            setParticipantActionError("");
          }
        } catch (error) {
          if (isActive) {
            setParticipantActionError(
              error?.response?.data?.message || error?.message || "Unable to search participants."
            );
            setParticipantResults([]);
          }
        } finally {
          if (isActive) {
            setIsSearchingParticipants(false);
          }
        }
      }, 250);

      return () => {
        isActive = false;
        window.clearTimeout(timeoutId);
      };
    }, [canManageParticipants, isParticipantsOpen, participantQuery]);

    const toggleParticipantSelection = (userId) => {
      setSelectedParticipantIds((current) =>
        current.includes(userId)
          ? current.filter((item) => item !== userId)
          : [...current, userId]
      );
    };

    const handleAddParticipants = async () => {
      if (!canManageParticipants || !selectedParticipantIds.length) {
        return;
      }

      setIsSavingParticipants(true);
      setParticipantActionError("");
      try {
        await addParticipantsToConversation(getId(conversation), selectedParticipantIds);
        setSelectedParticipantIds([]);
        setParticipantQuery("");
        setParticipantResults([]);
        setIsAddingParticipantsOpen(false);
      } catch (error) {
        setParticipantActionError(
          error?.response?.data?.message || error?.message || "Unable to add participants."
        );
      } finally {
        setIsSavingParticipants(false);
      }
    };

    const handleRemoveParticipant = async (participantId) => {
      if (!canManageParticipants || !participantId || participantId === String(currentUserId)) {
        return;
      }

      setRemovingParticipantId(participantId);
      setParticipantActionError("");
      try {
        await removeParticipantFromConversation(getId(conversation), participantId);
      } catch (error) {
        setParticipantActionError(
          error?.response?.data?.message || error?.message || "Unable to remove participant."
        );
      } finally {
        setRemovingParticipantId("");
      }
    };

    return (
      <header className="relative z-20 flex min-h-[86px] shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 bg-white/88 px-3 py-3 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/90 sm:px-5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={onToggleSidebar}
        >
          <Menu className="h-4 w-4" />
        </Button>

        {conversation?.type === "direct" ? (
          <UserAvatar
            user={directUser}
            name={directUser?.name || title}
            className="h-11 w-11 shrink-0 rounded-2xl border border-white/70 shadow-sm dark:border-slate-700"
          />
        ) : (
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-slate-900 shadow-sm dark:border-slate-800 dark:bg-slate-800 dark:text-slate-100">
            <Hash className="h-5 w-5" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="flex min-w-0 items-center gap-1">
              <h1 className="truncate text-base font-extrabold text-slate-950 dark:text-slate-100 sm:text-lg">{title}</h1>
              {canRename ? (
                <Dialog open={Boolean(renameDialog)} onOpenChange={(open) => {
                  if (isRenaming) return;
                  setRenameError("");
                  setRenameDraft(title);
                  setRenameDialog(open ? { id: getId(conversation) } : null);
                }}>
                  <DialogTrigger asChild>
                    <Button type="button" variant="ghost" size="icon"
                      className="h-8 w-8 shrink-0 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                      disabled={isRenaming} title="Edit name" aria-label="Edit name">
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-sm" onEscapeKeyDown={(event) => { if (isRenaming) event.preventDefault(); }}>
                    <form onSubmit={handleRename} aria-busy={isRenaming}>
                      <DialogHeader>
                        <DialogTitle>Edit chat name</DialogTitle>
                        <DialogDescription>Change the shared chat display name for all participants.</DialogDescription>
                      </DialogHeader>
                      <label htmlFor="chat-rename-name" className="mt-4 block text-sm font-medium">Chat name</label>
                      <Input id="chat-rename-name" value={renameDraft} maxLength={120} autoFocus
                        disabled={isRenaming} aria-invalid={Boolean(renameError)}
                        aria-describedby={renameError ? "chat-rename-error" : undefined}
                        onChange={(event) => { setRenameDraft(event.target.value); setRenameError(""); }} />
                      {renameError ? <p id="chat-rename-error" role="alert" className="mt-2 text-sm text-rose-600">{renameError}</p> : null}
                      {isRenaming ? <p role="status" className="mt-2 text-sm text-slate-500">Saving name…</p> : null}
                      <DialogFooter className="mt-4">
                        <Button type="button" variant="outline" disabled={isRenaming} onClick={() => setRenameDialog(null)}>Cancel</Button>
                        <Button type="submit" disabled={isRenaming || !renameDraft.trim()}>{isRenaming ? "Saving…" : "Save"}</Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
              ) : null}
            </div>
            <Badge
              variant={conversation?.type === "direct" ? "success" : "default"}
              className="shrink-0"
            >
              {conversation?.type === "direct" ? "Direct" : conversation?.channelType || "Group"}
            </Badge>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            {conversation?.type === "direct" ? (
              <>
                <ChatPresenceIndicator userId={getId(directUser)} isOnline={isOnline} showLabel />
                <PresentationIndicator userId={getId(directUser)} />
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                {`${participants.length} participants`}
              </span>
            )}
            {conversation?.type !== "direct" ? (
              <span className="inline-flex items-center gap-1">
                <UsersRound className="h-3.5 w-3.5" />
                {activeChannelCall ? `${groupJoinedCount} in call` : "Workspace channel"}
              </span>
            ) : null}
            {conversation?.type !== "direct" && presentingParticipants.map((participant) => (
              <span key={getId(participant)} className="inline-flex items-center gap-1.5">
                <span>{participant.name || "Participant"}</span>
                <ChatPresenceIndicator userId={getId(participant)} isOnline={onlineUsers.includes(getId(participant))} />
                <PresentationIndicator userId={getId(participant)} />
              </span>
            ))}
          </div>

        </div>

        <nav
          aria-label="Conversation views"
          role="tablist"
          className="order-3 flex w-full items-center justify-center gap-5 border-t border-slate-100 pt-2 md:order-none md:w-auto md:justify-start md:border-t-0 md:pt-0"
        >
          {[
            ["chat", "Chat", MessageCircle],
            ["files", "Files", FileText],
            ["photos", "Photos", ImageIcon],
          ].map(([tab, label, Icon]) => (
            <button
              key={tab}
              id={`conversation-tab-${tab}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              aria-controls="conversation-view-panel"
              onClick={() => onChangeTab?.(tab)}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 border-b-2 px-1 py-2 text-sm font-semibold transition-colors",
                activeTab === tab
                  ? "border-blue-600 text-slate-950 dark:text-white"
                  : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>

        <div className="relative flex shrink-0 items-center gap-2">
          {conversation?.type === "direct" ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-blue-600 dark:text-slate-300 dark:hover:bg-slate-800"
                onClick={() => startCall({ conversation, callType: "audio" })}
                disabled={!isDirectCallAvailable}
                title="Audio call"
                aria-label="Start audio call"
              >
                <Phone className="h-5 w-5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-blue-600 dark:text-slate-300 dark:hover:bg-slate-800"
                onClick={() => startCall({ conversation, callType: "video" })}
                disabled={!isDirectCallAvailable}
                title="Video call"
                aria-label="Start video call"
              >
                <Video className="h-5 w-5" />
              </Button>
            </>
          ) : (
            <div className="relative flex shrink-0 items-center">
              <Button
                type="button"
                size="sm"
                className={cn(
                  "rounded-r-none",
                  isJoiningActiveCall
                    ? "bg-blue-600 text-white hover:bg-blue-700"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                )}
                onClick={() => isJoiningActiveCall
                  ? joinCall(activeChannelCall)
                  : startCall({ conversation, callType: "audio", meetNow: true })}
                disabled={activeChannelCall ? Boolean(activeCall) : !isGroupCallAvailable}
                title={isJoiningActiveCall ? "Join meeting" : "Meet now"}
              >
                <Video className="h-4 w-4" />
                <span className="hidden sm:inline">{isJoiningActiveCall ? "Join" : "Meet now"}</span>
              </Button>
              <Button
                type="button"
                size="icon"
                className={cn(
                  "h-9 w-8 rounded-l-none border-l",
                  isJoiningActiveCall
                    ? "border-blue-500 bg-blue-600 text-white hover:bg-blue-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                )}
                ref={meetTriggerRef}
                aria-label="Choose call type"
                aria-expanded={isMeetMenuOpen}
                onClick={() => setIsMeetMenuOpen((open) => !open)}
              >
                <ChevronDown className="h-4 w-4" />
              </Button>
              {isMeetMenuOpen ? (
                <ChatActionsMenu triggerRef={meetTriggerRef} onClose={() => setIsMeetMenuOpen(false)}>
                  <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800" disabled={!isGroupCallAvailable} onClick={() => { setIsMeetMenuOpen(false); startCall({ conversation, callType: "audio" }); }}>
                    <Phone className="h-4 w-4" /> Audio call
                  </button>
                </ChatActionsMenu>
              ) : null}
            </div>
          )}

          {activeChannelCall && (
            canAdminEndGroupCallForAll ||
            getId(activeChannelCall.createdBy || activeChannelCall.callerId) === String(currentUserId)
          ) ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="shrink-0"
              onClick={() => {
                if (window.confirm("End this call for everyone in the group?")) {
                  endGroupCallForAll(activeChannelCall);
                }
              }}
              title="End this group call for everyone"
              aria-label="End this group call for everyone"
            >
              <PhoneOff className="h-4 w-4" />
              <span className="hidden sm:inline">End for all</span>
            </Button>
          ) : null}

          {conversation?.type !== "direct" ? (
            <>
              <Button
                ref={participantsTriggerRef}
                type="button"
                variant="ghost"
                className={cn(
                  "h-9 shrink-0 gap-1.5 rounded-2xl border border-white/70 px-2.5 text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-900",
                  isParticipantsOpen && "bg-slate-100 text-slate-900"
                )}
                onClick={() => {
                  setIsParticipantsOpen((open) => !open);
                  setIsAddingParticipantsOpen(false);
                }}
                title="View and add participants"
                aria-label={`View participants (${participants.length})`}
                aria-expanded={isParticipantsOpen}
                aria-haspopup="dialog"
              >
                <UsersRound className="h-5 w-5" />
                <span className="min-w-[1ch] text-xs font-semibold tabular-nums">{participants.length}</span>
              </Button>
              {isParticipantsOpen ? (
                <section
                  ref={participantsPanelRef}
                  role="dialog"
                  aria-label={`${title} participants`}
                  className="absolute right-0 top-full z-[60] mt-2 flex max-h-[min(75vh,620px)] w-[min(360px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">People ({participants.length})</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{title}</p>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto p-2">
                    {participants.map((participant) => (
                      <div
                        key={getId(participant)}
                        className="flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                      >
                        <div className="relative shrink-0">
                          <UserAvatar
                            user={participant}
                            className="h-10 w-10 rounded-full"
                            fallbackClassName="text-sm"
                          />
                          <ChatPresenceIndicator
                            userId={getId(participant)}
                            isOnline={onlineUsers.includes(getId(participant))}
                            className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-0.5 dark:bg-slate-900"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {participant?.name || "Participant"}
                            {getId(participant) === String(currentUserId) ? " (You)" : ""}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {participant?.email || participant?.role || "Workspace member"}
                          </p>
                        </div>
                        {canManageParticipants && getId(participant) !== String(currentUserId) ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 shrink-0 px-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                            onClick={() => handleRemoveParticipant(getId(participant))}
                            disabled={removingParticipantId === getId(participant)}
                          >
                            {removingParticipantId === getId(participant) ? "Removing…" : "Remove"}
                          </Button>
                        ) : null}
                      </div>
                    ))}
                    {!participants.length ? (
                      <p className="px-3 py-6 text-center text-sm text-slate-500">No participants found.</p>
                    ) : null}
                  </div>
                  {canManageParticipants ? (
                    <div className="border-t border-slate-100 p-2.5 dark:border-slate-800">
                      {!isAddingParticipantsOpen ? (
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-10 w-full justify-start gap-2 rounded-xl px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                          onClick={() => setIsAddingParticipantsOpen(true)}
                        >
                          <CirclePlus className="h-4 w-4" /> Add people
                        </Button>
                      ) : (
                        <div className="space-y-2">
                          <Input
                            value={participantQuery}
                            onChange={(event) => setParticipantQuery(event.target.value)}
                            placeholder="Search workspace users"
                            aria-label="Search workspace users to add"
                            autoFocus
                          />
                          {isSearchingParticipants ? (
                            <p className="text-xs font-medium text-slate-500">Searching…</p>
                          ) : null}
                          {availableParticipantResults.length ? (
                            <div className="max-h-40 space-y-1 overflow-y-auto">
                              {availableParticipantResults.map((user) => {
                                const userId = getId(user);
                                const isSelected = selectedParticipantIds.includes(userId);
                                return (
                                  <button
                                    key={userId}
                                    type="button"
                                    onClick={() => toggleParticipantSelection(userId)}
                                    className={cn(
                                      "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800",
                                      isSelected && "bg-blue-50 dark:bg-blue-950/40"
                                    )}
                                  >
                                    <UserAvatar user={user} className="h-8 w-8 rounded-full" fallbackClassName="text-xs" />
                                    <span className="min-w-0 flex-1 truncate text-sm text-slate-800 dark:text-slate-100">
                                      {user?.name || user?.email || "Workspace member"}
                                    </span>
                                    <span className="text-xs font-semibold text-blue-600">{isSelected ? "Selected" : "Add"}</span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : participantQuery.trim().length >= 2 && !isSearchingParticipants ? (
                            <p className="text-xs text-slate-500">No new workspace users found for this search.</p>
                          ) : null}
                          {participantActionError ? (
                            <p role="alert" className="text-xs text-rose-600">{participantActionError}</p>
                          ) : null}
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <Button type="button" variant="ghost" size="sm" onClick={() => setIsAddingParticipantsOpen(false)}>Cancel</Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={!selectedParticipantIds.length || isSavingParticipants}
                              onClick={handleAddParticipants}
                            >
                              {isSavingParticipants ? "Adding…" : `Add${selectedParticipantIds.length ? ` (${selectedParticipantIds.length})` : ""}`}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="border-t border-slate-100 px-3 py-2.5 text-xs text-slate-500 dark:border-slate-800">
                      Participants for workspace channels are managed from their project or team.
                    </p>
                  )}
                  {participantActionError && !canManageParticipants ? (
                    <p role="alert" className="px-3 pb-2 text-xs text-rose-600">{participantActionError}</p>
                  ) : null}
                </section>
              ) : null}
            </>
          ) : null}

          {isSearchOpen ? (
            <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100/90 px-2.5 py-1 dark:border-slate-800 dark:bg-slate-900 sm:gap-2">
              <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange?.(e.target.value)}
                placeholder="Search chat..."
                className="w-24 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100 sm:w-44"
                autoFocus
              />
              {searchQuery ? (
                <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                  {searchMatchTotal > 0
                    ? `${searchMatchIndex + 1}/${searchMatchTotal}`
                    : "0/0"}
                </span>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 rounded-full text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                onClick={onSearchPrev}
                disabled={searchMatchTotal <= 1}
                title="Previous match"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 rounded-full text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                onClick={onSearchNext}
                disabled={searchMatchTotal <= 1}
                title="Next match"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 rounded-full text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                onClick={() => {
                  setIsSearchOpen?.(false);
                  onSearchChange?.("");
                }}
                title="Close search"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              onClick={() => setIsSearchOpen?.(true)}
              title="Search in this chat"
              aria-label="Search in this chat"
            >
              <Search className="h-4 w-4" />
            </Button>
          )}

          <div className="relative">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              ref={actionsTriggerRef}
              id="chat-actions-trigger"
              aria-haspopup="menu"
              onKeyDown={(event) => {
                if (["ArrowDown", "ArrowUp"].includes(event.key)) {
                  event.preventDefault();
                  actionsInitialFocusRef.current = event.key === "ArrowUp" ? "last" : "first";
                  setIsActionsMenuOpen(true);
                }
              }}
              onClick={handleToggleActionsMenu}
              title="More actions"
              aria-label="More actions"
              aria-expanded={isActionsMenuOpen}
              aria-controls="chat-actions-menu"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>

            {isActionsMenuOpen ? (
              <ChatActionsMenu
                triggerRef={actionsTriggerRef}
                initialFocus={actionsInitialFocusRef.current}
                onClose={() => setIsActionsMenuOpen(false)}
              >
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  onClick={() => handleTogglePreference("isPinned")}
                >
                  <span className="inline-flex items-center gap-2 whitespace-nowrap">
                    <Pin className="h-4 w-4" />
                    {isPinned ? "Unpin chat" : "Pin chat"}
                  </span>
                  {isPinned ? <Check className="h-4 w-4 text-slate-900 dark:text-slate-100" /> : null}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  onClick={() => handleTogglePreference("isArchived")}
                >
                  <span className="inline-flex items-center gap-2 whitespace-nowrap">
                    <Archive className="h-4 w-4" />
                    {isArchived ? "Restore chat" : "Archive chat"}
                  </span>
                  {isArchived ? <Check className="h-4 w-4 text-slate-900 dark:text-slate-100" /> : null}
                </button>
                {conversation ? (
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    disabled={!canClear || isClearing}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                    onClick={() => { setIsActionsMenuOpen(false); setClearError(""); setClearDialogConversation(getId(conversation)); }}
                  >
                    <Trash2 className="h-4 w-4" />
                    Clear Conversation
                  </button>
                ) : null}
              </ChatActionsMenu>
            ) : null}
          </div>

          <Dialog open={Boolean(clearDialogConversation)} onOpenChange={(open) => { if (!open && !isClearing) setClearDialogConversation(null); }}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Clear Conversation?</DialogTitle>
                <DialogDescription>This clears the conversation history for you only. Other participants will keep their messages.</DialogDescription>
              </DialogHeader>
              {clearError ? <p role="alert" className="text-sm text-rose-600">{clearError}</p> : null}
              <DialogFooter>
                <Button variant="outline" disabled={isClearing} onClick={() => setClearDialogConversation(null)}>Cancel</Button>
                <Button disabled={isClearing} onClick={handleClear}>{isClearing ? "Clearing..." : "Clear Conversation"}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </header>
    );
  }
);

ChatHeader.displayName = "ChatHeader";

export default ChatHeader;
