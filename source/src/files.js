// FAT12 store used by the DreamWriter built-in memory, plus ROM padding embeds.
// Plain text (no leading FF) is the firmware's legacy word-processor recall path.

export const EXPECTED_SHA1 = "8838dcbcd7f6be282bb8ed1d7f97187b45f00a58";
export const ROM_SIZE = 0x80000;
const PAD_AT = 0x71300;
const PAD_END = 0x72000;
const MAGIC = [0x44, 0x57, 0x33, 0x32, 0x35, 0x44, 0x4f, 0x43];

// Pure SHA-1. crypto.subtle is missing when the page is opened with file://.
export function sha1Hex(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const bitLen = data.length * 8;
  const paddedLen = (data.length + 9 + 63) & ~63;
  const buf = new Uint8Array(paddedLen);
  buf.set(data);
  buf[data.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getUint32(offset + t * 4, false);
    for (let t = 16; t < 80; t++) {
      const x = w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16];
      w[t] = (x << 1) | (x >>> 31);
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let t = 0; t < 80; t++) {
      let f;
      let k;
      if (t < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (t < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (t < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (((a << 5) | (a >>> 27)) + f + e + k + w[t]) >>> 0;
      e = d;
      d = c;
      c = (b << 30) | (b >>> 2);
      b = a;
      a = temp;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map((word) => word.toString(16).padStart(8, "0")).join("");
}

// Built-in store, measured from a v2.0 image after FILE > STORE.
// 64KB at physical 0x10000. Cluster size is 128 bytes: free space drops by 128
// when the first file is saved, and that file's cluster 2 lives at +0xB80.
export const STORE_BASE = 0x10000;
export const STORE_SIZE = 0x10000;
const FAT_OFFSET = 0x80;
const FAT_END = 0x380;
const ROOT_OFFSET = 0x380;
const ROOT_BYTES = 0x800;
const DATA_OFFSET = 0xb80;
const CLUSTER = 0x80;
const WP_HEADER = Uint8Array.from([
  0xff, 0x10, 0x3c, 0x00, 0x86, 0x01, 0x56, 0x01, 0xc2, 0x01, 0x84, 0x00, 0x0c, 0x00, 0x76, 0x00, 0x1e, 0x00,
]);

export function findVolumes(ram) {
  const hits = [];
  if (ram.length >= STORE_BASE + FAT_OFFSET + 3 && ram[STORE_BASE + FAT_OFFSET] >= 0xf0 && ram[STORE_BASE + FAT_OFFSET + 1] === 0xff) {
    hits.push(STORE_BASE);
  }
  return hits;
}

export function ensureStore(ram) {
  const volume = ram.subarray(STORE_BASE, STORE_BASE + STORE_SIZE);
  if (volume[FAT_OFFSET] >= 0xf0 && volume[FAT_OFFSET + 1] === 0xff) return volume;
  volume.fill(0xe5);
  volume[0] = 0x92;
  volume[1] = 0x19;
  volume[2] = 0x27;
  volume[3] = 0x03;
  volume[4] = 0x02;
  volume[5] = 0x00;
  volume.fill(0, FAT_OFFSET, FAT_END);
  volume[FAT_OFFSET] = 0xf9;
  volume[FAT_OFFSET + 1] = 0xff;
  volume[FAT_OFFSET + 2] = 0xff;
  volume[ROOT_OFFSET] = 0x00;
  return volume;
}

function fatGet(volume, cluster) {
  const pos = FAT_OFFSET + ((cluster * 3) >> 1);
  const pair = volume[pos] | (volume[pos + 1] << 8);
  return cluster & 1 ? (pair >> 4) & 0x0fff : pair & 0x0fff;
}

function fatSet(volume, cluster, value) {
  const pos = FAT_OFFSET + ((cluster * 3) >> 1);
  const pair = volume[pos] | (volume[pos + 1] << 8);
  const next = cluster & 1 ? (pair & 0x000f) | ((value & 0x0fff) << 4) : (pair & 0xf000) | (value & 0x0fff);
  volume[pos] = next & 0xff;
  volume[pos + 1] = (next >> 8) & 0xff;
}

export function listFiles(ram, offset = STORE_BASE) {
  const volume = ram.subarray(offset);
  const files = [];
  for (let i = 0; i < ROOT_BYTES; i += 32) {
    const entry = volume.subarray(ROOT_OFFSET + i, ROOT_OFFSET + i + 32);
    const first = entry[0];
    if (first === 0x00) break;
    if (first === 0xe5) continue;
    if (entry[0x0b] & 0x08) continue;
    files.push({
      name: dosName(entry),
      attr: entry[0x0b],
      cluster: entry[0x1a] | (entry[0x1b] << 8),
      size: entry[0x1c] | (entry[0x1d] << 8) | (entry[0x1e] << 16) | (entry[0x1f] << 24),
      entry: ROOT_OFFSET + i,
    });
  }
  return files;
}

function dosName(entry) {
  const base = latin(entry.subarray(0, 8)).trim();
  const ext = latin(entry.subarray(8, 11)).trim();
  return ext ? `${base}.${ext}` : base;
}

function latin(bytes) {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
}

export function readFileBytes(ram, offset, file) {
  const volume = ram.subarray(offset);
  const data = [];
  let cluster = file.cluster;
  const seen = new Set();
  while (cluster >= 2 && cluster < 0xff8 && data.length < file.size + 0x400) {
    if (seen.has(cluster)) break;
    seen.add(cluster);
    const at = DATA_OFFSET + (cluster - 2) * CLUSTER;
    if (at < 0 || at >= volume.length) break;
    for (let i = 0; i < CLUSTER && data.length < file.size; i++) data.push(volume[at + i] || 0);
    cluster = fatGet(volume, cluster);
  }
  return new Uint8Array(data);
}

export function decodeDocument(bytes) {
  if (!bytes.length) return "";
  if (bytes[0] !== 0xff) return legacyText(bytes);
  const length = bytes[1] || 0;
  const body = bytes.subarray(2 + length);
  let text = "";
  for (let i = 0; i < body.length; i++) {
    const byte = body[i];
    if (byte === 0x0c || byte === 0xdb) text += "\n";
    else if (byte >= 0x20 && byte < 0xe0) text += String.fromCharCode(byte);
    else if (byte === 0xe8 || byte === 0xee) i += 5;
    else if (byte === 0xe9) i += 4;
    else if (byte === 0xec || byte === 0xed) i += 3;
    else if (byte === 0xef) i += 6;
  }
  return text;
}

function legacyText(bytes) {
  let text = "";
  for (const byte of bytes) {
    if (byte === 0x0c || byte === 0x0a || byte === 0x0d) text += "\n";
    else if (byte >= 0x20 && byte < 0x7f) text += String.fromCharCode(byte);
    else if (byte >= 0xa0 && byte < 0xe0) text += String.fromCharCode(byte);
  }
  return text.replace(/\n{3,}/g, "\n\n");
}

export function installTextFile(ram, filename, text) {
  const volume = ensureStore(ram);
  const payload = wrapDocument(text);
  const need = Math.max(1, Math.ceil(payload.length / CLUSTER));
  const maxCluster = 2 + Math.floor((STORE_SIZE - DATA_OFFSET) / CLUSTER);
  const free = [];
  for (let cluster = 2; cluster < maxCluster && free.length < need; cluster++) {
    if (fatGet(volume, cluster) === 0) free.push(cluster);
  }
  if (free.length < need) throw new Error("Built-in store is full. Delete a file on the DreamWriter and try again.");
  let slot = -1;
  for (let i = 0; i < ROOT_BYTES; i += 32) {
    const first = volume[ROOT_OFFSET + i];
    if (first === 0x00 || first === 0xe5) {
      slot = ROOT_OFFSET + i;
      break;
    }
  }
  if (slot < 0) throw new Error("Directory is full.");
  for (let n = 0; n < free.length; n++) {
    fatSet(volume, free[n], n + 1 < free.length ? free[n + 1] : 0xfff);
    const at = DATA_OFFSET + (free[n] - 2) * CLUSTER;
    volume.fill(0xe5, at, at + CLUSTER);
    payload.subarray(n * CLUSTER, (n + 1) * CLUSTER).forEach((byte, i) => {
      volume[at + i] = byte;
    });
  }
  if (slot + 32 < ROOT_OFFSET + ROOT_BYTES && volume[slot + 32] === 0xe5) {
    volume[slot + 32] = 0x00;
  }
  const packed = packName(filename);
  volume.fill(0x20, slot, slot + 11);
  volume.set(packed, slot);
  volume[slot + 0x0b] = 0x20;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  volume[slot + 0x16] = time & 0xff;
  volume[slot + 0x17] = time >> 8;
  volume[slot + 0x18] = date & 0xff;
  volume[slot + 0x19] = date >> 8;
  volume[slot + 0x1a] = free[0] & 0xff;
  volume[slot + 0x1b] = free[0] >> 8;
  const size = payload.length;
  volume[slot + 0x1c] = size & 0xff;
  volume[slot + 0x1d] = (size >> 8) & 0xff;
  volume[slot + 0x1e] = (size >> 16) & 0xff;
  volume[slot + 0x1f] = (size >> 24) & 0xff;
  return { name: dosName(volume.subarray(slot, slot + 32)), size };
}

function wrapDocument(text) {
  const body = [];
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (const ch of normalized) {
    if (ch === "\n") body.push(0x0c);
    else {
      const code = ch.charCodeAt(0);
      body.push(code >= 32 && code < 127 ? code : 0x3f);
    }
  }
  if (!body.length || body[body.length - 1] !== 0x0c) body.push(0x0c);
  const out = new Uint8Array(WP_HEADER.length + body.length);
  out.set(WP_HEADER, 0);
  out.set(body, WP_HEADER.length);
  return out;
}

function textToBytes(text) {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const out = [];
  for (const ch of normalized) {
    if (ch === "\n") out.push(0x0d, 0x0a);
    else {
      const code = ch.charCodeAt(0);
      out.push(code >= 32 && code < 127 ? code : 0x3f);
    }
  }
  return Uint8Array.from(out);
}

// Plain text for the host, with the editor's 0x0C breaks turned into real newlines.
export function plainExport(bytes, newline = "\n") {
  const text = decodeDocument(bytes).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const ending = newline === "\r\n" ? "\r\n" : "\n";
  return text.replace(/\n/g, ending);
}

// BASIC programs keep .bas. Everything else is saved as .txt.
export function hostFileName(storedName) {
  const name = String(storedName || "DOCUMENT.TXT");
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name).trim() || "DOCUMENT";
  const ext = (dot > 0 ? name.slice(dot + 1) : "").toUpperCase();
  return `${base}.${ext === "BAS" ? "bas" : "txt"}`;
}

// FAT 8.3, the same limits the built-in store uses on every V20 model here.
export function dreamName(input) {
  const raw = String(input || "").trim().toUpperCase();
  if (!raw) return { ok: false, name: "", message: "Enter a file name." };
  const match = /^([A-Z0-9_]{1,8})(?:\.([A-Z0-9]{1,3}))?$/.exec(raw);
  if (!match) {
    return {
      ok: false,
      name: "",
      message: "Use 1–8 letters, digits, or underscores, then an optional dot and 1–3 letters or digits.",
    };
  }
  const name = match[2] ? `${match[1]}.${match[2]}` : `${match[1]}.TXT`;
  return { ok: true, name, message: match[2] ? "" : `Stored as ${name}.` };
}

export function removeStoredFile(ram, filename) {
  const target = dreamName(filename);
  if (!target.ok) return false;
  const volume = ram.subarray(STORE_BASE, STORE_BASE + STORE_SIZE);
  const file = listFiles(ram).find((item) => item.name === target.name);
  if (!file) return false;
  const seen = new Set();
  let cluster = file.cluster;
  while (cluster >= 2 && cluster < 0xff8 && !seen.has(cluster)) {
    seen.add(cluster);
    const next = fatGet(volume, cluster);
    fatSet(volume, cluster, 0);
    cluster = next;
  }
  volume[file.entry] = 0xe5;
  return true;
}

export function nextCopyName(name, names) {
  const stem = String(name || "ROM").replace(/ \(\d+\)$/, "") || "ROM";
  const used = new Set(names);
  let number = 2;
  while (used.has(`${stem} (${number})`)) number += 1;
  return `${stem} (${number})`;
}

export function dosFileName(filename) {
  const clean = String(filename || "").replace(/\\/g, "/").split("/").pop() || "IMPORT.TXT";
  const dot = clean.lastIndexOf(".");
  let base = (dot > 0 ? clean.slice(0, dot) : clean).toUpperCase().replace(/[^A-Z0-9_]/g, "");
  let ext = (dot > 0 ? clean.slice(dot + 1) : "TXT").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!base) base = "IMPORT";
  if (!ext) ext = "TXT";
  return `${base.slice(0, 8)}.${ext.slice(0, 3)}`;
}

function packName(filename) {
  const name = dosFileName(filename);
  const dot = name.lastIndexOf(".");
  const base = name.slice(0, dot);
  const ext = name.slice(dot + 1);
  const out = new Uint8Array(11);
  out.fill(0x20);
  for (let i = 0; i < base.length; i++) out[i] = base.charCodeAt(i);
  for (let i = 0; i < ext.length; i++) out[8 + i] = ext.charCodeAt(i);
  return out;
}

export function embedDocuments(rom, files) {
  if (rom.length !== ROM_SIZE) throw new Error("ROM image must be 512KB.");
  const out = rom.slice();
  const payload = [];
  for (const file of files) {
    const name = new TextEncoder().encode(file.name.slice(0, 12));
    const body = new TextEncoder().encode(file.text);
    if (body.length > 60000) throw new Error(`${file.name} is too large to embed.`);
    payload.push(name.length, ...name, body.length & 0xff, body.length >> 8, ...body);
  }
  const room = PAD_END - PAD_AT - MAGIC.length - 4;
  if (payload.length > room) {
    throw new Error(`These files need ${payload.length} bytes and the ROM image only has ${room} bytes of unused space.`);
  }
  for (let i = PAD_AT; i < PAD_END; i++) out[i] = 0xff;
  out.set(MAGIC, PAD_AT);
  out[PAD_AT + 8] = files.length & 0xff;
  out[PAD_AT + 9] = files.length >> 8;
  out.set(payload, PAD_AT + 10);
  let sum = 0;
  for (let i = PAD_AT + 8; i < PAD_AT + 10 + payload.length; i++) sum = (sum + out[i]) & 0xffff;
  const at = PAD_AT + 10 + payload.length;
  out[at] = sum & 0xff;
  out[at + 1] = sum >> 8;
  return out;
}

export function readEmbedded(rom) {
  for (let i = 0; i < MAGIC.length; i++) if (rom[PAD_AT + i] !== MAGIC[i]) return [];
  const count = rom[PAD_AT + 8] | (rom[PAD_AT + 9] << 8);
  if (count > 32) return [];
  const files = [];
  let p = PAD_AT + 10;
  for (let n = 0; n < count; n++) {
    if (p >= PAD_END) return [];
    const nameLen = rom[p++];
    if (nameLen > 12 || p + nameLen + 2 > PAD_END) return [];
    const name = new TextDecoder().decode(rom.subarray(p, p + nameLen));
    p += nameLen;
    const size = rom[p] | (rom[p + 1] << 8);
    p += 2;
    if (p + size > PAD_END) return [];
    const text = new TextDecoder().decode(rom.subarray(p, p + size));
    p += size;
    files.push({ name, text });
  }
  return files;
}

export const BURN_NOTES = {
  chip: "27C040 (or 27C4001) 32-pin DIP EPROM, 512KB / 4 Mbit",
  size: 524288,
  order: "Straight byte order, as dumped from IC303. Do not swap bytes or invert the image.",
  socket: "IC303 on the Nakajima ES-210N / NTS DreamWriter 325 board. Match the notch and pin 1.",
  vpp: "Program with a 27C040-capable EPROM programmer at the chip's specified Vpp. Verify after programming.",
  sha1: EXPECTED_SHA1,
};
