# 🎬 Media Server

Your personal media library — movies, music, and photos in one place, like a self-hosted Netflix for the files you already own. No server, no account, no upload: everything runs in your browser.

## Features

- **Add files or whole folders** — drag & drop, file picker, or folder picker
- **Library that persists** — files are stored in IndexedDB, so your collection survives reloads
- **Browse by type** — Movies & videos, Music, Photos, Favorites, Recently added
- **Search & sort** — by name, date, size, or duration
- **Built-in player** — video and audio with **resume where you left off**, photos in a full viewer
- **Prev / Next & auto-advance** — step through the list you opened from (photos too); when a video or song ends, the next one starts automatically and playback stops at the end of the list
- **Playback speed** — 0.5× to 2× for video and audio, remembered between sessions
- **Continue watching** — everything you started but didn't finish, most recently played first
- **Video thumbnails** — a poster frame is captured from each video when it is added
- **Favorites & delete** — star what you love, remove what you don't (your files on disk are never touched)

## Use it

Open `index.html` in your browser — or use the GitHub Pages site. Then click **+ Add files** or **+ Add folder** and pick your media.

## How it works

- `index.html` — app shell (sidebar, grid, player modal)
- `style.css` — dark theme
- `js/app.js` — library, IndexedDB storage, player, resume positions
- `js/utils.js` — pure helpers (type detection, formatting, sorting), unit-tested with `node js/test-utils.mjs`

## Honest limits

- **Files stay in this browser only.** There is no server sync — your library does not follow you to another device.
- Folder picking uses `webkitdirectory`, which works best in Chrome/Edge; other browsers may only offer the file picker.
- Very large libraries use a lot of browser storage; clearing browser data clears the library (your files on disk are safe).
- Some formats (e.g. `.mkv`, `.flac`) depend on your browser's codec support.

## License

MIT — see [LICENSE](LICENSE).
