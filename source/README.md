# DreamWriter Emulator source

The Vite project that builds the [DreamWriter Emulator](https://johnbumstead.github.io/dreamwriter-emulator/). For what the emulator does, which models it runs, ROM import and export, and ROM burning, see the [main README](../README.md).

No ROM images are included in this repository. Supply your own 512KB or 1MB image (`.bin`, `.ic303`, `.rom`, or a `.zip` containing one). The emulator accepts any image of those sizes. It labels known hashes by model and labels others "Unknown image".

## Build

You need [Node.js](https://nodejs.org) 20 or newer. In this directory:

```bash
npm install
npm run dev          # local development server at http://127.0.0.1:43117
npm run build        # Vite production build
npm run standalone   # writes a single HTML file to dist/DreamWriter.html
npm run preview      # serve the production build
```

`dist/DreamWriter.html` is one self-contained file. It runs in any modern browser, including when opened as a local file.

`npm test` boots a ROM in a headless check and writes an LCD capture to `/tmp/dw/boot.png`. Both arguments are optional: the ROM path defaults to `/tmp/dw/nts_325_basic.ic303`, and the duration defaults to 3 seconds. For example:

```bash
npm test -- /path/to/your-rom.bin 5
```

`node scripts/keyboard-test.mjs` is a headless keyboard check that drives the same key calls as on-screen clicks and physical keys.

## Layout

```
index.html                    page markup
vite.config.js                Vite config (single-file plugin)
src/main.js                   UI, ROM library controls, input/output tools
src/machine.js                memory map, LCD, keyboard scanner, RTC, beeper, 8251
src/cpu.js                    NEC V20 core
src/keyboard.js               keyboard matrix
src/files.js                  built-in FAT12 store and ROM padding embeds
src/library.js                persistent ROM library (IndexedDB)
src/profiles.js               machine profiles and known ROM hashes (names and hashes only)
src/typer.js                  types text into the emulated editor
src/zip.js                    zip read and write for ROM sets and library backups
src/style.css                 page styles and the embedded Yellowtail font
scripts/build-standalone.mjs  builds dist/DreamWriter.html
scripts/boot-test.mjs         headless boot check
scripts/keyboard-test.mjs     headless keyboard check
```

Screenshots are in [`docs/images/`](../docs/images/) at the repository root.

## Hardware notes

The DreamWriter 325 is the Nakajima ES-210N: a NEC V20 at 9.83 MHz, 128KB of battery-backed SRAM, a 480×64 LCD, a 10×8 keyboard matrix, and a beeper. Machine profiles and known ROM hashes come from MAME's [`nakajies.cpp`](https://github.com/mamedev/mame/blob/master/src/mame/nakajima/nakajies.cpp) driver (BSD-3-Clause, copyright Wilbert Pol and Sandro Ronco).

Port `0x60` is an active-low interrupt source mask (bit 0 is IRQ `F8`, bit 7 is IRQ `FF`). Port `0x90` clears the opposite bit order. MAME 0.289 reaches the main menu with the v2.0 ROM and then ignores the keyboard. This emulator follows the v2.0 handlers instead of that mask. The row scanner is armed by the `0xFE`/`0xFF` pulse on port `0x61`, and IRQ `FB` reads port `0xB0` once per row.

Built-in memory is 64KB at physical `0x10000`: FAT12 at `+0x80`, 64 directory entries at `+0x380`, 128-byte clusters starting at `+0xB80`. Files are stored in 128-byte clusters, so each file takes at least 128 bytes.

The square-wave beeper follows ports `0x50`–`0x52` (`(19.66 MHz / 64) / divisor`, gate `0x7F`). Printer bytes come from the Centronics latch on port `0x40` with the strobe on port `0x30` bit 5. Serial bytes come from the 8251 at `0xC0`/`0xC1`, with CTS and DSR held active.
