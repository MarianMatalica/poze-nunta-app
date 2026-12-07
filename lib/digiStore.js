const { createClient } = require("webdav");

const ROOT_FOLDER = "/Evenimente";
const EVENTS_FILE = `${ROOT_FOLDER}/_evenimente.json`;

let client = null;

function getClient() {
  if (client) return client;
  const url = process.env.DIGI_WEBDAV_URL;
  const username = process.env.DIGI_USER;
  const password = process.env.DIGI_APP_PASSWORD;
  if (!url || !username || !password) {
    throw new Error(
      "Lipsesc variabilele DIGI_WEBDAV_URL / DIGI_USER / DIGI_APP_PASSWORD din mediu (.env)."
    );
  }
  client = createClient(url, { username, password });
  return client;
}

async function ensureRootFolder() {
  const c = getClient();
  const exists = await c.exists(ROOT_FOLDER);
  if (!exists) {
    await c.createDirectory(ROOT_FOLDER);
  }
}

// Evenimentele sunt pastrate intr-un singur fisier JSON pe Digi Storage,
// ca sursa de adevar - asa nu conteaza daca hosting-ul reporneste/redeploy.
async function loadEvents() {
  const c = getClient();
  await ensureRootFolder();
  const exists = await c.exists(EVENTS_FILE);
  if (!exists) return [];
  const content = await c.getFileContents(EVENTS_FILE, { format: "text" });
  try {
    return JSON.parse(content);
  } catch (e) {
    return [];
  }
}

async function saveEvents(events) {
  const c = getClient();
  await ensureRootFolder();
  await c.putFileContents(EVENTS_FILE, JSON.stringify(events, null, 2), {
    overwrite: true,
  });
}

function slugify(text) {
  return text
    .toString()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // scoate diacriticele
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

  const c = getClient();
  await ensureRootFolder();
  if (!(await c.exists(eventFolder))) {
    await c.createDirectory(eventFolder);
  }
  if (!(await c.exists(photosFolder))) {
    await c.createDirectory(photosFolder);
  }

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
  const c = getClient();
  const path = `${photosFolder}/${filename}`;
  await c.putFileContents(path, buffer, { overwrite: false });
}

module.exports = {
  loadEvents,
  createEvent,
  getEvent,
  incrementUploads,
  uploadPhoto,
  slugify,
};
