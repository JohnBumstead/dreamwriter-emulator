// Machine profiles and known BIOS hashes from MAME src/mame/nakajima/nakajies.cpp.
// Hashes and names only. No ROM bytes live in this file.

export const PROFILES = [
  {
    id: "es210",
    name: "ES-210 / DreamWriter 325",
    ram: 0x20000,
    lcdRows: 64,
    power: "irq",
    experimental: false,
    detail: "128KB SRAM, 512KB ROM, 480×64 LCD, power raises IRQ F8. Boot-checked with the 325 v2.0 image.",
    bit3Ram: "none",
    pccard: true,
  },
  {
    id: "t100",
    name: "DreamWriter T100",
    ram: 0x20000,
    lcdRows: 64,
    power: "irq",
    experimental: false,
    pccard: false,
    bit3Ram: "page0",
    detail: "128KB SRAM, no PC Card. Bit 3 of a window register selects that RAM. Power raises IRQ F8.",
  },
  {
    id: "t400",
    name: "DreamWriter T400 / 450",
    ram: 0x40000,
    lcdRows: 64,
    power: "nmi",
    experimental: false,
    detail: "256KB SRAM, ROM up to 1MB, 480×64 LCD, power raises NMI. Bit 3 selects the second 128KB of RAM.",
    bit3Ram: "page1",
    pccard: true,
  },
  {
    id: "t200",
    name: "DreamWriter T200",
    ram: 0x40000,
    lcdRows: 128,
    power: "nmi",
    experimental: false,
    detail: "256KB SRAM, 1MB ROM, 480×128 LCD, power raises NMI. The floppy controller is not emulated.",
    bit3Ram: "page1",
    pccard: true,
  },
  {
    id: "nc100",
    name: "DreamWriter 225 / Amstrad NC100",
    ram: 0x10000,
    lcdRows: 64,
    power: "irq",
    unsupported: true,
    experimental: true,
    detail: "Z80 with 64KB of RAM. This program emulates the NEC V20 machines and cannot run the 225.",
  },
];

// sha1 -> identity. `place: "high"` means a 512KB image sits in the top half of a 1MB ROM space (MAME loads t4_ir_2.1.ic303 at 0x80000).
export const KNOWN_ROMS = [
  {
    sha1: "9a133b37b2fbf689ae1c7ab5c7f4e97cd33fd596",
    file: "wales210.ic303",
    label: "Walther ES-210",
    profile: "es210",
    layout: "de",
    booted: true,
  },
  {
    sha1: "eb52a30510f2e2924c6dae9bc4348cd3572f4997",
    file: "dr3_1_02uk.ic303",
    label: "NTS DreamWriter 325 v1.02",
    profile: "es210",
    layout: "uk",
    booted: true,
  },
  {
    sha1: "52cd07527f3ba96b0ce37578996af502db144e80",
    file: "dr3_1_03.ic303",
    label: "NTS DreamWriter 325 v1.03",
    profile: "es210",
    booted: true,
  },
  {
    sha1: "8838dcbcd7f6be282bb8ed1d7f97187b45f00a58",
    file: "nts_325_basic.ic303",
    label: "NTS DreamWriter 325 v2.0",
    profile: "es210",
    booted: true,
  },
  {
    sha1: "e48270d15bef9453bcb6ba8aa949fd2ab3feceed",
    file: "dator3000.ic303",
    label: "Dator 3000",
    profile: "es210",
    layout: "es",
    booted: true,
  },
  {
    sha1: "ce9967c5b2d122ebebe9401278d8ea374e8fb289",
    file: "nakajima_es.ic303",
    label: "Nakajima ES-210 (Spain)",
    profile: "es210",
    layout: "es",
    booted: true,
  },
  {
    sha1: "0a907186db3d1756566d767ee847a7ecf694e74b",
    file: "t100_2.3.ic303",
    label: "NTS DreamWriter T100 v2.3",
    profile: "t100",
    booted: true,
  },
  {
    sha1: "78a8851cfc1cd726dc9c308ed922c54297f0ffb4",
    file: "t100_1.0.ic303",
    label: "NTS DreamWriter T100 v1.0",
    profile: "t100",
    booted: true,
  },
  {
    sha1: "48293e6bdb7e7322d76da7174b716243c0ab7c2c",
    file: "drwrt200.bin",
    label: "NTS DreamWriter T200",
    profile: "t200",
    booted: true,
  },
  {
    sha1: "101effc8cfa2f084c09b25c4074f684aeb97d044",
    file: "t4_ir_3.1_e588.ic303",
    label: "NTS DreamWriter T400 v3.1 (e588)",
    profile: "t400",
    booted: true,
  },
  {
    sha1: "5e93b97db045ae9399d04c69ea756d6ae9383bfe",
    file: "t4_ir_3.1_8c8f.ic303",
    label: "NTS DreamWriter T400 v3.1 build 260",
    profile: "t400",
    booted: true,
  },
  {
    sha1: "3b4d5722b3e32e202551a1be8ae36f34ad705ddd",
    file: "t4_ir_2.1.ic303",
    label: "NTS DreamWriter T400 v2.1",
    profile: "t400",
    place: "high",
    booted: true,
  },
  {
    sha1: "72df34ece1e6d70adf953025d1c458e22ce819e1",
    file: "t4_ir_35ba308.ic303",
    label: "NTS DreamWriter 450",
    profile: "t400",
    booted: true,
  },
  {
    sha1: "a69951618b24e97154cb4284d215cbf4aa9fb34f",
    file: "dr,1.06.ic303",
    label: "NTS DreamWriter 225 / NC100 v1.06",
    profile: "nc100",
    booted: false,
  },
];

const BY_HASH = new Map(KNOWN_ROMS.map((rom) => [rom.sha1, rom]));
const BY_PROFILE = new Map(PROFILES.map((profile) => [profile.id, profile]));

export function knownRom(sha1) {
  return BY_HASH.get(sha1) || null;
}

export function profileById(id) {
  return BY_PROFILE.get(id) || null;
}

export function editorBase(profileId) {
  if (profileId === "t100") return 0xff00;
  if (profileId === "t400") return 0x17ef0;
  if (profileId === "t200") return 0x17f00;
  return 0xfe00;
}

export function imageForRom(bytes, known) {
  if (known?.place === "high" && bytes.length === 0x80000) {
    const image = new Uint8Array(0x100000);
    image.fill(0xff);
    image.set(bytes, 0x80000);
    return image;
  }
  return bytes;
}
