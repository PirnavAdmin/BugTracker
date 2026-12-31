import { useEffect, useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import ToastNotice from "@/components/shared/ToastNotice";
import { useAuth } from "@/hooks/use-auth";
import { useChatStore } from "@/lib/chatStore";
import { getPageTitle } from "@/lib/pageTitle";
import { getChatSocket } from "@/lib/socket";
import { getChatPushPublicKey, saveChatPushSubscription } from "@/lib/api";

const NOTIFICATION_SOUND_URL = `${import.meta.env.BASE_URL}audio/notification.mp3`;
const NOTIFICATION_ICON_URL = `${import.meta.env.BASE_URL}icons/icon-192x192.png`;

const playNotificationSound = () => {
  try {
    const audio = new Audio(NOTIFICATION_SOUND_URL);
    audio.preload = "auto";
    audio.play().catch((playError) => {
      console.debug("Notification sound playback delayed:", playError?.message || playError);
    });
  } catch (err) {
    console.debug("Notification audio error:", err?.message || err);
  }
};

const getId = (value) => String(value?._id || value?.id || value || "");

const getSenderName = (message) =>
  message?.senderId?.name || message?.sender?.name || "New chat message";

const getMessagePreview = (message) => {
  const text = String(message?.message || "").trim();

  if (text) {
    return text;
  }

  return Array.isArray(message?.attachments) && message.attachments.length
    ? "Sent an attachment"
    : "Sent a message";
};

const decodePushPublicKey = (encodedKey) => {
  const base64 = String(encodedKey || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return Uint8Array.from(window.atob(padded), (character) => character.charCodeAt(0));
};

const ChatRealtimeBridge = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { token, user } = useAuth();
  const [toast, setToast] = useState(null);
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const loadConversations = useChatStore((state) => state.loadConversations);
  const loadMessageRequests = useChatStore((state) => state.loadMessageRequests);
  const markSeenLocal = useChatStore((state) => state.markSeenLocal);
  const receiveMessage = useChatStore((state) => state.receiveMessage);
  const setCurrentUserId = useChatStore((state) => state.setCurrentUserId);
  const setOnlineUsers = useChatStore((state) => state.setOnlineUsers);
  const setTyping = useChatStore((state) => state.setTyping);
  const currentUserId = getId(user);
  const activeConversationRef = useRef("");
  const currentUserIdRef = useRef("");
  const pathnameRef = useRef(location.pathname);
  const unreadBackgroundCountRef = useRef(0);
  const originalTitleRef = useRef(document.title || "PLUXCODE");

  useEffect(() => {
    activeConversationRef.current = String(activeConversationId || "");
  }, [activeConversationId]);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  useEffect(() => {
    pathnameRef.current = location.pathname;
    originalTitleRef.current = getPageTitle(location.pathname);
  }, [location.pathname]);

  useEffect(() => {
    setCurrentUserId(currentUserId);
  }, [currentUserId, setCurrentUserId]);

  // Register this device for Web Push so chat messages can arrive when the app is closed.
  useEffect(() => {
    if (!token || !("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      return;
    }

    let cancelled = false;
    const enableChatPush = async () => {
      try {
        const permission = Notification.permission === "default"
          ? await Notification.requestPermission()
          : Notification.permission;

        if (cancelled || permission !== "granted") return;

        const serviceWorkerUrl = new URL(`${import.meta.env.BASE_URL}sw.js`, window.location.origin);
        const registration = await navigator.serviceWorker.register(serviceWorkerUrl);
        const publicKey = await getChatPushPublicKey();
        if (cancelled || !publicKey) return;

        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: decodePushPublicKey(publicKey),
          });
        }

        if (!cancelled) {
          await saveChatPushSubscription(subscription.toJSON());
        }
      } catch (error) {
        console.warn("Unable to enable chat push notifications:", error?.message || error);
      }
    };

    void enableChatPush();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Restore document title when user focuses back to the tab
  useEffect(() => {
    if (!document.title.startsWith("(")) {
      originalTitleRef.current = document.title || "PLUXCODE";
    }

    const resetTitleAndCount = () => {
      unreadBackgroundCountRef.current = 0;
      if (document.title !== originalTitleRef.current) {
        document.title = originalTitleRef.current;
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        resetTitleAndCount();
      }
    };

    window.addEventListener("focus", resetTitleAndCount);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", resetTitleAndCount);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (document.title !== originalTitleRef.current) {
        document.title = originalTitleRef.current;
      }
    };
  }, []);

  useEffect(() => {
    if (!token) {
      return undefined;
    }

    loadConversations({ force: true });
    loadMessageRequests().catch((error) => {
      console.error("Unable to load message requests:", error?.message || error);
    });

    const socket = getChatSocket(token);

    if (!socket) {
      return undefined;
    }

    const handleReceiveMessage = (payload) => {
      const message = payload?.message;
      const conversationId = String(payload?.conversationId || message?.conversationId || "");
      const senderId = getId(message?.senderId);
      const isOwnMessage = senderId === currentUserIdRef.current;

      const isTabHidden = document.hidden || !document.hasFocus();
      const isOpenConversation =
        pathnameRef.current === "/chat" && conversationId === activeConversationRef.current;
      const isActivelyViewing = isOpenConversation && !isTabHidden;

      const cutoff = useChatStore.getState().clearedAtByConversation[conversationId];
      if (cutoff && new Date(message?.createdAt) <= new Date(cutoff)) return;
      receiveMessage(payload);

      if (!isOwnMessage && !isActivelyViewing) {
        const senderName = getSenderName(message);
        const messagePreview = getMessagePreview(message);

        // 1. Play custom notification sound
        playNotificationSound();

        const openTargetConversation = () => {
          window.focus();
          if (conversationId) {
            useChatStore.getState().setActiveConversation(conversationId);
          }
          navigate("/chat");
        };

        // 2. If tab is in background (other tab or minimized), show native OS notification & update tab title
        if (isTabHidden) {
          unreadBackgroundCountRef.current += 1;
          document.title = `(${unreadBackgroundCountRef.current}) 💬 ${senderName}: ${messagePreview}`;

          if ("Notification" in window) {
            const showNotification = () => {
              try {
                const desktopNotification = new Notification(senderName, {
                  body: messagePreview,
                  icon: NOTIFICATION_ICON_URL,
                  badge: NOTIFICATION_ICON_URL,
                  tag: `chat-${conversationId}`,
                  renotify: true,
                });

                desktopNotification.onclick = () => {
                  desktopNotification.close();
                  openTargetConversation();
                };
              } catch (err) {
                console.debug("Desktop notification error:", err?.message || err);
              }
            };

            if (Notification.permission === "granted") {
              showNotification();
            } else if (Notification.permission === "default") {
              Notification.requestPermission().then((perm) => {
                if (perm === "granted") {
                  showNotification();
                }
              });
            }
          }
        } else {
          // If in website on another page (e.g. /projects or different conversation)
          setToast({
            id: `${conversationId}-${getId(message)}-${Date.now()}`,
            type: "chat",
            title: senderName,
            message: messagePreview,
            onClick: openTargetConversation,
          });
        }
      }
    };

    const handleOnlineUsers = (users) => setOnlineUsers(users);
    const handleTyping = (payload) =>
      setTyping({
        conversationId: payload.conversationId,
        user: payload.user,
        stopped: payload.stopped,
      });
    const handleMessageSeen = (payload) => markSeenLocal(payload);
    const handleRenamed = (payload) => useChatStore.getState().applyConversationRenamed(payload);
    const handleCleared = (payload) => {
      useChatStore.getState().applyConversationCleared(payload);
      setToast(null);
      unreadBackgroundCountRef.current = useChatStore.getState().getTotalUnread();
      document.title = unreadBackgroundCountRef.current
        ? `(${unreadBackgroundCountRef.current}) ${originalTitleRef.current}`
        : originalTitleRef.current;
    };
    const handleReactionUpdated = (payload) => {
      useChatStore.getState().updateMessageReactions(payload);
    };
    const handleMessageEdited = (payload) => {
      useChatStore.getState().updateMessageEdited(payload);
    };
    const handleMessageDeleted = (payload) => {
      useChatStore.getState().updateMessageDeleted(payload);
    };
    const handleMessagePinned = (payload) => {
      useChatStore.getState().updateMessagePinned(payload);
    };
    const handleConnect = () => {
      loadConversations({ force: true });
      loadMessageRequests({ force: true }).catch((error) => {
        console.error("Unable to refresh message requests:", error?.message || error);
      });
      const currentConversationId = useChatStore.getState().activeConversationId;

      if (currentConversationId) {
        socket.emit("join_conversation", { conversationId: currentConversationId });
        socket.emit("mark_seen", { conversationId: currentConversationId });
      }
    };
    const handleMessageRequestReceived = () => {
      loadMessageRequests({ force: true }).catch((error) => {
        console.error("Unable to refresh message requests:", error?.message || error);
      });
      setToast({
        id: `request-${Date.now()}`,
        type: "chat",
        title: "New message request",
        message: "Open Chat to review the request.",
        onClick: () => navigate("/chat"),
      });
    };
    const handleMessageRequestAccepted = () => {
      loadConversations({ force: true });
    };
    const handleMeetingStarted = (notification = {}) => {
      if (notification.type !== "meeting" || !notification.conversationId) {
        return;
      }

      if (
        getId(notification.actorId) === currentUserIdRef.current &&
        !document.hidden &&
        document.hasFocus()
      ) {
        return;
      }

      const conversationId = getId(notification.conversationId);
      setToast({
        id: notification._id || notification.id || `meeting-${conversationId}-${Date.now()}`,
        type: "chat",
        title: notification.title || "Meeting started",
        message: notification.text || "A group meeting has started. Join now.",
        onClick: () => navigate(`/chat?conversation=${encodeURIComponent(conversationId)}`),
      });
    };
    const handleMessageRequestDeclined = (payload) => {
      const conversationId = String(payload?.conversationId || "");
      const wasActive = conversationId === useChatStore.getState().activeConversationId;
      useChatStore.getState().removePendingConversation(conversationId);
      loadConversations({ force: true });
      if (wasActive && pathnameRef.current === "/chat") {
        navigate("/chat");
      }
    };

    socket.on("conversation_cleared", handleCleared);
    socket.on("conversation_renamed", handleRenamed);
    socket.on("receive_message", handleReceiveMessage);
    socket.on("online_users", handleOnlineUsers);
    socket.on("user_typing", handleTyping);
    socket.on("message_seen", handleMessageSeen);
    socket.on("message:reaction_updated", handleReactionUpdated);
    socket.on("message:edited", handleMessageEdited);
    socket.on("message:deleted", handleMessageDeleted);
    socket.on("message:pinned", handleMessagePinned);
    socket.on("notification_received", handleMeetingStarted);
    socket.on("message_request_received", handleMessageRequestReceived);
    socket.on("conversation_request_accepted", handleMessageRequestAccepted);
    socket.on("conversation_request_declined", handleMessageRequestDeclined);
    socket.on("connect", handleConnect);
    socket.connect();

    return () => {
      socket.off("conversation_cleared", handleCleared);
      socket.off("conversation_renamed", handleRenamed);
      socket.off("receive_message", handleReceiveMessage);
      socket.off("online_users", handleOnlineUsers);
      socket.off("user_typing", handleTyping);
      socket.off("message_seen", handleMessageSeen);
      socket.off("message:reaction_updated", handleReactionUpdated);
      socket.off("message:edited", handleMessageEdited);
      socket.off("message:deleted", handleMessageDeleted);
      socket.off("message:pinned", handleMessagePinned);
      socket.off("notification_received", handleMeetingStarted);
      socket.off("message_request_received", handleMessageRequestReceived);
      socket.off("conversation_request_accepted", handleMessageRequestAccepted);
      socket.off("conversation_request_declined", handleMessageRequestDeclined);
      socket.off("connect", handleConnect);
    };
  }, [
    loadConversations,
    loadMessageRequests,
    markSeenLocal,
    navigate,
    receiveMessage,
    setOnlineUsers,
    setTyping,
    token,
  ]);

  useEffect(() => {
    if (!toast) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => setToast(null), 5000);

    return () => window.clearTimeout(timeoutId);
  }, [toast]);

  return (
    <ToastNotice
      icon={<MessageCircle className="h-5 w-5" />}
      toast={toast}
      onDismiss={() => setToast(null)}
    />
  );
};

export default ChatRealtimeBridge;
