import { Machine, ROM_LENGTHS, EXPECTED_SHA1, CPU_HZ } from "./machine.js";
import { KEYS, keysForCode, keyById, charToKey, symbolLegend, normalizeLayout, hostCharacter, LEGENDS, HOST_HINT, MODIFIERS, BOARD, STRIP } from "./keyboard.js";
import {
  sha1Hex,
  listFiles,
  readFileBytes,
  decodeDocument,
  installTextFile,
  dosFileName,
  embedDocuments,
  readEmbedded,
  findVolumes,
  plainExport,
  hostFileName,
  dreamName,
  removeStoredFile,
  nextCopyName,
  STORE_BASE,
  BURN_NOTES,
} from "./files.js";
import { createTyper, typeControlLabel } from "./typer.js";
import { PROFILES, knownRom, profileById, imageForRom, editorBase } from "./profiles.js";
import { unzipMembers } from "./zip.js";
import {
  listEntries,
  getEntry,
  putEntry,
  deleteEntry,
  saveSram,
  loadSram,
  makeEntry,
  migrateLegacyRom,
  exportLibraryArchive,
  importLibraryArchive,
  kvGet,
  kvSet,
} from "./library.js";

const machine = new Machine();
const lcd = document.querySelector("#lcd");
const ctx = lcd.getContext("2d", { alpha: false });
const toastEl = document.querySelector("#toast");
const specEl = document.querySelector("#spec");
const hashEl = document.querySelector("#hash");
const noteEl = document.querySelector("#export-note");
const paste = document.querySelector("#paste");
let romBytes = null;
let romHash = "";
let currentId = "";
let library = [];
let switching = false;
const physical = new Set();
const sticky = new Map();
const lastModClick = new Map();
let downloadOpen = false;
let uploadOpen = false;
let restartOpen = false;
let deleteRomOpen = false;
let renameRomOpen = false;
let audio = null;
let muted = false;
let volume = 0.4;
let focused = true;

const OFF = [168, 184, 158];
const ON = [24, 32, 28];

let toastTimer = 0;
function say(text) {
  if (!text || !toastEl) return;
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2600);
}

function paint() {
  const rows = machine.lcdRows || 64;
  if (lcd.height !== rows) {
    lcd.width = 480;
    lcd.height = rows;
    document.documentElement.style.setProperty("--lcd-rows", String(rows));
  }
  const bits = machine.framebuffer();
  const image = ctx.createImageData(480, rows);
  const data = image.data;
  for (let i = 0; i < bits.length; i++) {
    const px = bits[i] ? ON : OFF;
    const o = i * 4;
    data[o] = px[0];
    data[o + 1] = px[1];
    data[o + 2] = px[2];
    data[o + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  for (const key of KEYS) {
    const button = document.querySelector(`[data-key="${key.id}"]`);
    if (!button) continue;
    const down = !!(machine.matrix[key.row] & key.bit);
    button.classList.toggle("pressed", down && !sticky.has(key.id));
    button.classList.toggle("latched", sticky.get(key.id) === "latch");
    button.classList.toggle("locked", sticky.get(key.id) === "lock");
    const state = button.querySelector(".mod-state");
    if (state) {
      const mode = sticky.get(key.id);
      const active = mode || physical.has(key.id) || down;
      button.classList.toggle("show-state", !!active);
      const next = mode === "lock" ? "LOCKED" : active ? "SELECTED" : "";
      if (state.textContent !== next) {
        state.textContent = next;
        scheduleFit();
      }
    }
  }
  const board = document.querySelector("#board");
  if (board) {
    const held = (id) => physical.has(id) || sticky.has(id) || !!(keyById(id) && (machine.matrix[keyById(id).row] & keyById(id).bit));
    board.classList.toggle("live-ctrl", held("ctrl"));
    board.classList.toggle("live-alt", held("alt"));
    board.classList.toggle("live-shift", held("lshift") || held("rshift"));
  }
  syncAudio();
}

function ensureAudio() {
  if (audio) return audio;
  const context = new AudioContext();
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = "square";
  osc.frequency.value = 440;
  gain.gain.value = 0;
  osc.connect(gain);
  gain.connect(context.destination);
  osc.start();
  audio = { context, osc, gain };
  return audio;
}

function syncAudio() {
  if (!audio) return;
  const hz = machine.beepHz();
  const level = !muted && hz > 0 ? volume * 0.15 : 0;
  audio.gain.gain.setTargetAtTime(level, audio.context.currentTime, 0.01);
  if (hz > 0) audio.osc.frequency.setTargetAtTime(Math.max(40, Math.min(8000, hz)), audio.context.currentTime, 0.01);
}

function bindHold(button, onDown, onUp) {
  let down = false;
  let since = 0;
  let timer = 0;
  const start = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    if (down) return;
    down = true;
    since = performance.now();
    if (event.pointerId != null) button.setPointerCapture(event.pointerId);
    onDown();
  };
  const end = (event) => {
    if (event && event.type === "pointerleave") return;
    if (!down) return;
    const wait = Math.max(0, 160 - (performance.now() - since));
    clearTimeout(timer);
    timer = setTimeout(() => {
      down = false;
      onUp();
    }, wait);
  };
  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", end);
  button.addEventListener("pointercancel", end);
  button.addEventListener("mousedown", (event) => event.preventDefault());
}

function face(id) {
  const key = keyById(id);
  const legend = LEGENDS[id] || {};
  const button = document.createElement("button");
  button.type = "button";
  button.tabIndex = -1;
  button.dataset.key = id;
  const tone = MODIFIERS.has(id) ? `mod-${id.startsWith("shift") || id.endsWith("shift") ? "shift" : id}` : "";
  const arrow = id === "up" || id === "down" || id === "left" || id === "right" ? "arrow" : "";
  button.className = `gkey ${tone} ${arrow} ${id === "space" ? "space" : ""}`;
  const alts = document.createElement("span");
  alts.className = "alts";
  for (const [kind, text] of [
    ["shift", legend.shift],
    ["ctrl", legend.blue || legend.ctrl],
    ["alt", legend.alt],
  ]) {
    if (!text) continue;
    const line = document.createElement("span");
    line.className = `leg ${kind}`;
    line.textContent = text;
    alts.append(line);
  }
  const main = document.createElement("strong");
  const printed = { lshift: "SHIFT", rshift: "SHIFT", left: "←", right: "→", up: "↑", down: "↓", enter: "⏎", space: "MICRO", can: "CANCEL" };
  main.dataset.base = printed[id] ?? key.name;
  main.textContent = shownLegend(id, main.dataset.base);
  const hint = document.createElement("span");
  hint.className = "hint-key";
  hint.textContent = HOST_HINT[id] || "";
  const mid = document.createElement("span");
  mid.className = "mid";
  mid.append(main);
  if (MODIFIERS.has(id) || id === "caps") {
    const state = document.createElement("span");
    state.className = "mod-state";
    button.append(state);
  }
  button.append(alts, mid, hint);
  if (MODIFIERS.has(id)) {
    button.addEventListener("pointerdown", (event) => event.preventDefault());
    button.addEventListener("pointerup", () => toggleModifier(key));
    button.addEventListener("mousedown", (event) => event.preventDefault());
  } else {
    bindHold(
      button,
      () => machine.setKey(key.row, key.bit, true),
      () => {
        if (!physical.has(id)) machine.setKey(key.row, key.bit, false);
        releaseLatches();
      },
    );
  }
  return button;
}

function shownLegend(id, base) {
  const pair = symbolLegend(machine.layout, id);
  if (pair && pair[0]) return pair[0];
  if (normalizeLayout(machine.layout) === "de") {
    if (id === "y") return "Z";
    if (id === "z") return "Y";
  }
  return base;
}

function refreshKeycaps() {
  for (const button of document.querySelectorAll("#board .gkey")) {
    const id = button.dataset.key;
    const strong = button.querySelector("strong");
    if (!id || !strong) continue;
    strong.textContent = shownLegend(id, strong.dataset.base || strong.textContent);
    const pair = symbolLegend(machine.layout, id);
    const alts = button.querySelector(".alts");
    if (!alts || !pair) continue;
    let shiftEl = alts.querySelector(".leg.shift");
    if (pair[1]) {
      if (!shiftEl) {
        shiftEl = document.createElement("span");
        shiftEl.className = "leg shift";
        alts.prepend(shiftEl);
      }
      shiftEl.textContent = pair[1];
    } else if (shiftEl) shiftEl.textContent = "";
  }
  scheduleFit();
}

function toggleModifier(key) {
  const now = performance.now();
  const previous = lastModClick.get(key.id) || 0;
  if (previous && now - previous < 400) {
    lastModClick.set(key.id, 0);
    sticky.set(key.id, "lock");
  } else if (sticky.has(key.id)) {
    lastModClick.set(key.id, 0);
    sticky.delete(key.id);
  } else {
    lastModClick.set(key.id, now);
    sticky.set(key.id, "latch");
  }
  syncModifier(key);
}

function syncModifier(key) {
  const down = physical.has(key.id) || sticky.has(key.id);
  machine.setKey(key.row, key.bit, down);
}

function releaseLatches() {
  for (const [id, mode] of [...sticky]) {
    if (mode !== "latch") continue;
    sticky.delete(id);
    const key = keyById(id);
    if (key) syncModifier(key);
  }
}

function buildKeys() {
  const strip = document.querySelector("#bezel");
  for (const kind of ["ctrl", "alt"]) {
    const row = document.createElement("div");
    row.className = `strip-row ${kind}`;
    const label = document.createElement("span");
    label.className = "strip-name";
    label.textContent = kind.toUpperCase();
    row.append(label);
    for (const cell of STRIP) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "strip-cell";
      button.textContent = cell[kind];
      button.addEventListener("click", () => sendCombo(kind, cell.id));
      row.append(button);
    }
    strip.append(row);
  }
  const board = document.querySelector("#board");
  for (const rowIds of BOARD) {
    const line = document.createElement("div");
    line.className = rowIds[0] === "can" ? "board-row num-row" : "board-row";
    for (const id of rowIds) line.append(face(id));
    board.append(line);
  }
}

async function sendCombo(modId, keyId) {
  const mod = keyById(modId);
  const key = keyById(keyId);
  if (!mod || !key) return;
  const held = physical.has(mod.id) || sticky.has(mod.id);
  if (!held) machine.setKey(mod.row, mod.bit, true);
  await wait(30);
  machine.setKey(key.row, key.bit, true);
  await wait(90);
  if (!physical.has(key.id)) machine.setKey(key.row, key.bit, false);
  if (!held && sticky.get(mod.id) !== "lock" && !physical.has(mod.id)) {
    machine.setKey(mod.row, mod.bit, false);
  }
  if (sticky.get(mod.id) === "latch") {
    sticky.delete(mod.id);
    syncModifier(mod);
  }
}

function typingTarget(event) {
  const el = event.target;
  if (!el || !el.tagName) return false;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName !== "INPUT") return false;
  const type = (el.type || "text").toLowerCase();
  return type === "text" || type === "search" || type === "password" || type === "email" || type === "url" || type === "number";
}

const ARROW_CODES = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

const translatedHold = new Map();

function pressTranslated(spec, down) {
  const key = keyById(spec.id);
  const shift = keyById("lshift");
  if (!key) return;
  if (down) {
    machine.setKey(shift.row, shift.bit, !!spec.shift);
    machine.setKey(key.row, key.bit, true);
    physical.add(key.id);
    downSince.set(key.id, performance.now());
    return;
  }
  machine.setKey(key.row, key.bit, false);
  physical.delete(key.id);
  machine.setKey(shift.row, shift.bit, false);
}

document.addEventListener("keydown", (event) => {
  if (renameRomOpen) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeRenameRom();
      return;
    }
    const dialog = document.querySelector("#rename-rom-picker");
    if (dialog && dialog.contains(event.target)) return;
  }
  if (deleteRomOpen) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeDeleteRom();
      return;
    }
    const dialog = document.querySelector("#delete-rom-picker");
    if (dialog && dialog.contains(event.target)) return;
  }
  if (restartOpen) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeRestart();
      return;
    }
    const dialog = document.querySelector("#restart-picker");
    if (dialog && dialog.contains(event.target)) return;
  }
  if (uploadOpen) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeUpload();
      return;
    }
    const dialog = document.querySelector("#upload-picker");
    if (dialog && dialog.contains(event.target)) return;
  }
  if (downloadOpen) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeDownload();
      return;
    }
    const picker = document.querySelector("#download-picker");
    if (picker && picker.contains(event.target)) return;
  }
  if (typer && typer.isTyping() && event.key === "Escape" && !event.repeat) {
    event.preventDefault();
    event.stopPropagation();
    typer.cancel();
    return;
  }
  if (!ARROW_CODES.has(event.code) && typingTarget(event)) return;
  if (event.code === "F12") {
    event.preventDefault();
    if (event.repeat) return;
    document.querySelector("#power-key")?.classList.add("pressed");
    machine.powerButton();
    return;
  }
  const character = hostCharacter(event);
  if (character) {
    event.preventDefault();
    if (event.repeat || translatedHold.has(event.code)) return;
    const spec = charToKey(character, machine.layout || "us");
    if (!spec) return;
    ensureAudio();
    translatedHold.set(event.code, spec);
    pressTranslated(spec, true);
    return;
  }
  const keys = keysForCode(event.code, machine.layout || "us");
  if (!keys.length) return;
  if (keys.every((key) => key.id === "lshift" || key.id === "rshift")) return;
  event.preventDefault();
  if (event.repeat) return;
  ensureAudio();
  for (const key of keys) {
    physical.add(key.id);
    downSince.set(key.id, performance.now());
    if (MODIFIERS.has(key.id)) syncModifier(key);
    else machine.setKey(key.row, key.bit, true);
  }
}, true);

const downSince = new Map();

function releaseKey(key) {
  if (physical.has(key.id)) return;
  if (MODIFIERS.has(key.id)) {
    syncModifier(key);
    return;
  }
  if (sticky.has(key.id)) return;
  machine.setKey(key.row, key.bit, false);
  releaseLatches();
}

document.addEventListener("keyup", (event) => {
  if (event.code === "F12") document.querySelector("#power-key")?.classList.remove("pressed");
  if (translatedHold.has(event.code)) {
    event.preventDefault();
    const spec = translatedHold.get(event.code);
    translatedHold.delete(event.code);
    const elapsed = performance.now() - (downSince.get(spec.id) || 0);
    setTimeout(() => pressTranslated(spec, false), Math.max(0, 70 - elapsed));
    return;
  }
  const keys = keysForCode(event.code, machine.layout || "us");
  if (!keys.length || keys.every((key) => key.id === "lshift" || key.id === "rshift")) return;
  event.preventDefault();
  for (const key of keys) {
    physical.delete(key.id);
    const elapsed = performance.now() - (downSince.get(key.id) || 0);
    const wait = Math.max(0, 70 - elapsed);
    setTimeout(() => releaseKey(key), wait);
  }
}, true);

lcd.addEventListener("pointerdown", () => {
  focused = true;
  ensureAudio();
});

function download(name, bytes, type = "application/octet-stream") {
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function currentEntry() {
  return library.find((entry) => entry.id === currentId) || null;
}

function profileFor(entry) {
  const known = knownRom(entry.sha1);
  return profileById(entry.profileId) || profileById(known?.profile) || PROFILES[0];
}

function fitMachine(entry) {
  const known = knownRom(entry.sha1);
  const profile = profileFor(entry);
  const image = imageForRom(entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes), known);
  machine.applyProfile(profile);
  machine.loadRom(image);
  romBytes = image;
  romHash = entry.sha1;
  machine.layout = known?.layout || "us";
  machine.textAt = editorBase(profile.id);
  document.documentElement.style.setProperty("--lcd-rows", String(profile.lcdRows));
  refreshKeycaps();
  applyTall(tallOn());
  fitLcd();
  if (lcd.height !== profile.lcdRows) {
    lcd.width = 480;
    lcd.height = profile.lcdRows;
  }
  const tested = known?.booted ? "boot-checked" : known ? "not boot-checked" : "unknown image";
  const flag = profile.experimental ? " · experimental profile" : "";
  specEl.textContent = `${profile.name} · NEC V20 · 480×${profile.lcdRows} LCD`;
  hashEl.textContent = `${profile.name} · ${known ? known.label : "Unknown image"} · ${tested}${flag}`;
}

let seeded = false;

async function bootFresh() {
  machine.reset();
  seeded = false;
  /* The screen itself shows the fresh menu. */
  await saveState();
}

async function bootEntry(entry, restore) {
  const profile = profileFor(entry);
  if (profile.unsupported) {
    currentId = entry.id;
    romBytes = null;
    specEl.textContent = `${profile.name} · not runnable here`;
    hashEl.textContent = `${entry.name} · ${profile.name} · not runnable`;
    say(profile.detail);
    renderLibrary();
    return;
  }
  fitMachine(entry);
  if (restore?.ram && restore.ram.length === machine.ram.length) {
    machine.restore(restore);
    seeded = true;
  } else {
    machine.reset();
    seeded = false;
  }
  renderLibrary();
}

function maybeSeedEmbedded() {
  if (seeded || !romBytes || machine.cpu.cycles < CPU_HZ * 2) return;
  seeded = true;
  const docs = readEmbedded(romBytes);
  if (!docs.length) return;
  const present = findVolumes(machine.ram).length ? listFiles(machine.ram).map((file) => file.name) : [];
  let added = 0;
  for (const doc of docs) {
    if (present.includes(doc.name)) continue;
    try {
      installTextFile(machine.ram, doc.name, doc.text);
      added++;
    } catch {
      /* leave the store alone if it cannot take another file */
    }
  }
  if (added) say(`Restored ${added} file${added === 1 ? "" : "s"} from the ROM. Open BASIC to run them.`);
}

function isRomFile(bytes) {
  return ROM_LENGTHS.includes(bytes.length);
}

async function addAndBoot(name, bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!isRomFile(data)) {
    say(`${name} is ${data.length} bytes. A ROM image is 512KB or 1MB.`);
    return;
  }
  const hash = sha1Hex(data);
  const duplicate = library.find((entry) => entry.sha1 === hash);
  if (duplicate) {
    say(`${name} matches ${duplicate.name} already in the library. Switched to it.`);
    await switchTo(duplicate.id);
    return;
  }
  if (currentId) await saveState();
  const entry = await makeEntry(name, data);
  entry.lastUsed = Date.now();
  await putEntry(entry);
  library.push(entry);
  currentId = entry.id;
  await kvSet("currentId", currentId);
  await bootEntry(entry, null);
}

async function switchTo(id) {
  if (!id || switching) return;
  switching = true;
  try {
    if (currentId) await saveState();
    const entry = library.find((item) => item.id === id) || (await getEntry(id));
    if (!entry) return;
    entry.lastUsed = Date.now();
    await putEntry(entry);
    const stored = library.find((item) => item.id === id);
    if (stored) stored.lastUsed = entry.lastUsed;
    currentId = id;
    await kvSet("currentId", currentId);
    const saved = await loadSram(id);
    await bootEntry(entry, saved);
  } finally {
    switching = false;
  }
}

document.querySelector("#import-rom").addEventListener("click", () => {
  document.querySelector("#rom-file").click();
});

document.querySelector("#rom-file").addEventListener("change", async (event) => {
  const files = [...event.target.files];
  event.target.value = "";
  for (const file of files) await takeFile(file);
});

async function takeFile(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  const isZip = file.name.toLowerCase().endsWith(".zip") || data[0] === 0x50 && data[1] === 0x4b;
  if (isZip) {
    let members = [];
    try {
      members = await unzipMembers(data);
    } catch (error) {
      say(error.message || "Could not read that zip.");
      return;
    }
    const roms = members.filter((member) => isRomFile(member.data));
    if (!roms.length) {
      say("That zip has no 512KB or 1MB ROM image.");
      return;
    }
    for (const member of roms) await addAndBoot(member.name, member.data);
    if (roms.length > 1) say(`Added ${roms.length} ROMs. The menu is showing the last one.`);
    return;
  }
  if (isRomFile(data)) {
    await addAndBoot(file.name, data);
    return;
  }
  if (isTextDoc(file.name)) {
    stageDocument(file.name, new TextDecoder().decode(data));
    return;
  }
  say(`${file.name} is not a ROM or a .txt/.bas document.`);
}

function isTextDoc(name) {
  return /\.(txt|bas|text)$/i.test(name || "");
}

let pasteName = "IMPORT.BAS";
let boxFileName = "TEXT.txt";
let importedName = "";

function stageDocument(name, text) {
  pasteName = dosFileName(name);
  importedName = pasteName;
  boxFileName = hostFileName(name);
  paste.value = text;
  syncBoxDownload();
  say(`Loaded ${pasteName} into the text box.`);
}

const TALL_KEY = "dreamwriter325-double-tall";
const tallButton = document.querySelector("#double-tall");

function tallOn() {
  return document.documentElement.classList.contains("double-tall");
}

function applyTall(on) {
  const show = !!on && (machine.lcdRows || 64) <= 64;
  document.documentElement.classList.toggle("double-tall", show);
  tallButton.setAttribute("aria-pressed", String(show));
  tallButton.disabled = (machine.lcdRows || 64) > 64;
  fitLcd();
}

function fitLcd() {
  const rows = machine.lcdRows || 64;
  const tall = document.documentElement.classList.contains("double-tall");
  const bezel = Math.max(12, Math.min(48, window.innerWidth * 0.0325, window.innerHeight * 0.055));
  const frame = document.querySelector("#lcd-frame");
  if (frame) frame.style.setProperty("--bezel", `${bezel}px`);
  const chromeY = bezel * 2;
  const maxH = Math.max(48, window.innerHeight * (tall ? 0.62 : rows > 64 ? 0.46 : 0.34) - chromeY);
  const maxW = Math.max(240, document.documentElement.clientWidth - 12 - bezel * 2);
  const aspect = 480 / (rows * (tall ? 2 : 1));
  let width = maxW;
  let height = width / aspect;
  if (height > maxH) {
    height = maxH;
    width = height * aspect;
  }
  lcd.style.width = `${Math.round(width)}px`;
  lcd.style.height = `${Math.round(height)}px`;
  lcd.style.maxWidth = "100%";
}
window.addEventListener("resize", fitLcd);

function rememberTall(on) {
  try {
    localStorage.setItem(TALL_KEY, on ? "1" : "0");
  } catch {
    /* storage can be blocked; the toggle still applies for this view */
  }
}

applyTall(tallOn());

tallButton.addEventListener("click", () => {
  const on = !tallOn();
  applyTall(on);
  rememberTall(on);
});

document.querySelector("#power").addEventListener("click", () => {
  ensureAudio();
  machine.powerButton();
  say(machine.powered ? "Power on." : "Powered off. Press Power On / Off again to boot.");
});

document.querySelector("#reset").addEventListener("click", () => openRestart());

const restartPicker = document.querySelector("#restart-picker");
let restartReturn = null;

function openRestart() {
  if (!romBytes) return;
  restartOpen = true;
  restartPicker.hidden = false;
  restartReturn = document.activeElement;
  document.querySelector("#restart-cancel").focus();
}

function closeRestart() {
  if (!restartOpen) return;
  restartOpen = false;
  restartPicker.hidden = true;
  const back = restartReturn;
  restartReturn = null;
  if (back && typeof back.focus === "function") back.focus();
}

document.querySelector("#restart-cancel").addEventListener("click", closeRestart);
document.querySelector("#restart-go").addEventListener("click", async () => {
  closeRestart();
  await bootFresh();
});
restartPicker.addEventListener("click", (event) => {
  if (event.target === restartPicker) closeRestart();
});

document.querySelector("#volume").addEventListener("input", (event) => {
  volume = Number(event.target.value) / 100;
  ensureAudio();
  syncAudio();
});

document.querySelector("#mute").addEventListener("click", (event) => {
  muted = !muted;
  event.currentTarget.textContent = muted ? "Muted" : "Sound On";
  event.currentTarget.setAttribute("aria-pressed", String(muted));
  ensureAudio();
  syncAudio();
});

async function importText(name, text, replace) {
  if (!romBytes) {
    say("Load a ROM before uploading a file.");
    return;
  }
  if (replace) removeStoredFile(machine.ram, name);
  const info = installTextFile(machine.ram, name, text);
  await saveState();
  say(`Uploaded ${info.name} (${info.size} bytes). Open BASIC or WP → File to see it.`);
}

document.querySelector("#import-box").addEventListener("click", () => {
  document.querySelector("#import-box-file").click();
});

document.querySelector("#import-box-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  stageDocument(file.name, await file.text());
});

document.querySelector("#install-paste").addEventListener("click", () => openUpload());

const uploadPicker = document.querySelector("#upload-picker");
const uploadInput = document.querySelector("#upload-name");
const uploadStatus = document.querySelector("#upload-status");
const uploadGo = document.querySelector("#upload-go");
let uploadReturn = null;
let uploadReplace = false;

function openUpload() {
  if (!paste.value) {
    say("The text box is empty.");
    return;
  }
  if (!romBytes) {
    say("Load a ROM before uploading a file.");
    return;
  }
  uploadReplace = false;
  uploadInput.value = importedName;
  uploadOpen = true;
  uploadPicker.hidden = false;
  uploadReturn = document.activeElement;
  refreshUpload();
  uploadInput.focus();
  uploadInput.select();
}

function closeUpload() {
  if (!uploadOpen) return;
  uploadOpen = false;
  uploadPicker.hidden = true;
  uploadReplace = false;
  const back = uploadReturn;
  uploadReturn = null;
  if (back && typeof back.focus === "function") back.focus();
}

function refreshUpload() {
  const parsed = dreamName(uploadInput.value);
  const taken = parsed.ok && storedFiles().some((file) => file.name === parsed.name);
  if (uploadReplace && !taken) uploadReplace = false;
  uploadGo.disabled = !parsed.ok;
  uploadGo.textContent = uploadReplace ? "Replace" : "Upload";
  if (!uploadInput.value.trim()) uploadStatus.textContent = "";
  else if (!parsed.ok) uploadStatus.textContent = parsed.message;
  else if (uploadReplace) uploadStatus.textContent = `${parsed.name} is already in DreamWriter's storage. Replace it?`;
  else uploadStatus.textContent = parsed.message;
  uploadStatus.className = !parsed.ok && uploadInput.value.trim() ? "hint upload-bad" : uploadReplace ? "confirm" : "hint";
}

uploadInput.addEventListener("input", refreshUpload);
uploadGo.addEventListener("click", async () => {
  const parsed = dreamName(uploadInput.value);
  if (!parsed.ok) return;
  const taken = storedFiles().some((file) => file.name === parsed.name);
  if (taken && !uploadReplace) {
    uploadReplace = true;
    refreshUpload();
    return;
  }
  const replace = uploadReplace;
  const text = paste.value;
  closeUpload();
  await importText(parsed.name, text, replace);
});
document.querySelector("#upload-cancel").addEventListener("click", closeUpload);
uploadPicker.addEventListener("click", (event) => {
  if (event.target === uploadPicker) closeUpload();
});
document.querySelector("#upload-dialog").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    if (!uploadGo.disabled) uploadGo.click();
  }
});

const downloadBox = document.querySelector("#download-box");

function syncBoxDownload() {
  downloadBox.disabled = !paste.value;
}

paste.addEventListener("input", syncBoxDownload);
syncBoxDownload();

downloadBox.addEventListener("click", async () => {
  if (!paste.value) {
    say("The text box is empty.");
    return;
  }
  const saved = await saveHostText(boxFileName, paste.value);
  if (saved) say(`Saved ${boxFileName}.`);
});

document.querySelector("#type-paste").addEventListener("click", () => {
  if (typer && typer.isTyping()) {
    typer.cancel();
    return;
  }
  typeIntoMachine(paste.value);
});

function editorText() {
  const at = machine.textAt || 0xfe00;
  const ram = machine.ram;
  const raw = [];
  for (let i = 0; i < 2200 && at + i < ram.length; i++) raw.push(ram[at + i]);
  let end = raw.length;
  let run = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === 0x2c) {
      run += 1;
      if (run >= 8) {
        end = i - 7;
        break;
      }
    } else run = 0;
  }
  let text = "";
  for (let i = 0; i < end; i++) {
    const byte = raw[i];
    if (byte === 0xf4 || byte === 0xf5) continue;
    if (byte === 0x0a || byte === 0x0c || byte === 0x0d) {
      text += "\n";
      continue;
    }
    if (byte >= 32 && byte < 127) text += String.fromCharCode(byte);
  }
  return text;
}

const typeButton = document.querySelector("#type-paste");

const typer = createTyper(machine, {
  editorText,
  onProgress(state) {
    const active = !!state.typing;
    typeButton.setAttribute("aria-busy", String(active));
    typeButton.textContent = typeControlLabel(state);
  },
});

async function typeIntoMachine(text) {
  if (!typer || typer.isTyping()) return;
  if (!text) {
    say("Nothing to type.");
    return;
  }
  say("Typing into the DreamWriter. Click the LCD if a prompt is waiting.");
  ensureAudio();
  const result = await typer.type(text);
  if (result.status === "canceled") say(`Typing canceled after ${result.typed} characters.`);
  else if (result.status === "done") say(result.skipped ? `Finished typing. This model has no key for ${result.skipped}.` : "Finished typing.");
}

const downloadPicker = document.querySelector("#download-picker");
const downloadDialog = document.querySelector("#download-dialog");
const downloadList = document.querySelector("#download-list");
const downloadEmpty = document.querySelector("#download-empty");
const downloadSave = document.querySelector("#download-save");
let downloadFiles = [];
let downloadIndex = 0;
let downloadReturn = null;

function storedFiles() {
  if (!romBytes || !machine.win[0] || machine.win[0].type !== "ram") return [];
  try {
    return findVolumes(machine.ram).length ? listFiles(machine.ram) : [];
  } catch {
    return [];
  }
}

function hostNewline() {
  const platform = typeof navigator === "undefined" ? "" : `${navigator.platform || ""} ${navigator.userAgent || ""}`;
  return /Win/i.test(platform) ? "\r\n" : "\n";
}

function openDownload() {
  downloadFiles = storedFiles();
  downloadIndex = 0;
  renderDownloadList();
  downloadOpen = true;
  downloadPicker.hidden = false;
  downloadReturn = document.activeElement;
  if (downloadFiles.length) downloadList.focus();
  else document.querySelector("#download-cancel").focus();
}

function closeDownload() {
  if (!downloadOpen) return;
  downloadOpen = false;
  downloadPicker.hidden = true;
  const back = downloadReturn;
  downloadReturn = null;
  if (back && typeof back.focus === "function") back.focus();
}

function renderDownloadList() {
  downloadList.replaceChildren();
  const empty = downloadFiles.length === 0;
  downloadEmpty.hidden = !empty;
  downloadList.hidden = empty;
  downloadSave.disabled = empty;
  downloadFiles.forEach((file, index) => {
    const item = document.createElement("li");
    item.role = "option";
    item.id = `download-file-${index}`;
    item.tabIndex = -1;
    const name = document.createElement("span");
    name.textContent = file.name;
    const size = document.createElement("span");
    size.textContent = `${file.size} bytes`;
    item.append(name, size);
    item.addEventListener("click", () => {
      downloadIndex = index;
      markDownload();
      downloadList.focus();
    });
    item.addEventListener("dblclick", () => {
      downloadIndex = index;
      markDownload();
      saveSelectedDownload();
    });
    downloadList.append(item);
  });
  markDownload();
}

function markDownload() {
  const items = [...downloadList.children];
  items.forEach((item, index) => item.setAttribute("aria-selected", String(index === downloadIndex)));
  const current = items[downloadIndex];
  if (!current) {
    downloadList.removeAttribute("aria-activedescendant");
    return;
  }
  downloadList.setAttribute("aria-activedescendant", current.id);
  const top = current.offsetTop - downloadList.offsetTop;
  const bottom = top + current.offsetHeight;
  if (top < downloadList.scrollTop) downloadList.scrollTop = top;
  else if (bottom > downloadList.scrollTop + downloadList.clientHeight) downloadList.scrollTop = bottom - downloadList.clientHeight;
}

function moveDownload(key) {
  if (!downloadFiles.length) return;
  if (key === "Home") downloadIndex = 0;
  else if (key === "End") downloadIndex = downloadFiles.length - 1;
  else if (key === "ArrowDown") downloadIndex = (downloadIndex + 1) % downloadFiles.length;
  else if (key === "ArrowUp") downloadIndex = (downloadIndex + downloadFiles.length - 1) % downloadFiles.length;
  markDownload();
}

async function saveSelectedDownload() {
  const file = downloadFiles[downloadIndex];
  if (!file) return;
  const text = plainExport(readFileBytes(machine.ram, STORE_BASE, file), hostNewline());
  const name = hostFileName(file.name);
  const saved = await saveHostText(name, text);
  if (!saved) return;
  closeDownload();
  say(`Saved ${name}.`);
}

async function saveHostText(name, text) {
  const bytes = new TextEncoder().encode(text);
  if (typeof window.showSaveFilePicker === "function") {
    try {
      const bas = name.toLowerCase().endsWith(".bas");
      const handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{
          description: bas ? "BASIC program" : "Text",
          accept: { "text/plain": [bas ? ".bas" : ".txt"] },
        }],
      });
      const writable = await handle.createWritable();
      await writable.write(bytes);
      await writable.close();
      return true;
    } catch (error) {
      if (error && error.name === "AbortError") return false;
    }
  }
  download(name, bytes, "text/plain;charset=utf-8");
  return true;
}

document.querySelector("#download-open").addEventListener("click", openDownload);
document.querySelector("#download-cancel").addEventListener("click", closeDownload);
downloadSave.addEventListener("click", () => saveSelectedDownload());
downloadPicker.addEventListener("click", (event) => {
  if (event.target === downloadPicker) closeDownload();
});
downloadDialog.addEventListener("keydown", (event) => {
  if (event.key === "Tab") {
    const items = [...downloadDialog.querySelectorAll("button, [tabindex='0']")].filter((el) => !el.disabled && !el.hidden);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
    return;
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
    event.preventDefault();
    moveDownload(event.key);
    return;
  }
  if (event.key === "Enter" && event.target.closest("#download-list")) {
    event.preventDefault();
    saveSelectedDownload();
  }
});

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const liveOut = document.querySelector("#live-out");
const outCounts = document.querySelector("#out-counts");
let outputFilter = "both";
let stickToEnd = true;
const rendered = { printer: 0, serial: 0, pendingCr: { printer: false, serial: false } };

function sourceBytes(source) {
  if (source === "printer") return machine.printer;
  return machine.uart && machine.uart.tx ? machine.uart.tx : [];
}

function placeholderText() {
  if (outputFilter === "printer") return "Nothing sent to the printer yet.";
  if (outputFilter === "serial") return "Nothing sent to the serial port yet.";
  return "Nothing sent to the printer or the serial port yet.";
}

function visibleCount() {
  const printer = outputFilter !== "serial" ? machine.printer.length : 0;
  const serial = outputFilter !== "printer" ? (machine.uart.tx?.length || 0) : 0;
  return printer + serial;
}

function appendCapture(source) {
  const bytes = sourceBytes(source);
  let i = rendered[source];
  if (i >= bytes.length) return;
  liveOut.querySelector(".placeholder")?.remove();
  const frag = document.createDocumentFragment();
  let text = "";
  const flush = () => {
    if (!text) return;
    const span = document.createElement("span");
    span.className = source === "printer" ? "from-printer" : "from-serial";
    span.textContent = text;
    frag.append(span);
    text = "";
  };
  let pending = rendered.pendingCr[source];
  for (; i < bytes.length; i++) {
    const byte = bytes[i];
    if (pending) {
      pending = false;
      if (byte === 0x0a) continue;
      flush();
      frag.append(document.createTextNode("\n"));
    }
    if (byte === 0x0d) {
      pending = true;
      continue;
    }
    if (byte === 0x0a) {
      flush();
      frag.append(document.createTextNode("\n"));
      continue;
    }
    if (byte === 0x0c) {
      flush();
      const rule = document.createElement("span");
      rule.className = "form-feed";
      rule.textContent = "form feed";
      frag.append(rule);
      continue;
    }
    if (byte >= 0x20 && byte < 0x7f) {
      text += String.fromCharCode(byte);
      continue;
    }
    flush();
    const hex = document.createElement("span");
    hex.className = "ctrl";
    hex.textContent = byte.toString(16).padStart(2, "0").toUpperCase();
    frag.append(hex);
  }
  flush();
  rendered.pendingCr[source] = pending;
  rendered[source] = bytes.length;
  const chunk = document.createElement("span");
  chunk.className = source === "printer" ? "from-printer" : "from-serial";
  chunk.append(frag);
  liveOut.append(chunk);
}

function showPlaceholder() {
  let note = liveOut.querySelector(".placeholder");
  if (!note) {
    note = document.createElement("span");
    note.className = "placeholder";
    liveOut.append(note);
  }
  note.textContent = placeholderText();
}

function syncOutput() {
  if (machine.printer.length < rendered.printer || machine.uart.tx.length < rendered.serial) {
    rendered.printer = 0;
    rendered.serial = 0;
    rendered.pendingCr.printer = false;
    rendered.pendingCr.serial = false;
    liveOut.replaceChildren();
  }
  appendCapture("printer");
  appendCapture("serial");
  outCounts.textContent = `Printer ${machine.printer.length} bytes · Serial ${machine.uart.tx.length} bytes`;
  if (!visibleCount()) {
    showPlaceholder();
    return;
  }
  liveOut.querySelector(".placeholder")?.remove();
  if (stickToEnd) liveOut.scrollTop = liveOut.scrollHeight;
}

liveOut.addEventListener("scroll", () => {
  stickToEnd = liveOut.scrollHeight - liveOut.scrollTop - liveOut.clientHeight < 28;
});

function setOutputFilter(next) {
  outputFilter = next;
  liveOut.classList.toggle("only-printer", next === "printer");
  liveOut.classList.toggle("only-serial", next === "serial");
  for (const id of ["both", "printer", "serial"]) {
    document.querySelector(`#out-${id}`).setAttribute("aria-pressed", String(id === next));
  }
  if (!visibleCount()) showPlaceholder();
  else liveOut.querySelector(".placeholder")?.remove();
  if (stickToEnd) liveOut.scrollTop = liveOut.scrollHeight;
}

for (const id of ["both", "printer", "serial"]) {
  document.querySelector(`#out-${id}`).addEventListener("click", () => setOutputFilter(id));
}

function capturePlainText() {
  const sources = outputFilter === "both" ? ["printer", "serial"] : [outputFilter];
  const parts = [];
  for (const source of sources) {
    const bytes = sourceBytes(source);
    let pending = false;
    let text = "";
    const flush = () => {
      if (text) parts.push(text);
      text = "";
    };
    for (const byte of bytes) {
      if (pending) {
        pending = false;
        if (byte === 0x0a) continue;
        flush();
        parts.push("\n");
      }
      if (byte === 0x0d) {
        pending = true;
        continue;
      }
      if (byte === 0x0a) {
        flush();
        parts.push("\n");
        continue;
      }
      if (byte === 0x0c) {
        flush();
        parts.push("\n-------- form feed --------\n");
        continue;
      }
      if (byte >= 0x20 && byte < 0x7f) text += String.fromCharCode(byte);
      else {
        flush();
        parts.push(byte.toString(16).padStart(2, "0").toUpperCase());
      }
    }
    if (pending) parts.push("\n");
    flush();
  }
  return parts.join("");
}

document.querySelector("#download-capture").addEventListener("click", async () => {
  if (!visibleCount()) {
    say("Nothing to save for this view.");
    return;
  }
  const name = outputFilter === "printer" ? "printer.txt" : outputFilter === "serial" ? "serial.txt" : "printer-serial.txt";
  const saved = await saveHostText(name, capturePlainText());
  if (saved) say(`Saved ${name}.`);
});

document.querySelector("#clear-capture").addEventListener("click", () => {
  if (outputFilter !== "serial") machine.printer.length = 0;
  if (outputFilter !== "printer") machine.uart.tx.length = 0;
  rendered.printer = 0;
  rendered.serial = 0;
  rendered.pendingCr.printer = false;
  rendered.pendingCr.serial = false;
  liveOut.replaceChildren();
  syncOutput();
});

function originalRom() {
  const entry = currentEntry();
  if (!entry) return null;
  return entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes);
}

document.querySelector("#export-rom").addEventListener("click", async () => {
  const copy = originalRom();
  if (!copy) {
    say("Choose a ROM in the library first.");
    return;
  }
  const hash = sha1Hex(copy);
  download(currentEntry().name || "dreamwriter.bin", copy);
  noteEl.textContent = verifiedNote(copy.length, hash, hash === EXPECTED_SHA1 ? "Exact image. Stock v2.0 boots to the ORGN / WP menu." : "Exact stored image.");
});

document.querySelector("#export-mod").addEventListener("click", async () => {
  const source = originalRom();
  if (!source) {
    say("Choose a ROM in the library first.");
    return;
  }
  const docs = [];
  if (findVolumes(machine.ram).length) {
    for (const file of listFiles(machine.ram)) {
      docs.push({ name: file.name, text: decodeDocument(readFileBytes(machine.ram, STORE_BASE, file)) });
    }
  }
  if (!docs.length && paste.value.trim()) docs.push({ name: pasteName, text: paste.value });
  if (!docs.length) {
    say("Add a file in DreamWriter's storage, or type one in the box, before exporting a ROM with files included.");
    return;
  }
  const image = embedDocuments(source.length === 0x80000 ? source : source.slice(0, 0x80000), docs);
  const hash = sha1Hex(image);
  const check = new Machine();
  check.applyProfile(PROFILES[0]);
  check.loadRom(image);
  check.reset();
  check.run(Math.floor(CPU_HZ * 2));
  const bits = check.framebuffer();
  let pixels = 0;
  for (const bit of bits) pixels += bit;
  download("dreamwriter-with-files.bin", image);
  noteEl.textContent =
    `${BURN_NOTES.chip}. ${BURN_NOTES.order} ${image.length} bytes, SHA-1 ${hash}. ` +
    `Boot check: ${pixels > 400 && !check.cpu.fault ? "menu reached" : "did not reach the menu"}. ` +
    `Files are packed into the chip's unused space and restored automatically on Restart (Clear Memory) in this emulator. A real DreamWriter ignores that space, so use Export Exact Image for a chip you will power on.`;
});

function verifiedNote(size, hash, extra) {
  return `${BURN_NOTES.chip}. ${BURN_NOTES.order} Socket ${BURN_NOTES.socket} ${size} bytes, SHA-1 ${hash}. ${extra}`;
}

document.body.addEventListener("dragover", (event) => event.preventDefault());
document.body.addEventListener("drop", (event) => event.preventDefault());
paste.addEventListener("dragover", (event) => {
  event.preventDefault();
  event.stopPropagation();
  paste.classList.add("hot");
});
paste.addEventListener("dragleave", () => paste.classList.remove("hot"));
paste.addEventListener("drop", async (event) => {
  event.preventDefault();
  event.stopPropagation();
  paste.classList.remove("hot");
  for (const file of event.dataTransfer.files) await takeFile(file);
});

async function saveState() {
  if (!romBytes || !currentId) return;
  const machineState = machine.snapshot();
  await saveSram(currentId, machineState);
}

function formatWhen(ms) {
  if (!ms) return "never";
  return new Date(ms).toLocaleString();
}

function renderSelect() {
  const select = document.querySelector("#rom-select");
  switching = true;
  const sorted = [...library].sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0) || b.added - a.added);
  const hashes = new Map();
  for (const entry of library) hashes.set(entry.sha1, (hashes.get(entry.sha1) || 0) + 1);
  select.replaceChildren();
  const none = document.createElement("option");
  none.value = "";
  none.textContent = library.length ? "Select a ROM" : "No ROMs yet — use Import ROM";
  select.append(none);
  for (const entry of sorted) {
    const option = document.createElement("option");
    option.value = entry.id;
    const known = knownRom(entry.sha1);
    const dupe = hashes.get(entry.sha1) > 1 ? " · duplicate" : "";
    option.textContent = `${entry.name} · ${known ? known.label : "unknown"}${dupe}`;
    select.append(option);
  }
  select.value = currentId || "";
  switching = false;
}

function renderModel() {
  const slot = document.querySelector("#model-slot");
  slot.replaceChildren();
  const label = document.createElement("label");
  label.className = "field";
  const name = document.createElement("span");
  name.textContent = "Model";
  label.append(name);
  const entry = currentEntry();
  const profileSelect = document.createElement("select");
  profileSelect.setAttribute("aria-label", "Machine profile");
  if (!entry) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Add a ROM first";
    profileSelect.disabled = true;
    profileSelect.append(option);
    label.append(profileSelect);
    slot.append(label);
    return;
  }
  const known = knownRom(entry.sha1);
  const auto = document.createElement("option");
  auto.value = "";
  auto.textContent = known ? `Detected · ${profileById(known.profile).name}` : "Detected · ES-210 / 325";
  profileSelect.append(auto);
  for (const item of PROFILES) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = `${item.name}${item.unsupported ? " · not runnable" : item.experimental ? " · experimental" : ""}`;
    profileSelect.append(option);
  }
  profileSelect.value = entry.profileId || "";
  profileSelect.addEventListener("change", async () => {
    await updateEntry({ profileId: profileSelect.value });
    await switchTo(entry.id);
  });
  label.append(profileSelect);
  slot.append(label);
}

function renderLibrary() {
  renderSelect();
  renderModel();
}

async function updateEntry(patch) {
  const entry = currentEntry();
  if (!entry) return;
  Object.assign(entry, patch);
  await putEntry(entry);
  renderLibrary();
}

async function duplicateEntry(entry) {
  const copy = await makeEntry(nextCopyName(entry.name, library.map((item) => item.name)), entry.bytes);
  copy.notes = entry.notes || "";
  copy.tags = entry.tags || "";
  copy.profileId = entry.profileId || "";
  copy.lastUsed = Date.now();
  await putEntry(copy);
  library.push(copy);
  say(`Duplicated ${entry.name}. The copy is selected and has its own empty memory.`);
  await switchTo(copy.id);
}

const deleteRomPicker = document.querySelector("#delete-rom-picker");
const deleteRomText = document.querySelector("#delete-rom-text");
let deleteRomReturn = null;

function openDeleteRom() {
  const entry = currentEntry();
  if (!entry) {
    say("Choose a ROM in the dropdown first.");
    return;
  }
  deleteRomText.textContent = `Delete ${entry.name} and its saved memory?`;
  deleteRomOpen = true;
  deleteRomPicker.hidden = false;
  deleteRomReturn = document.activeElement;
  document.querySelector("#delete-rom-cancel").focus();
}

function closeDeleteRom() {
  if (!deleteRomOpen) return;
  deleteRomOpen = false;
  deleteRomPicker.hidden = true;
  const back = deleteRomReturn;
  deleteRomReturn = null;
  if (back && typeof back.focus === "function") back.focus();
}

async function confirmDeleteRom() {
  const entry = currentEntry();
  closeDeleteRom();
  if (!entry) return;
  const sorted = [...library].sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0) || b.added - a.added);
  const index = sorted.findIndex((item) => item.id === entry.id);
  await deleteEntry(entry.id);
  library = library.filter((item) => item.id !== entry.id);
  currentId = "";
  romBytes = null;
  await kvSet("currentId", "");
  const rest = sorted.filter((item) => item.id !== entry.id);
  const next = rest[index] || rest[index - 1];
  if (next) await switchTo(next.id);
  else {
    specEl.textContent = "NEC V20 · use Import ROM to boot";
    hashEl.textContent = "No ROM loaded.";
    say("No ROM loaded.");
    renderLibrary();
  }
}

document.querySelector("#delete-rom").addEventListener("click", () => openDeleteRom());
document.querySelector("#delete-rom-cancel").addEventListener("click", closeDeleteRom);
document.querySelector("#delete-rom-go").addEventListener("click", () => confirmDeleteRom());
deleteRomPicker.addEventListener("click", (event) => {
  if (event.target === deleteRomPicker) closeDeleteRom();
});
const renameRomPicker = document.querySelector("#rename-rom-picker");
const renameRomInput = document.querySelector("#rename-rom-name");
const renameRomStatus = document.querySelector("#rename-rom-status");
const renameRomSave = document.querySelector("#rename-rom-save");
let renameRomReturn = null;

function renameRomProblem(value, entry) {
  const name = value.trim();
  if (!name) return "Enter a name.";
  if (library.some((item) => item.id !== entry.id && item.name === name)) return "That name is already used.";
  return "";
}

function refreshRenameRom() {
  const entry = currentEntry();
  const problem = entry ? renameRomProblem(renameRomInput.value, entry) : "Choose a ROM in the dropdown first.";
  renameRomSave.disabled = !!problem;
  renameRomStatus.textContent = renameRomInput.value.trim() ? problem : "";
  renameRomStatus.className = problem && renameRomInput.value.trim() ? "hint upload-bad" : "hint";
}

function openRenameRom() {
  const entry = currentEntry();
  if (!entry) {
    say("Choose a ROM in the dropdown first.");
    return;
  }
  renameRomInput.value = entry.name;
  renameRomOpen = true;
  renameRomPicker.hidden = false;
  renameRomReturn = document.activeElement;
  refreshRenameRom();
  renameRomInput.focus();
  renameRomInput.select();
}

function closeRenameRom() {
  if (!renameRomOpen) return;
  renameRomOpen = false;
  renameRomPicker.hidden = true;
  const back = renameRomReturn;
  renameRomReturn = null;
  if (back && typeof back.focus === "function") back.focus();
}

async function saveRenameRom() {
  const entry = currentEntry();
  if (!entry || renameRomProblem(renameRomInput.value, entry)) return;
  const name = renameRomInput.value.trim();
  closeRenameRom();
  if (name === entry.name) return;
  await updateEntry({ name });
  say(`Renamed to ${name}.`);
}

document.querySelector("#rename-rom").addEventListener("click", () => openRenameRom());
document.querySelector("#rename-rom-cancel").addEventListener("click", closeRenameRom);
renameRomSave.addEventListener("click", () => saveRenameRom());
renameRomInput.addEventListener("input", refreshRenameRom);
renameRomPicker.addEventListener("click", (event) => {
  if (event.target === renameRomPicker) closeRenameRom();
});
document.querySelector("#rename-rom-dialog").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    if (!renameRomSave.disabled) saveRenameRom();
  }
});

document.querySelector("#duplicate-rom").addEventListener("click", () => {
  const entry = currentEntry();
  if (!entry) {
    say("Choose a ROM in the dropdown first.");
    return;
  }
  duplicateEntry(entry);
});
document.querySelector("#library-import-btn").addEventListener("click", () => {
  document.querySelector("#library-import").click();
});

let lastSave = 0;
let lastFrame = 0;
let lastFault = "";
function frame(now) {
  const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 0;
  lastFrame = now;
  if (romBytes && !machine.cpu.fault && dt && !(typer && typer.isTyping())) machine.run(Math.floor(CPU_HZ * dt));
  maybeSeedEmbedded();
  if (machine.cpu.fault && machine.cpu.fault !== lastFault) {
    lastFault = machine.cpu.fault;
    say(machine.cpu.fault);
  }
  paint();
  syncOutput();
  if (romBytes && now - lastSave > 4000) {
    lastSave = now;
    saveState();
  }
  requestAnimationFrame(frame);
}

document.querySelector("#rom-select").addEventListener("change", async (event) => {
  if (switching) return;
  const id = event.target.value;
  if (!id || id === currentId) return;
  await switchTo(id);
});

document.querySelector("#library-export").addEventListener("click", async () => {
  if (!library.length) {
    say("The library is empty.");
    return;
  }
  if (currentId) await saveState();
  const archive = await exportLibraryArchive(library);
  download("dreamwriter-library.zip", archive);
  say(`Exported ${library.length} ROM${library.length === 1 ? "" : "s"} and their saved memory.`);
});

document.querySelector("#library-import").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const { entries, states } = await importLibraryArchive(await file.arrayBuffer());
    let added = 0;
    for (const entry of entries) {
      if (library.some((item) => item.id === entry.id)) continue;
      await putEntry(entry);
      library.push(entry);
      added++;
    }
    for (const state of states) await saveSram(state.id, state.snapshot);
    renderLibrary();
    say(added ? `Imported ${added} ROM${added === 1 ? "" : "s"}.` : "That archive is already in the library.");
  } catch (error) {
    say(error.message || "Could not import that library archive.");
  }
});

const textMeasure = document.createElement("canvas").getContext("2d");

function textWidth(text, px, weight) {
  textMeasure.font = `${weight} ${px}px "Avenir Next", "Segoe UI", sans-serif`;
  return textMeasure.measureText(text).width;
}

function fitToWidth(text, target, maxWidth, weight) {
  if (!text || maxWidth < 6) return Math.max(6, target);
  const width = textWidth(text, target, weight);
  if (width <= maxWidth) return target;
  return Math.max(6, target * ((maxWidth * 0.96) / width));
}

function contentBox(el) {
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  return {
    left: rect.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth),
    right: rect.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth),
    top: rect.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth),
    bottom: rect.bottom - parseFloat(style.paddingBottom) - parseFloat(style.borderBottomWidth),
  };
}

function outside(el, box) {
  if (!el.textContent.trim() || getComputedStyle(el).display === "none") return false;
  const rect = el.getBoundingClientRect();
  return rect.left < box.left - 0.6 || rect.right > box.right + 0.6 || rect.top < box.top - 0.6 || rect.bottom > box.bottom + 0.6 || el.scrollWidth > el.clientWidth + 1;
}

function fitLabels() {
  for (const key of document.querySelectorAll(".gkey")) {
    for (const el of key.querySelectorAll("strong, .leg, .hint-key, .mod-state")) el.style.fontSize = "";
    const innerW = Math.max(8, key.clientWidth - 8);
    const innerH = Math.max(8, key.clientHeight - 8);
    const badgeOn = key.classList.contains("show-state");
    const main = key.querySelector("strong");
    const legs = [...key.querySelectorAll(".leg")];
    const badge = key.querySelector(".mod-state");
    let mainPx = innerH * (badgeOn ? 0.34 : 0.38);
    let hintPx = innerH * 0.13;
    let badgePx = innerH * 0.32;
    mainPx = fitToWidth(main.textContent.trim(), mainPx, innerW, 800);
    hintPx = Math.min(hintPx, mainPx * 0.45);
    if (badgeOn && badge) badgePx = fitToWidth(badge.textContent.trim(), badgePx, innerW, 800);
    let legBudget = 0;
    for (const leg of legs) {
      const size = fitToWidth(leg.textContent.trim(), innerH * (legs.length > 1 ? 0.2 : 0.24), innerW, 800);
      leg.style.setProperty("--leg-size", `${size}px`);
      legBudget += size * 1.08;
    }
    const stack = (badgeOn ? badgePx * 1.35 : legBudget) + mainPx * 1.05 + (badgeOn ? 0 : hintPx) + innerH * 0.1;
    if (stack > innerH) {
      const scale = innerH / stack;
      mainPx *= scale;
      hintPx *= scale;
      badgePx *= scale;
      for (const leg of legs) {
        const size = parseFloat(leg.style.getPropertyValue("--leg-size")) * scale;
        leg.style.setProperty("--leg-size", `${size}px`);
      }
    }
    key.style.setProperty("--main-size", `${mainPx}px`);
    key.style.setProperty("--hint-size", `${hintPx}px`);
    key.style.setProperty("--badge-size", `${badgePx}px`);
    const box = contentBox(key);
    for (let pass = 0; pass < 5; pass++) {
      let spilled = false;
      for (const el of key.querySelectorAll("strong, .leg, .hint-key, .mod-state")) {
        if (!outside(el, box)) continue;
        const size = parseFloat(getComputedStyle(el).fontSize);
        el.style.fontSize = `${Math.max(6, size * 0.88)}px`;
        spilled = true;
      }
      if (!spilled) break;
    }
  }
  const cells = [...document.querySelectorAll(".strip-cell, .strip-name")];
  if (cells.length) {
    const width = Math.max(8, cells[0].clientWidth - 6);
    const wrappedLines = (text, px) => {
      const words = text.trim().split(/\s+/).filter(Boolean);
      let lines = 1;
      let line = "";
      for (const word of words) {
        if (textWidth(word, px, 800) > width) return 99;
        const next = line ? `${line} ${word}` : word;
        if (textWidth(next, px, 800) <= width) line = next;
        else {
          lines += 1;
          line = word;
        }
      }
      return lines;
    };
    let lo = 5;
    let hi = Math.max(16, width * 0.55);
    let size = 5;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      const ok = cells.every((cell) => wrappedLines(cell.textContent, mid) <= 2);
      if (ok) {
        size = mid;
        lo = mid;
      } else hi = mid;
    }
    const minHeight = `${Math.ceil(size * 1.12 * 2 + 8)}px`;
    for (const cell of cells) {
      cell.style.fontSize = `${size}px`;
      cell.style.minHeight = minHeight;
    }
    while (size > 5 && cells.some((cell) => cell.scrollWidth > cell.clientWidth + 1 || cell.scrollHeight > cell.clientHeight + 1)) {
      size -= 0.35;
      for (const cell of cells) cell.style.fontSize = `${size}px`;
    }
  }
  for (const el of document.querySelectorAll(".view-bar .tile")) {
    el.style.fontSize = "";
    for (let step = 0; step < 16; step++) {
      if (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) break;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size <= 9) break;
      el.style.fontSize = `${size * 0.9}px`;
    }
  }
}

let fitQueued = false;
function scheduleFit() {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => {
    fitQueued = false;
    fitLabels();
  });
}

buildKeys();
fitLabels();
{
  let lastWidth = 0;
  const fitObserver = new ResizeObserver((entries) => {
    const width = Math.round(entries[0].contentRect.width);
    if (width === lastWidth) return;
    lastWidth = width;
    scheduleFit();
  });
  fitObserver.observe(document.querySelector("main"));
}
requestAnimationFrame(frame);

async function start() {
  try {
    library = await migrateLegacyRom();
  } catch {
    library = [];
  }
  currentId = (await kvGet("currentId")) || "";
  if (!library.some((entry) => entry.id === currentId)) currentId = "";
  renderLibrary();
  const recent = [...library].sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0))[0];
  const initial = library.find((entry) => entry.id === currentId) || recent;
  if (initial) {
    await switchTo(initial.id);
    return;
  }
  if (location.protocol === "file:") return;
  try {
    const response = await fetch("/rom/nts_325_basic.ic303");
    if (response.ok) await addAndBoot("nts_325_basic.ic303", new Uint8Array(await response.arrayBuffer()));
  } catch {
    /* optional dev ROM */
  }
}

start();
