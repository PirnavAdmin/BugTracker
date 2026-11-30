import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  Search,
  Clock,
  Smile,
  Hand,
  Users,
  Building2,
  Lightbulb,
  Hash,
  X,
  SmilePlus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import CustomiseReactionsModal, {
  applySkinTone,
  getStoredSkinTone,
} from "./CustomiseReactionsModal";

// Custom icons matching Microsoft Teams category icons
const BearIcon = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <circle cx="12" cy="14" r="7" />
    <circle cx="6" cy="7" r="3" />
    <circle cx="18" cy="7" r="3" />
    <circle cx="9.5" cy="13" r="1" fill="currentColor" />
    <circle cx="14.5" cy="13" r="1" fill="currentColor" />
    <path d="M10 16.5c.8.5 1.5.7 2 .7s1.2-.2 2-.7" />
  </svg>
);

const PizzaIcon = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="m12 2-9 18a14 14 0 0 0 18 0L12 2z" />
    <circle cx="12" cy="10" r="1" fill="currentColor" />
    <circle cx="10" cy="14" r="1" fill="currentColor" />
    <circle cx="14" cy="15" r="1" fill="currentColor" />
  </svg>
);

const SoccerBallIcon = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <circle cx="12" cy="12" r="10" />
    <path d="m12 7-4 3 1.5 5h5L16 10z" />
    <path d="m12 7 1-5" />
    <path d="m8 10-5-1" />
    <path d="m9.5 15-3 4" />
    <path d="m14.5 15 3 4" />
    <path d="m16 10 5-1" />
  </svg>
);

// Teams More Reactions pill icon (circle with smiley face + plus badge)
export const TeamsMoreReactionsIcon = ({ className = "h-5 w-5" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className}>
    <circle cx="11" cy="11" r="10" fill="#5B5FC7" />
    <circle cx="8" cy="9.5" r="1.3" fill="white" />
    <circle cx="14" cy="9.5" r="1.3" fill="white" />
    <path
      d="M7.5 13.5C8.5 15.5 10 16 11 16C12 16 13.5 15.5 14.5 13.5"
      stroke="white"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <circle cx="17.5" cy="17.5" r="5.5" fill="#5B5FC7" stroke="white" strokeWidth="1.5" />
    <path d="M17.5 14.5V20.5M14.5 17.5H20.5" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

// Emojis grouped by categories matching Teams
const DEFAULT_RECENT_EMOJIS = [
  "🥺", "😲", "😡", "😍", "😎", "👏",
  "🤜🤛", "🔥", "🎉", "👀", "💯", "💡",
  "✔", "➕", "✖", "🔜", "🚢", "🤔",
  "😭", "🤭", "😌", "🤯", "📎", "🙃",
  "🥲", "🥶", "😐", "😶", "🤩", "🚀",
  "✨", "💪", "🙌", "🎯", "❤️", "👍",
];

const CATEGORIES = [
  {
    id: "recent",
    name: "Recent",
    icon: Clock,
    emojis: DEFAULT_RECENT_EMOJIS,
  },
  {
    id: "smileys",
    name: "Smileys & emotion",
    icon: Smile,
    emojis: [
      "😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "🥲", "🥹", "😊", "😇",
      "🙂", "🙃", "😉", "😌", "😍", "🥰", "😘", "😗", "😙", "😚", "😋", "😛",
      "😝", "😜", "🤪", "🤨", "🧐", "🤓", "😎", "🥸", "🤩", "🥳", "😏", "😒",
      "😞", "😔", "😟", "😕", "🙁", "☹️", "😣", "😖", "😫", "😩", "🥺", "😢",
      "😭", "😮‍💨", "😤", "😠", "😡", "🤬", "🤯", "😳", "🥵", "🥶", "😱", "😨",
      "😰", "😥", "😓", "🤗", "🤔", "🫣", "🤭", "🫢", "🫡", "🤫", "🫠", "🤥",
      "😶", "🫥", "😐", "😑", "😬", "🙄", "😯", "😦", "😧", "😮", "😲", "🥱",
      "😴", "🤤", "😪", "😵", "😵‍💫", "🤐", "🥴", "🤢", "🤮", "🤧", "😷", "🤒",
    ],
  },
  {
    id: "gestures",
    name: "Gestures & body",
    icon: Hand,
    emojis: [
      "👍", "👎", "👏", "🙌", "🫶", "👐", "🤲", "🤝", "🙏", "✍️", "👋", "🤚",
      "🖐️", "✋", "🖖", "🫱", "🫲", "🫳", "🫴", "🫷", "🫸", "👌", "🤌", "🤏",
      "✌️", "🤞", "🫰", "🤟", "🤘", "🤙", "👈", "👉", "👆", "🖕", "👇", "☝️",
      "✊", "👊", "🤛", "🤜", "💪", "🦾", "🦿", "🦵", "🦶", "👂", "🦻", "👃",
      "🧠", "🫀", "🫁", "🦷", "🦴", "👀", "👁️", "👅", "👄", "🫦", "💅", "🤳",
    ],
  },
  {
    id: "people",
    name: "People",
    icon: Users,
    emojis: [
      "👶", "🧒", "👦", "👧", "🧑", "👱", "👨", "🧔", "🧔‍♂️", "🧔‍♀️", "👨‍🦰", "👨‍🦱",
      "👨‍🦳", "👨‍🦲", "👩", "👩‍🦰", "🧑‍🦰", "👩‍🦱", "🧑‍🦱", "👩‍🦳", "🧑‍🦳", "👩‍🦲", "🧑‍🦲", "👱‍♀️",
      "👱‍♂️", "🧓", "👴", "👵", "🙍", "🙍‍♂️", "🙍‍♀️", "🙎", "🙎‍♂️", "🙎‍♀️", "🙅", "🙅‍♂️",
      "🙅‍♀️", "🙆", "🙆‍♂️", "🙆‍♀️", "💁", "💁‍♂️", "💁‍♀️", "🙋", "🙋‍♂️", "🙋‍♀️", "🧏", "🧏‍♂️",
      "🧏‍♀️", "🙇", "🙇‍♂️", "🙇‍♀️", "🤦", "🤦‍♂️", "🤦‍♀️", "🤷", "🤷‍♂️", "🤷‍♀️", "🧑‍💻", "👨‍💻",
      "👩‍💻", "🧑‍🔬", "👨‍🔬", "👩‍🔬", "🧑‍💼", "👨‍💼", "👩‍💼", "🧑‍🔧", "👨‍🔧", "👩‍🔧", "🧑‍⚕️", "👨‍⚕️",
    ],
  },
  {
    id: "animals",
    name: "Animals & nature",
    icon: BearIcon,
    emojis: [
      "🐶", "🐱", "🐭", "🐹", "🐰", "🦊", "🐻", "🐼", "🐻‍❄️", "🐨", "🐯", "🦁",
      "🐮", "🐷", "🐸", "🐵", "🙈", "🙉", "🙊", "🐒", "🐔", "🐧", "🐦", "🐤",
      "🐣", "🐥", "🦆", "🦅", "🦉", "🦇", "🐺", "🐗", "🐴", "🦄", "🐝", "🪱",
      "🐛", "🦋", "🐌", "🐞", "🐜", "🪰", "🪲", "🪳", "🪴", "🌲", "🌳", "🌴",
      "🌵", "🌾", "🌿", "☘️", "🍀", "🍁", "🍂", "🍃", "🍄", "🌸", "💐", "🌷",
      "🌹", "🌻", "🌼", "🌞", "🌝", "⭐", "🌟", "✨", "⚡", "🔥", "🌈", "☀️",
    ],
  },
  {
    id: "food",
    name: "Food & drink",
    icon: PizzaIcon,
    emojis: [
      "🍏", "🍎", "🍐", "🍊", "🍋", "🍌", "🍉", "🍇", "🍓", "🫐", "🍈", "🍒",
      "🍑", "🥭", "🍍", "🥥", "🥝", "🍅", "🥑", "🥦", "🥬", "🥒", "🌶️", "🌽",
      "🥕", "🧄", "🧅", "🥔", "🍠", "🥐", "🥯", "🍞", "🥖", "🥨", "🧀", "🥚",
      "🍳", "🧈", "🥞", "🧇", "🥓", "🥩", "🍗", "🍖", "🌭", "🍔", "🍟", "🍕",
      "🥪", "🥙", "🧆", "🌮", "🌯", "🥗", "🥘", "🥫", "🍝", "🍜", "🍲", "🍛",
      "🍣", "🍱", "🥟", "🍤", "🍙", "🍚", "🍘", "🍢", "🍡", "🍧", "🍨", "🍦",
      "🥧", "🧁", "🍰", "🎂", "🍮", "🍭", "🍬", "🍫", "🍿", "🍩", "🍪", "☕",
      "🍵", "🧃", "🥤", "🧋", "🍺", "🍻", "🥂", "🍷", "🥃", "🍸", "🍹", "🍾",
    ],
  },
  {
    id: "travel",
    name: "Travel & places",
    icon: Building2,
    emojis: [
      "🚗", "🚕", "🚙", "🚌", "🚎", "🏎️", "🚓", "🚑", "🚒", "🚐", "🛻", "🚚",
      "🚛", "🚜", "🛴", "🚲", "🛵", "🏍️", "🛺", "🚨", "🚔", "🚍", "🚘", "🚖",
      "🚡", "🚠", "🚟", "🚃", "🚋", "🚞", "🚝", "🚄", "🚅", "🚈", "🚂", "🚆",
      "🚇", "🚊", "🚉", "✈️", "🛫", "🛬", "🛩️", "💺", "🛰️", "🚀", "🛸", "🚁",
      "🛶", "⛵", "🚤", "🛥️", "🛳️", "⛴️", "🚢", "⚓", "🚧", "🚦", "🚥", "🛑",
      "🗺️", "🗿", "🗽", "🗼", "🏰", "🏯", "🏟️", "🎡", "🎢", "🎪", "⛲", "⛱️",
      "🏖️", "🏝️", "🏜️", "🌋", "⛰️", "🏔️", "🏕️", "⛺", "🏠", "🏡", "🏢", "🏬",
    ],
  },
  {
    id: "objects",
    name: "Objects",
    icon: Lightbulb,
    emojis: [
      "💡", "🔦", "🕯️", "📱", "📲", "💻", "⌨️", "🖥️", "🖨️", "🖱️", "🕹️", "💾",
      "💿", "📀", "📷", "📸", "📹", "🎥", "📽️", "🎞️", "📞", "☎️", "📟", "📠",
      "📺", "📻", "🎙️", "⏱️", "⏲️", "⏰", "🕰️", "⌛", "⏳", "📡", "🔋", "🔌",
      "💸", "💵", "💴", "💶", "💷", "🪙", "💰", "💳", "💎", "⚖️", "🧰", "🔧",
      "🔨", "⚒️", "🛠️", "⛏️", "🔩", "⚙️", "🧱", "⛓️", "🧲", "💣", "🔪", "🗡️",
      "⚔️", "🛡️", "🔮", "📿", "🩹", "🩺", "💊", "💉", "🧬", "🦠", "🧪", "🌡️",
      "🧹", "🧺", "🧻", "🚽", "🚿", "🛁", "🧼", "🪥", "🔑", "🗝️", "🚪", "🪑",
      "🛋️", "🛏️", "📦", "🏷️", "📫", "📦", "📜", "📄", "📊", "📈", "📉", "📅",
      "📋", "📁", "📂", "🗞️", "📰", "📓", "📕", "📚", "📖", "📎", "🖇️", "📌",
      "📍", "✂️", "🖊️", "🖋️", "📝", "✏️", "🔍", "🔎", "🔒", "🔓", "🔏", "🔐",
    ],
  },
  {
    id: "activities",
    name: "Activities",
    icon: SoccerBallIcon,
    emojis: [
      "⚽", "🏀", "🏈", "⚾", "🥎", "🎾", "🏐", "🏉", "🥏", "🎱", "🏓", "🏸",
      "🏒", "🏑", "🏏", "⛳", "🪁", "🏹", "🎣", "🤿", "🥊", "🥋", "🛹", "🛼",
      "⛸️", "🎿", "🏂", "🏋️", "🤼", "🤸", "⛹️", "🤺", "🤾", "🏌️", "🏇", "🧘",
      "🏄", "🏊", "🤽", "🚣", "🧗", "🚵", "🚴", "🏆", "🥇", "🥈", "🥉", "🏅",
      "🎖️", "🎫", "🎟️", "🎪", "🤹", "🎭", "🎨", "🎬", "🎤", "🎧", "🎼", "🎹",
      "🥁", "🎷", "🎺", "🎸", "🎻", "🎲", "♟️", "🎯", "🎳", "🎮", "🎰", "🧩",
    ],
  },
  {
    id: "symbols",
    name: "Symbols",
    icon: Hash,
    emojis: [
      "❤️", "🧡", "💛", "💚", "💙", "💜", "🤎", "🖤", "🤍", "💔", "❣️", "💕",
      "💞", "💓", "💗", "💖", "💘", "💝", "💟", "☮️", "✝️", "☪️", "🕉️", "☸️",
      "✡️", "🔯", "🕎", "☯️", "☦️", "🛐", "⛎", "♈", "♉", "♊", "♋", "♌",
      "♍", "♎", "♏", "♐", "♑", "♒", "♓", "🆔", "⚛️", "🉑", "☢️", "☣️",
      "📴", "📳", "🈶", "🈚", "🈸", "🈺", "🈷️", "✴️", "🆚", "💮", "🉐", "㊙️",
      "㊗️", "🈴", "🈵", "🈹", "🈲", "🅰️", "🅱️", "🆎", "🆑", "🅾️", "🆘", "❌",
      "⭕", "🛑", "⛔", "📛", "🚫", "💯", "💢", "♨️", "❗", "❕", "❓", "❔",
      "‼️", "⁉️", "🔅", "🔆", "⚠️", "🚸", "🔱", "⚜️", "🔰", "♻️", "✅", "🈯",
      "💹", "❇️", "✳️", "❎", "🌐", "💠", "Ⓜ️", "🌀", "💤", "🏧", "🚾", "♿",
      "🅿️", "🛗", "🈳", "🈂️", "🛂", "🛃", "🛄", "🛅", "🚰", "🚹", "🚺", "🚼",
      "🚻", "🚮", "📶", "🆗", "🆙", "🆒", "🆕", "🆓", "0️⃣", "1️⃣", "2️⃣", "3️⃣",
      "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟", "#️⃣", "*️⃣", "▶️", "⏸️",
      "⏹️", "⏺️", "⏭️", "⏮️", "⏩", "⏪", "🔀", "🔁", "🔂", "◀️", "🔼", "🔽",
      "➡️", "⬅️", "⬆️", "⬇️", "↗️", "↘️", "↙️", "↖️", "↕️", "↔️", "🔄", "↪️",
      "↩️", "⤴️", "⤵️", "🔤", "🔡", "🔠", "🔣", "🎵", "🎶", "✔️", "➕", "➖",
      "➗", "✖️", "💲", "©️", "®️", "™️", "🔚", "🔙", "🔛", "🔝", "🔜", "🔘",
    ],
  },
];

// Emoji keyword mapping for real-time search
const EMOJI_KEYWORD_MAP = {
  "👍": "thumbs up like yes approve ok good agree",
  "👎": "thumbs down dislike no disapprove bad reject",
  "❤️": "heart love red romance passion care",
  "😆": "laugh grinning grin lol haha happy squint funny",
  "😮": "surprised wow omg open mouth shock gasp",
  "🥺": "pleading puppy eyes cute please beg sad",
  "😲": "astonished shocked gasp wow surprise",
  "😡": "angry mad rage red furious pout",
  "😍": "heart eyes love in love adore crush",
  "😎": "cool sunglasses awesome slick boss",
  "👏": "clap clapping applause praise bravo good job",
  "🤝": "handshake agree deal partner hello partnership",
  "🔥": "fire lit hot flame burn trending popular",
  "🎉": "party celebration celebrate tada congrats congratulations",
  "👀": "eyes look seeing watching peek observant",
  "💯": "100 hundred perfect score keep it 100 complete",
  "💡": "idea light bulb smart eureka insight innovate",
  "✔": "check checkmark done yes correct approve finished",
  "➕": "plus add positive more math new",
  "✖": "cross cancel wrong close x math delete",
  "🔜": "soon coming soon arrow future next",
  "🚢": "ship boat cruise vessel travel sail ocean sea",
  "🤔": "thinking think wonder hmmm ponder consider question",
  "😭": "cry crying sob tears sad weep heartbreak",
  "🤭": "giggle oops hand over mouth chuckle laugh modest",
  "😌": "relieved calm peace relaxed content peaceful",
  "🤯": "mind blown exploding head shocked disbelief wow",
  "📎": "clippy paperclip clip office attach attachment",
  "🙃": "upside down silly sarcasm irony goofy smile",
  "🥲": "smiling with tear proud bittersweet grateful emotional",
  "🥶": "cold freezing ice chilled winter freeze blue",
  "😐": "neutral poker face blank straight face meh whatever",
  "😶": "no mouth silent quiet speech mute speechless",
  "🤩": "star struck excited amazing wow stars superstar",
  "🚀": "rocket launch fast blast off space moon deliver ship",
  "✨": "sparkles magic shiny stars glitter clean sparkle",
  "💪": "muscle strong flex power fitness workout gym",
  "🙌": "raising hands celebrate praise hooray yay celebration",
  "🎯": "target bullseye goal accurate hit direct focus",
  "🙏": "praying please thank you thanks grateful pray namaste",
  "👋": "wave waving hello goodbye bye hi greeting",
  "🍕": "pizza food cheese slice italian dinner",
  "🍔": "burger hamburger fast food cheeseburger lunch",
  "☕": "coffee cafe espresso tea drink morning work",
  "💻": "laptop computer code work tech developer pc",
  "📱": "phone mobile smartphone cell call screen",
  "🐛": "bug insect caterpillar defect issue error",
  "✅": "check checkmark green tick verified success done",
  "❌": "cross red x fail error wrong no cancel",
  "⭐": "star favorite rating gold yellow star",
  "🌟": "glowing star shine sparkle bright",
  "🎂": "birthday cake sweet celebration party",
  "⚽": "soccer football ball sport game activity",
  "🏆": "trophy winner award champion victory prize",
  "🚗": "car automobile vehicle drive road commute",
  "🏢": "office building corporate work business enterprise",
};

export default function TeamsReactionPicker({
  onSelect,
  onClose,
  isOwn = false,
  className = "",
}) {
  const [activeCategory, setActiveCategory] = useState("recent");
  const [searchQuery, setSearchQuery] = useState("");
  const [isCustomiseModalOpen, setIsCustomiseModalOpen] = useState(false);
  const [skinTone, setSkinTone] = useState(() => getStoredSkinTone());
  const [recentEmojis, setRecentEmojis] = useState(() => {
    try {
      const stored = localStorage.getItem("teams_chat_recent_reactions");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Merge stored with default to ensure rich list
          const combined = Array.from(new Set([...parsed, ...DEFAULT_RECENT_EMOJIS]));
          return combined.slice(0, 36);
        }
      }
    } catch {
      // Fallback
    }
    return DEFAULT_RECENT_EMOJIS;
  });

  const searchInputRef = useRef(null);
  const scrollContainerRef = useRef(null);

  // Listen for reactions/skin tone update events
  useEffect(() => {
    const handleReactionsUpdated = (e) => {
      if (e?.detail?.skinTone) {
        setSkinTone(e.detail.skinTone);
      }
    };
    window.addEventListener("teams_reactions_updated", handleReactionsUpdated);
    return () =>
      window.removeEventListener("teams_reactions_updated", handleReactionsUpdated);
  }, []);

  // Focus search input when mounted
  useEffect(() => {
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // Save selected emoji to recent
  const handleSelectEmoji = (emoji) => {
    const updated = [emoji, ...recentEmojis.filter((e) => e !== emoji)].slice(0, 36);
    setRecentEmojis(updated);
    try {
      localStorage.setItem("teams_chat_recent_reactions", JSON.stringify(updated));
    } catch {
      // Ignore localStorage errors
    }
    onSelect?.(emoji);
  };

  // Switch category
  const handleCategoryClick = (categoryId) => {
    setActiveCategory(categoryId);
    setSearchQuery("");
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  // Filter emojis based on search and apply skin tone
  const filteredEmojis = useMemo(() => {
    let list = [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      if (activeCategory === "recent") {
        list = recentEmojis;
      } else {
        const cat = CATEGORIES.find((c) => c.id === activeCategory);
        list = cat ? cat.emojis : recentEmojis;
      }
    } else {
      // Search across all emojis
      const matches = [];
      const seen = new Set();

      CATEGORIES.forEach((cat) => {
        cat.emojis.forEach((emoji) => {
          if (seen.has(emoji)) return;
          const keywords = EMOJI_KEYWORD_MAP[emoji] || "";
          const catName = cat.name.toLowerCase();
          if (
            emoji.includes(q) ||
            keywords.toLowerCase().includes(q) ||
            catName.includes(q)
          ) {
            seen.add(emoji);
            matches.push(emoji);
          }
        });
      });
      list = matches;
    }

    return list.map((emoji) => applySkinTone(emoji, skinTone));
  }, [searchQuery, activeCategory, recentEmojis, skinTone]);

  const activeCategoryObj = useMemo(() => {
    return CATEGORIES.find((c) => c.id === activeCategory) || CATEGORIES[0];
  }, [activeCategory]);

  return (
    <div
      className={cn(
        "flex flex-col w-[345px] max-w-[calc(100vw-2rem)] h-[440px] rounded-2xl border border-slate-200/90 bg-white shadow-2xl backdrop-blur-md dark:border-slate-800 dark:bg-slate-900 select-none overflow-hidden",
        className
      )}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Search Bar */}
      <div className="p-3 pb-1 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 flex items-center border-b-2 border-[#5B5FC7] dark:border-[#7F85F5] pb-1">
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find something fun"
              className="w-full bg-transparent pr-7 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-0 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <Search className="absolute right-0 h-4 w-4 text-slate-400 shrink-0 pointer-events-none" />
            )}
          </div>

          {/* Customise default reactions button (Screenshot 1) */}
          <div className="group/customise relative shrink-0">
            <button
              type="button"
              onClick={() => setIsCustomiseModalOpen(true)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#5B5FC7] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-[#7F85F5] transition"
              title="Customise default reactions"
              aria-label="Customise default reactions"
            >
              <TeamsMoreReactionsIcon className="h-6 w-6" />
            </button>

            {/* Tooltip on hover (Screenshot 1: 'Customise default reactions') */}
            <div className="pointer-events-none absolute right-0 top-full mt-2 hidden group-hover/customise:flex items-center px-2.5 py-1 text-xs font-medium text-slate-700 bg-white dark:bg-slate-800 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 rounded-md shadow-md whitespace-nowrap z-50">
              Customise default reactions
            </div>
          </div>
        </div>
      </div>

      {/* Category Section Header */}
      <div className="px-3.5 pt-2 pb-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
        {searchQuery ? (
          <span>
            {filteredEmojis.length > 0
              ? `Search results (${filteredEmojis.length})`
              : "No emojis found"}
          </span>
        ) : (
          <span>{activeCategoryObj.name}</span>
        )}
      </div>

      {/* Emojis Grid (6 columns) */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-2.5 py-1 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700"
      >
        {filteredEmojis.length > 0 ? (
          <div className="grid grid-cols-6 gap-1 place-items-center">
            {filteredEmojis.map((emoji, idx) => (
              <button
                key={`${emoji}-${idx}`}
                type="button"
                onClick={() => handleSelectEmoji(emoji)}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-2xl transition-transform hover:scale-125 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95"
                title={emoji}
              >
                {emoji}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex h-40 flex-col items-center justify-center text-center text-xs text-slate-400">
            <Smile className="h-8 w-8 mb-2 opacity-50" />
            <p>No results found for &ldquo;{searchQuery}&rdquo;</p>
            <p className="mt-1 text-[11px] text-slate-400/80">
              Try searching with another keyword
            </p>
          </div>
        )}
      </div>

      {/* Bottom Category Navigation Bar */}
      <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900/80 shrink-0">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const isActive = !searchQuery && activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleCategoryClick(cat.id)}
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-lg transition-colors",
                isActive
                  ? "bg-slate-200/90 text-[#5B5FC7] shadow-sm dark:bg-slate-800 dark:text-[#7F85F5]"
                  : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-200"
              )}
              title={cat.name}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
      </div>

      {/* Customise Reactions Modal (Screenshot 2 & 3) */}
      <CustomiseReactionsModal
        isOpen={isCustomiseModalOpen}
        onClose={() => setIsCustomiseModalOpen(false)}
        onSave={(newReactions, newSkinTone) => {
          setIsCustomiseModalOpen(false);
          setSkinTone(newSkinTone);
        }}
      />
    </div>
  );
}
