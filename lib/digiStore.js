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
    content instanceof Buffer
      ? new Blob([content])
      : new Blob([Buffer.from(content)]);
  form.append("file", blob, filename);
  const res = await fetch(link, { method: "POST", body: form });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Nu am putut salva fisierul "${filename}" (${res.status}). ${text}`);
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
async function loadEvents() {
  await ensureFolderPath(ROOT_FOLDER);
  const exists = await pathExists(EVENTS_FILE);
  if (!exists) return [];
  const content = await getFile(EVENTS_FILE);
  try {
    return JSON.parse(content);
  } catch (e) {
    return [];
  }
}

async function saveEvents(events) {
  await ensureFolderPath(ROOT_FOLDER);
  await putFile(ROOT_FOLDER, "_evenimente.json", JSON.stringify(events, null, 2));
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

async function createEvent({ mireasa, mire, data }) {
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
  const photosFolder = `${eventFolder}/Poze invitati`;

  await ensureFolderPath(photosFolder);

  const event = {
    slug,
    mireasa,
    mire,
    data,
    folderName,
    photosFolder,
    uploads: 0,
    createdAt: new Date().toISOString(),
  };

  events.push(event);
  await saveEvents(events);
  return event;
}

async function getEvent(slug) {
  const events = await loadEvents();
  return events.find((e) => e.slug === slug) || null;
}

async function incrementUploads(slug, count) {
  const events = await loadEvents();
  const ev = events.find((e) => e.slug === slug);
  if (ev) {
    ev.uploads = (ev.uploads || 0) + count;
    await saveEvents(events);
  }
}

async function uploadPhoto(photosFolder, filename, buffer) {
  await putFile(photosFolder, filename, buffer);
}

module.exports = {
  loadEvents,
  createEvent,
  getEvent,
  incrementUploads,
  uploadPhoto,
  slugify,
};
