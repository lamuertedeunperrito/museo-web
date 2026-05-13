const DB_NAME = 'museo-vivo-local'
const DB_VERSION = 1
const STORE_NAME = 'artworks'

export class ArtworkStore {
  constructor() {
    this.dbPromise = openDatabase()
  }

  async get(slotId) {
    const db = await this.dbPromise
    return runStoreRequest(db, 'readonly', (store) => store.get(slotId))
  }

  async put(slotId, media) {
    const db = await this.dbPromise
    const record = {
      slotId,
      type: media.type ?? 'image',
      name: media.name ?? '',
      mimeType: media.mimeType ?? media.blob?.type ?? '',
      blob: media.blob,
      updatedAt: Date.now(),
    }

    return runStoreRequest(db, 'readwrite', (store) => store.put(record))
  }

  async clear() {
    const db = await this.dbPromise
    return runStoreRequest(db, 'readwrite', (store) => store.clear())
  }
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'slotId' })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function runStoreRequest(db, mode, operation) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode)
    const store = transaction.objectStore(STORE_NAME)
    const request = operation(store)

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
