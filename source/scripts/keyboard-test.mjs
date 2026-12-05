// Headless keyboard check. Drives Machine.setKey, the same call on-screen clicks and physical keys use.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { Machine, CPU_HZ } from "../src/machine.js";
import { sha1Hex } from "../src/files.js";
import { imageForRom, knownRom, profileById, editorBase } from "../src/profiles.js";
import { charToKey, keyById, missingAscii } from "../src/keyboard.js";
import { createTyper, typeControlLabel } from "../src/typer.js";
import { plainExport, hostFileName, dreamName, nextCopyName } from "../src/files.js";

const outDir = process.argv[2] || "/tmp/dwtyped";
mkdirSync(outDir, { recursive: true });

const files = [
  "nts_325_basic.ic303",
  "dr3_1_02uk.ic303",
  "dr3_1_03.ic303",
  "wales210.ic303",
  "dator3000.ic303",
  "nakajima_es.ic303",
  "t100_1.0.ic303",
  "t100_2.3.ic303",
  "t4_ir_2.1.ic303",
  "t4_ir_3.1_e588.ic303",
  "t4_ir_3.1_8c8f.ic303",
  "t4_ir_35ba308.ic303",
  "drwrt200.bin",
];

function tap(machine, id, ms = 140) {
  const key = keyById(id);
  machine.setKey(key.row, key.bit, true);
  machine.run(Math.floor((CPU_HZ * ms) / 1000));
  machine.setKey(key.row, key.bit, false);
  machine.run(Math.floor(CPU_HZ * 0.06));
}

function typeChar(machine, ch, layout) {
  const spec = charToKey(ch, layout);
  if (!spec) return false;
  const key = keyById(spec.id);
  const shift = keyById("lshift");
  if (spec.shift) {
    machine.setKey(shift.row, shift.bit, true);
    machine.run(Math.floor(CPU_HZ * 0.04));
  }
  machine.setKey(key.row, key.bit, true);
  machine.run(Math.floor(CPU_HZ * 0.12));
  machine.setKey(key.row, key.bit, false);
  if (spec.shift) machine.setKey(shift.row, shift.bit, false);
  machine.run(Math.floor(CPU_HZ * 0.05));
  return true;
}

function combo(machine, mod, id) {
  const a = keyById(mod);
  const b = keyById(id);
  machine.setKey(a.row, a.bit, true);
  machine.run(Math.floor(CPU_HZ * 0.05));
  machine.setKey(b.row, b.bit, true);
  machine.run(Math.floor(CPU_HZ * 0.16));
  machine.setKey(b.row, b.bit, false);
  machine.setKey(a.row, a.bit, false);
  machine.run(Math.floor(CPU_HZ * 0.1));
}

function pixels(machine) {
  return machine.framebuffer().reduce((sum, bit) => sum + bit, 0);
}

function frameKey(machine) {
  return machine.framebuffer().join("");
}

function changed(machine, fn) {
  const before = frameKey(machine);
  fn();
  return frameKey(machine) !== before;
}

function boot(file) {
  const raw = new Uint8Array(readFileSync(new URL(`../local/roms/${file}`, import.meta.url)));
  const known = knownRom(sha1Hex(raw));
  const profile = profileById(known.profile);
  const machine = new Machine();
  machine.applyProfile(profile);
  machine.layout = known.layout || "qwerty";
  machine.loadRom(imageForRom(raw, known));
  machine.reset();
  machine.run(Math.floor(CPU_HZ * 2.3));
  return { machine, known, profile };
}

function openEditor(machine) {
  if (pixels(machine) > 2000) {
    tap(machine, "enter", 200);
    return;
  }
  tap(machine, "wp", 180);
  tap(machine, "enter", 200);
}

function png(path, bits, rows) {
  const scale = 2;
  const width = 480 * scale;
  const height = rows * scale;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const on = bits[Math.floor(y / scale) * 480 + Math.floor(x / scale)];
      const offset = row + 1 + x * 3;
      if (on) {
        raw[offset] = 24;
        raw[offset + 1] = 32;
        raw[offset + 2] = 28;
      } else {
        raw[offset] = 168;
        raw[offset + 1] = 184;
        raw[offset + 2] = 158;
      }
    }
  }
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4);
    data.copy(out, 8);
    let crc = 0xffffffff;
    for (const byte of out.subarray(4, 8 + data.length)) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

const glyphOf = (file, ch) => {
  const { machine, known } = boot(file);
  openEditor(machine);
  typeChar(machine, ch, known.layout || "qwerty");
  const fb = machine.framebuffer();
  let text = "";
  for (let y = 8; y < 16; y++) for (let x = 30; x < 42; x++) text += fb[y * 480 + x] ? "1" : "0";
  return text;
};

const englishY = glyphOf("nts_325_basic.ic303", "Y");
const englishZ = glyphOf("nts_325_basic.ic303", "Z");

const rows = [];
for (const file of files) {
  const { known } = boot(file);
  const freshArrow = (id) => {
    const { machine: menu } = boot(file);
    return changed(menu, () => tap(menu, id, 200));
  };
  const right = freshArrow("right");
  const down = freshArrow("down");
  const up = freshArrow("up");
  const moved = boot(file).machine;
  tap(moved, "right", 200);
  const left = freshArrow("left") || changed(moved, () => tap(moved, "left", 200));
  const arrows = right && left && (known.profile === "t100" || (up && down));
  const orgnMachine = boot(file).machine;
  const orgn = changed(orgnMachine, () => tap(orgnMachine, "orgn", 220));
  const canMachine = boot(file).machine;
  openEditor(canMachine);
  const can = changed(canMachine, () => tap(canMachine, "can", 220));
  const wpMachine = boot(file).machine;
  const wp = pixels(wpMachine) > 2000 ? true : changed(wpMachine, () => tap(wpMachine, "wp", 180));
  const editor = boot(file).machine;
  openEditor(editor);
  const letters = ["H", "e", "l", "o"].every((ch) => changed(editor, () => typeChar(editor, ch, known.layout)));
  const digits = changed(editor, () => typeChar(editor, "7", known.layout));
  const punct = changed(editor, () => typeChar(editor, ".", known.layout || "us"));
  const shift = changed(editor, () => typeChar(editor, "!", known.layout));
  tap(editor, "caps", 140);
  const caps = changed(editor, () => typeChar(editor, "a", known.layout));
  const back = changed(editor, () => tap(editor, "back"));
  const space = changed(editor, () => tap(editor, "space"));
  const ins = changed(editor, () => tap(editor, "ins"));
  const enter = changed(editor, () => tap(editor, "enter"));
  const ctrl = changed(editor, () => combo(editor, "ctrl", "b"));
  const alt = changed(editor, () => combo(editor, "alt", "5"));
  png(`${outDir}/${file}.png`, editor.framebuffer(), editor.lcdRows);
  const yGlyph = (() => {
    const fresh = boot(file);
    openEditor(fresh.machine);
    typeChar(fresh.machine, "Y", known.layout);
    const fb = fresh.machine.framebuffer();
    let text = "";
    for (let y = 8; y < 16; y++) for (let x = 30; x < 42; x++) text += fb[y * 480 + x] ? "1" : "0";
    return text;
  })();
  const layout = known.layout || "qwerty";
  const result = { file, label: known.label, arrows, orgn, wp, can, letters, digits, punct, shift, caps, back, space, ins, enter, ctrl, alt, layout };
  rows.push(result);
  console.log(known.label, layout, Object.entries(result).filter(([k, v]) => typeof v === "boolean").map(([k, v]) => `${k}:${v ? "ok" : "FAIL"}`).join(" "));
}

const failed = rows.flatMap((row) =>
  Object.entries(row).filter(([key, value]) => typeof value === "boolean" && !value).map(([key]) => `${row.label} ${key}`),
);
console.log(failed.length ? `FAILED ${failed.join(", ")}` : "ALL GROUPS PASSED");

const PROGRAM = [
  "50 A=INT(W/2+(W/2-1)*SIN(P))",
  "60 B=INT(W/2+(W/2-1)*SIN(P+3.14159))",
  "70 IF A<B THEN L=A:R=B:C1$=\"*\":C2$=\"o\"",
  "80 IF A>=B THEN L=B:R=A:C1$=\"o\":C2$=\"*\"",
  "90 IF L=R THEN PRINT TAB(L);\"#\":GOTO 120",
  "100 M=INT((L+R)/2)",
  "110 PRINT TAB(L)",
].join("\n");

function readDoc(machine, at) {
  const raw = [];
  for (let i = 0; i < 2200 && at + i < machine.ram.length; i++) raw.push(machine.ram[at + i]);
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

function typeFlow(machine, ch, layout, at) {
  const spec = ch === "\n" ? { id: "enter", shift: false } : charToKey(ch, layout);
  if (!spec) return false;
  const key = keyById(spec.id);
  const shift = keyById("lshift");
  if (spec.shift) {
    machine.setKey(shift.row, shift.bit, true);
    machine.run(Math.floor(CPU_HZ * 0.02));
  }
  machine.setKey(key.row, key.bit, true);
  machine.run(Math.floor(CPU_HZ * 0.055));
  machine.setKey(key.row, key.bit, false);
  if (spec.shift) machine.setKey(shift.row, shift.bit, false);
  machine.run(Math.floor(CPU_HZ * (ch === "\n" ? 0.16 : 0.04)));
  return true;
}

console.log("\nTYPED TEXT");
const typed = [];
for (const file of files) {
  const { machine, known, profile } = boot(file);
  const layout = known.layout || "us";
  const at = editorBase(profile.id);
  openEditor(machine);
  const missing = missingAscii(layout);
  const program = [...PROGRAM].filter((ch) => ch === "\n" || !missing.includes(ch)).join("");
  for (const ch of program) typeFlow(machine, ch, layout, at);
  machine.run(Math.floor(CPU_HZ * 0.2));
  const doc = readDoc(machine, at);
  let printable = "";
  for (const byte of machine.ram) {
    if (byte === 0xf4 || byte === 0xf5) continue;
    if (byte >= 32 && byte < 127) printable += String.fromCharCode(byte);
  }
  const lines = program.split("\n").filter((line) => line.length > 0);
  const head = lines.slice(0, 3);
  const missed = head.filter((line) => !doc.includes(line));
  const later = lines.slice(3).filter((line) => !printable.includes(line) && !doc.includes(line));
  const ok = missed.length === 0;
  typed.push({ label: known.label, layout, ok, missing });
  console.log(`${ok ? "PASS" : "FAIL"} ${known.label} [${layout}]${missing.length ? " cannot type " + JSON.stringify(missing.join("")) : ""}${later.length ? " later-not-in-first-page " + later.length : ""}`);
  if (!ok) console.log("  doc", JSON.stringify(doc.slice(0, 180)));
  if (file === "t4_ir_3.1_e588.ic303") png(`${outDir}/typed-t400.png`, machine.framebuffer(), machine.lcdRows);
  if (file === "drwrt200.bin") png(`${outDir}/t200-fixed.png`, machine.framebuffer(), machine.lcdRows);
}
const typeFailed = typed.filter((row) => !row.ok);
console.log(typeFailed.length ? `TYPE FAILED ${typeFailed.map((row) => row.label).join(", ")}` : "ALL TYPED TEXT PASSED");

const legacy = Uint8Array.from([0x41, 0x0c, 0x42, 0x0c]);
const exportOk = plainExport(legacy, "\n") === "A\nB\n" && plainExport(legacy, "\r\n") === "A\r\nB\r\n";
const nameOk = hostFileName("IMPORT.BAS") === "IMPORT.bas" && hostFileName("HELLO.TXT") === "HELLO.txt" && hostFileName("NOTES") === "NOTES.txt";
const copyOk = nextCopyName("BIOS", ["BIOS"]) === "BIOS (2)"
  && nextCopyName("BIOS", ["BIOS", "BIOS (2)"]) === "BIOS (3)"
  && nextCopyName("BIOS (2)", ["BIOS (2)"]) === "BIOS (3)";
const dreamOk = dreamName("hello.bas").name === "HELLO.BAS"
  && dreamName("notes").name === "NOTES.TXT"
  && !dreamName("").ok
  && !dreamName("WAYTOOLONG").ok
  && !dreamName("bad name").ok;
console.log(exportOk && nameOk && dreamOk && copyOk ? "PASS plain export names" : "FAIL plain export names");
if (!exportOk || !nameOk || !dreamOk || !copyOk) process.exitCode = 1;

console.log("\nCANCEL TYPING");
{
  const { machine, known, profile } = boot("nts_325_basic.ic303");
  const layout = known.layout || "us";
  const at = editorBase(profile.id);
  openEditor(machine);
  const sentence = "CANCELCHECK ";
  const longText = sentence.repeat(24);
  let armed = false;
  let heldDown = false;
  let releasedOnCancel = false;
  let cancelLabel = "";
  const typer = createTyper(machine, {
    editorText: () => readDoc(machine, at),
    onProgress(state) {
      const label = typeControlLabel(state);
      if (state.typing && state.typed >= 8) {
        armed = true;
        cancelLabel = label;
      }
    },
    onHeld() {
      if (!armed || heldDown) return;
      heldDown = machine.matrix.some((byte) => byte !== 0);
      typer.cancel();
      releasedOnCancel = machine.matrix.every((byte) => byte === 0);
    },
  });
  const result = await typer.type(longText);
  const stuck = machine.matrix.some((byte) => byte !== 0);
  machine.run(Math.floor(CPU_HZ * 0.35));
  const settled = readDoc(machine, at);
  machine.run(Math.floor(CPU_HZ * 0.45));
  const later = readDoc(machine, at);
  const stopped = later === settled && !later.includes(sentence + sentence.trim());
  const beforeManual = later;
  typeChar(machine, "Z", layout);
  machine.run(Math.floor(CPU_HZ * 0.12));
  const afterManual = readDoc(machine, at);
  const manual = afterManual.includes("Z") && afterManual !== beforeManual;
  const resumed = typer.isTyping() === false;
  const labelOk = /^Cancel Typing — \d+%$/.test(cancelLabel);
  const ok = result.status === "canceled"
    && result.typed >= 8
    && result.typed < longText.length
    && heldDown
    && releasedOnCancel
    && !stuck
    && resumed
    && stopped
    && manual
    && labelOk;
  console.log(ok ? "PASS cancel typing" : "FAIL cancel typing", {
    status: result.status,
    typed: result.typed,
    heldDown,
    releasedOnCancel,
    stuck,
    resumed,
    stopped,
    manual,
    cancelLabel,
    doc: later.slice(0, 80),
  });
  if (!ok) process.exitCode = 1;
}
