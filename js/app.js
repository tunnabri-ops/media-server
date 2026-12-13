/* Media Server — personal media library, 100% in the browser.
 * Files are stored in IndexedDB (with their blobs), so the library
 * survives reloads. Nothing is uploaded anywhere.
 */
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

const $ = (id) => document.getElementById(id);

const DB_NAME = "media-server";
const STORE = "media";
const TYPE_ICON = { video: "🎬", audio: "🎵", image: "🖼️" };
const FILTER_TITLES = {
  all: "All media",
  video: "Movies & videos",
  audio: "Music",
  image: "Photos",
  favorites: "Favorites",
  recent: "Recently added",
  continue: "Continue watching",
};

const RATE_KEY = "media-server-playback-rate";
function loadPlaybackRate() {
  try {
    return normalizeRate(localStorage.getItem(RATE_KEY));
  } catch {
    return 1;
  }
}

const state = { filter: "all", query: "", sortKey: "date", items: [], playbackRate: loadPlaybackRate() };
let currentPlayerItem = null;
let playerQueue = []; // the filtered list the player was opened from, for Prev/Next
let currentObjectUrl = null;
let lastPositionSave = 0;

/* ---------- IndexedDB ---------- */
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbPut(item) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function dbDelete(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function dbClear() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function dbAll() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

/* ---------- Thumbnails & duration ---------- */
function captureVideoThumb(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "metadata";
    const done = (dataUrl) => {
      URL.revokeObjectURL(url);
      resolve(dataUrl);
    };
    const timer = setTimeout(() => done(null), 6000);
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(1, (video.duration || 2) * 0.1);
    };
    video.onseeked = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 320 / video.videoWidth);
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        done(canvas.toDataURL("image/jpeg", 0.7));
      } catch {
        done(null);
      }
    };
    video.onerror = () => {
      clearTimeout(timer);
      done(null);
    };
    video.src = url;
  });
}

function makeImageThumb(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 320 / img.width);
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.75));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

function readDuration(file, type) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(type === "video" ? "video" : "audio");
    el.preload = "metadata";
    const done = (d) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(d) ? Math.round(d) : null);
    };
    const timer = setTimeout(() => done(null), 6000);
    el.onloadedmetadata = () => {
      clearTimeout(timer);
      done(el.duration);
    };
    el.onerror = () => {
      clearTimeout(timer);
      done(null);
    };
    el.src = url;
  });
}

/* ---------- Scanning ---------- */
async function scanFiles(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  let added = 0;
  let skipped = 0;
  for (const file of files) {
    const type = detectType(file.name);
    if (!type) {
      skipped++;
      continue;
    }
    const id = `${file.name}__${file.size}__${file.lastModified}`;
    if (state.items.some((it) => it.id === id)) {
      skipped++;
      continue;
    }
    const item = {
      id,
      name: file.name,
      type,
      size: file.size,
      addedAt: Date.now(),
      lastModified: file.lastModified,
      blob: file,
      duration: null,
      thumb: null,
      favorite: false,
      lastPlayed: 0,
      position: 0,
    };
    if (type === "video") {
      item.duration = await readDuration(file, "video");
      item.thumb = await captureVideoThumb(file);
    } else if (type === "audio") {
      item.duration = await readDuration(file, "audio");
    } else {
      item.thumb = await makeImageThumb(file);
    }
    await dbPut(item);
    state.items.push(item);
    added++;
  }
  render();
  showToast(added ? `Added ${added} file${added > 1 ? "s" : ""} to your library.` : "Nothing new to add — files are already in the library.");
}

/* ---------- Rendering ---------- */
function filteredItems() {
  let list = state.items;
  if (state.filter === "favorites") list = list.filter((i) => i.favorite);
  else if (state.filter === "continue") return inProgressItems(list.filter((i) => matchesQuery(i, state.query)));
  else if (state.filter === "recent") list = list.filter((i) => Date.now() - i.addedAt < 14 * 24 * 3600 * 1000);
  else if (state.filter !== "all") list = list.filter((i) => i.type === state.filter);
  return sortItems(list.filter((i) => matchesQuery(i, state.query)), state.sortKey);
}

function render() {
  const counts = groupCounts(state.items);
  $("countAll").textContent = counts.all;
  $("countMovies").textContent = counts.video;
  $("countMusic").textContent = counts.audio;
  $("countPhotos").textContent = counts.image;
  $("countFavorites").textContent = counts.favorites;
  $("countContinue").textContent = counts.continue;
  $("totalSize").textContent = formatSize(state.items.reduce((n, i) => n + i.size, 0));
  $("sectionTitle").textContent = FILTER_TITLES[state.filter] || "All media";

  const list = filteredItems();
  $("resultCount").textContent = list.length ? `${list.length} item${list.length > 1 ? "s" : ""}` : "";
  $("emptyState").style.display = state.items.length ? "none" : "block";
  $("libraryGrid").style.display = state.items.length ? "grid" : "none";

  $("libraryGrid").innerHTML = list
    .map((item) => {
      const meta = [
        item.duration != null ? formatDuration(item.duration) : null,
        formatSize(item.size),
        formatDate(item.addedAt),
      ]
        .filter(Boolean)
        .join(" · ");
      const thumb = item.thumb
        ? `<img class="thumb" src="${item.thumb}" alt="" loading="lazy" />`
        : `<div class="thumb-icon">${TYPE_ICON[item.type]}</div>`;
      return `<article class="card" data-id="${escapeHtml(item.id)}" tabindex="0">
        ${thumb}
        <div class="card-body">
          <h3 class="card-title" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</h3>
          <p class="card-meta">${escapeHtml(meta)}</p>
          <div class="card-foot">
            <span class="muted">${item.type}</span>
            <button class="fav-btn ${item.favorite ? "fav" : ""}" data-fav="${escapeHtml(item.id)}" aria-label="Toggle favorite">${item.favorite ? "★" : "☆"}</button>
          </div>
        </div>
      </article>`;
    })
    .join("");
}

/* ---------- Player ---------- */
function applyPlaybackRate() {
  const rate = normalizeRate(state.playbackRate);
  state.playbackRate = rate;
  $("playerVideo").playbackRate = rate;
  $("playerAudio").playbackRate = rate;
  $("playerSpeed").value = String(rate);
}

function showMedia(el, url) {
  for (const id of ["playerVideo", "playerAudio", "playerImage"]) $(id).style.display = "none";
  el.style.display = "block";
  if (el.tagName === "IMG") el.src = url;
  else el.src = url;
}

function openPlayer(item, queue) {
  if (queue) playerQueue = queue;
  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
  currentPlayerItem = item;
  currentObjectUrl = URL.createObjectURL(item.blob);
  $("playerTitle").textContent = item.name;
  $("playerMeta").textContent = [
    item.type,
    item.duration != null ? formatDuration(item.duration) : null,
    formatSize(item.size),
    `Added ${formatDate(item.addedAt)}`,
    item.lastPlayed ? `Last played ${formatDate(item.lastPlayed)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const video = $("playerVideo");
  const audio = $("playerAudio");
  video.pause();
  audio.pause();
  // Speed control only makes sense for video/audio, not photos.
  $("playerSpeedWrap").style.display = item.type === "image" ? "none" : "";
  applyPlaybackRate();
  if (item.type === "video") {
    showMedia(video, currentObjectUrl);
    if (item.position > 5 && item.duration && item.position < item.duration - 5) {
      video.currentTime = item.position;
    }
    video.play().catch(() => {});
  } else if (item.type === "audio") {
    showMedia(audio, currentObjectUrl);
    if (item.position > 5 && item.duration && item.position < item.duration - 5) {
      audio.currentTime = item.position;
    }
    audio.play().catch(() => {});
  } else {
    showMedia($("playerImage"), currentObjectUrl);
  }
  updateFavButton(item);
  $("playerPrev").disabled = !neighborItem(playerQueue, item.id, -1);
  $("playerNext").disabled = !neighborItem(playerQueue, item.id, 1);
  $("playerModal").hidden = false;
  document.body.style.overflow = "hidden";
}

function updateFavButton(item) {
  const btn = $("playerFavorite");
  btn.textContent = item.favorite ? "★ Favorited" : "☆ Favorite";
}

async function savePosition(force = false) {
  const item = currentPlayerItem;
  if (!item) return;
  const el = item.type === "video" ? $("playerVideo") : item.type === "audio" ? $("playerAudio") : null;
  if (!el) return;
  const now = Date.now();
  if (!force && now - lastPositionSave < 5000 && !el.paused) return;
  lastPositionSave = now;
  item.position = Math.round(el.currentTime || 0);
  item.lastPlayed = now;
  await dbPut(item);
}

/** Move to the previous/next item in the list the player was opened from. */
function playNeighbor(direction, saveCurrent = true) {
  if (!currentPlayerItem) return false;
  const next = neighborItem(playerQueue, currentPlayerItem.id, direction);
  if (!next) return false;
  // On auto-advance the caller has already reset the finished item's
  // resume point; saving here would write the end time back over it.
  if (saveCurrent) savePosition(true);
  openPlayer(next);
  return true;
}

function closePlayer() {
  savePosition(true);
  $("playerVideo").pause();
  $("playerAudio").pause();
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
  }
  currentPlayerItem = null;
  $("playerModal").hidden = true;
  document.body.style.overflow = "";
  render();
}

async function toggleFavorite(id) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  item.favorite = !item.favorite;
  await dbPut(item);
  render();
  if (currentPlayerItem && currentPlayerItem.id === id) updateFavButton(item);
}

/* ---------- Toast ---------- */
let toastTimer = null;
function showToast(msg) {
  const toast = $("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3000);
}

/* ---------- Events ---------- */
function wireEvents() {
  $("addFilesBtn").addEventListener("click", () => $("addFilesInput").click());
  $("addFolderBtn").addEventListener("click", () => $("addFolderInput").click());
  $("emptyAddBtn").addEventListener("click", () => $("addFilesInput").click());
  $("addFilesInput").addEventListener("change", (e) => {
    scanFiles(e.target.files);
    e.target.value = "";
  });
  $("addFolderInput").addEventListener("change", (e) => {
    scanFiles(e.target.files);
    e.target.value = "";
  });
  $("searchInput").addEventListener("input", (e) => {
    state.query = e.target.value.trim();
    render();
  });
  $("sortSelect").addEventListener("change", (e) => {
    state.sortKey = e.target.value;
    render();
  });
  $("navList").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-item");
    if (!btn) return;
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.filter = btn.dataset.filter;
    render();
  });
  $("clearLibraryBtn").addEventListener("click", async () => {
    if (!state.items.length) return;
    if (!window.confirm("Clear the whole library? Your files on disk are not touched — only the library entries are removed.")) return;
    await dbClear();
    state.items = [];
    render();
    showToast("Library cleared.");
  });
  $("libraryGrid").addEventListener("click", (e) => {
    const favBtn = e.target.closest("[data-fav]");
    if (favBtn) {
      e.stopPropagation();
      toggleFavorite(favBtn.dataset.fav);
      return;
    }
    const card = e.target.closest(".card");
    if (!card) return;
    const item = state.items.find((i) => i.id === card.dataset.id);
    if (item) openPlayer(item, filteredItems());
  });
  $("libraryGrid").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const card = e.target.closest(".card");
    if (!card) return;
    const item = state.items.find((i) => i.id === card.dataset.id);
    if (item) openPlayer(item, filteredItems());
  });
  $("playerClose").addEventListener("click", closePlayer);
  $("playerBackdrop").addEventListener("click", closePlayer);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("playerModal").hidden) closePlayer();
  });
  // Playback speed: options come from utils so UI and tests share one list.
  $("playerSpeed").innerHTML = PLAYBACK_RATES.map(
    (r) => `<option value="${r}">${formatRate(r)}</option>`,
  ).join("");
  applyPlaybackRate();
  $("playerSpeed").addEventListener("change", (e) => {
    state.playbackRate = normalizeRate(e.target.value);
    try {
      localStorage.setItem(RATE_KEY, String(state.playbackRate));
    } catch {
      /* storage unavailable — speed still applies for this session */
    }
    applyPlaybackRate();
    showToast(`Playback speed ${formatRate(state.playbackRate)}`);
  });
  // Keep the dropdown in sync if speed is changed via native controls.
  for (const id of ["playerVideo", "playerAudio"]) {
    $(id).addEventListener("ratechange", (e) => {
      const rate = normalizeRate(e.target.playbackRate);
      if (rate !== state.playbackRate) {
        state.playbackRate = rate;
        applyPlaybackRate();
      } else if (e.target.playbackRate !== rate) {
        e.target.playbackRate = rate;
      }
    });
  }
  $("playerPrev").addEventListener("click", () => playNeighbor(-1));
  $("playerNext").addEventListener("click", () => playNeighbor(1));
  $("playerFavorite").addEventListener("click", () => {
    if (currentPlayerItem) toggleFavorite(currentPlayerItem.id);
  });
  $("playerDelete").addEventListener("click", async () => {
    if (!currentPlayerItem) return;
    if (!window.confirm(`Remove "${currentPlayerItem.name}" from the library? The file on disk stays.`)) return;
    const id = currentPlayerItem.id;
    closePlayer();
    await dbDelete(id);
    state.items = state.items.filter((i) => i.id !== id);
    render();
    showToast("Removed from library.");
  });
  $("playerVideo").addEventListener("timeupdate", savePosition);
  $("playerAudio").addEventListener("timeupdate", savePosition);
  // When a video/song finishes, reset its resume point and auto-advance
  // to the next item in the queue; at the end of the queue, just stop.
  for (const id of ["playerVideo", "playerAudio"]) {
    $(id).addEventListener("ended", () => {
      if (!currentPlayerItem) return;
      currentPlayerItem.position = 0;
      dbPut(currentPlayerItem);
      playNeighbor(1, false);
    });
  }
  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files.length) scanFiles(e.dataTransfer.files);
  });
}

/* ---------- Init ---------- */
(async function init() {
  try {
    state.items = await dbAll();
  } catch (err) {
    showToast("Could not open the local library database.");
    state.items = [];
  }
  wireEvents();
  render();
})();
