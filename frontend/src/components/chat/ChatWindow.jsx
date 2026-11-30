import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, ImageIcon, LoaderCircle, MessageCircle, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import ChatHeader from "@/components/chat/ChatHeader";
import MessageBubble from "@/components/chat/MessageBubble";
import MessageInput from "@/components/chat/MessageInput";
import { fetchChatAttachmentBlob } from "@/lib/api";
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

    // Microsoft Teams-inspired states
    const [replyingTo, setReplyingTo] = useState(null);
    const [editingMessage, setEditingMessage] = useState(null);
    const [forwardingMessage, setForwardingMessage] = useState(null);
    const [forwardSearch, setForwardSearch] = useState("");
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [searchMatchIndex, setSearchMatchIndex] = useState(0);
    const [activeTab, setActiveTab] = useState("chat");

    const toggleReaction = useChatStore((state) => state.toggleReaction);
    const editMessageStore = useChatStore((state) => state.editMessage);
    const deleteMessageStore = useChatStore((state) => state.deleteMessage);
    const sendMessageStore = useChatStore((state) => state.sendMessage);
    const conversations = useChatStore((state) => state.conversations);

    // Reset interaction state on conversation switch
    useEffect(() => {
      setReplyingTo(null);
      setEditingMessage(null);
      setForwardingMessage(null);
      setForwardSearch("");
      setSearchQuery("");
      setIsSearchOpen(false);
      setSearchMatchIndex(0);
      setActiveTab("chat");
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

    const handleForwardTo = useCallback(
      async (targetConvId) => {
        if (!targetConvId || !forwardingMessage) return;
        try {
          await sendMessageStore({
            conversationId: targetConvId,
            message: forwardingMessage.message
              ? `[Forwarded] ${forwardingMessage.message}`
              : "[Forwarded attachment]",
            attachments: forwardingMessage.attachments || [],
          });
          setForwardingMessage(null);
          setForwardSearch("");
        } catch (err) {
          console.error("Failed to forward message:", err);
        }
      },
      [forwardingMessage, sendMessageStore]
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

    const filteredForwardConversations = useMemo(() => {
      const q = forwardSearch.trim().toLowerCase();
      return (conversations || []).filter((c) => {
        const name = (c.name || "Chat").toLowerCase();
        return !q || name.includes(q);
      });
    }, [conversations, forwardSearch]);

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
          canScheduleMeetings={canScheduleMeetings}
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

        {activeTab === "chat" ? (
          <MessageInput
            conversationId={conversationId}
            currentUser={currentUser}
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

              <div className="max-h-52 space-y-1 overflow-y-auto">
                {filteredForwardConversations.length > 0 ? (
                  filteredForwardConversations.map((c) => (
                    <button
                      key={getId(c)}
                      type="button"
                      onClick={() => handleForwardTo(getId(c))}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-blue-50 dark:hover:bg-blue-950/40"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {c.name || "Chat"}
                      </span>
                      <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                        Forward
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="py-4 text-center text-xs text-slate-400">
                    No conversations found
                  </p>
                )}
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
