// Digi Storage foloseste API-ul Koofr (nu WebDAV standard).
// Documentatie: https://storage.rcs-rds.ro/help/developers/api

const API_BASE = "https://storage.rcs-rds.ro";
const ROOT_FOLDER = "/Evenimente";
const EVENTS_FILE = `${ROOT_FOLDER}/_evenimente.json`;

let mountId = null;

function credentials() {
  const email = process.env.DIGI_USER;
  const password = process.env.DIGI_APP_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "Lipsesc variabilele DIGI_USER / DIGI_APP_PASSWORD din mediu (.env)."
    );
  }
  return { email, password };
}

// Autentificare: intai cu token (POST /token), ca in documentatia Digi.
// Daca token-ul e refuzat (ex. cont cu verificare in doi pasi), incearca Basic.
let token = null;
let useBasic = false;

async function authenticate() {
  const { email, password } = credentials();
  const res = await fetch(`${API_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (res.ok) {
    const data = await res.json();
    if (data.token) {
      token = data.token;
      useBasic = false;
      return;
    }
  }
  const text = await res.text().catch(() => "");
  console.warn(`Digi /token a raspuns ${res.status}: ${text.slice(0, 200)}. Incerc Basic.`);
  useBasic = true;
}

function authHeader() {
  if (useBasic) {
    const { email, password } = credentials();
    return "Basic " + Buffer.from(`${email}:${password}`).toString("base64");
  }
  return `Token token="${token}"`;
}

async function apiFetch(path, options = {}, allowRetry = true) {
  if (!token && !useBasic) await authenticate();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.headers || {}),
      Authorization: authHeader(),
    },
  });
  if (res.status === 401 && allowRetry && !useBasic) {
    token = null;
    return apiFetch(path, options, false);
  }
  if (res.status === 401 || res.status === 403) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Autentificare Digi Storage esuata (${res.status}, ${useBasic ? "Basic" : "token"}). Verifica DIGI_USER si DIGI_APP_PASSWORD. ${text.slice(0, 200)}`
    );
  }
  return res;
}

// Cat loc e ocupat pe Digi, in GB; null daca nu spune. Digi da marimile in MB (peste un miliard ar fi octeti).
async function spatiu() {
  const res = await apiFetch("/api/v2/mounts");
  if (!res.ok) return null;
  const m = ((await res.json()).mounts || []), p = m.find((x) => x.isPrimary) || m[0];
  const q = p && p.spaceTotal > 1e9 ? 1024 ** 3 : 1024;
  return p && p.spaceTotal > 0 ? { ocupat: p.spaceUsed / q, total: p.spaceTotal / q } : null;
}

async function getMountId() {
  if (mountId) return mountId;
  const res = await apiFetch("/api/v2/mounts");
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Nu am putut lista spatiile de stocare (${res.status}, ${useBasic ? "Basic" : "token"}). ${text.slice(0, 200)}`
    );
  }
  const data = await res.json();
  const mounts = data.mounts || [];
  const primary = mounts.find((m) => m.isPrimary) || mounts[0];
  if (!primary) throw new Error("Nu exista niciun spatiu de stocare pe acest cont Digi.");
  mountId = primary.id;
  return mountId;
}

async function pathExists(fullPath) {
  const mId = await getMountId();
  const res = await apiFetch(
    `/api/v2/mounts/${mId}/files/info?path=${encodeURIComponent(fullPath)}`
  );
  if (res.status === 404) return false;
  if (!res.ok) {
    throw new Error(`Eroare la verificarea "${fullPath}" (${res.status}).`);
  }
  return true;
}

async function createFolderAt(parentPath, name) {
  const mId = await getMountId();
  const res = await apiFetch(
    `/api/v2/mounts/${mId}/files/folder?path=${encodeURIComponent(parentPath)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }
  );
  // 409 = exista deja, e ok
  if (!res.ok && res.status !== 409) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Nu am putut crea folderul "${name}" in "${parentPath}" (${res.status}). ${text}`
    );
  }
}

async function ensureFolderPath(fullPath) {
  const segments = fullPath.split("/").filter(Boolean);
  let current = "";
  for (const seg of segments) {
    const parent = current || "/";
    const next = `${current}/${seg}`;
    const exists = await pathExists(next);
    if (!exists) {
      await createFolderAt(parent, seg);
    }
    current = next;
  }
}

async function getUploadLink(folderPath) {
  const mId = await getMountId();
  const res = await apiFetch(
    `/api/v2/mounts/${mId}/files/upload?path=${encodeURIComponent(folderPath)}`
  );
  if (!res.ok) {
    throw new Error(`Nu am putut obtine link de upload pentru "${folderPath}" (${res.status}).`);
  }
  const data = await res.json();
  return data.link;
}

async function putFile(folderPath, filename, content) {
  const link = await getUploadLink(folderPath);
  const form = new FormData();
  const blob =
    content instanceof Blob
      ? content
      : content instanceof Buffer
      ? new Blob([content])
      : new Blob([Buffer.from(content)]);
  form.append("file", blob, filename);
  const res = await fetch(link, { method: "POST", body: form });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Nu am putut salva fisierul "${filename}" (${res.status}). ${text}`);
  }
  // Digi raspunde cu [{ name, type }]. Daca exista deja un fisier cu acelasi
  // nume, il salveaza cu alt nume (ex. "_evenimente (1).json").
  const data = await res.json().catch(() => null);
  return (Array.isArray(data) && data[0] && data[0].name) || filename;
}

async function listFiles(folderPath) {
  const mId = await getMountId();
  const res = await apiFetch(
    `/api/v2/mounts/${mId}/files/list?path=${encodeURIComponent(folderPath)}`
  );
  if (!res.ok) {
    throw new Error(`Nu am putut lista "${folderPath}" (${res.status}).`);
  }
  const data = await res.json();
  return data.files || [];
}

async function removeFile(fullPath) {
  const mId = await getMountId();
  const res = await apiFetch(
    `/api/v2/mounts/${mId}/files/remove?path=${encodeURIComponent(fullPath)}`,
    { method: "DELETE" }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Nu am putut sterge "${fullPath}" (${res.status}).`);
  }
}

async function renameFile(fullPath, newName) {
  const mId = await getMountId();
  const res = await apiFetch(
    `/api/v2/mounts/${mId}/files/rename?path=${encodeURIComponent(fullPath)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName }),
    }
  );
  if (!res.ok) {
    throw new Error(`Nu am putut redenumi "${fullPath}" in "${newName}" (${res.status}).`);
  }
}

async function getFile(fullPath) {
  const mId = await getMountId();
  const res = await apiFetch(
    `/api/v2/mounts/${mId}/files/download?path=${encodeURIComponent(fullPath)}`
  );
  if (!res.ok) {
    throw new Error(`Nu am putut descarca "${fullPath}" (${res.status}).`);
  }
  const data = await res.json();
  const fileRes = await fetch(data.link);
  if (!fileRes.ok) {
    throw new Error(`Nu am putut descarca continutul "${fullPath}" (${fileRes.status}).`);
  }
  return fileRes.text();
}

// Evenimentele sunt pastrate intr-un singur fisier JSON pe Digi Storage,
// ca sursa de adevar - asa nu conteaza daca hosting-ul reporneste/redeploy.
// Fisiere JSON in /Evenimente (evenimente, setari). Digi nu suprascrie un fisier
// existent, ci face o copie "nume (1).json"; aici citim mereu cea mai noua
// varianta si la salvare lasam una singura, cu numele bun.
function jsonPattern(name) {
  const base = name.replace(/\.json$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${base}( \\(\\d+\\))?\\.json$`);
}

async function findJsonFiles(name) {
  const re = jsonPattern(name);
  const files = await listFiles(ROOT_FOLDER);
  return files
    .filter((f) => f.type === "file" && re.test(f.name))
    .sort((a, b) => (b.modified || 0) - (a.modified || 0));
}

async function loadJson(name, fallback) {
  await ensureFolderPath(ROOT_FOLDER);
  const files = await findJsonFiles(name);
  if (!files.length) return fallback;
  const content = await getFile(`${ROOT_FOLDER}/${files[0].name}`);
  try {
    return JSON.parse(content);
  } catch (e) {
    return fallback;
  }
}

async function saveJson(name, data) {
  await ensureFolderPath(ROOT_FOLDER);
  const savedName = await putFile(ROOT_FOLDER, name, JSON.stringify(data, null, 2));
  // Fisierul nou e salvat. Abia acum stergem versiunile vechi si, daca Digi
  // l-a salvat cu alt nume, il redenumim inapoi.
  const others = (await findJsonFiles(name)).filter((f) => f.name !== savedName);
  for (const f of others) {
    await removeFile(`${ROOT_FOLDER}/${f.name}`);
  }
  if (savedName !== name) {
    await renameFile(`${ROOT_FOLDER}/${savedName}`, name);
  }
}

// Evenimentele sunt citite des (la fiecare deschidere a paginii), asa ca le
// tinem 20 de secunde in memorie.
let eventsCache = null;
async function loadEvents() {
  if (eventsCache && eventsCache.until > Date.now()) return eventsCache.value;
  const value = await loadJson("_evenimente.json", []);
  eventsCache = { value, until: Date.now() + 20 * 1000 };
  return value;
}

async function saveEvents(events) {
  eventsCache = null;
  await saveJson("_evenimente.json", events);
  eventsCache = { value: events, until: Date.now() + 20 * 1000 };
}

async function updateEvent(slug, patch) {
  eventsCache = null;
  const events = await loadJson("_evenimente.json", []);
  const ev = events.find((e) => e.slug === slug);
  if (!ev) return null;
  Object.assign(ev, patch);
  // la un eveniment arhivat (sters de pe Digi) nu mai facem foldere
  if (ev.allowVideo && !ev.arhivat) await ensureFolderPath(eventFolders(ev).video);
  await saveEvents(events);
  return ev;
}

// Scoate de tot un eveniment din lista (doar pentru cele arhivate, al caror folder e deja sters).
async function removeEvent(slug) {
  eventsCache = null;
  const events = await loadJson("_evenimente.json", []);
  const rest = events.filter((e) => e.slug !== slug);
  if (rest.length === events.length) return false;
  await saveEvents(rest);
  return true;
}

function slugify(text) {
  return text
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // scoate diacriticele
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Folderele unui eveniment. Evenimentele vechi au doar "Poze invitati".
function eventFolders(event) {
  const base = `${ROOT_FOLDER}/${event.folderName}`;
  return {
    base,
    foto: event.fotoFolder || event.photosFolder || `${base}/Foto`,
    video: event.videoFolder || `${base}/Video`,
    mesaje: event.mesajeFolder || `${base}/Mesaje`,
    miniaturi: `${base}/Miniaturi`,
  };
}

async function createEvent({ mireasa, mire, data, allowVideo, quotaGB }) {
  const events = await loadEvents();
  const baseSlug = slugify(`${mireasa}-${mire}-${data}`);
  let slug = baseSlug;
  let i = 2;
  while (events.find((e) => e.slug === slug)) {
    slug = `${baseSlug}-${i}`;
    i++;
  }

  const folderName = `${mireasa} & ${mire} - ${data}`;
  const eventFolder = `${ROOT_FOLDER}/${folderName}`;
  const event = {
    slug,
    mireasa,
    mire,
    data,
    folderName,
    fotoFolder: `${eventFolder}/Foto`,
    videoFolder: `${eventFolder}/Video`,
    mesajeFolder: `${eventFolder}/Mesaje`,
    allowVideo: !!allowVideo,
    quotaGB: Number(quotaGB) > 0 ? Number(quotaGB) : null,
    createdAt: new Date().toISOString(),
  };

  await ensureFolderPath(event.fotoFolder);
  await ensureFolderPath(event.mesajeFolder);
  if (event.allowVideo) await ensureFolderPath(event.videoFolder);

  events.push(event);
  await saveEvents(events);
  return event;
}

async function getEvent(slug) {
  const events = await loadEvents();
  return events.find((e) => e.slug === slug) || null;
}

async function folderFiles(folderPath) {
  if (!(await pathExists(folderPath))) return [];
  return (await listFiles(folderPath)).filter((f) => f.type === "file");
}

// Cat ocupa pozele si videoclipurile unui eveniment (in octeti).
async function eventUsage(event) {
  const f = eventFolders(event);
  const [foto, video] = await Promise.all([folderFiles(f.foto), folderFiles(f.video)]);
  const sum = (list) => list.reduce((s, x) => s + (x.size || 0), 0);
  return {
    fotoCount: foto.length,
    videoCount: video.length,
    bytes: sum(foto) + sum(video),
  };
}

// Ce e intr-un eveniment, pentru rezumatul din admin.
async function eventContents(event) {
  const f = eventFolders(event);
  const [foto, video, mesaje] = await Promise.all([
    folderFiles(f.foto),
    folderFiles(f.video),
    folderFiles(f.mesaje),
  ]);
  return { foto, video, mesaje };
}

async function readMessages(event) {
  const list = await folderFiles(eventFolders(event).mesaje);
  const out = [];
  for (const m of list.filter((x) => x.name.endsWith(".json"))) {
    try {
      out.push(JSON.parse(await getFile(`${eventFolders(event).mesaje}/${m.name}`)));
    } catch (e) {}
  }
  return out.sort((a, b) => String(a.data).localeCompare(String(b.data)));
}

async function fileLink(fullPath) {
  const mId = await getMountId();
  const res = await apiFetch(
    `/api/v2/mounts/${mId}/files/download?path=${encodeURIComponent(fullPath)}`
  );
  if (!res.ok) throw new Error(`Nu am gasit "${fullPath}" (${res.status}).`);
  return (await res.json()).link;
}

// Linkul public al unui folder, de dat mirilor. Daca exista deja unul, il ia pe acela.
// Digi pune singur parola pe linkurile noi: o dam mai departe, altfel mirii nu pot deschide folderul.
async function linkFolder(fullPath) {
  const adresa = `/api/v2/mounts/${await getMountId()}/links`;
  const bun = (x) => (x && (x.shortUrl || x.url) && (x.password || !(x.hasPassword || x.passwordRequired)) ? { url: x.shortUrl || x.url, parola: x.password || "" } : null);
  const res = await apiFetch(adresa);
  const vechi = res.ok ? ((await res.json()).links || []).filter((x) => x.path === fullPath && !(x.validTo && x.validTo < Date.now())).map(bun).find(Boolean) : null;
  if (vechi) return vechi;
  const nou = await apiFetch(adresa, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: fullPath }) });
  const x = nou.ok ? bun(await nou.json()) : null;
  if (!x) throw new Error(`Nu am putut face linkul pentru "${fullPath}" (${nou.status}).`);
  return x;
}

// Continutul unui fisier, ca Buffer (pentru poze).
async function getBuffer(fullPath) {
  const link = await fileLink(fullPath);
  const r = await fetch(link);
  if (!r.ok) throw new Error(`Nu am putut descarca "${fullPath}" (${r.status}).`);
  return Buffer.from(await r.arrayBuffer());
}

async function uploadLinkFor(folderPath) {
  await ensureFolderPath(folderPath);
  return getUploadLink(folderPath);
}

async function fileExists(folderPath, filename) {
  return pathExists(`${folderPath}/${filename}`);
}

async function saveFile(folderPath, filename, content) {
  await ensureFolderPath(folderPath);
  return putFile(folderPath, filename, content);
}

module.exports = {
  removeEvent,
  loadJson,
  saveJson,
  updateEvent,
  eventContents,
  readMessages,
  fileLink,
  linkFolder,
  getBuffer,
  folderFiles,
  removeFile,
  loadEvents,
  createEvent,
  getEvent,
  eventFolders,
  eventUsage,
  uploadLinkFor,
  fileExists,
  ensureFolderPath,
  spatiu,
  renameFile,
  saveFile,
  slugify,
};
