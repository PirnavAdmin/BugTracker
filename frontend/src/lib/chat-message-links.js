const MESSAGE_URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;
const TRAILING_URL_PUNCTUATION = /[.,!?;:]+$/;

export const splitMessageLinks = (value = "") => {
  const text = String(value ?? "");
  const parts = [];
  let cursor = 0;

  for (const match of text.matchAll(MESSAGE_URL_PATTERN)) {
    const rawUrl = match[0];
    const trailingPunctuation = rawUrl.match(TRAILING_URL_PUNCTUATION)?.[0] || "";
    const linkText = trailingPunctuation
      ? rawUrl.slice(0, -trailingPunctuation.length)
      : rawUrl;

    try {
      const parsedUrl = new URL(linkText);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        continue;
      }
    } catch {
      continue;
    }

    if (match.index > cursor) {
      parts.push({ type: "text", text: text.slice(cursor, match.index) });
    }
    parts.push({ type: "link", text: linkText, href: linkText });

    const matchEnd = match.index + rawUrl.length;
    if (trailingPunctuation) {
      parts.push({ type: "text", text: trailingPunctuation });
    }
    cursor = matchEnd;
  }

  if (cursor < text.length) {
    parts.push({ type: "text", text: text.slice(cursor) });
  }

  return parts;
};
