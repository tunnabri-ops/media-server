/* Pure helpers for Media Server — no DOM, no IndexedDB, so they can be
 * unit-tested in Node. The app imports these from js/app.js.
 */

export const MEDIA_TYPES = {
  video: ["mp4", "mkv", "webm", "mov", "avi", "m4v", "ts"],
  audio: ["mp3", "wav", "flac", "ogg", "m4a", "aac", "opus"],
  image: ["jpg", "jpeg", "png", "gif", "webp", "bmp", "avif"],
};

export function extOf(name) {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i + 1).toLowerCase();
}

/** "video" | "audio" | "image" | null */
export function detectType(name) {
  const ext = extOf(name);
  for (const [type, exts] of Object.entries(MEDIA_TYPES)) {
    if (exts.includes(ext)) return type;
  }
  return null;
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let n = bytes;
  let u = -1;
  while (n >= 1024 && u < units.length - 1) {
    n /= 1024;
    u++;
  }
  return `${n.toFixed(n >= 100 ? 0 : 1)} ${units[u]}`;
}

export function formatDuration(seconds) {
  if (seconds == null || Number.isNaN(seconds)) return "";
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatDate(ts) {
  return new Date(ts).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function matchesQuery(item, q) {
  if (!q) return true;
  return item.name.toLowerCase().includes(q.toLowerCase());
}

/** key: "name" | "date" | "size" | "duration" */
export function sortItems(items, key) {
  const arr = [...items];
  switch (key) {
    case "name":
      return arr.sort((a, b) => a.name.localeCompare(b.name));
    case "size":
      return arr.sort((a, b) => b.size - a.size);
    case "duration":
      return arr.sort((a, b) => (b.duration || 0) - (a.duration || 0));
    case "date":
    default:
      return arr.sort((a, b) => b.addedAt - a.addedAt);
  }
}

export function groupCounts(items) {
  const counts = { all: items.length, video: 0, audio: 0, image: 0, favorites: 0, continue: 0 };
  for (const it of items) {
    if (it.type in counts) counts[it.type]++;
    if (it.favorite) counts.favorites++;
  }
  counts.continue = inProgressItems(items).length;
  return counts;
}

/** Video/audio items started but not finished, most recently played first. */
export function inProgressItems(items) {
  return items
    .filter(
      (it) =>
        (it.type === "video" || it.type === "audio") &&
        it.position > 0 &&
        (!it.duration || it.position < it.duration - 5),
    )
    .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
}

/** Playback speeds offered in the player, slowest to fastest. */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

/**
 * Snap any value to the nearest offered playback rate.
 * Invalid input (NaN, null, non-numeric) falls back to normal speed (1).
 */
export function normalizeRate(rate) {
  const n = Number(rate);
  if (!Number.isFinite(n) || n <= 0) return 1;
  let best = PLAYBACK_RATES[0];
  for (const r of PLAYBACK_RATES) {
    if (Math.abs(r - n) < Math.abs(best - n)) best = r;
  }
  return best;
}

/** 1 -> "1×", 1.25 -> "1.25×", 0.5 -> "0.5×" */
export function formatRate(rate) {
  return `${normalizeRate(rate)}×`;
}

/**
 * Neighbour of the current item in the list the user opened it from.
 * direction: 1 = next, -1 = previous. Returns null at either end,
 * for an unknown id, or for a list with fewer than two items — the
 * player uses null to disable its Prev/Next buttons and to stop
 * auto-advance at the end of the queue instead of wrapping around.
 */
export function neighborItem(items, currentId, direction) {
  if (!Array.isArray(items) || items.length < 2) return null;
  const i = items.findIndex((it) => it.id === currentId);
  if (i === -1) return null;
  const j = i + (direction < 0 ? -1 : 1);
  return j >= 0 && j < items.length ? items[j] : null;
}
