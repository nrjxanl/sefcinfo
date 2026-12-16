const DB_URL = "https://sefcinfo-default-rtdb.asia-southeast1.firebasedatabase.app";
const IDB_NAME = "sefcinfo_cache_v1";
const IDB_STORE = "kv";
const FALLBACK_TTL_MS = 5 * 60 * 1000;

const memCache = new Map();
const inflight = new Map();
const bgInflight = new Map();
const prefetchedSet = new Set();

let idbPromise = null;
let serverMetaPromise = null;

function openIdb() {
    if (idbPromise) return idbPromise;
    if (typeof indexedDB === "undefined") {
        idbPromise = Promise.resolve(null);
        return idbPromise;
    }

    idbPromise = new Promise((resolve) => {
        try {
            const req = indexedDB.open(IDB_NAME, 1);
            req.onupgradeneeded = () => {
                try {
                    const idb = req.result;
                    if (!idb.objectStoreNames.contains(IDB_STORE)) {
                        idb.createObjectStore(IDB_STORE);
                    }
                } catch (_) {}
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
            req.onblocked = () => resolve(null);
        } catch (_) {
            resolve(null);
        }
    });

    return idbPromise;
}

async function idbGet(key) {
    const idb = await openIdb();
    if (!idb) return null;

    return new Promise((resolve) => {
        try {
            const tx = idb.transaction(IDB_STORE, "readonly");
            const store = tx.objectStore(IDB_STORE);
            const req = store.get(key);
            req.onsuccess = () => resolve(req.result ?? null);
            req.onerror = () => resolve(null);
        } catch (_) {
            resolve(null);
        }
    });
}

async function idbSet(key, value) {
    const idb = await openIdb();
    if (!idb) return;

    return new Promise((resolve) => {
        try {
            const tx = idb.transaction(IDB_STORE, "readwrite");
            const store = tx.objectStore(IDB_STORE);
            const req = store.put(value, key);
            req.onsuccess = () => resolve();
            req.onerror = () => resolve();
        } catch (_) {
            resolve();
        }
    });
}

async function idbDeleteByPrefixes(prefixes) {
    const idb = await openIdb();
    if (!idb || prefixes.length === 0) return;

    return new Promise((resolve) => {
        try {
            const tx = idb.transaction(IDB_STORE, "readwrite");
            const store = tx.objectStore(IDB_STORE);
            const req = store.getAllKeys();
            req.onsuccess = () => {
                try {
                    const keys = req.result || [];
                    for (const key of keys) {
                        const keyStr = String(key);
                        if (prefixes.some((p) => keyStr === p || keyStr.startsWith(p + "/"))) {
                            store.delete(key);
                        }
                    }
                } catch (_) {}
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
            tx.onabort = () => resolve();
        } catch (_) {
            resolve();
        }
    });
}

async function writeCache(cleanPath, data, metaVersion) {
    const entry = {
        data,
        cachedAt: Date.now(),
        metaVersion: Number(metaVersion || 0)
    };
    memCache.set(cleanPath, entry);
    await idbSet(cleanPath, entry);
    return entry;
}

function getServerMeta() {
    if (!serverMetaPromise) {
        serverMetaPromise = fetch(`${DB_URL}/meta/updatedAt.json`, { cache: "no-store" })
            .then((res) => (res.ok ? res.json() : null))
            .then((val) => (val && typeof val === "object" ? val : null))
            .catch(() => null);
    }
    return serverMetaPromise;
}

async function fetchFromRest(cleanPath) {
    const res = await fetch(`${DB_URL}/${cleanPath}.json`);
    if (!res.ok) {
        throw new Error(`Firebase REST '${cleanPath}' HTTP ${res.status}`);
    }
    const val = await res.json();
    return val ?? {};
}

function scheduleBackgroundValidation(cleanPath, rootKey, entry, onUpdate) {
    getServerMeta()
        .then(async (meta) => {
            const serverVer = Number(meta?.[rootKey] || 0);
            const isStale =
                (serverVer > 0 && serverVer > (entry.metaVersion || 0)) ||
                (serverVer === 0 && Date.now() - (entry.cachedAt || 0) > FALLBACK_TTL_MS);

            if (!isStale) return;

            let bgTask = bgInflight.get(cleanPath);
            if (!bgTask) {
                bgTask = fetchFromRest(cleanPath)
                    .then(async (fresh) => {
                        await writeCache(cleanPath, fresh, serverVer);
                        return fresh;
                    })
                    .finally(() => {
                        bgInflight.delete(cleanPath);
                    });
                bgInflight.set(cleanPath, bgTask);
            }

            const fresh = await bgTask;
            if (typeof onUpdate === "function") {
                onUpdate(fresh);
            }
        })
        .catch(() => {});
}

export async function loadData(path, options = {}) {
    const { bypassCache = false, onUpdate = null } = options;
    const cleanPath = String(path || "").replace(/^\/+|\/+$/g, "");
    if (!cleanPath) return {};

    const rootKey = cleanPath.split("/")[0];

    if (bypassCache === true) {
        try {
            const [data, meta] = await Promise.all([
                fetchFromRest(cleanPath),
                getServerMeta()
            ]);
            const serverVer = Number(meta?.[rootKey] || 0);
            await writeCache(cleanPath, data, serverVer);
            return data;
        } catch (error) {
            console.error(`Firebase loadData('${cleanPath}') 실패:`, error);
            throw error;
        }
    }

    const existingInflight = inflight.get(cleanPath);
    if (existingInflight) {
        return existingInflight;
    }

    const task = (async () => {
        try {
            let entry = memCache.get(cleanPath);
            if (!entry) {
                const stored = await idbGet(cleanPath);
                if (stored && typeof stored === "object" && "data" in stored) {
                    entry = stored;
                    memCache.set(cleanPath, entry);
                }
            }

            if (entry) {
                scheduleBackgroundValidation(cleanPath, rootKey, entry, onUpdate);
                return entry.data;
            }

            const [data, meta] = await Promise.all([
                fetchFromRest(cleanPath),
                getServerMeta()
            ]);
            const serverVer = Number(meta?.[rootKey] || 0);
            await writeCache(cleanPath, data, serverVer);
            return data;
        } catch (error) {
            console.error(`Firebase loadData('${cleanPath}') 실패:`, error);
            throw error;
        }
    })().finally(() => {
        inflight.delete(cleanPath);
    });

    inflight.set(cleanPath, task);
    return task;
}

export function prefetchData(paths = []) {
    if (!Array.isArray(paths) || paths.length === 0) return;
    if (typeof navigator !== "undefined" && navigator.connection?.saveData) return;

    const targets = [];
    for (const raw of paths) {
        const cleanPath = String(raw || "").replace(/^\/+|\/+$/g, "");
        if (!cleanPath || prefetchedSet.has(cleanPath)) continue;
        prefetchedSet.add(cleanPath);
        targets.push(cleanPath);
    }

    if (targets.length === 0) return;

    const run = () => {
        for (const p of targets) {
            loadData(p).catch(() => {});
        }
    };

    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(run);
    } else {
        setTimeout(run, 200);
    }
}

export async function invalidateCache(prefixes = []) {
    const normalized = (Array.isArray(prefixes) ? prefixes : [prefixes])
        .map((p) => String(p || "").replace(/^\/+|\/+$/g, ""))
        .filter(Boolean);

    if (normalized.length === 0) return;

    serverMetaPromise = null;

    for (const key of Array.from(memCache.keys())) {
        if (normalized.some((p) => key === p || key.startsWith(p + "/"))) {
            memCache.delete(key);
        }
    }

    for (const key of Array.from(prefetchedSet.values())) {
        if (normalized.some((p) => key === p || key.startsWith(p + "/"))) {
            prefetchedSet.delete(key);
        }
    }

    await idbDeleteByPrefixes(normalized);
}

if (typeof window !== "undefined") {
    window.__sefcPrefetch = prefetchData;
}
