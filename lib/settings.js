// Setarile paginii invitatilor (textele despre fotograf etc.).
// Se schimba din admin si se pastreaza pe Digi, in /Evenimente/_setari.json.
const digi = require("./digiStore");

const DEFAULTS = {
  fotograf: "Marian Mătălică",
  despre:
    "Sunt fotograful nunții de azi. Pozele mele ajung la miri peste câteva săptămâni, ale voastre ajung acum.",
  instagram: "marianm.ro",
  site: "https://marianm.ro",
  acord: "Sunt de acord ca Marian Mătălică să poată folosi ce trimit.",
  indemn: "Ai prins un moment frumos? Trimite-l aici.",
  maxFotoMB: 40,
  asteptare: "https://marianm.ro/poze",
};

let cache = null;

async function getSettings() {
  if (cache && cache.until > Date.now()) return cache.value;
  let saved = {};
  try {
    saved = (await digi.loadJson("_setari.json", {})) || {};
  } catch (e) {
    console.error("Setari:", e.message);
  }
  const value = { ...DEFAULTS, ...saved };
  cache = { value, until: Date.now() + 60 * 1000 };
  return value;
}

async function saveSettings(patch) {
  const current = await getSettings();
  const value = { ...current };
  for (const key of Object.keys(DEFAULTS)) {
    if (patch[key] === undefined) continue;
    value[key] = typeof DEFAULTS[key] === "number" ? Number(patch[key]) || DEFAULTS[key] : String(patch[key]).trim();
  }
  value.instagram = value.instagram.replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "");
  if (value.site && !/^https?:\/\//.test(value.site)) value.site = "https://" + value.site;
  if (value.asteptare && !/^https?:\/\//.test(value.asteptare)) value.asteptare = "https://" + value.asteptare;
  await digi.saveJson("_setari.json", value);
  cache = { value, until: Date.now() + 60 * 1000 };
  return value;
}

module.exports = { getSettings, saveSettings, DEFAULTS };
