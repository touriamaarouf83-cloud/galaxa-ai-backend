const DB_NAME = "galaxa-studio";
const STORE = "studio";
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transact(mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = operation(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error("Storage transaction aborted")); };
  });
}
export const localStudioServices = {
  loadProject: () => transact("readonly", (store) => store.get("project")),
  saveProject: (project) => transact("readwrite", (store) => store.put(project, "project")),
  putMedia: (id, file) => transact("readwrite", (store) => store.put(file, "media:" + id)),
  getMedia: (id) => transact("readonly", (store) => store.get("media:" + id))
};
// A host may supply these same project/media methods and an async askNova function.
export function studioServices(overrides = {}) {
  return { ...localStudioServices, ...overrides };
}

// Connect to a host's project, media and NOVA endpoints when they are available.
export function createHttpStudioServices({ baseUrl = "/api/studio", request = fetch } = {}) {
  const base = baseUrl.replace(/\/$/, "");
  async function send(path, options) {
    const response = await request(base + path, options);
    if (!response.ok) throw new Error("Studio service HTTP " + response.status);
    return response;
  }
  const json = (value) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
  return {
    async loadProject() {
      const response = await request(base + "/project");
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("Project load HTTP " + response.status);
      return response.json();
    },
    async saveProject(project) { await send("/project", { method: "PUT", ...json(project) }); },
    async putMedia(id, file) {
      await send("/media/" + encodeURIComponent(id), { method: "PUT", body: file });
    },
    async getMedia(id) {
      const response = await request(base + "/media/" + encodeURIComponent(id));
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("Media load HTTP " + response.status);
      return response.blob();
    },
    async askNova(payload) {
      return (await send("/nova", { method: "POST", ...json(payload) })).json();
    }
  };
}
