import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { Machine, EXPECTED_SHA1, CPU_HZ } from "../src/machine.js";
import { sha1Hex } from "../src/files.js";

const romPath = process.argv[2] || "/tmp/dw/nts_325_basic.ic303";
const rom = new Uint8Array(readFileSync(romPath));
const hash = await sha1Hex(rom);
console.log("sha1", hash, hash === EXPECTED_SHA1 ? "match" : "MISMATCH", "size", rom.length);

const machine = new Machine();
machine.loadRom(rom);
machine.reset();

const seconds = Number(process.argv[3] || 3);
const budget = Math.floor(CPU_HZ * seconds);
const t0 = Date.now();
let last = 0;
while (machine.cpu.cycles < budget && !machine.cpu.fault) {
  machine.run(200000);
  if (machine.cpu.cycles - last > CPU_HZ) {
    last = machine.cpu.cycles;
    const fb = machine.framebuffer();
    let pixels = 0;
    for (let i = 0; i < fb.length; i++) pixels += fb[i];
    console.log(
      `t=${(machine.cpu.cycles / CPU_HZ).toFixed(2)}s real=${((Date.now() - t0) / 1000).toFixed(1)}s pixels=${pixels} ip=${machine.cpu.s[1].toString(16)}:${machine.cpu.ip.toString(16)} fault=${machine.cpu.fault || ""}`
    );
  }
}
const fb = machine.framebuffer();
let pixels = 0;
for (let i = 0; i < fb.length; i++) pixels += fb[i];
console.log("done", {
  cycles: machine.cpu.cycles,
  fault: machine.cpu.fault,
  pixels,
  lcdBase: machine.lcdBase,
  lcdOn: machine.lcdOn,
  banks: Array.from(machine.bankVal),
  ms: Date.now() - t0,
});
writePng("/tmp/dw/boot.png", fb, 3);
console.log("wrote /tmp/dw/boot.png");

function writePng(path, bits, scale) {
  const w = 480 * scale;
  const h = 64 * scale;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const on = bits[Math.floor(y / scale) * 480 + Math.floor(x / scale)];
      const o = row + 1 + x * 3;
      if (on) {
        raw[o] = 28;
        raw[o + 1] = 36;
        raw[o + 2] = 32;
      } else {
        raw[o] = 168;
        raw[o + 1] = 184;
        raw[o + 2] = 166;
      }
    }
  }
  const zlib = deflateSync(raw);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4);
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)) >>> 0, 8 + data.length);
    return out;
  };
  writeFileSync(path, Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", zlib), chunk("IEND", Buffer.alloc(0))]));
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c;
}
