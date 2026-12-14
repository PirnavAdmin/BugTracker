import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import ChatMeetingDialog from "@/components/chat/ChatMeetingDialog";
import ChatMeetingsPanel from "@/components/chat/ChatMeetingsPanel";
import ChatActivityPanel from "@/components/chat/ChatActivityPanel";
import ChatModuleNav from "@/components/chat/ChatModuleNav";
import ChatPeoplePanel from "@/components/chat/ChatPeoplePanel";
import ChatSidebar from "@/components/chat/ChatSidebar";
import ChatWindow from "@/components/chat/ChatWindow";
import { useCall } from "@/components/chat/CallProvider";
import ToastNotice from "@/components/shared/ToastNotice";
import { useAuth } from "@/hooks/use-auth";
import {
  buildMeetingDraft,
  canCreateMeeting,
  filterMeetingsByPreset,
  getMeetingStatus,
  meetingToDraft,
  toMeetingPayload,
} from "@/lib/chat-meetings";
import {
  deleteChatMeeting,
  fetchChatActivity,
  fetchAllChatMeetings,
  markChatActivityRead,
  scheduleChatMeeting,
  updateChatMeeting,
} from "@/lib/api";
import { useChatStore } from "@/lib/chatStore";
import { getChatSocket } from "@/lib/socket";

const getId = (value) => String(value?._id || value?.id || value || "");

const ChatPage = () => {
  const { token, user } = useAuth();
  const { activeCall, callPresence, channelCalls, joinCall, startCall } = useCall();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeModule, setActiveModule] = useState("chats");
  const [activities, setActivities] = useState([]);
  const [isLoadingActivity, setIsLoadingActivity] = useState(false);
  const [isMarkingActivityRead, setIsMarkingActivityRead] = useState(false);
  const [activityError, setActivityError] = useState("");
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isMeetingDialogOpen, setIsMeetingDialogOpen] = useState(false);
  const [meetingDialogMode, setMeetingDialogMode] = useState("create");
  const [meetingDraft, setMeetingDraft] = useState(buildMeetingDraft(null));
  const [meetingConversationId, setMeetingConversationId] = useState("");
  const [meetingError, setMeetingError] = useState("");
  const [isSavingMeeting, setIsSavingMeeting] = useState(false);
  const [meetingSearch, setMeetingSearch] = useState("");
  const [meetingFilter, setMeetingFilter] = useState("upcoming");
  const [meetings, setMeetings] = useState([]);
  const [isLoadingMeetings, setIsLoadingMeetings] = useState(false);
  const [editingMeetingId, setEditingMeetingId] = useState("");
  const [deletingMeetingIds, setDeletingMeetingIds] = useState([]);
  const [waitingMeetingIds, setWaitingMeetingIds] = useState([]);
  const [toast, setToast] = useState(null);
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const conversations = useChatStore((state) => state.conversations);
  const messageRequests = useChatStore((state) => state.messageRequests);
  const messageRequestError = useChatStore((state) => state.messageRequestError);
  const hasMoreByConversation = useChatStore((state) => state.hasMoreByConversation);
  const isLoadingMessages = useChatStore((state) => state.isLoadingMessages);
  const messagesByConversation = useChatStore((state) => state.messagesByConversation);
  const onlineUsers = useChatStore((state) => state.onlineUsers);
  const searchResults = useChatStore((state) => state.searchResults);
  const typingByConversation = useChatStore((state) => state.typingByConversation);
  const toggleConversationPreference = useChatStore((state) => state.toggleConversationPreference);
  const createDirectConversation = useChatStore(
    (state) => state.createDirectConversation
  );
  const createGroupConversation = useChatStore(
    (state) => state.createGroupConversation
  );
  const deleteConversation = useChatStore((state) => state.deleteConversation);
  const acceptMessageRequest = useChatStore((state) => state.acceptMessageRequest);
  const declineMessageRequest = useChatStore((state) => state.declineMessageRequest);
  const loadMessages = useChatStore((state) => state.loadMessages);
  const searchUsers = useChatStore((state) => state.searchUsers);
  const sendMessage = useChatStore((state) => state.sendMessage);
  const receiveMessage = useChatStore((state) => state.receiveMessage);
  const setActiveConversation = useChatStore((state) => state.setActiveConversation);
  const setCurrentUserId = useChatStore((state) => state.setCurrentUserId);
  const canScheduleMeetings = canCreateMeeting(user?.role);
  const queryConversationId = useMemo(
    () => new URLSearchParams(location.search).get("conversation") || "",
    [location.search]
  );
  const queryMeetingId = useMemo(
    () => new URLSearchParams(location.search).get("meeting") || "",
    [location.search]
  );
  const queryModule = useMemo(
    () =>
      new URLSearchParams(location.search).get("module") ||
      location.state?.activeModule ||
      "",
    [location.search, location.state?.activeModule]
  );

  const activeConversation = useMemo(
    () =>
      conversations.find(
        (conversation) => getId(conversation) === activeConversationId
      ) || null,
    [activeConversationId, conversations]
  );
  const meetingConversation = useMemo(
    () => conversations.find((conversation) => getId(conversation) === meetingConversationId) || activeConversation,
    [activeConversation, conversations, meetingConversationId]
  );
  const filteredConversations = useMemo(() => {
    return conversations;
  }, [activeModule, conversations]);
  const activeMessages = useMemo(
    () =>
      activeConversationId
        ? (messagesByConversation[activeConversationId] || []).filter(
            (message) => message?.metadata?.type !== "meeting"
          )
        : [],
    [activeConversationId, messagesByConversation]
  );
  const conversationMeetings = useMemo(
    () =>
      meetings
        .filter((meeting) => getId(meeting.conversationId) === activeConversationId)
        .sort((left, right) => {
          const leftDate = new Date(left.startTime || left.createdAt || 0);
          const rightDate = new Date(right.startTime || right.createdAt || 0);
          return leftDate.getTime() - rightDate.getTime();
        }),
    [activeConversationId, meetings]
  );
  const nextMeeting = useMemo(
    () => filterMeetingsByPreset(conversationMeetings, "upcoming")[0] || null,
    [conversationMeetings]
  );
  const typingUsers = useMemo(() => {
    const typing = typingByConversation[activeConversationId] || {};
    const currentUserId = getId(user);

    return Object.values(typing).filter(
      (typingUser) =>
        getId(typingUser) !== currentUserId &&
        Date.now() - Number(typingUser.lastTypedAt || 0) < 4500
    );
  }, [activeConversationId, typingByConversation, user]);

  const refreshMeetings = useCallback(async () => {
    setIsLoadingMeetings(true);
    try {
      const nextMeetings = await fetchAllChatMeetings();
      setMeetings(nextMeetings);
    } finally {
      setIsLoadingMeetings(false);
    }
  }, []);

  useEffect(() => {
    setCurrentUserId(getId(user));
  }, [setCurrentUserId, user]);

  useEffect(() => {
    refreshMeetings().catch(() => {});
  }, [refreshMeetings]);

  useEffect(() => {
    const availableModules = ["chats", "meetings", "activity", "people", "pinned", "archives"];

    if (availableModules.includes(queryModule) && activeModule !== queryModule) {
      setActiveModule(queryModule);
    }
  }, [activeModule, queryModule]);

  const refreshActivity = useCallback(async () => {
    setIsLoadingActivity(true);
    try {
      setActivities(await fetchChatActivity());
      setActivityError("");
    } catch (error) {
      setActivityError(error.response?.data?.message || "Unable to load chat activity.");
    } finally {
      setIsLoadingActivity(false);
    }
  }, []);

  const handleMarkAllActivityRead = useCallback(async () => {
    if (isMarkingActivityRead) return;
    setIsMarkingActivityRead(true);
    try {
      const response = await markChatActivityRead();
      const readAt = new Date(response?.readAt || Date.now());
      setActivities((current) =>
        current.map((activity) => ({
          ...activity,
          isRead:
            activity.isRead ||
            (activity.createdAt && new Date(activity.createdAt) <= readAt),
        }))
      );
    } catch (error) {
      setToast({
        id: Date.now(),
        type: "error",
        message:
          error?.response?.data?.message ||
          error?.message ||
          "Unable to mark chat activity as read.",
      });
    } finally {
      setIsMarkingActivityRead(false);
    }
  }, [isMarkingActivityRead]);

  useEffect(() => {
    if (activeModule !== "activity") return undefined;
    refreshActivity().catch(() => {});
    const socket = getChatSocket(token);
    const refreshOnChatChange = () => refreshActivity();
    const activityEvents = [
      "receive_message",
      "message:reaction_updated",
      "call:missed",
      "call:ended",
      "notification_received",
      "conversation_renamed",
    ];
    activityEvents.forEach((eventName) => socket?.on(eventName, refreshOnChatChange));
    const refreshTimer = window.setInterval(refreshActivity, 30000);
    return () => {
      activityEvents.forEach((eventName) => socket?.off(eventName, refreshOnChatChange));
      window.clearInterval(refreshTimer);
    };
  }, [activeModule, refreshActivity, token]);

  const handleSelectActivity = useCallback(async (activity) => {
    const conversationId = getId(activity?.conversationId);
    if (!conversationId) return;
    setActiveModule("activity");
    setSelectedActivity(activity);
    if (activeConversationId !== conversationId) {
      await setActiveConversation(conversationId);
    }

    let state = useChatStore.getState();
    let messageFound = (state.messagesByConversation[conversationId] || []).some(
      (message) => getId(message) === getId(activity.messageId)
    );
    let pagesLoaded = 0;
    while (!messageFound && state.hasMoreByConversation[conversationId] && pagesLoaded < 20) {
      await state.loadMessages(conversationId, { older: true });
      state = useChatStore.getState();
      messageFound = (state.messagesByConversation[conversationId] || []).some(
        (message) => getId(message) === getId(activity.messageId)
      );
      pagesLoaded += 1;
    }
  }, [activeConversationId, setActiveConversation]);

  useEffect(() => {
    if (activeModule !== "chats") {
      return;
    }

    if (!queryConversationId || !conversations.length) {
      return;
    }

    if (activeConversationId !== queryConversationId) {
      setActiveConversation(queryConversationId).catch(() => {});
    }

    setIsSidebarOpen(false);
  }, [
    activeConversationId,
    activeModule,
    conversations.length,
    queryConversationId,
    setActiveConversation,
  ]);

  useEffect(() => {
    if (!toast?.id) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timeoutId);
  }, [toast?.id]);

  useEffect(() => {
    const socket = getChatSocket();

    if (!token || !socket || !activeConversationId) {
      return;
    }

    socket.emit("join_conversation", { conversationId: activeConversationId });
    socket.emit("mark_seen", { conversationId: activeConversationId });
  }, [activeConversationId, token]);

  const handleSelectConversation = useCallback(
    async (conversationId) => {
      navigate(`/chat?conversation=${encodeURIComponent(conversationId)}`);
      await setActiveConversation(conversationId);
      setActiveModule("chats");
      setIsSidebarOpen(false);
    },
    [navigate, setActiveConversation]
  );

  const handleCreateDirectConversation = useCallback(
    async (userId, options) => {
      const conversation = await createDirectConversation(userId, options);
      if (
        !conversation &&
        useChatStore.getState().messageRequests.some(
          (request) => getId(request.sender) === String(userId)
        )
      ) {
        setActiveModule("chats");
        setIsSidebarOpen(true);
        setToast({
          id: Date.now(),
          type: "info",
          message: "Review this person's message request in Chats.",
        });
      }
      return conversation;
    },
    [createDirectConversation]
  );

  const handleAcceptMessageRequest = useCallback(
    async (conversationId) => {
      try {
        await acceptMessageRequest(conversationId);
        navigate(`/chat?conversation=${encodeURIComponent(conversationId)}`);
        setActiveModule("chats");
        setIsSidebarOpen(false);
      } catch (error) {
        setToast({
          id: Date.now(),
          type: "error",
          message:
            error?.response?.data?.message ||
            error?.message ||
            "Unable to accept this message request.",
        });
      }
    },
    [acceptMessageRequest, navigate]
  );

  const handleDeclineMessageRequest = useCallback(
    async (conversationId) => {
      try {
        await declineMessageRequest(conversationId);
      } catch (error) {
        setToast({
          id: Date.now(),
          type: "error",
          message:
            error?.response?.data?.message ||
            error?.message ||
            "Unable to decline this message request.",
        });
      }
    },
    [declineMessageRequest]
  );

  useEffect(() => {
    if (!activeConversation) {
      setMeetingDraft(buildMeetingDraft(null));
      return;
    }

    if (!editingMeetingId) {
      setMeetingDraft(buildMeetingDraft(activeConversation));
    }
  }, [activeConversation, editingMeetingId]);

  useEffect(() => {
    if (!["pinned", "archives"].includes(activeModule)) {
      return;
    }

    if (!filteredConversations.length) {
      return;
    }

    const activeConversationStillVisible = filteredConversations.some(
      (conversation) => getId(conversation) === activeConversationId
    );

    if (!activeConversationStillVisible) {
      setActiveConversation(getId(filteredConversations[0])).catch(() => {});
    }
  }, [activeConversationId, activeModule, filteredConversations, setActiveConversation]);

  const openCreateMeetingDialog = useCallback(() => {
    if (!canScheduleMeetings) {
      return;
    }

    const selectedConversation = activeConversation || conversations[0] || null;
    setMeetingDialogMode("create");
    setEditingMeetingId("");
    setMeetingConversationId(getId(selectedConversation));
    setMeetingDraft(buildMeetingDraft(selectedConversation));
    setMeetingError("");
    setIsMeetingDialogOpen(true);
  }, [activeConversation, canScheduleMeetings, conversations]);

  const handleMeetingChange = useCallback((field, value) => {
    setMeetingDraft((current) => ({
      ...current,
      [field]: value,
    }));
  }, []);

  const buildMeetingLink = useCallback(
    (meeting) =>
      `/chat?conversation=${encodeURIComponent(getId(meeting?.conversationId))}&meeting=${encodeURIComponent(getId(meeting))}`,
    []
  );

  const announceGroupMeetingStarted = useCallback(
    (conversationId, meetingId) =>
      new Promise((resolve, reject) => {
        const socket = getChatSocket(token);

        if (!socket) {
          reject(new Error("Chat connection is unavailable. Reconnect and try again."));
          return;
        }

        if (!socket.connected) {
          socket.connect();
        }

        socket.timeout(10000).emit(
          "meeting:started",
          { conversationId, meetingId },
          (timeoutError, response) => {
            if (timeoutError) {
              reject(new Error("Unable to notify group members. Please try again."));
            } else if (!response?.ok) {
              reject(new Error(response?.error || "Unable to notify group members."));
            } else {
              resolve(response);
            }
          }
        );
      }),
    [token]
  );

  const handleJoinMeeting = useCallback(
    async (meeting) => {
      const conversationId = getId(meeting?.conversationId);
      const meetingId = getId(meeting);

      if (!conversationId || !meetingId) {
        return;
      }

      const activeConversationCall = channelCalls[conversationId] || null;
      const isHost = getId(meeting?.scheduledBy) === getId(user);
      const status = getMeetingStatus(meeting);
      if (status === "completed" && !activeConversationCall?.callId) {
        setToast({ id: Date.now(), type: "info", message: "This meeting has ended." });
        return;
      }
      const meetingStartTime = meeting?.startTime ? new Date(meeting.startTime).getTime() : null;
      const isStartWindowOpen = !meetingStartTime || meetingStartTime <= Date.now();

      if (isHost && status !== "completed" && isStartWindowOpen) {
        const conversation =
          conversations.find((item) => getId(item) === conversationId) || activeConversation;

        if (conversation && conversation.type !== "direct") {
          try {
            await announceGroupMeetingStarted(conversationId, meetingId);
            setToast({
              id: Date.now(),
              type: "success",
              message: "Meeting started. Group members have been notified.",
            });
          } catch (error) {
            setToast({
              id: Date.now(),
              type: "error",
              message: error?.message || "Unable to notify group members.",
            });
          }
          return;
        }
      }

      await setActiveConversation(conversationId).catch(() => {});
      navigate(`/chat?conversation=${encodeURIComponent(conversationId)}`);
      setActiveModule("chats");
      setIsSidebarOpen(false);

      if (activeConversationCall?.callId) {
        setWaitingMeetingIds((current) => current.filter((id) => id !== meetingId));
        await joinCall(activeConversationCall);
        return;
      }

      if (isHost && status !== "completed" && isStartWindowOpen) {
        const conversation =
          conversations.find((item) => getId(item) === conversationId) || activeConversation;

        if (!conversation) {
          setToast({
            id: Date.now(),
            type: "error",
            message: "Open the chat first before starting the meeting.",
          });
          return;
        }

        await startCall({
          conversation,
          callType: "video",
          meetingId,
          notifyMessage: `${user?.name || "A teammate"} started the meeting "${meeting.title || "Meeting"}"`,
        });
        setToast({
          id: Date.now(),
          type: "success",
          message: "Meeting started in app.",
        });
        return;
      }

      setWaitingMeetingIds((current) =>
        current.includes(meetingId) ? current : [...current, meetingId]
      );
      setToast({
        id: Date.now(),
        type: "info",
        message: "Waiting for the host to start the meeting.",
      });
    },
    [
      activeConversation,
      announceGroupMeetingStarted,
      channelCalls,
      conversations,
      joinCall,
      navigate,
      setActiveConversation,
      startCall,
      user,
    ]
  );

  const handleCopyMeeting = useCallback(async (meeting) => {
    try {
      const absoluteUrl = new URL(
        buildMeetingLink(meeting),
        window.location.origin
      ).toString();
      await navigator.clipboard.writeText(absoluteUrl);
      setToast({
        id: Date.now(),
        type: "success",
        message: "Meeting link copied to clipboard.",
      });
    } catch {
      setToast({
        id: Date.now(),
        type: "error",
        message: "Unable to copy the meeting link.",
      });
    }
  }, [buildMeetingLink]);

  const handleEditMeeting = useCallback((meeting) => {
    setMeetingDialogMode("edit");
    setEditingMeetingId(getId(meeting));
    setMeetingConversationId(getId(meeting?.conversationId));
    setMeetingDraft(meetingToDraft(meeting));
    setMeetingError("");
    setIsMeetingDialogOpen(true);
  }, []);

  const handleDeleteMeeting = useCallback(
    async (meeting) => {
      if (!window.confirm(`Delete "${meeting?.title || "this meeting"}"?`)) {
        return;
      }

      const meetingId = getId(meeting);
      setDeletingMeetingIds((current) =>
        current.includes(meetingId) ? current : [...current, meetingId]
      );

      try {
        await new Promise((resolve) => window.setTimeout(resolve, 220));
        const response = await deleteChatMeeting(meetingId);
        if (response?.chatMessage) {
          receiveMessage({
            conversationId: getId(meeting.conversationId),
            message: response.chatMessage,
          });
        }
        await refreshMeetings();
        setToast({
          id: Date.now(),
          type: "success",
          message: response?.message || "Meeting deleted successfully.",
        });
      } catch (error) {
        setToast({
          id: Date.now(),
          type: "error",
          message: error?.response?.data?.message || error?.message || "Unable to delete meeting.",
        });
      } finally {
        setDeletingMeetingIds((current) => current.filter((id) => id !== meetingId));
      }
    },
    [receiveMessage, refreshMeetings]
  );

  const handleSaveMeeting = useCallback(async ({ startNow = false } = {}) => {
    const conversationId = meetingConversationId || activeConversationId;
    if (!conversationId && meetingDialogMode === "create") {
      setMeetingError("Select a chat before creating a meeting.");
      return;
    }
    const startConversation = conversations.find((item) => getId(item) === conversationId);
    if (startNow && !startConversation) {
      setMeetingError("Select a chat before starting a meeting.");
      return;
    }

    const payload = toMeetingPayload(
      startNow
        ? { ...meetingDraft, startDateTime: new Date(Date.now() + 60 * 1000).toISOString(), durationMinutes: "60" }
        : meetingDraft
    );

    if (!payload.title) {
      setMeetingError("Meeting title is required.");
      return;
    }

    setIsSavingMeeting(true);
    setMeetingError("");

    try {
      const response =
        meetingDialogMode === "edit" && editingMeetingId
          ? await updateChatMeeting(editingMeetingId, payload)
          : await scheduleChatMeeting(conversationId, payload);

      if (response?.chatMessage) {
        receiveMessage({
          conversationId:
            conversationId || getId(response?.meeting?.conversationId),
          message: response.chatMessage,
        });
      }

      await refreshMeetings();
      setIsMeetingDialogOpen(false);
      setEditingMeetingId("");
      setIsSidebarOpen(false);
      if (startNow && response?.meeting) {
        if (startConversation.type !== "direct") {
          try {
            await announceGroupMeetingStarted(
              conversationId,
              getId(response.meeting)
            );
          } catch (error) {
            setToast({
              id: Date.now(),
              type: "warning",
              message: `Meeting created, but group members could not be notified: ${
                error?.message || "Please try again."
              }`,
            });
            return;
          }
        } else {
          await setActiveConversation(conversationId).catch(() => {});
          navigate(`/chat?conversation=${encodeURIComponent(conversationId)}`);
          setActiveModule("chats");
          await startCall({
            conversation: startConversation,
            callType: "video",
            meetingId: getId(response.meeting),
            notifyMessage: `${user?.name || "A teammate"} started the meeting "${response.meeting.title || "Meeting"}"`,
          });
        }
      } else {
        setActiveModule("meetings");
      }
      setToast({
        id: Date.now(),
        type: response?.warning ? "warning" : "success",
        message: [startNow
          ? startConversation?.type !== "direct"
            ? "Meeting started. Group members have been notified."
            : "Meeting created. Review your devices to join."
          : response?.message || "Meeting saved successfully.", response?.warning]
          .filter(Boolean)
          .join(" "),
      });
    } catch (error) {
      setMeetingError(
        error?.response?.data?.message || error?.message || "Unable to save meeting."
      );
    } finally {
      setIsSavingMeeting(false);
    }
  }, [
    activeConversationId,
    announceGroupMeetingStarted,
    conversations,
    editingMeetingId,
    meetingDialogMode,
    meetingDraft,
    meetingConversationId,
    navigate,
    receiveMessage,
    refreshMeetings,
    setActiveConversation,
    startCall,
    user,
  ]);

  useEffect(() => {
    if (!queryMeetingId || !meetings.length) return;
    const meeting = meetings.find((item) => getId(item) === queryMeetingId);
    if (!meeting) return;
    setActiveModule("chats");
    handleJoinMeeting(meeting).catch(() => {});
  }, [handleJoinMeeting, meetings, queryMeetingId]);

  useEffect(() => {
    if (!waitingMeetingIds.length) {
      return;
    }

    const nextWaitingIds = waitingMeetingIds.filter((meetingId) => {
      const waitingMeeting = meetings.find((item) => getId(item) === meetingId);
      const conversationId = getId(waitingMeeting?.conversationId);
      return !channelCalls[conversationId]?.callId;
    });

    if (nextWaitingIds.length !== waitingMeetingIds.length) {
      setWaitingMeetingIds(nextWaitingIds);
      setToast({
        id: Date.now(),
        type: "success",
        message: "Meeting started. Join the in-app call now.",
      });
    }
  }, [channelCalls, meetings, waitingMeetingIds]);

  const getMeetingActionMeta = useCallback(
    (meeting) => {
      const conversationId = getId(meeting?.conversationId);
      const meetingId = getId(meeting);
      const activeConversationCall = channelCalls[conversationId] || null;
      const isHost = getId(meeting?.scheduledBy) === getId(user);
      const status = getMeetingStatus(meeting);
      const meetingStartTime = meeting?.startTime ? new Date(meeting.startTime).getTime() : null;
      const isStartWindowOpen = !meetingStartTime || meetingStartTime <= Date.now();

      if (activeConversationCall?.callId) {
        return {
          label: "Join",
          disabled: false,
        };
      }

      if (isHost) {
        if (status === "completed") {
          return {
            label: "Completed",
            disabled: true,
          };
        }

        if (!isStartWindowOpen) {
          return {
            label: "Starts Soon",
            disabled: true,
          };
        }

        return {
          label: "Start Meeting",
          disabled: false,
        };
      }

      return {
        label: waitingMeetingIds.includes(meetingId) ? "Waiting for Host" : "Waiting for Host",
        disabled: false,
      };
    },
    [channelCalls, user, waitingMeetingIds]
  );

  const renderModuleContent = () => {
    if (activeModule === "activity") {
      return (
        <div className="flex h-full min-w-0 flex-1 overflow-hidden bg-white dark:bg-slate-950">
          <ChatActivityPanel
            activities={activities}
            error={activityError}
            isMarkingRead={isMarkingActivityRead}
            isLoading={isLoadingActivity}
            onMarkAllRead={handleMarkAllActivityRead}
            onSelect={handleSelectActivity}
            selectedActivityId={selectedActivity?.id}
          />
          <ChatWindow
            conversation={activeConversation}
            currentUser={user}
            focusMessage={selectedActivity}
            hasMore={Boolean(hasMoreByConversation[activeConversationId])}
            isLoadingMessages={isLoadingMessages}
            messages={activeMessages}
            onlineUsers={onlineUsers}
            onDelete={deleteConversation}
            onLoadOlder={() => activeConversationId && loadMessages(activeConversationId, { older: true })}
            onOpenMeetingDialog={openCreateMeetingDialog}
            onSend={sendMessage}
            onToggleConversationPreference={(field) =>
              activeConversationId && toggleConversationPreference(activeConversationId, field)
            }
            onToggleSidebar={() => setIsSidebarOpen(true)}
            typingUsers={typingUsers}
          />
        </div>
      );
    }

    if (activeModule === "meetings") {
      return (
        <ChatMeetingsPanel
          currentUser={user}
          deletingMeetingIds={deletingMeetingIds}
          getMeetingActionMeta={getMeetingActionMeta}
          meetings={meetings}
          search={meetingSearch}
          selectedFilter={meetingFilter}
          onCopy={handleCopyMeeting}
          onDelete={handleDeleteMeeting}
          onEdit={handleEditMeeting}
          onJoin={handleJoinMeeting}
          onNewMeeting={openCreateMeetingDialog}
          onSearchChange={setMeetingSearch}
          onFilterChange={setMeetingFilter}
        />
      );
    }

    if (activeModule === "people") {
      return (
        <ChatPeoplePanel
          activeCall={activeCall}
          callPresence={callPresence}
          conversations={conversations}
          currentUser={user}
          onlineUsers={onlineUsers}
          onBackToChats={() => setActiveModule("chats")}
          onCreateDirect={handleCreateDirectConversation}
          onOpenConversation={handleSelectConversation}
          onStartCall={startCall}
        />
      );
    }



    return (
      <ChatWindow
        conversation={activeConversation}
        currentUser={user}
        hasMore={Boolean(hasMoreByConversation[activeConversationId])}
        isLoadingMessages={isLoadingMessages}
        messages={activeMessages}
        onlineUsers={onlineUsers}
        onDelete={deleteConversation}
        onLoadOlder={() =>
          activeConversationId &&
          loadMessages(activeConversationId, {
            older: true,
          })
        }
        onOpenMeetingDialog={openCreateMeetingDialog}
        onSend={sendMessage}
        onToggleConversationPreference={(field) =>
          activeConversationId && toggleConversationPreference(activeConversationId, field)
        }
        onToggleSidebar={() => setIsSidebarOpen(true)}
        typingUsers={typingUsers}
      />
    );
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-slate-100">
      <ChatModuleNav activeModule={activeModule} onSelect={setActiveModule} />
      {activeModule === "chats" ? (
        <ChatSidebar
          activeModule={activeModule}
          activeConversationId={activeConversationId}
          conversations={filteredConversations}
          currentUserId={getId(user)}
          messageRequests={messageRequests}
          messageRequestError={messageRequestError}
          isOpen={isSidebarOpen}
          onlineUsers={onlineUsers}
          onClose={() => setIsSidebarOpen(false)}
          onCreateDirect={createDirectConversation}
          onCreateGroup={createGroupConversation}
          onAcceptRequest={handleAcceptMessageRequest}
          onDeclineRequest={handleDeclineMessageRequest}
          onDelete={deleteConversation}
          onSearch={searchUsers}
          onSelect={handleSelectConversation}
          onSelectModule={(moduleId) => {
            setActiveModule(moduleId);
            if (moduleId !== "chats") {
              setIsSidebarOpen(false);
            }
          }}
          searchResults={searchResults}
        />
      ) : null}
      {renderModuleContent()}
      <ChatMeetingDialog
        conversation={meetingConversation}
        conversations={conversations}
        draft={meetingDraft}
        error={meetingError}
        isOpen={isMeetingDialogOpen}
        isSaving={isSavingMeeting}
        mode={meetingDialogMode}
        onChange={handleMeetingChange}
        onConversationChange={setMeetingConversationId}
        onClose={setIsMeetingDialogOpen}
        onSave={handleSaveMeeting}
        selectedConversationId={meetingConversationId}
      />
      <ToastNotice toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
};

export default ChatPage;
