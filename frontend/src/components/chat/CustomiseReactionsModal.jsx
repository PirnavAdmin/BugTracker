import React, { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { Plus, X, Search, Smile, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

export const DEFAULT_QUICK_REACTIONS = ["👍", "❤️", "😆", "😮"];

export const EMOJI_NAMES = {
  "👍": "Like",
  "👎": "Dislike",
  "❤️": "Heart",
  "😆": "Laugh",
  "😮": "Surprised",
  "😢": "Sad",
  "😡": "Angry",
  "👏": "Applause",
  "🎉": "Celebration",
  "🔥": "Fire",
  "👀": "Eyes",
  "💯": "100",
  "💡": "Idea",
  "✔": "Check",
  "➕": "Plus",
  "✖": "Cross",
  "🤝": "Handshake",
  "🙏": "Thank you",
  "📎": "Clippy",
  "🤔": "Thinking",
  "😭": "Crying",
  "🥺": "Pleading",
  "😎": "Cool",
  "🚀": "Rocket",
  "✨": "Sparkles",
  "💪": "Strong",
  "🎯": "Target",
  "🙌": "Praise",
  "😍": "Heart eyes",
  "😲": "Astonished",
  "🤭": "Giggle",
  "😌": "Relieved",
  "🤯": "Mind blown",
  "🙃": "Upside down",
  "🥲": "Bittersweet",
  "🥶": "Cold",
  "😐": "Neutral",
  "😶": "Silent",
  "🤩": "Star-struck",
  "👋": "Wave",
  "🍕": "Pizza",
  "☕": "Coffee",
  "⭐": "Star",
  "🏆": "Trophy",
};

export const SKIN_TONES = [
  { id: "default", color: "#FFD225", label: "Default" },
  { id: "1F3FB", color: "#FFDFBD", label: "Light" },
  { id: "1F3FC", color: "#E0AC89", label: "Medium-light" },
  { id: "1F3FD", color: "#BC8B62", label: "Medium" },
  { id: "1F3FE", color: "#8A5738", label: "Medium-dark" },
  { id: "1F3FF", color: "#3D271D", label: "Dark" },
];

export const getStoredCustomReactions = () => {
  try {
    const stored = localStorage.getItem("teams_chat_custom_reactions");
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  return DEFAULT_QUICK_REACTIONS;
};

export const getStoredSkinTone = () => {
  try {
    return localStorage.getItem("teams_chat_skin_tone") || "default";
  } catch {
    return "default";
  }
};

export const applySkinTone = (emoji, tone) => {
  if (!emoji || !tone || tone === "default") {
    return emoji.replace(/[\u{1F3FB}-\u{1F3FF}]/u, "");
  }
  const toneSupported = [
    "👍", "👎", "👏", "🙌", "🫶", "👐", "🤲", "🤝", "🙏", "✍️",
    "👋", "🤚", "🖐️", "✋", "🖖", "👌", "🤌", "🤏", "✌️", "🤞",
    "🫰", "🤟", "🤘", "🤙", "👈", "👉", "👆", "🖕", "👇", "☝️",
    "✊", "👊", "🤛", "🤜", "💪", "👂", "👃",
  ];
  const base = emoji.replace(/[\u{1F3FB}-\u{1F3FF}]/u, "");
  if (toneSupported.includes(base)) {
    const modifierMap = {
      "1F3FB": "\u{1F3FB}",
      "1F3FC": "\u{1F3FC}",
      "1F3FD": "\u{1F3FD}",
      "1F3FE": "\u{1F3FE}",
      "1F3FF": "\u{1F3FF}",
    };
    const modifier = modifierMap[tone];
    if (modifier) {
      return base + modifier;
    }
  }
  return emoji;
};

const POPULAR_REPLACEMENT_EMOJIS = [
  "👍", "❤️", "😆", "😮", "🥺", "😲", "😡", "😍", "😎", "👏",
  "🤜🤛", "🔥", "🎉", "👀", "💯", "💡", "✔", "➕", "✖", "🔜",
  "🚢", "🤔", "😭", "🤭", "😌", "🤯", "📎", "🙃", "🥲", "🥶",
  "😐", "😶", "🤩", "🚀", "✨", "💪", "🙌", "🎯", "🙏", "👋",
  "🍕", "☕", "💻", "📱", "🐛", "✅", "❌", "⭐", "🌟", "🏆",
];

export default function CustomiseReactionsModal({
  isOpen,
  onClose,
  onSave,
}) {
  const [initialReactions, setInitialReactions] = useState(DEFAULT_QUICK_REACTIONS);
  const [initialSkinTone, setInitialSkinTone] = useState("default");

  const [reactions, setReactions] = useState(DEFAULT_QUICK_REACTIONS);
  const [skinTone, setSkinTone] = useState("default");

  const [pickerSlotIndex, setPickerSlotIndex] = useState(null); // which slot is opening the emoji selector
  const [searchQuery, setSearchQuery] = useState("");
  const [hoveredSlot, setHoveredSlot] = useState(null);

  const modalRef = useRef(null);
  const pickerDropdownRef = useRef(null);

  // Load stored settings on open
  useEffect(() => {
    if (isOpen) {
      const storedReactions = getStoredCustomReactions();
      const storedSkinTone = getStoredSkinTone();
      setReactions(storedReactions);
      setInitialReactions(storedReactions);
      setSkinTone(storedSkinTone);
      setInitialSkinTone(storedSkinTone);
      setPickerSlotIndex(null);
      setSearchQuery("");
      setHoveredSlot(null);
    }
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        if (pickerSlotIndex !== null) {
          setPickerSlotIndex(null);
        } else {
          onClose?.();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, pickerSlotIndex, onClose]);

  // Close emoji picker popover if clicking outside of it
  useEffect(() => {
    if (pickerSlotIndex === null) return;
    const handleClickOutside = (e) => {
      if (pickerDropdownRef.current && !pickerDropdownRef.current.contains(e.target)) {
        setPickerSlotIndex(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [pickerSlotIndex]);

  const hasChanges = useMemo(() => {
    if (reactions.length !== initialReactions.length) return true;
    for (let i = 0; i < reactions.length; i++) {
      if (reactions[i] !== initialReactions[i]) return true;
    }
    return skinTone !== initialSkinTone;
  }, [reactions, skinTone, initialReactions, initialSkinTone]);

  const handleRemoveReaction = (index, e) => {
    e?.stopPropagation();
    const updated = reactions.filter((_, idx) => idx !== index);
    setReactions(updated);
    if (pickerSlotIndex === index) {
      setPickerSlotIndex(null);
    }
  };

  const handleSelectEmojiForSlot = (emoji) => {
    if (pickerSlotIndex === null) return;
    if (pickerSlotIndex < reactions.length) {
      // Replace existing slot
      const updated = [...reactions];
      updated[pickerSlotIndex] = emoji;
      setReactions(updated);
    } else {
      // Add new reaction slot
      if (reactions.length < 5) {
        setReactions([...reactions, emoji]);
      }
    }
    setPickerSlotIndex(null);
    setSearchQuery("");
  };

  const handleSave = () => {
    try {
      localStorage.setItem("teams_chat_custom_reactions", JSON.stringify(reactions));
      localStorage.setItem("teams_chat_skin_tone", skinTone);
    } catch {
      // Ignore storage errors
    }

    // Notify all message bubbles in real time
    window.dispatchEvent(
      new CustomEvent("teams_reactions_updated", {
        detail: { reactions, skinTone },
      })
    );

    onSave?.(reactions, skinTone);
    onClose?.();
  };

  const handleReset = () => {
    setReactions(DEFAULT_QUICK_REACTIONS);
    setSkinTone("default");
    setPickerSlotIndex(null);
  };

  // Filtered emojis in selector popover
  const filteredPickerEmojis = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return POPULAR_REPLACEMENT_EMOJIS;
    return POPULAR_REPLACEMENT_EMOJIS.filter((emoji) => {
      const name = EMOJI_NAMES[emoji] || "";
      return emoji.includes(q) || name.toLowerCase().includes(q);
    });
  }, [searchQuery]);

  if (!isOpen) return null;

  // Max 5 default reactions as shown in Teams screenshots
  const maxSlots = 5;
  const canAddMore = reactions.length < maxSlots;

  return createPortal(
    <div
      data-teams-reaction-portal="true"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 animate-in fade-in-0 duration-200"
      onClick={() => onClose?.()}
    >
      <div
        ref={modalRef}
        className="relative w-full max-w-[540px] rounded-2xl bg-white p-6 shadow-2xl dark:border dark:border-slate-800 dark:bg-slate-900 sm:p-7 text-left select-none animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Title */}
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Customise your reactions and appearance in Teams
        </h2>

        {/* Subtitle */}
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Click on a reaction below, then choose an emoji to replace it with.
        </p>

        {/* Reaction Slots Row */}
        <div className="relative mt-6 flex items-center gap-2.5">
          {reactions.map((emoji, index) => {
            const isHovered = hoveredSlot === index;
            const emojiName = EMOJI_NAMES[emoji] || "Reaction";
            const isSlotActive = pickerSlotIndex === index;

            return (
              <div
                key={`slot-${index}`}
                className="relative"
                onMouseEnter={() => setHoveredSlot(index)}
                onMouseLeave={() => setHoveredSlot(null)}
              >
                <button
                  type="button"
                  onClick={() =>
                    setPickerSlotIndex(isSlotActive ? null : index)
                  }
                  className={cn(
                    "flex h-13 w-13 sm:h-14 sm:w-14 items-center justify-center rounded-xl border bg-white text-2xl transition shadow-xs dark:bg-slate-800",
                    isSlotActive
                      ? "border-[#5B5FC7] ring-2 ring-[#5B5FC7]/30 dark:border-[#7F85F5]"
                      : "border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600"
                  )}
                  title={emojiName}
                >
                  {emoji}
                </button>

                {/* Remove 'X' button on hover (Screenshot 2) */}
                {reactions.length > 1 && (isHovered || isSlotActive) ? (
                  <button
                    type="button"
                    onClick={(e) => handleRemoveReaction(index, e)}
                    className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    title="Remove reaction"
                    aria-label="Remove reaction"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}

                {/* Tooltip on hover (Screenshot 2: 'Surprised', etc.) */}
                {isHovered && pickerSlotIndex === null ? (
                  <div className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-2 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white dark:bg-slate-800 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 rounded-md shadow-md whitespace-nowrap z-30 animate-in fade-in-0 duration-150">
                    {emojiName}
                  </div>
                ) : null}
              </div>
            );
          })}

          {/* Plus '+' Button Slot (Screenshot 2 & 3) */}
          {canAddMore ? (
            <div
              className="relative"
              onMouseEnter={() => setHoveredSlot("plus")}
              onMouseLeave={() => setHoveredSlot(null)}
            >
              <button
                type="button"
                onClick={() =>
                  setPickerSlotIndex(
                    pickerSlotIndex === reactions.length ? null : reactions.length
                  )
                }
                className={cn(
                  "flex h-13 w-13 sm:h-14 sm:w-14 items-center justify-center rounded-xl border bg-white transition shadow-xs dark:bg-slate-800",
                  pickerSlotIndex === reactions.length
                    ? "border-[#5B5FC7] ring-2 ring-[#5B5FC7]/30 text-[#5B5FC7] dark:border-[#7F85F5]"
                    : "border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600 dark:border-slate-700 dark:hover:border-slate-600 dark:text-slate-400"
                )}
                title="Choose an emoji"
                aria-label="Choose an emoji"
              >
                <Plus className="h-5 w-5" />
              </button>

              {/* Tooltip on hover (Screenshot 3: 'Choose an emoji') */}
              {hoveredSlot === "plus" && pickerSlotIndex === null ? (
                <div className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-2 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white dark:bg-slate-800 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 rounded-md shadow-md whitespace-nowrap z-30 animate-in fade-in-0 duration-150">
                  Choose an emoji
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Emoji Selection Dropdown Popover */}
          {pickerSlotIndex !== null ? (
            <div
              ref={pickerDropdownRef}
              className="absolute top-full left-0 mt-3 z-40 w-[300px] rounded-xl border border-slate-200 bg-white p-3 shadow-2xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900 animate-in fade-in-0 zoom-in-95 duration-150"
            >
              <div className="relative mb-2 flex items-center border-b border-slate-200 pb-1.5 dark:border-slate-700">
                <Search className="h-3.5 w-3.5 text-slate-400 mr-1.5 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Choose an emoji..."
                  autoFocus
                  className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="p-0.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-6 gap-1 max-h-44 overflow-y-auto pr-0.5 scrollbar-thin">
                {filteredPickerEmojis.map((emoji, idx) => (
                  <button
                    key={`${emoji}-${idx}`}
                    type="button"
                    onClick={() => handleSelectEmojiForSlot(emoji)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-xl transition hover:scale-120 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title={EMOJI_NAMES[emoji] || emoji}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* Skin Tone Section (Screenshot 2 & 3) */}
        <div className="mt-8">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Choose a skin tone. After selection, reactions and emoji will appear
            with this skin tone.
          </p>

          <div className="mt-3 flex items-center gap-3">
            {SKIN_TONES.map((tone) => {
              const isSelected = skinTone === tone.id;
              return (
                <div key={tone.id} className="flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => setSkinTone(tone.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-115 active:scale-95"
                    style={{ backgroundColor: tone.color }}
                    title={tone.label}
                    aria-label={tone.label}
                  />
                  {/* Purple underline for active selection (Screenshot 2 & 3) */}
                  <div
                    className={cn(
                      "mt-1.5 h-[3px] w-5 rounded-full transition-all",
                      isSelected
                        ? "bg-[#5B5FC7] dark:bg-[#7F85F5]"
                        : "bg-transparent"
                    )}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition"
            title="Reset to default reactions"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset to default</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onClose?.()}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!hasChanges}
              onClick={handleSave}
              className={cn(
                "rounded-lg px-5 py-2 text-sm font-semibold transition shadow-xs",
                hasChanges
                  ? "bg-[#5B5FC7] text-white hover:bg-[#4F52B2] cursor-pointer"
                  : "bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-600 cursor-not-allowed"
              )}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
