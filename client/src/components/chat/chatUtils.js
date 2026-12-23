export const nameOf = (conversation) =>
  conversation?.peer?.name || conversation?.name || "Conversation";

export function firstNameOf(user) {
  return (user?.name || "there").trim().split(/\s+/)[0] || "there";
}

export function newClientId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const timeOf = (value) =>
  value
    ? new Date(value).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

export function datePillLabel(value) {
  if (!value) return "";
  const date = new Date(value);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today - target) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

export function mergeMessage(previous, next) {
  const receipts = new Map();
  for (const receipt of [
    ...(previous?.receipts || []),
    ...(next.receipts || []),
  ]) {
    const old = receipts.get(receipt.user);
    receipts.set(receipt.user, {
      ...old,
      ...receipt,
      deliveredAt: receipt.deliveredAt || old?.deliveredAt,
      readAt: receipt.readAt || old?.readAt,
    });
  }
  return { ...previous, ...next, receipts: [...receipts.values()] };
}

export function mergeMessages(previous, incoming) {
  const rows = new Map(previous.map((row) => [row.clientId || row._id, row]));
  for (const row of incoming) {
    const key = row.clientId || row._id;
    rows.set(key, mergeMessage(rows.get(key), { ...row, state: undefined }));
  }
  return [...rows.values()].sort(
    (a, b) =>
      new Date(a.createdAt) - new Date(b.createdAt) ||
      String(a._id).localeCompare(String(b._id)),
  );
}

export function callSummary(call, userId) {
  const own = call.caller === userId;
  const seconds =
    call.answeredAt && call.endedAt
      ? Math.max(
          0,
          Math.floor(
            (new Date(call.endedAt) - new Date(call.answeredAt)) / 1000,
          ),
        )
      : 0;
  const duration =
    seconds >= 60
      ? `${Math.floor(seconds / 60)} min ${seconds % 60} sec`
      : `${seconds} sec`;
  const name = call.type === "video" ? "Video call" : "Voice call";
  const status =
    {
      ringing: own ? "Calling…" : "Incoming call",
      answered: "Call in progress",
      completed: duration,
      missed: own ? "No answer" : "Missed call",
      rejected: own ? "Declined" : "Call declined",
      cancelled: own ? "Cancelled" : "Call cancelled",
    }[call.status] || call.status;
  return { name, status, own };
}

export function avatarToneClass(seed = "") {
  let hash = 0;
  const str = String(seed);
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return `avatar-tone-${hash % 5}`;
}

export const QUICK_EMOJIS = [
  "😊",
  "❤️",
  "😂",
  "👍",
  "🎉",
  "🙌",
  "✨",
  "👋",
  "😢",
  "😍",
  "🙏",
  "🔥",
];

export const REACTION_EMOJIS = ["❤️", "👍", "😂", "🎉", "😢"];
