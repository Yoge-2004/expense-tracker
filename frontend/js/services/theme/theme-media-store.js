/**
 * @fileoverview IndexedDB persistence layer for local image/video wallpaper Blobs.
 *
 * Extracted from `theme-engine.js` (SRP) to isolate browser IndexedDB storage from
 * theme orchestration and color math.
 *
 * @module services/theme-media-store
 */
const IDB_NAME = "et_media_store_v1";
const IDB_STORE = "wallpapers";

function openMediaDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Persists a local wallpaper Blob and media kind to IndexedDB. */
export async function saveWallpaperBlob(blob, mediaKind) {
  let db = null;
  try {
    db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put({ blob, mediaKind }, "active");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
  } catch {} finally {
    try { db?.close(); } catch {}
  }
}

/** Loads the persisted wallpaper Blob record from IndexedDB, or `null` if absent. */
export async function loadWallpaperBlob() {
  let db = null;
  try {
    db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get("active");
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch { return null; } finally {
    try { db?.close(); } catch {}
  }
}

/** Deletes any stored wallpaper Blob from IndexedDB. */
export async function clearWallpaperBlob() {
  let db = null;
  try {
    db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete("active");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
  } catch {} finally {
    try { db?.close(); } catch {}
  }
}
