// File → Recent (spec §3.18): the current score is stored here before New / Open / restore replaces it.
// IndexedDB, not localStorage: entries are whole scores, and localStorage's ~5MB is shared with autosave.

export const MAX_RECENT_SCORES = 10

const DB_NAME = "not-angka-recent-scores"
const DB_VERSION = 1
const STORE_NAME = "entries"

export interface RecentScoreEntry {
  id: string
  title: string
  filename: string        // "" when the score was never saved or opened
  storedAt: string        // ISO 8601
  notInFile: boolean      // the score had changes missing from any file when stored
  contents: string        // the score as a .fonata envelope string (serializeNotangka)
}

// ── Pure list rules (tested without IndexedDB) ──────────────────────────────

export interface RecentScoresWrite {
  put: RecentScoreEntry
  deleteIds: string[]
}

// Adding `incoming`:
// - Same contents as an existing entry → refresh that entry (keeps its id), no copy.
// - Then drop everything past the newest MAX_RECENT_SCORES.
export function planRecentScoresWrite(existing: RecentScoreEntry[], incoming: RecentScoreEntry, max = MAX_RECENT_SCORES): RecentScoresWrite {
  const duplicate = existing.find((entry) => entry.contents === incoming.contents)
  const put = duplicate ? { ...incoming, id: duplicate.id } : incoming
  const after = [put, ...existing.filter((entry) => entry.id !== put.id)]
  return { put, deleteIds: sortNewestFirst(after).slice(max).map((entry) => entry.id) }
}

export function sortNewestFirst(entries: RecentScoreEntry[]): RecentScoreEntry[] {
  return [...entries].sort((a, b) => b.storedAt.localeCompare(a.storedAt))
}

// ── IndexedDB wrapper ───────────────────────────────────────────────────────

export class RecentScoresUnavailableError extends Error {
  constructor() {
    super("Recent scores aren't available in this browser (storage is blocked, e.g. in a private window).")
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new RecentScoresUnavailableError()); return }
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION)
    } catch {
      reject(new RecentScoresUnavailableError())
      return
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new RecentScoresUnavailableError())
  })
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

export async function listRecentScores(): Promise<RecentScoreEntry[]> {
  const db = await openDb()
  try {
    const transaction = db.transaction(STORE_NAME, "readonly")
    const entries = await requestToPromise(transaction.objectStore(STORE_NAME).getAll() as IDBRequest<RecentScoreEntry[]>)
    return sortNewestFirst(entries)
  } finally {
    db.close()
  }
}

export async function storeRecentScore(incoming: RecentScoreEntry): Promise<void> {
  const db = await openDb()
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite")
    const store = transaction.objectStore(STORE_NAME)
    const existing = await requestToPromise(store.getAll() as IDBRequest<RecentScoreEntry[]>)
    const { put, deleteIds } = planRecentScoresWrite(existing, incoming)
    store.put(put)
    for (const id of deleteIds) store.delete(id)
    await transactionDone(transaction)
  } finally {
    db.close()
  }
}

export async function deleteRecentScore(id: string): Promise<void> {
  const db = await openDb()
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite")
    transaction.objectStore(STORE_NAME).delete(id)
    await transactionDone(transaction)
  } finally {
    db.close()
  }
}
