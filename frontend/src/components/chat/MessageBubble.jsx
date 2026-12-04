import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Ban,
  Bug,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronRight,
  Clock3,
  Copy,
  CornerDownRight,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Forward,
  ImageIcon,
  Link2,
  Mail,
  MoreHorizontal,
  Pencil,
  Pin,
  Reply,
  Smile,
  SmilePlus,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import UserAvatar from "@/components/shared/UserAvatar";
import { Button } from "@/components/ui/button";
import { fetchChatAttachmentBlob } from "@/lib/api";
import { splitMessageLinks } from "@/lib/chat-message-links";
import { cn, formatDateTime, formatTime } from "@/lib/utils";
import TeamsReactionPicker, { TeamsMoreReactionsIcon } from "./TeamsReactionPicker";
import {
  getStoredCustomReactions,
  applySkinTone,
  getStoredSkinTone,
} from "./CustomiseReactionsModal";

const QUICK_REACTIONS = ["👍", "❤️", "😆", "😮"];

const formatFileSize = (size = 0) => {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

const getId = (value) => String(value?._id || value?.id || value || "");
const getAttachmentName = (attachment = {}) =>
  attachment.fileName || attachment.name || "Attachment";
const getAttachmentUrl = (attachment = {}) =>
  attachment.fileUrl || attachment.url || "";
const getAttachmentType = (attachment = {}) =>
  attachment.fileType || attachment.type || "";
const isImageAttachment = (attachment = {}) =>
  getAttachmentType(attachment).startsWith("image/");

// Code Snippet Card with language header and copy button
const CodeSnippetBlock = ({ language, code, isOwn }) => {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard?.writeText?.(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className={cn(
        "my-2 overflow-hidden rounded-xl border text-xs shadow-xs",
        isOwn
          ? "border-blue-400/40 bg-slate-950/90 text-slate-100"
          : "border-slate-300/80 bg-slate-900 text-slate-100 dark:border-slate-800"
      )}
    >
      <div className="flex items-center justify-between border-b border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-bold text-slate-400">
        <span className="uppercase tracking-wider font-mono">{language || "Code"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 text-[11px] font-semibold text-slate-300 transition hover:text-white"
          title="Copy code"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="dashboard-scrollbar max-h-72 overflow-x-auto p-3 font-mono text-[12px] leading-relaxed selection:bg-blue-500 selection:text-white">
        <code>{code}</code>
      </pre>
    </div>
  );
};

// Render plain text with Agile issue tags (BTS-101, #45) and search highlights
const renderPlainTextWithIssueTagsAndSearch = (
  textSegment,
  isOwn,
  searchQuery,
  linkIssueTags = true
) => {
  if (!textSegment) return null;

  const issueRegex = /(\b[A-Z]{2,10}-\d+\b|\B#[0-9]+\b)/g;
  const parts = textSegment.split(issueRegex);

  return parts.map((part, idx) => {
    if (linkIssueTags && issueRegex.test(part)) {
      const issueKey = part.startsWith("#") ? part.slice(1) : part;
      return (
        <a
          key={`issue-${idx}`}
          href={`/issues/${encodeURIComponent(issueKey)}`}
          className={cn(
            "inline-flex items-center gap-1 mx-0.5 rounded px-1.5 py-0.5 text-xs font-bold transition select-all",
            isOwn
              ? "bg-white/20 text-white hover:bg-white/30"
              : "bg-blue-100/90 text-blue-700 hover:bg-blue-200 dark:bg-blue-950/70 dark:text-blue-300 dark:hover:bg-blue-900"
          )}
          title={`Agile Issue: ${part}`}
        >
          <Bug className="h-3 w-3 shrink-0 inline-block opacity-90" />
          <span>{part}</span>
        </a>
      );
    }

    if (searchQuery && searchQuery.trim()) {
      const query = searchQuery.trim();
      const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
      const subParts = part.split(regex);
      return (
        <span key={`sub-${idx}`}>
          {subParts.map((sub, subIdx) =>
            regex.test(sub) ? (
              <mark
                key={`mark-${subIdx}`}
                className="rounded bg-amber-300 px-0.5 font-semibold text-slate-950 dark:bg-amber-400 dark:text-slate-950"
              >
                {sub}
              </mark>
            ) : (
              sub
            )
          )}
        </span>
      );
    }

    return part;
  });
};

const renderTextWithIssueTagsAndSearch = (textSegment, isOwn, searchQuery) =>
  splitMessageLinks(textSegment).map((part, idx) =>
    part.type === "link" ? (
      <a
        key={`url-${idx}`}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "underline underline-offset-2",
          isOwn
            ? "text-white hover:text-blue-100"
            : "text-blue-700 hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-200"
        )}
      >
        {renderPlainTextWithIssueTagsAndSearch(part.text, isOwn, searchQuery, false)}
      </a>
    ) : (
      <span key={`text-${idx}`}>
        {renderPlainTextWithIssueTagsAndSearch(part.text, isOwn, searchQuery)}
      </span>
    )
  );

// Formatted text supporting code blocks, inline code, bold, italic, strikethrough, agile issues & search
const FormattedMessageText = ({ text, searchQuery, isOwn }) => {
  if (!text) return null;

  // Split by fenced code blocks (```lang\n...```)
  const blocks = [];
  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;

  while ((match = codeBlockRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      blocks.push({ type: "text", content: text.slice(lastIndex, match.index) });
    }
    blocks.push({
      type: "code",
      language: match[1] || "code",
      code: match[2].trimEnd(),
    });
    lastIndex = codeBlockRegex.lastIndex;
  }
  if (lastIndex < text.length) {
    blocks.push({ type: "text", content: text.slice(lastIndex) });
  }

  const renderFormattedLine = (line, lineIndex) => {
    const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~)/g);

    return (
      <span key={`line-${lineIndex}`} className="block min-h-[1.25rem]">
        {parts.map((part, partIndex) => {
          if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
            return (
              <code
                key={partIndex}
                className={cn(
                  "rounded px-1.5 py-0.5 font-mono text-[12px] font-medium",
                  isOwn
                    ? "bg-white/20 text-white"
                    : "bg-slate-200/70 text-slate-800 dark:bg-slate-800 dark:text-pink-400"
                )}
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return <strong key={partIndex} className="font-extrabold">{part.slice(2, -2)}</strong>;
          }
          if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
            return <em key={partIndex} className="italic">{part.slice(1, -1)}</em>;
          }
          if (part.startsWith("~~") && part.endsWith("~~") && part.length > 4) {
            return <del key={partIndex} className="line-through opacity-70">{part.slice(2, -2)}</del>;
          }

          return (
            <span key={partIndex}>
              {renderTextWithIssueTagsAndSearch(part, isOwn, searchQuery)}
            </span>
          );
        })}
      </span>
    );
  };

  return (
    <div className="whitespace-pre-wrap break-words text-sm leading-6 selection:bg-blue-200 selection:text-slate-950">
      {blocks.map((block, idx) => {
        if (block.type === "code") {
          return (
            <CodeSnippetBlock
              key={`code-${idx}`}
              language={block.language}
              code={block.code}
              isOwn={isOwn}
            />
          );
        }
        const lines = block.content.split("\n");
        return (
          <div key={`txt-${idx}`}>
            {lines.map((line, lineIdx) => renderFormattedLine(line, lineIdx))}
          </div>
        );
      })}
    </div>
  );
};

const MeetingCard = ({ metadata = {}, isOwn }) => {
  const [copied, setCopied] = useState(false);
  const subject = metadata.title || "Chat meeting";
  const joinUrl = metadata.meetingUrl || "";
  const meetingPath = (() => {
    try {
      const url = new URL(joinUrl, window.location.origin);
      return `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return joinUrl;
    }
  })();
  const handleCopyLink = async () => {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(new URL(joinUrl, window.location.origin).toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-[18px] border shadow-sm",
        isOwn
          ? "border-white/20 bg-white/10 text-white"
          : "border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-100"
      )}
    >
      <div className={cn("flex items-start gap-3 px-4 py-3", isOwn ? "bg-white/8" : "bg-white dark:bg-slate-900/90")}>
        <span
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl",
            isOwn ? "bg-white/14" : "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-100"
          )}
        >
          <CalendarDays className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">{subject}</p>
          <p className={cn("mt-1 text-xs font-medium", isOwn ? "text-white/84" : "text-slate-500 dark:text-slate-400")}>
            In-app chat meeting
          </p>
        </div>
      </div>
      <div className="space-y-2 px-4 py-3">
        <div className={cn("text-xs font-semibold", isOwn ? "text-white/84" : "text-slate-600 dark:text-slate-300")}>
          {formatDateTime(metadata.startTime)}
        </div>
        <div
          className={cn(
            "flex flex-wrap items-center gap-3 text-xs font-semibold",
            isOwn ? "text-white/84" : "text-slate-600 dark:text-slate-300"
          )}
        >
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className="h-3.5 w-3.5" />
            {metadata.durationMinutes || 0} minutes
          </span>
          <span className="inline-flex items-center gap-1.5">
            <UsersRound className="h-3.5 w-3.5" />
            {metadata.participantCount || 0} participants
          </span>
        </div>
        {joinUrl ? (
          <Link
            to={meetingPath}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition",
              isOwn
                ? "bg-white text-slate-950 hover:bg-slate-100"
                : "bg-slate-950 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            )}
          >
            Join meeting
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        ) : null}
        {joinUrl ? (
          <button
            type="button"
            onClick={handleCopyLink}
            className={cn(
              "ml-2 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition",
              isOwn
                ? "border-white/30 text-white hover:bg-white/10"
                : "border-slate-200 text-slate-700 hover:bg-white dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            )}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy link"}
          </button>
        ) : null}
      </div>
    </div>
  );
};

const AttachmentCard = ({
  attachment,
  attachmentIndex,
  conversationId,
  isOwn,
  messageId,
  onPreview,
}) => {
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);
  const fileName = getAttachmentName(attachment);
  const fileUrl = getAttachmentUrl(attachment);
  const fileType = getAttachmentType(attachment);
  const canLoadAttachment = Boolean(conversationId && messageId && fileUrl);

  useEffect(() => {
    if (!isImageAttachment(attachment) || !canLoadAttachment) {
      setImageUrl("");
      return undefined;
    }

    let objectUrl = "";
    let isCurrent = true;
    setImageLoadFailed(false);
    fetchChatAttachmentBlob({ conversationId, messageId, attachmentIndex })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (isCurrent) {
          setImageUrl(objectUrl);
        }
      })
      .catch(() => {
        if (isCurrent) {
          setImageLoadFailed(true);
        }
      });

    return () => {
      isCurrent = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [attachment, attachmentIndex, canLoadAttachment, conversationId, messageId]);

  const handleDownload = async () => {
    if (!canLoadAttachment || isDownloading) return;

    setIsDownloading(true);
    try {
      const blob = await fetchChatAttachmentBlob({
        conversationId,
        messageId,
        attachmentIndex,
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
    } finally {
      setIsDownloading(false);
    }
  };

  if (isImageAttachment(attachment) && imageUrl && !imageLoadFailed) {
    return (
      <button
        type="button"
        className="group block w-64 max-w-full overflow-hidden rounded-[18px] border border-white/35 bg-white/16 text-left shadow-sm sm:w-80"
        onClick={() => onPreview({ fileName, fileUrl: imageUrl })}
      >
        <img
          src={imageUrl}
          alt={fileName}
          loading="lazy"
          onError={() => setImageLoadFailed(true)}
          className="max-h-72 w-full bg-white/18 object-contain transition duration-200 group-hover:scale-[1.015]"
        />
        <span
          className={cn(
            "flex items-center gap-2 px-3 py-2 text-xs font-semibold",
            isOwn ? "text-white/90" : "text-slate-600 dark:text-slate-300"
          )}
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span className="truncate">{fileName}</span>
        </span>
      </button>
    );
  }

  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-3 rounded-[18px] border px-3 py-3 text-left shadow-sm",
        isOwn
          ? "border-white/25 bg-white/14 text-white"
          : "border-emerald-100 bg-[#f1faf2] text-slate-700 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-200"
      )}
    >
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl",
          isOwn ? "bg-white/18" : "bg-white text-emerald-700 dark:bg-slate-700 dark:text-emerald-400"
        )}
      >
        <FileText className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold">{fileName}</p>
        <p className={cn("mt-0.5 truncate text-xs", isOwn ? "text-white/74" : "text-slate-500 dark:text-slate-400")}>
          {imageLoadFailed ? "Preview unavailable" : fileType || "Document"}{" "}
          {formatFileSize(attachment.size)}
        </p>
      </div>
      {canLoadAttachment ? (
        <button
          type="button"
          onClick={handleDownload}
          disabled={isDownloading}
          className={cn(
            "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition",
            isOwn
              ? "bg-white/15 text-white hover:bg-white/25"
              : "bg-white text-emerald-700 hover:bg-emerald-50 dark:bg-slate-700 dark:text-emerald-400 dark:hover:bg-slate-600"
          )}
          aria-label={`Download ${fileName}`}
          title={isDownloading ? "Downloading" : "Download"}
        >
          <Download className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
};

const MessageBubble = memo(
  ({
    conversation,
    currentUserId,
    message,
    onDelete,
    onEdit,
    onForward,
    onJumpToMessage,
    onMarkAsUnread,
    onPin,
    onReact,
    onReply,
    searchQuery = "",
  }) => {
    const [previewImage, setPreviewImage] = useState(null);
    const [copied, setCopied] = useState(false);
    const [copiedLink, setCopiedLink] = useState(false);
    const [isHovered, setIsHovered] = useState(false);
    const [showEmojiStrip, setShowEmojiStrip] = useState(false);
    const [showMoreReactions, setShowMoreReactions] = useState(false);
    const [showMoreActions, setShowMoreActions] = useState(false);
    const [showReadReceipts, setShowReadReceipts] = useState(false);
    const [isPinned, setIsPinned] = useState(Boolean(message?.metadata?.isPinned || message?.isPinned));
    const [pickerCoords, setPickerCoords] = useState(null);
    const [quickReactions, setQuickReactions] = useState(() => getStoredCustomReactions());
    const [skinTone, setSkinTone] = useState(() => getStoredSkinTone());
    const actionMenuRef = useRef(null);
    const moreReactionsBtnRef = useRef(null);
    const pickerPopoverRef = useRef(null);

    useEffect(() => {
      const handleReactionsUpdated = (e) => {
        if (e?.detail?.reactions && Array.isArray(e.detail.reactions)) {
          setQuickReactions(e.detail.reactions);
        } else {
          setQuickReactions(getStoredCustomReactions());
        }
        if (e?.detail?.skinTone) {
          setSkinTone(e.detail.skinTone);
        }
      };
      window.addEventListener("teams_reactions_updated", handleReactionsUpdated);
      return () =>
        window.removeEventListener("teams_reactions_updated", handleReactionsUpdated);
    }, []);

    useEffect(() => {
      if (!showMoreActions && !showMoreReactions && !showReadReceipts) return;

      const handleClickOutside = (event) => {
        const inActionMenu = actionMenuRef.current?.contains(event.target);
        const inPicker = pickerPopoverRef.current?.contains(event.target);
        const inPortal = Boolean(event.target?.closest?.('[data-teams-reaction-portal="true"]'));

        if (!inActionMenu && !inPicker && !inPortal) {
          setShowMoreActions(false);
          setShowMoreReactions(false);
          setShowReadReceipts(false);
          setIsHovered(false);
        }
      };

      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }, [showMoreActions, showMoreReactions, showReadReceipts]);

    const handleTogglePin = () => {
      const nextPinned = !isPinned;
      setIsPinned(nextPinned);
      onPin?.(messageId, nextPinned);
      setShowMoreActions(false);
    };

    const handleCopyLink = async () => {
      const convId = getId(message?.conversationId || conversation);
      const url = `${window.location.origin}/chat?conversation=${convId}&message=${messageId}`;
      try {
        await navigator.clipboard.writeText(url);
        setCopiedLink(true);
        setTimeout(() => {
          setCopiedLink(false);
          setShowMoreActions(false);
        }, 1200);
      } catch (err) {
        console.error("Failed to copy link:", err);
      }
    };

    const messageId = getId(message);
    const sender = message?.senderId || {};
    const isOwn = getId(sender) === String(currentUserId);
    const isDeleted = Boolean(message?.deleted);
    const isEdited = Boolean(message?.edited);
    const isImportant = message?.metadata?.priority === "important";
    const legacyForwardedMatch = String(message?.message || "").match(/^\[Forwarded(?: attachment)?\]\s*/i);
    const isForwarded = Boolean(message?.metadata?.forwarded || legacyForwardedMatch);
    const displayMessage = legacyForwardedMatch
      ? String(message.message).slice(legacyForwardedMatch[0].length)
      : message?.message;
    const replyTo = message?.metadata?.replyTo;

    const updatePickerPosition = useCallback(() => {
      const btn = moreReactionsBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const pickerWidth = Math.min(345, window.innerWidth - 24);
      const pickerHeight = Math.min(440, window.innerHeight - 24);
      const margin = 12;

      let left = isOwn ? rect.right - pickerWidth : rect.left;
      left = Math.max(margin, Math.min(left, window.innerWidth - pickerWidth - margin));

      let top;
      if (rect.top >= pickerHeight + 16) {
        top = rect.top - pickerHeight - 8;
      } else {
        top = rect.bottom + 8;
      }
      top = Math.max(margin, Math.min(top, window.innerHeight - pickerHeight - margin));

      setPickerCoords({ top, left });
    }, [isOwn]);

    useEffect(() => {
      if (!showMoreReactions) {
        setPickerCoords(null);
        return;
      }
      updatePickerPosition();
      window.addEventListener("resize", updatePickerPosition);
      window.addEventListener("scroll", updatePickerPosition, true);
      return () => {
        window.removeEventListener("resize", updatePickerPosition);
        window.removeEventListener("scroll", updatePickerPosition, true);
      };
    }, [showMoreReactions, updatePickerPosition]);

    // Group reactions by emoji
    const groupedReactions = useMemo(() => {
      const reactions = Array.isArray(message?.metadata?.reactions)
        ? message.metadata.reactions
        : [];
      if (!reactions.length) return [];

      const map = new Map();
      reactions.forEach((r) => {
        if (!r?.emoji) return;
        const existing = map.get(r.emoji) || {
          emoji: r.emoji,
          count: 0,
          users: [],
          hasReacted: false,
        };
        existing.count += 1;
        existing.users.push(r);
        if (String(r.userId) === String(currentUserId)) {
          existing.hasReacted = true;
        }
        map.set(r.emoji, existing);
      });

      return Array.from(map.values());
    }, [currentUserId, message?.metadata?.reactions]);

    const handleCopy = async () => {
      if (!message?.message) return;
      try {
        await navigator.clipboard.writeText(message.message);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (err) {
        console.error("Failed to copy:", err);
      }
    };

    const participants = Array.isArray(conversation?.participants) ? conversation.participants : [];
    const participantMap = useMemo(() => {
      const map = new Map();
      participants.forEach((p) => {
        const id = getId(p);
        if (id) map.set(id, p);
      });
      return map;
    }, [participants]);

    const seenList = Array.isArray(message?.seenBy) ? message.seenBy : [];
    const seenCount = seenList.length;
    const totalParticipants = Math.max(participants.length, seenCount, 1);
    const displaySeen = seenCount > 0 ? seenCount : (seenCount === 0 && !isOwn ? 1 : Math.min(1, totalParticipants));
    const displayTotal = totalParticipants;

    const seenUsers = useMemo(() => {
      if (!seenList.length) {
        if (seenCount > 0 || !isOwn) {
          return [{ name: sender?.name || "Teammate", time: formatTime(message?.createdAt) }];
        }
        return [];
      }
      return seenList.map((entry) => {
        const p = participantMap.get(String(entry.userId || entry._id || entry));
        return {
          name: p?.name || "Teammate",
          time: entry.seenAt ? formatTime(entry.seenAt) : formatTime(message?.createdAt),
        };
      });
    }, [seenList, participantMap, seenCount, isOwn, sender?.name, message?.createdAt]);

    return (
      <>
        <motion.div
          id={`msg-${messageId}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => {
            if (!showMoreActions && !showMoreReactions && !showReadReceipts) {
              setIsHovered(false);
              setShowEmojiStrip(false);
            }
          }}
          className={cn(
            "group relative flex w-full gap-2.5 transition-colors sm:gap-3",
            isOwn ? "justify-end" : "justify-start"
          )}
        >
          {!isOwn ? (
            <UserAvatar
              user={sender}
              className="mt-1 h-9 w-9 shrink-0 rounded-2xl border border-slate-200/80 dark:border-slate-700"
              fallbackClassName="text-xs"
            />
          ) : null}

          <div
            className={cn(
              "relative flex max-w-[94%] flex-col space-y-1 sm:max-w-[75%] md:max-w-[68%]",
              isOwn ? "items-end text-right" : "items-start text-left"
            )}
          >
            {/* Sender and role header (for messages from others) */}
            {!isOwn ? (
              <div className="flex flex-wrap items-center gap-2 px-1 text-xs">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {sender?.name || "Teammate"}
                </span>
                <span className="rounded-full border border-slate-200/80 bg-white/90 px-2 py-0.2 font-semibold text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {sender?.role || "Member"}
                </span>
              </div>
            ) : null}

            {/* Main Message Bubble */}
            <div
              className={cn(
                "relative rounded-[20px] border px-3.5 py-2.5 shadow-sm transition-all sm:rounded-[22px] sm:px-4 sm:py-3",
                isDeleted
                  ? "border-dashed border-slate-300 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400"
                  : isOwn
                  ? "border-blue-600 bg-blue-600 text-white shadow-blue-500/10 dark:border-blue-700 dark:bg-blue-600 dark:text-white"
                  : "border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100",
                isImportant && !isDeleted && (isOwn ? "border-l-[4px] border-l-amber-300 shadow-md" : "border-l-[4px] border-l-rose-500 shadow-md")
              )}
            >
              {/* Teams Important Flag Banner */}
              {isImportant && !isDeleted ? (
                <div
                  className={cn(
                    "mb-2 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider",
                    isOwn ? "text-amber-200" : "text-rose-600 dark:text-rose-400"
                  )}
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Important</span>
                </div>
              ) : null}

              {/* Quoted / Replying preview header */}
              {replyTo && !isDeleted ? (
                <div
                  onClick={() => onJumpToMessage?.(replyTo.id)}
                  title="Click to jump to quoted message"
                  className={cn(
                    "mb-2.5 flex cursor-pointer items-start gap-2 rounded-xl border-l-[3.5px] px-2.5 py-1.5 text-xs transition hover:opacity-90",
                    isOwn
                      ? "border-white/90 bg-white/15 text-white"
                      : "border-blue-600 bg-blue-50/80 text-slate-700 dark:border-blue-500 dark:bg-slate-800/80 dark:text-slate-200"
                  )}
                >
                  <CornerDownRight className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-80" />
                  <div className="min-w-0 flex-1 text-left">
                    <p className="truncate font-extrabold">{replyTo.senderName || "Teammate"}</p>
                    <p className="truncate opacity-90">{replyTo.text || "Message"}</p>
                  </div>
                </div>
              ) : null}

              {/* Message Content or Deleted Placeholder */}
              {isDeleted ? (
                <div className="flex items-center gap-2 text-xs italic">
                  <Ban className="h-3.5 w-3.5 opacity-70" />
                  <span>This message was deleted</span>
                </div>
              ) : (
                <>
                  {isForwarded ? (
                    <div
                      className={cn(
                        "mb-1 flex items-center gap-1 text-[11px] font-medium italic",
                        isOwn ? "text-white/75" : "text-slate-500 dark:text-slate-400"
                      )}
                    >
                      <Forward className="h-3 w-3" />
                      <span>Forwarded</span>
                    </div>
                  ) : null}
                  {displayMessage ? (
                    <FormattedMessageText
                      text={displayMessage}
                      searchQuery={searchQuery}
                      isOwn={isOwn}
                    />
                  ) : null}

                  {message?.metadata?.type === "meeting" ? (
                    <div className={cn(message?.message && "mt-3")}>
                      <MeetingCard metadata={message.metadata} isOwn={isOwn} />
                    </div>
                  ) : null}

                  {Array.isArray(message?.attachments) && message.attachments.length ? (
                    <div className={cn("space-y-2", message?.message && "mt-3")}>
                      {message.attachments.map((attachment, index) => (
                        <AttachmentCard
                          key={`${getAttachmentName(attachment)}-${index}`}
                          attachment={attachment}
                          attachmentIndex={index}
                          conversationId={getId(message.conversationId)}
                          isOwn={isOwn}
                          messageId={messageId}
                          onPreview={setPreviewImage}
                        />
                      ))}
                    </div>
                  ) : null}
                </>
              )}

              {/* Teams Floating Action Bar (on hover) */}
              {!isDeleted && (isHovered || showMoreReactions || showMoreActions) ? (
                <div
                  ref={actionMenuRef}
                  onMouseEnter={() => setIsHovered(true)}
                  className={cn(
                    "absolute bottom-full mb-1.5 z-30 flex w-max max-w-none items-center gap-0.5 rounded-full border border-slate-200/90 bg-white/95 px-1.5 py-1 text-slate-700 shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200",
                    isOwn ? "right-0" : "left-0"
                  )}
                >
                  <span aria-hidden="true" className="absolute left-0 top-full h-2 w-full" />
                  {/* Quick Reaction Emojis - customized by user */}
                  {quickReactions.map((emoji) => {
                    const displayEmoji = applySkinTone(emoji, skinTone);
                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => onReact?.(messageId, displayEmoji)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm sm:text-base transition-transform hover:scale-125 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={`React with ${displayEmoji}`}
                      >
                        {displayEmoji}
                      </button>
                    );
                  })}

                  {/* More Reactions Palette */}
                  <div className="group/more relative shrink-0">
                    <button
                      ref={moreReactionsBtnRef}
                      type="button"
                      onClick={() => {
                        setShowMoreReactions((cur) => !cur);
                        setShowMoreActions(false);
                      }}
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110 active:scale-95",
                        showMoreReactions && "ring-2 ring-indigo-500/50"
                      )}
                      title="More reactions"
                      aria-label="More reactions"
                    >
                      <TeamsMoreReactionsIcon className="h-6 w-6" />
                    </button>

                    {/* Teams Reaction Picker Box (Portaled & Viewport-Clamped) */}
                    {showMoreReactions && pickerCoords
                      ? createPortal(
                          <div
                            ref={pickerPopoverRef}
                            data-teams-reaction-portal="true"
                            style={{
                              position: "fixed",
                              top: `${pickerCoords.top}px`,
                              left: `${pickerCoords.left}px`,
                              zIndex: 90,
                            }}
                          >
                            <TeamsReactionPicker
                              onSelect={(emoji) => {
                                onReact?.(messageId, emoji);
                                setShowMoreReactions(false);
                              }}
                              onClose={() => setShowMoreReactions(false)}
                              isOwn={isOwn}
                            />
                          </div>,
                          document.body
                        )
                      : null}
                  </div>

                  <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-slate-700" />

                  {/* Quick Edit (if own message) */}
                  {isOwn && message?.message ? (
                    <button
                      type="button"
                      onClick={() => onEdit?.(message)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-amber-400"
                      title="Edit message"
                      aria-label="Edit message"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  ) : null}

                  {/* Quick Reply (if teammate message) */}
                  {!isOwn ? (
                    <button
                      type="button"
                      onClick={() =>
                        onReply?.({
                          _id: messageId,
                          senderName: sender?.name || "Teammate",
                          text: message?.message || "Attachment",
                        })
                      }
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                      title="Reply"
                      aria-label="Reply to message"
                    >
                      <Reply className="h-3.5 w-3.5" />
                    </button>
                  ) : null}

                  {/* More Options Dropdown (...) */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreActions((cur) => !cur);
                        setShowMoreReactions(false);
                      }}
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400",
                        showMoreActions && "bg-slate-100 text-blue-600 dark:bg-slate-800 dark:text-blue-400"
                      )}
                      title="More options"
                      aria-label="More options"
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    </button>

                    {showMoreActions ? (
                      <div
                        className={cn(
                          "absolute top-full mt-1.5 z-40 min-w-[220px] rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-2xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900",
                          isOwn ? "right-0" : "left-0"
                        )}
                      >
                        {/* 1. Reply (Q) - outgoing messages only (incoming already has quick Reply in bar) */}
                        {isOwn ? (
                          <button
                            type="button"
                            onClick={() => {
                              onReply?.({
                                _id: messageId,
                                senderName: sender?.name || "You",
                                text: message?.message || "Attachment",
                              });
                              setShowMoreActions(false);
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <div className="flex items-center gap-2.5">
                              <Reply className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                              <span>Reply</span>
                            </div>
                            <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">Q</span>
                          </button>
                        ) : null}

                        {/* 2. Forward (F) */}
                        <button
                          type="button"
                          onClick={() => {
                            onForward?.(message);
                            setShowMoreActions(false);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <div className="flex items-center gap-2.5">
                            <Forward className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                            <span>Forward</span>
                          </div>
                          <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">F</span>
                        </button>

                        {/* 3. Copy link */}
                        <button
                          type="button"
                          onClick={handleCopyLink}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <div className="flex items-center gap-2.5">
                            {copiedLink ? (
                              <Check className="h-4 w-4 text-emerald-500" />
                            ) : (
                              <Link2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                            )}
                            <span>{copiedLink ? "Link copied!" : "Copy link"}</span>
                          </div>
                        </button>

                        {/* Copy text (for convenience) */}
                        {message?.message ? (
                          <button
                            type="button"
                            onClick={() => {
                              handleCopy();
                              setTimeout(() => setShowMoreActions(false), 500);
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <div className="flex items-center gap-2.5">
                              {copied ? (
                                <Check className="h-4 w-4 text-emerald-500" />
                              ) : (
                                <Copy className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                              )}
                              <span>{copied ? "Text copied!" : "Copy text"}</span>
                            </div>
                          </button>
                        ) : null}

                        {/* 4. Delete (Del) */}
                        {isOwn ? (
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreActions(false);
                              if (window.confirm("Are you sure you want to delete this message?")) {
                                onDelete?.(messageId);
                              }
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-200 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          >
                            <div className="flex items-center gap-2.5">
                              <Trash2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                              <span>Delete</span>
                            </div>
                            <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">Del</span>
                          </button>
                        ) : null}

                        {/* 5. Pin for everyone (P) */}
                        <button
                          type="button"
                          onClick={handleTogglePin}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <div className="flex items-center gap-2.5">
                            <Pin
                              className={cn(
                                "h-4 w-4",
                                isPinned ? "text-blue-500 fill-blue-500" : "text-slate-500 dark:text-slate-400"
                              )}
                            />
                            <span>{isPinned ? "Unpin for everyone" : "Pin for everyone"}</span>
                          </div>
                          <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">P</span>
                        </button>

                        {/* 6. Mark as unread (U) */}
                        <button
                          type="button"
                          onClick={() => {
                            onMarkAsUnread?.(messageId);
                            setShowMoreActions(false);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <div className="flex items-center gap-2.5">
                            <Mail className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                            <span>Mark as unread</span>
                          </div>
                          <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">U</span>
                        </button>

                        {/* Divider */}
                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                        {/* 7. Read by X of Y > */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setShowReadReceipts((prev) => !prev)}
                            onMouseEnter={() => setShowReadReceipts(true)}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <div className="flex items-center gap-2.5">
                              <Eye className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                              <span>Read by {displaySeen} of {displayTotal}</span>
                            </div>
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                          </button>

                          {/* Flyout for Read Receipts */}
                          {showReadReceipts ? (
                            <div
                              onMouseLeave={() => setShowReadReceipts(false)}
                              className={cn(
                                "absolute z-50 min-w-[210px] max-w-[260px] rounded-xl border border-slate-200/90 bg-white p-2.5 shadow-2xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900",
                                isOwn ? "right-full mr-1.5 bottom-0" : "left-full ml-1.5 bottom-0"
                              )}
                            >
                              <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                  Read receipts ({displaySeen} of {displayTotal})
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShowReadReceipts(false);
                                  }}
                                  className="rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="max-h-44 space-y-1.5 overflow-y-auto">
                                {seenUsers.length > 0 ? (
                                  seenUsers.map((u, i) => (
                                    <div key={i} className="flex items-center justify-between gap-2 text-xs">
                                      <span className="truncate font-semibold text-slate-700 dark:text-slate-300">
                                        {u.name}
                                      </span>
                                      <span className="shrink-0 text-[10px] text-slate-400">
                                        {u.time}
                                      </span>
                                    </div>
                                  ))
                                ) : (
                                  <p className="text-xs italic text-slate-400">Delivered</p>
                                )}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Reactions cluster under bubble */}
            {groupedReactions.length > 0 && !isDeleted ? (
              <div
                className={cn(
                  "flex flex-wrap items-center gap-1.5 pt-0.5",
                  isOwn ? "justify-end" : "justify-start"
                )}
              >
                {groupedReactions.map(({ emoji, count, hasReacted, users }) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onReact?.(messageId, emoji)}
                    title={users.map((u) => u.userName || "Teammate").join(", ")}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold shadow-xs transition hover:scale-105",
                      hasReacted
                        ? "border border-blue-400 bg-blue-50 text-blue-700 dark:border-blue-600/70 dark:bg-blue-950/70 dark:text-blue-300"
                        : "border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                    )}
                  >
                    <span>{emoji}</span>
                    <span className="text-[11px] font-bold">{count}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {/* Timestamp & Status footer */}
            <div
              className={cn(
                "flex items-center gap-1.5 px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400",
                isOwn ? "justify-end" : "justify-start"
              )}
            >
              {isPinned && !isDeleted ? (
                <span
                  className="inline-flex items-center gap-0.5 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
                  title="Pinned message"
                >
                  <Pin className="h-2.5 w-2.5 fill-current" />
                  <span>Pinned</span>
                </span>
              ) : null}
              <span>{formatTime(message?.createdAt)}</span>
              {isEdited && !isDeleted ? (
                <span className="text-[10px] italic text-slate-400 dark:text-slate-500">
                  (edited)
                </span>
              ) : null}
              {isOwn && message?.pending ? <Clock3 className="h-3 w-3" /> : null}
              {isOwn && !message?.pending && !isDeleted ? (
                <CheckCheck
                  className={cn(
                    "h-3.5 w-3.5",
                    seenCount > 1
                      ? "text-blue-500 dark:text-blue-400"
                      : "text-slate-400 dark:text-slate-500"
                  )}
                  title={seenCount > 1 ? "Seen" : "Delivered"}
                />
              ) : null}
              {message?.failed ? (
                <span
                  className="text-rose-500"
                  title={message.errorMessage || "Unable to send message"}
                >
                  Failed: {message.errorMessage || "Unable to send message"}
                </span>
              ) : null}
            </div>
          </div>
        </motion.div>

        {/* Image Preview Modal */}
        {previewImage ? (
          <div
            className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/70 p-2 backdrop-blur-sm sm:p-4"
            onClick={() => setPreviewImage(null)}
          >
            <div
              className="relative max-h-[88dvh] max-w-[calc(100vw-1rem)] overflow-hidden rounded-[20px] border border-white/20 bg-white shadow-2xl sm:max-h-[90vh] sm:max-w-5xl sm:rounded-[24px]"
              onClick={(event) => event.stopPropagation()}
            >
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-3 top-3 z-10 bg-white/90 hover:bg-white"
                onClick={() => setPreviewImage(null)}
                aria-label="Close preview"
                title="Close"
              >
                <X className="h-4 w-4" />
              </Button>
              <img
                src={previewImage.fileUrl}
                alt={previewImage.fileName}
                className="max-h-[88dvh] w-full object-contain sm:max-h-[90vh]"
              />
            </div>
          </div>
        ) : null}
      </>
    );
  }
);

MessageBubble.displayName = "MessageBubble";

export default MessageBubble;
