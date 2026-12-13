/* Tests for js/utils.js — pure helpers, no DOM. Run: node js/test-utils.mjs */
import {
  detectType,
  formatSize,
  formatDuration,
  formatDate,
  escapeHtml,
  matchesQuery,
  sortItems,
  groupCounts,
  inProgressItems,
  PLAYBACK_RATES,
  normalizeRate,
  formatRate,
  neighborItem,
} from "./utils.js";

let passed = 0;
let failed = 0;
function check(label, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  PASS ${label}`);
  } else {
    failed++;
    console.log(`  FAIL ${label} ${detail}`);
  }
}

check("detectType mp4", detectType("movie.mp4") === "video");
check("detectType MKV uppercase", detectType("show.MKV") === "video");
check("detectType mp3", detectType("song.mp3") === "audio");
check("detectType jpg", detectType("photo.JPG") === "image");
check("detectType unknown", detectType("doc.pdf") === null);
check("detectType no ext", detectType("README") === null);

check("formatSize bytes", formatSize(500) === "500 B");
check("formatSize KB", formatSize(2048) === "2.0 KB");
check("formatSize MB", formatSize(5 * 1024 * 1024) === "5.0 MB");
check("formatSize GB", formatSize(2.5 * 1024 * 1024 * 1024) === "2.5 GB");

check("formatDuration mm:ss", formatDuration(225) === "3:45");
check("formatDuration h:mm:ss", formatDuration(3723) === "1:02:03");
check("formatDuration null", formatDuration(null) === "");

check("formatDate", formatDate(new Date("2026-12-02T00:00:00Z").getTime()).includes("2026"));
check("escapeHtml", escapeHtml('<a href="x">&\'') === "&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
check("matchesQuery", matchesQuery({ name: "My Movie.mp4" }, "movie"));
check("matchesQuery empty", matchesQuery({ name: "x" }, ""));

const items = [
  { name: "b.mp4", size: 10, duration: 5, addedAt: 2, type: "video", favorite: true },
  { name: "a.mp4", size: 30, duration: 9, addedAt: 1, type: "video", favorite: false },
  { name: "c.mp3", size: 20, duration: 1, addedAt: 3, type: "audio", favorite: true },
];
check("sortItems name", sortItems(items, "name").map((i) => i.name).join(",") === "a.mp4,b.mp4,c.mp3");
check("sortItems size desc", sortItems(items, "size")[0].name === "a.mp4");
check("sortItems date desc", sortItems(items, "date")[0].name === "c.mp3");
check("groupCounts", JSON.stringify(groupCounts(items)) === JSON.stringify({ all: 3, video: 2, audio: 1, image: 0, favorites: 2, continue: 0 }));

const inProgress = [
  { name: "done.mp4", type: "video", position: 598, duration: 600, lastPlayed: 3 },
  { name: "half.mp4", type: "video", position: 120, duration: 600, lastPlayed: 5 },
  { name: "song.mp3", type: "audio", position: 30, duration: 200, lastPlayed: 9 },
  { name: "fresh.mp4", type: "video", position: 0, duration: 600, lastPlayed: 0 },
  { name: "pic.jpg", type: "image", position: 0, duration: null, lastPlayed: 0 },
];
const cont = inProgressItems(inProgress);
check("inProgressItems keeps only started, unfinished video/audio", cont.map((i) => i.name).join(",") === "song.mp3,half.mp4");
check("inProgressItems drops finished items", !cont.some((i) => i.name === "done.mp4"));
check("inProgressItems drops unstarted and images", !cont.some((i) => i.name === "fresh.mp4" || i.name === "pic.jpg"));

check("PLAYBACK_RATES spans 0.5x-2x and includes 1x", PLAYBACK_RATES[0] === 0.5 && PLAYBACK_RATES[PLAYBACK_RATES.length - 1] === 2 && PLAYBACK_RATES.includes(1));
check("normalizeRate keeps offered rates", normalizeRate(1.5) === 1.5 && normalizeRate("0.75") === 0.75);
check("normalizeRate snaps to nearest offered rate", normalizeRate(1.3) === 1.25 && normalizeRate(1.9) === 2);
check("normalizeRate clamps out-of-range values", normalizeRate(0.1) === 0.5 && normalizeRate(10) === 2);
check("normalizeRate falls back to 1x on invalid input", normalizeRate(null) === 1 && normalizeRate("fast") === 1 && normalizeRate(0) === 1);
check("formatRate labels", formatRate(1) === "1×" && formatRate(1.25) === "1.25×" && formatRate(0.5) === "0.5×");

const queue = [{ id: "a" }, { id: "b" }, { id: "c" }];
check("neighborItem next", neighborItem(queue, "a", 1).id === "b");
check("neighborItem previous", neighborItem(queue, "c", -1).id === "b");
check("neighborItem stops at the end (no wrap)", neighborItem(queue, "c", 1) === null);
check("neighborItem stops at the start (no wrap)", neighborItem(queue, "a", -1) === null);
check("neighborItem unknown id", neighborItem(queue, "zzz", 1) === null);
check("neighborItem single-item list", neighborItem([{ id: "a" }], "a", 1) === null);

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
