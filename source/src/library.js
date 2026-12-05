// Persistent ROM library. Bytes stay in IndexedDB on this browser. Nothing here is a ROM image.

import { sha1Hex } from "./files.js";
import { zipStore, unzipMembers } from "./zip.js";

const DB_NAME = "dreamwriter325";
const DB_VERSION = 2;

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      if (!db.objectStoreNames.contains("library")) db.createObjectStore("library", { keyPath: "id" });
      if (!db.objectStoreNames.contains("sram")) db.createObjectStore("sram");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(name, mode, fn) {
  const db = await openDb();
  try {
    const tx = db.transaction(name, mode);
    const result = await fn(tx.objectStore(name));
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("aborted"));
    });
    return result;
  } finally {
    db.close();
  }
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function kvGet(key) {
  try {
    return await withStore("kv", "readonly", (store) => requestResult(store.get(key)));
  } catch {
    return undefined;
  }
}

export async function kvSet(key, value) {
  try {
    await withStore("kv", "readwrite", (store) => {
      store.put(value, key);
    });
  } catch {
    /* storage can be unavailable on file:// */
  }
}

export async function listEntries() {
  const rows = await withStore("library", "readonly", (store) => requestResult(store.getAll()));
  return rows || [];
}

export async function getEntry(id) {
  return withStore("library", "readonly", (store) => requestResult(store.get(id)));
}

export async function putEntry(entry) {
  await withStore("library", "readwrite", (store) => {
    store.put(entry);
  });
  return entry;
}

export async function deleteEntry(id) {
  await withStore("library", "readwrite", (store) => {
    store.delete(id);
  });
  await withStore("sram", "readwrite", (store) => {
    store.delete(id);
  });
}

export async function saveSram(id, snapshot) {
  if (!id) return;
  await withStore("sram", "readwrite", (store) => {
    store.put(snapshot, id);
  });
}

export async function loadSram(id) {
  if (!id) return undefined;
  return withStore("sram", "readonly", (store) => requestResult(store.get(id)));
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() || `rom-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function makeEntry(name, bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return {
    id: newId(),
    name,
    notes: "",
    tags: "",
    bytes: data,
    sha1: sha1Hex(data),
    size: data.length,
    added: Date.now(),
    lastUsed: 0,
    profileId: "",
  };
}

export async function migrateLegacyRom() {
  const existing = await listEntries();
  if (existing.length) return existing;
  const legacy = await kvGet("rom");
  if (!legacy) return [];
  const entry = await makeEntry("saved ROM", legacy);
  const state = await kvGet("state");
  entry.lastUsed = Date.now();
  await putEntry(entry);
  if (state) await saveSram(entry.id, state.machine || state);
  await kvSet("currentId", entry.id);
  return [entry];
}

export async function exportLibraryArchive(entries) {
  const files = [];
  const manifest = { version: 1, entries: [] };
  for (const entry of entries) {
    const fileName = `rom-${entry.id}.bin`;
    files.push({ name: fileName, data: entry.bytes });
    const sram = await loadSram(entry.id);
    let sramName = "";
    if (sram?.ram) {
      sramName = `sram-${entry.id}.bin`;
      const ram = sram.ram instanceof Uint8Array ? sram.ram : new Uint8Array(sram.ram);
      files.push({ name: sramName, data: ram });
      const copy = { ...sram };
      delete copy.ram;
      files.push({
        name: `sram-${entry.id}.json`,
        data: new TextEncoder().encode(JSON.stringify(copy)),
      });
    }
    manifest.entries.push({
      id: entry.id,
      name: entry.name,
      notes: entry.notes || "",
      tags: entry.tags || "",
      sha1: entry.sha1,
      size: entry.size,
      added: entry.added,
      lastUsed: entry.lastUsed || 0,
      profileId: entry.profileId || "",
      file: fileName,
      sram: sramName,
    });
  }
  files.unshift({ name: "manifest.json", data: new TextEncoder().encode(JSON.stringify(manifest)) });
  return zipStore(files);
}

export async function importLibraryArchive(buffer) {
  const members = await unzipMembers(buffer);
  const manifestFile = members.find((member) => member.name === "manifest.json");
  if (!manifestFile) {
    const roms = members.filter((member) => member.data.length === 0x80000 || member.data.length === 0x100000);
    return { entries: await Promise.all(roms.map((member) => makeEntry(member.name, member.data))), states: [] };
  }
  const manifest = JSON.parse(new TextDecoder().decode(manifestFile.data));
  const byName = new Map(members.map((member) => [member.name, member]));
  const entries = [];
  const states = [];
  for (const item of manifest.entries || []) {
    const file = byName.get(item.file) || byName.get(item.file?.split("/").pop());
    if (!file) continue;
    const entry = {
      id: item.id || newId(),
      name: item.name || file.name,
      notes: item.notes || "",
      tags: item.tags || "",
      bytes: file.data,
      sha1: sha1Hex(file.data),
      size: file.data.length,
      added: item.added || Date.now(),
      lastUsed: item.lastUsed || 0,
      profileId: item.profileId || "",
    };
    entries.push(entry);
    if (item.sram) {
      const ramFile = byName.get(item.sram) || byName.get(item.sram.split("/").pop());
      const metaFile = byName.get(`sram-${entry.id}.json`) || byName.get(item.sram.replace(/\.bin$/, ".json"));
      if (ramFile) {
        const meta = metaFile ? JSON.parse(new TextDecoder().decode(metaFile.data)) : {};
        states.push({ id: entry.id, snapshot: { ...meta, ram: ramFile.data } });
      }
    }
  }
  return { entries, states };
}
