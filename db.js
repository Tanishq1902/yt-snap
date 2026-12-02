// Small IndexedDB helper. background.js uses it to save shots; the popup (and later the gallery)
// use it to read them. The database lives inside the extension, not on youtube.com.

const DB_NAME = 'ytsnap';
const DB_VERSION = 1;
const STORE = 'shots';

let dbPromise = null;

export function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      // Runs only the first time (or when DB_VERSION goes up): create the table and its lookups.
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        store.createIndex('videoId', 'videoId');
        store.createIndex('capturedAt', 'capturedAt');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };
    });
  }
  return dbPromise;
}

// Turns an IndexedDB request into a Promise.
function done(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Saves a shot unless the same video already has one within 1 second, either at the same spot
// in the video or pressed twice quickly. The check and the save run in one transaction, so two
// fast presses can't both slip through.
// Returns { saved, count, duplicateAt }: count = shots for this video after the save.
export async function addShotUnlessDuplicate(shot) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const result = { saved: false, count: 0, duplicateAt: null };

    const lookup = store.index('videoId').getAll(shot.videoId);
    lookup.onsuccess = () => {
      const existing = lookup.result;
      const duplicate = existing.find(s =>
        Math.abs(s.timeSec - shot.timeSec) < 1 || Math.abs(s.capturedAt - shot.capturedAt) < 1000
      );
      if (duplicate) {
        result.duplicateAt = duplicate.timeText;
        result.count = existing.length;
        return;
      }
      store.add(shot);
      result.saved = true;
      result.count = existing.length + 1;
    };

    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function countShotsForVideo(videoId) {
  const db = await openDb();
  return done(db.transaction(STORE).objectStore(STORE).index('videoId').count(videoId));
}

export async function countAllShots() {
  const db = await openDb();
  return done(db.transaction(STORE).objectStore(STORE).count());
}

// All shots (images included as Blobs; the browser only reads the image data when it's used).
export async function listShots() {
  const db = await openDb();
  return done(db.transaction(STORE).objectStore(STORE).getAll());
}

export async function updateNote(id, note) {
  const db = await openDb();
  const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
  const shot = await done(store.get(id));
  if (!shot) return;
  shot.note = note;
  await done(store.put(shot));
}

export async function deleteShot(id) {
  const db = await openDb();
  await done(db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id));
}

export async function deleteShotsForVideo(videoId) {
  const db = await openDb();
  const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
  const ids = await done(store.index('videoId').getAllKeys(videoId));
  await Promise.all(ids.map(id => done(store.delete(id))));
}
