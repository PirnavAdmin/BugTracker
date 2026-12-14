import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Download, FileText, ImageIcon, LoaderCircle, MessageCircle, Pin, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import ChatHeader from "@/components/chat/ChatHeader";
import MessageBubble from "@/components/chat/MessageBubble";
import MessageInput from "@/components/chat/MessageInput";
import { fetchChatAttachmentBlob, searchChatUsers } from "@/lib/api";
import { useChatStore } from "@/lib/chatStore";
import { cn, formatRelativeDateLabel, getIndianDateKey } from "@/lib/utils";

const getId = (value) => String(value?._id || value?.id || value || "");
const getAttachmentName = (attachment = {}) => attachment.fileName || attachment.name || "Attachment";
const getAttachmentType = (attachment = {}) => attachment.fileType || attachment.type || "";
const formatAttachmentSize = (size = 0) => {
  const bytes = Number(size) || 0;
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const SharedFileRow = ({ entry, conversationId }) => {
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const fileName = getAttachmentName(entry.attachment);
  const fileType = getAttachmentType(entry.attachment);

  const downloadFile = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    setDownloadError("");
    try {
      const blob = await fetchChatAttachmentBlob({
        conversationId,
        messageId: entry.messageId,
        attachmentIndex: entry.attachmentIndex,
        download: true,
      });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (error) {
      setDownloadError(error?.response?.data?.message || "Unable to download this file.");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <article className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300">
        <FileText className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{fileName}</p>
        <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
          {[fileType || "File", formatAttachmentSize(entry.attachment.size || entry.attachment.fileSizeBytes)].filter(Boolean).join(" · ")}
        </p>
        {downloadError ? <p role="alert" className="mt-1 text-xs text-rose-600">{downloadError}</p> : null}
      </div>
      <button
        type="button"
        onClick={downloadFile}
        disabled={isDownloading}
        aria-label={`Download ${fileName}`}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-blue-600 disabled:opacity-50 dark:hover:bg-slate-800"
      >
        {isDownloading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
      </button>
    </article>
  );
};

const SharedMediaTile = ({ entry, conversationId }) => {
  const mediaRef = useRef(null);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const fileName = getAttachmentName(entry.attachment);
  const fileType = getAttachmentType(entry.attachment);
  const isVideo = fileType.startsWith("video/");

  useEffect(() => {
    const node = mediaRef.current;
    if (!node || !("IntersectionObserver" in window)) {
      setShouldLoad(true);
      return undefined;
    }

    const observer = new IntersectionObserver(([observed]) => {
      if (observed.isIntersecting) {
        setShouldLoad(true);
        observer.disconnect();
      }
    }, { rootMargin: "160px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!shouldLoad) return undefined;
    let isCurrent = true;
    let objectUrl = "";
    fetchChatAttachmentBlob({
      conversationId,
      messageId: entry.messageId,
      attachmentIndex: entry.attachmentIndex,
    })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (isCurrent) setPreviewUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch(() => {
        if (isCurrent) setLoadFailed(true);
      });

    return () => {
      isCurrent = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [conversationId, entry.attachmentIndex, entry.messageId, shouldLoad]);

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div ref={mediaRef} className="relative flex aspect-square items-center justify-center bg-slate-100 dark:bg-slate-800">
        {previewUrl ? (
          isVideo ? (
            <video src={previewUrl} controls preload="metadata" className="h-full w-full object-contain" aria-label={fileName} />
          ) : (
            <img src={previewUrl} alt={fileName} loading="lazy" className="h-full w-full object-cover" />
          )
        ) : loadFailed ? (
          <ImageIcon className="h-8 w-8 text-slate-400" />
        ) : (
          <LoaderCircle className="h-6 w-6 animate-spin text-slate-400" />
        )}
        {isVideo && !previewUrl ? <Video className="absolute bottom-2 right-2 h-5 w-5 text-slate-500" /> : null}
      </div>
      <p className="truncate px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300" title={fileName}>{fileName}</p>
    </article>
  );
};

const ChatWindow = memo(
  ({
    canScheduleMeetings,
    conversation,
    currentUser,
    focusMessage,
    hasMore,
    isLoadingMessages,
    messages,
    onlineUsers,
    onDelete,
    onLoadOlder,
    onOpenMeetingDialog,
    onSend,
    onToggleConversationPreference,
    onToggleSidebar,
    typingUsers,
  }) => {
    const scrollRef = useRef(null);
    const currentUserId = getId(currentUser);
    const conversationId = getId(conversation);
    const isOutgoingMessageRequest =
      conversation?.type === "direct" &&
      ["pending", "requested"].includes(conversation.directStatus) &&
      getId(conversation.createdBy) === currentUserId;
    const isWaitingForMessageRequestAcceptance =
      isOutgoingMessageRequest && conversation.directStatus === "requested";

    // Microsoft Teams-inspired states
    const [replyingTo, setReplyingTo] = useState(null);
    const [editingMessage, setEditingMessage] = useState(null);
    const [forwardingMessage, setForwardingMessage] = useState(null);
    const [forwardSearch, setForwardSearch] = useState("");
    const [forwardUsers, setForwardUsers] = useState([]);
    const [isSearchingForwardUsers, setIsSearchingForwardUsers] = useState(false);
    const [isForwarding, setIsForwarding] = useState(false);
    const [forwardError, setForwardError] = useState("");
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [searchMatchIndex, setSearchMatchIndex] = useState(0);
    const [activeTab, setActiveTab] = useState("chat");
    const [showAllPinned, setShowAllPinned] = useState(false);

    const toggleReaction = useChatStore((state) => state.toggleReaction);
    const editMessageStore = useChatStore((state) => state.editMessage);
    const deleteMessageStore = useChatStore((state) => state.deleteMessage);
    const toggleMessagePinStore = useChatStore((state) => state.toggleMessagePin);
    const pinnedMessagesFromStore = useChatStore(
      (state) => state.pinnedMessagesByConversation[conversationId]
    );
    const sendMessageStore = useChatStore((state) => state.sendMessage);
    const createDirectConversation = useChatStore((state) => state.createDirectConversation);
    const conversations = useChatStore((state) => state.conversations);

    // Reset interaction state on conversation switch
    useEffect(() => {
      setReplyingTo(null);
      setEditingMessage(null);
      setForwardingMessage(null);
      setForwardSearch("");
      setForwardUsers([]);
      setForwardError("");
      setIsForwarding(false);
      setSearchQuery("");
      setIsSearchOpen(false);
      setSearchMatchIndex(0);
      setActiveTab("chat");
      setShowAllPinned(false);
    }, [conversationId]);

    // Scroll to bottom on initial load and incoming messages
    useEffect(() => {
      const node = scrollRef.current;
      if (!node || activeTab !== "chat") return;
      node.scrollTop = node.scrollHeight;
    }, [activeTab, conversationId, messages.length]);

    // Jump to specific message element (for quotes or search matches)
    const handleJumpToMessage = useCallback((targetMessageId) => {
      if (!targetMessageId) return;
      const el = document.getElementById(`msg-${targetMessageId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("ring-2", "ring-blue-500", "rounded-2xl", "transition-all");
        setTimeout(() => {
          el.classList.remove("ring-2", "ring-blue-500", "rounded-2xl", "transition-all");
        }, 2200);
      }
    }, []);

    useEffect(() => {
      if (
        focusMessage?.messageId &&
        getId(focusMessage.conversationId) === conversationId &&
        activeTab === "chat"
      ) {
        handleJumpToMessage(focusMessage.messageId);
      }
    }, [activeTab, conversationId, focusMessage?.id, focusMessage?.messageId, handleJumpToMessage, messages.length]);

    // Search matches within active messages
    const matchingMessageIds = useMemo(() => {
      if (!searchQuery.trim()) return [];
      const query = searchQuery.trim().toLowerCase();
      return messages
        .filter((m) => !m.deleted && m.message?.toLowerCase().includes(query))
        .map((m) => getId(m));
    }, [messages, searchQuery]);

    const searchMatchTotal = matchingMessageIds.length;

    const handleSearchNext = useCallback(() => {
      if (!searchMatchTotal) return;
      const nextIdx = (searchMatchIndex + 1) % searchMatchTotal;
      setSearchMatchIndex(nextIdx);
      handleJumpToMessage(matchingMessageIds[nextIdx]);
    }, [handleJumpToMessage, matchingMessageIds, searchMatchIndex, searchMatchTotal]);

    const handleSearchPrev = useCallback(() => {
      if (!searchMatchTotal) return;
      const prevIdx = (searchMatchIndex - 1 + searchMatchTotal) % searchMatchTotal;
      setSearchMatchIndex(prevIdx);
      handleJumpToMessage(matchingMessageIds[prevIdx]);
    }, [handleJumpToMessage, matchingMessageIds, searchMatchIndex, searchMatchTotal]);

    // When search query produces matches, jump to first match
    useEffect(() => {
      if (matchingMessageIds.length > 0) {
        setSearchMatchIndex(0);
        handleJumpToMessage(matchingMessageIds[0]);
      }
    }, [handleJumpToMessage, matchingMessageIds]);

    const handleReact = useCallback(
      (messageId, emoji) => {
        toggleReaction({
          conversationId,
          messageId,
          emoji,
          currentUser,
        });
      },
      [conversationId, currentUser, toggleReaction]
    );

    const handleSaveEdit = useCallback(
      (messageId, text) => {
        editMessageStore({
          conversationId,
          messageId,
          text,
        });
        setEditingMessage(null);
      },
      [conversationId, editMessageStore]
    );

    const handleDeleteMessage = useCallback(
      (messageId) => {
        deleteMessageStore({
          conversationId,
          messageId,
        });
      },
      [conversationId, deleteMessageStore]
    );

    const handleTogglePin = useCallback(
      (messageId, nextPinned) => {
        toggleMessagePinStore({
          conversationId,
          messageId,
          isPinned: nextPinned,
          currentUser,
        });
      },
      [conversationId, currentUser, toggleMessagePinStore]
    );

    const handleForwardTo = useCallback(
      async (targetConvId) => {
        if (!targetConvId || !forwardingMessage || isForwarding) return;
        setIsForwarding(true);
        setForwardError("");
        try {
          const result = await sendMessageStore({
            conversationId: targetConvId,
            message: forwardingMessage.message || "",
            attachments: forwardingMessage.attachments || [],
            metadata: { forwarded: true },
          });
          if (!result) throw new Error("Unable to forward this message.");
          setForwardingMessage(null);
          setForwardSearch("");
          setForwardUsers([]);
        } catch (err) {
          console.error("Failed to forward message:", err);
          setForwardError(err?.response?.data?.message || err?.message || "Unable to forward this message.");
        } finally {
          setIsForwarding(false);
        }
      },
      [forwardingMessage, isForwarding, sendMessageStore]
    );

    const handleForwardToUser = useCallback(
      async (user) => {
        if (!user?._id || isForwarding) return;
        setIsForwarding(true);
        setForwardError("");
        try {
          const directConversation = await createDirectConversation(getId(user), { activate: false });
          if (!directConversation) throw new Error("Unable to open a direct conversation.");
          await handleForwardTo(getId(directConversation));
        } catch (error) {
          setIsForwarding(false);
          setForwardError(error?.response?.data?.message || error?.message || "Unable to forward this message.");
        }
      },
      [createDirectConversation, handleForwardTo, isForwarding]
    );

    const handleMarkAsUnread = useCallback(() => {
      if (!conversationId) return;
      useChatStore.setState((state) => ({
        conversations: state.conversations.map((c) =>
          getId(c) === conversationId
            ? { ...c, unreadCount: Math.max(1, (c.unreadCount || 0) + 1) }
            : c
        ),
      }));
    }, [conversationId]);

    const getForwardConversationName = useCallback((conversation) => {
      if (conversation?.type === "direct") {
        const teammate = (conversation.participants || []).find(
          (participant) => getId(participant) !== currentUserId
        );
        return teammate?.name || "Direct message";
      }
      return conversation?.name || conversation?.projectId?.name || conversation?.teamId?.name || "Group chat";
    }, [currentUserId]);

    const filteredForwardConversations = useMemo(() => {
      const q = forwardSearch.trim().toLowerCase();
      return (conversations || []).filter((c) => {
        const name = getForwardConversationName(c).toLowerCase();
        return !q || name.includes(q);
      });
    }, [conversations, forwardSearch, getForwardConversationName]);

    const existingDirectUserIds = useMemo(() => new Set(
      (conversations || [])
        .filter((conversation) => conversation.type === "direct")
        .map((conversation) => (conversation.participants || []).find(
          (participant) => getId(participant) !== currentUserId
        ))
        .map(getId)
        .filter(Boolean)
    ), [conversations, currentUserId]);

    const filteredForwardUsers = useMemo(
      () => forwardUsers.filter((user) =>
        getId(user) !== currentUserId && !existingDirectUserIds.has(getId(user))
      ),
      [currentUserId, existingDirectUserIds, forwardUsers]
    );

    useEffect(() => {
      const query = forwardSearch.trim();
      if (!forwardingMessage || query.length < 2) {
        setForwardUsers([]);
        setIsSearchingForwardUsers(false);
        return undefined;
      }

      let isCurrent = true;
      setIsSearchingForwardUsers(true);
      setForwardError("");
      const timeoutId = window.setTimeout(async () => {
        try {
          const users = await searchChatUsers(query);
          if (isCurrent) setForwardUsers(users);
        } catch (error) {
          if (isCurrent) {
            setForwardUsers([]);
            setForwardError(error?.response?.data?.message || "Unable to search workspace members.");
          }
        } finally {
          if (isCurrent) setIsSearchingForwardUsers(false);
        }
      }, 250);

      return () => {
        isCurrent = false;
        window.clearTimeout(timeoutId);
      };
    }, [forwardSearch, forwardingMessage]);

    const messageRows = useMemo(() => {
      const rows = [];
      let previousDate = "";

      messages.forEach((message) => {
        const dateKey = getIndianDateKey(message.createdAt);

        if (dateKey !== previousDate) {
          rows.push({
            type: "date",
            id: `date-${dateKey}`,
            label: formatRelativeDateLabel(message.createdAt),
          });
          previousDate = dateKey;
        }

        rows.push({
          type: "message",
          id: getId(message),
          message,
        });
      });

      return rows;
    }, [messages]);

    const pinnedMessages = useMemo(() => {
      const byId = new Map();
      [...(pinnedMessagesFromStore || []), ...(messages || [])].forEach((item) => {
        const id = getId(item);
        if (!id || item?.deleted) return;
        if (item?.metadata?.isPinned || item?.isPinned) {
          byId.set(id, item);
        }
      });

      return Array.from(byId.values()).sort(
        (left, right) =>
          new Date(right?.metadata?.pinnedAt || right?.createdAt || 0).getTime() -
          new Date(left?.metadata?.pinnedAt || left?.createdAt || 0).getTime()
      );
    }, [messages, pinnedMessagesFromStore]);

    const latestPinnedMessage = pinnedMessages[0] || null;
    const getPinnedMessagePreview = useCallback((pinnedMsg) => {
      const text = String(pinnedMsg?.message || "").trim();
      if (text) return text;
      const firstAttachment = pinnedMsg?.attachments?.[0];
      if (firstAttachment) {
        return getAttachmentName(firstAttachment);
      }
      return "Pinned message";
    }, []);

    const sharedAttachments = useMemo(
      () => (messages || []).flatMap((message) =>
        message.deleted
          ? []
          : (message.attachments || [])
              .map((attachment, attachmentIndex) => ({
                id: `${getId(message)}-${attachmentIndex}`,
                attachment,
                attachmentIndex,
                messageId: getId(message),
              }))
              .filter(({ attachment }) => attachment?.fileUrl || attachment?.url)
      ),
      [messages]
    );
    const sharedMedia = useMemo(
      () => sharedAttachments.filter(({ attachment }) => {
        const type = getAttachmentType(attachment);
        return type.startsWith("image/") || type.startsWith("video/");
      }),
      [sharedAttachments]
    );

    if (!conversation) {
      return (
        <section className="flex h-full flex-1 flex-col items-center justify-center overflow-hidden bg-[#f0f2f5] dark:bg-slate-950">
          <div className="max-w-sm px-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[24px] border border-blue-100 bg-blue-50 text-blue-600 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-400">
              <MessageCircle className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-xl font-extrabold text-slate-950 dark:text-slate-100">
              Select a conversation
            </h1>
            <p className="mt-2 text-sm font-medium leading-6 text-slate-500 dark:text-slate-400">
              Search for a teammate or choose a project channel to start messaging.
            </p>
            <Button
              type="button"
              className="mt-4 lg:hidden"
              onClick={onToggleSidebar}
            >
              Open chats
            </Button>
          </div>
        </section>
      );
    }

    return (
      <section className="flex h-full flex-1 flex-col overflow-hidden bg-white dark:bg-slate-950">
        <ChatHeader
          canScheduleMeetings={canScheduleMeetings && !isOutgoingMessageRequest}
          conversation={conversation}
          currentUserId={currentUserId}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          onlineUsers={onlineUsers}
          onDelete={onDelete}
          onOpenMeetingDialog={onOpenMeetingDialog}
          onToggleConversationPreference={onToggleConversationPreference}
          onToggleSidebar={onToggleSidebar}
          isSearchOpen={isSearchOpen}
          setIsSearchOpen={setIsSearchOpen}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSearchPrev={handleSearchPrev}
          onSearchNext={handleSearchNext}
          searchMatchIndex={searchMatchIndex}
          searchMatchTotal={searchMatchTotal}
        />

        {isOutgoingMessageRequest ? (
          <div
            className="shrink-0 border-b border-blue-100 bg-blue-50 px-4 py-2 text-xs font-medium text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200"
            role="status"
          >
            {isWaitingForMessageRequestAcceptance
              ? "Message request sent. You can continue chatting after it is accepted."
              : "This person is outside your project teams. Your first message will be sent as a request."}
          </div>
        ) : null}

        {activeTab === "chat" && latestPinnedMessage ? (
          <div
            className="shrink-0 border-b border-blue-100 bg-blue-50/85 px-3 py-2 backdrop-blur sm:px-6 dark:border-blue-900/50 dark:bg-blue-950/35"
            aria-label="Pinned messages"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleJumpToMessage(getId(latestPinnedMessage))}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left transition hover:opacity-85"
                title="Jump to pinned message"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-400/15 dark:text-blue-300">
                  <Pin className="h-3.5 w-3.5 fill-current" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                    <span>
                      {pinnedMessages.length > 1
                        ? `Pinned (${pinnedMessages.length})`
                        : "Pinned message"}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500">·</span>
                    <span className="truncate font-semibold normal-case tracking-normal text-slate-600 dark:text-slate-300">
                      {latestPinnedMessage?.senderId?.name || "Teammate"}
                    </span>
                  </div>
                  <p className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                    {getPinnedMessagePreview(latestPinnedMessage)}
                  </p>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                {pinnedMessages.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setShowAllPinned((prev) => !prev)}
                    aria-expanded={showAllPinned}
                    aria-label={showAllPinned ? "Collapse pinned messages" : "Show all pinned messages"}
                    className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100/80 dark:text-blue-300 dark:hover:bg-blue-900/50"
                  >
                    <span>{showAllPinned ? "Hide" : "All"}</span>
                    {showAllPinned ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => handleTogglePin(getId(latestPinnedMessage), false)}
                  title="Unpin message"
                  aria-label="Unpin message"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-blue-100/80 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-blue-900/50 dark:hover:text-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {showAllPinned && pinnedMessages.length > 1 ? (
              <div className="dashboard-scrollbar mt-2 max-h-40 space-y-1 overflow-y-auto border-t border-blue-200/70 pt-2 dark:border-blue-800/50">
                {pinnedMessages.map((pinnedMsg) => {
                  const pinnedId = getId(pinnedMsg);
                  return (
                    <div
                      key={pinnedId}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 transition hover:bg-blue-100/60 dark:hover:bg-blue-900/35"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          handleJumpToMessage(pinnedId);
                          setShowAllPinned(false);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {pinnedMsg?.senderId?.name || "Teammate"}
                        </p>
                        <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-100">
                          {getPinnedMessagePreview(pinnedMsg)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePin(pinnedId, false)}
                        title="Unpin message"
                        aria-label={`Unpin message from ${pinnedMsg?.senderId?.name || "Teammate"}`}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-blue-200/60 hover:text-slate-700 dark:hover:bg-blue-800/60 dark:hover:text-slate-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : null}

        <div
          ref={scrollRef}
          id="conversation-view-panel"
          role="tabpanel"
          aria-labelledby={`conversation-tab-${activeTab}`}
          className={cn(
            "dashboard-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 sm:px-6 sm:py-5",
            activeTab === "chat"
              ? "bg-[#e5ddd5]/60 dark:bg-[#0b101b]"
              : "bg-slate-50 dark:bg-slate-950"
          )}
        >
          {activeTab === "chat" ? (
            <>
              {hasMore ? (
                <div className="mb-4 flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onLoadOlder}
                    disabled={isLoadingMessages}
                  >
                    Load older
                  </Button>
                </div>
              ) : null}

              <div className="space-y-4">
                {messageRows.map((row) =>
                  row.type === "date" ? (
                    <div key={row.id} className="flex items-center justify-center">
                      <span className="rounded-full border border-slate-200/80 bg-white/90 px-3 py-1 text-xs font-bold text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-300">
                        {row.label}
                      </span>
                    </div>
                  ) : (
                    <MessageBubble
                      key={row.id}
                      conversation={conversation}
                      message={row.message}
                      currentUserId={currentUserId}
                      onReply={(target) => {
                        setEditingMessage(null);
                        setReplyingTo(target);
                      }}
                      onEdit={(target) => {
                        setReplyingTo(null);
                        setEditingMessage(target);
                      }}
                      onForward={(target) => {
                        setForwardingMessage(target);
                      }}
                      onMarkAsUnread={handleMarkAsUnread}
                      onPin={handleTogglePin}
                      onDelete={handleDeleteMessage}
                      onReact={handleReact}
                      onJumpToMessage={handleJumpToMessage}
                      searchQuery={searchQuery}
                    />
                  )
                )}
              </div>

              {typingUsers.length ? (
                <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/88 px-4 py-2 text-xs font-semibold text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-300">
                  <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-blue-500" />
                  <span>{typingUsers.map((user) => user.name).join(", ")} typing...</span>
                </div>
              ) : null}
            </>
          ) : activeTab === "files" ? (
            <section className="mx-auto w-full max-w-3xl" aria-label="Shared files">
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Shared files</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Files shared in this conversation</p>
                </div>
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">{sharedAttachments.length}</span>
              </div>
              {sharedAttachments.length ? (
                <div className="space-y-2">
                  {sharedAttachments.map((entry) => (
                    <SharedFileRow key={entry.id} entry={entry} conversationId={conversationId} />
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
                  <FileText className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">No files shared yet</p>
                </div>
              )}
              {hasMore ? (
                <div className="mt-4 flex justify-center">
                  <Button type="button" variant="outline" onClick={onLoadOlder} disabled={isLoadingMessages}>
                    {isLoadingMessages ? "Loading..." : "Load older messages"}
                  </Button>
                </div>
              ) : null}
            </section>
          ) : (
            <section className="mx-auto w-full max-w-5xl" aria-label="Shared photos and videos">
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Photos & videos</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Media shared in this conversation</p>
                </div>
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">{sharedMedia.length}</span>
              </div>
              {sharedMedia.length ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {sharedMedia.map((entry) => (
                    <SharedMediaTile key={entry.id} entry={entry} conversationId={conversationId} />
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
                  <ImageIcon className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">No photos or videos shared yet</p>
                </div>
              )}
              {hasMore ? (
                <div className="mt-4 flex justify-center">
                  <Button type="button" variant="outline" onClick={onLoadOlder} disabled={isLoadingMessages}>
                    {isLoadingMessages ? "Loading..." : "Load older messages"}
                  </Button>
                </div>
              ) : null}
            </section>
          )}
        </div>

        {activeTab === "chat" && isWaitingForMessageRequestAcceptance ? (
          <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-4 py-3 text-center text-sm font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            Waiting for the recipient to accept your message request.
          </div>
        ) : activeTab === "chat" ? (
          <MessageInput
            conversationId={conversationId}
            currentUser={currentUser}
            participants={conversation?.participants || []}
            onSend={onSend}
            replyingTo={replyingTo}
            onCancelReply={() => setReplyingTo(null)}
            editingMessage={editingMessage}
            onCancelEdit={() => setEditingMessage(null)}
            onEditMessage={handleSaveEdit}
          />
        ) : null}

        {/* Forward Message Modal */}
        {forwardingMessage ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
            onClick={() => {
              setForwardingMessage(null);
              setForwardSearch("");
            }}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Forward message
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setForwardingMessage(null);
                    setForwardSearch("");
                  }}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Message preview */}
              <div className="my-3 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <p className="line-clamp-3 italic">
                  "{forwardingMessage?.message || "Attachment"}"
                </p>
              </div>

              {/* Search and list of conversations */}
              <input
                type="text"
                placeholder="Search teammate or channel..."
                value={forwardSearch}
                onChange={(e) => setForwardSearch(e.target.value)}
                className="mb-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />

              <div className="max-h-60 space-y-1 overflow-y-auto">
                {filteredForwardConversations.length > 0 ? (
                  filteredForwardConversations.map((c) => (
                    <button
                      key={getId(c)}
                      type="button"
                      onClick={() => handleForwardTo(getId(c))}
                      disabled={isForwarding}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-blue-50 disabled:opacity-50 dark:hover:bg-blue-950/40"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {getForwardConversationName(c)}
                      </span>
                      <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                        Forward
                      </span>
                    </button>
                  ))
                ) : null}

                {filteredForwardUsers.length ? (
                  <div className="pt-2">
                    <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">People</p>
                    {filteredForwardUsers.map((user) => (
                      <button
                        key={getId(user)}
                        type="button"
                        onClick={() => handleForwardToUser(user)}
                        disabled={isForwarding}
                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition hover:bg-blue-50 disabled:opacity-50 dark:hover:bg-blue-950/40"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-slate-800 dark:text-slate-200">{user.name || "Workspace member"}</span>
                          <span className="mt-0.5 block truncate text-[11px] text-slate-500 dark:text-slate-400">{user.email || user.role || "Direct message"}</span>
                        </span>
                        <span className="shrink-0 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                          {isForwarding ? "Forwarding..." : "Forward"}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}

                {isSearchingForwardUsers ? (
                  <p className="py-4 text-center text-xs text-slate-400">Searching people...</p>
                ) : null}
                {forwardError ? <p role="alert" className="px-3 py-2 text-xs text-rose-600">{forwardError}</p> : null}
                {!filteredForwardConversations.length && !filteredForwardUsers.length && !isSearchingForwardUsers && !forwardError ? (
                  <p className="py-4 text-center text-xs text-slate-400">
                    {forwardSearch.trim().length < 2 ? "Type at least 2 characters to find people" : "No conversations or people found"}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    );
  }
);

ChatWindow.displayName = "ChatWindow";

export default ChatWindow;
