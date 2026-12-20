/* FamilyDesk: receive shares as local drafts, never cache private inbox responses. */
const DB_NAME = "familydesk-shares";
const STORE = "drafts";
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 5;
const TTL = 24 * 60 * 60 * 1000;
self.addEventListener("install", event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener("activate", event => { event.waitUntil(self.clients.claim()); });
function openDraftDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function normalizeSharedFormData(form) {
  const read = key => { const value = form.get(key); return typeof value === "string" ? value : ""; };
  const warnings = [];
  let rawTitle = read("title").trim(), rawBody = read("text").trim(), rawUrl = read("url").trim(), link = "";
  if (rawUrl) {
    try { const u = new URL(rawUrl); if (u.protocol === "https:" || u.protocol === "http:") link = u.href; else throw new Error(); }
    catch { rawBody = [rawBody, rawUrl].filter(Boolean).join("\n"); }
  }
  if (rawBody.length > 16000) warnings.push("The shared text was shortened to 16,000 characters.");
  if (rawTitle.length > 180) warnings.push("The shared title was shortened to 180 characters.");
  const files = [];
  for (const file of form.getAll("files")) {
    if (!(file instanceof Blob) || !file.size) continue;
    if (file.size > MAX_FILE_BYTES) { warnings.push((file.name || "A file") + " is over 10 MB and was not included."); continue; }
    if (files.length >= MAX_FILES) { warnings.push("Only the first five supported files were included. Share remaining files separately."); break; }
    files.push(file);
  }
  return {title: rawTitle.slice(0, 180), body: rawBody.slice(0, 16000), link, files, warnings};
}
async function saveDraft(draft) {
  const db = await openDraftDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      store.put(draft);
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (!item) return;
        if (item.value.createdAt < Date.now() - TTL) item.delete();
        item.continue();
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("Draft transaction aborted"));
    });
  } finally { db.close(); }
}
const redirectToSend = params => {
  const url = new URL("./", self.registration.scope);
  url.searchParams.set("view","send");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return Response.redirect(url.href, 303);
};
async function receiveShare(request) {
  try {
    const data = normalizeSharedFormData(await request.formData());
    if (!data.title && !data.body && !data.link && !data.files.length) return redirectToSend({shareError: data.warnings.length ? "size" : "empty"});
    const id = crypto.randomUUID();
    await saveDraft({ ...data, id, createdAt: Date.now() });
    return redirectToSend({shared: id});
  } catch {
    return redirectToSend({shareError: "storage"});
  }
}
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method === "POST" && url.origin === self.location.origin && url.pathname === new URL("share-target", self.registration.scope).pathname) {
    event.respondWith(receiveShare(event.request));
  }
});
