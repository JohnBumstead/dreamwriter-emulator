# DreamWriter 325

A browser emulator for the NTS DreamWriter 325 word processor, running the v2.0 BASIC ROM (`nts_325_basic.ic303`, 512KB, SHA-1 `8838dcbcd7f6be282bb8ed1d7f97187b45f00a58`). The ROM is not in this repository. Load your own dump at runtime. It stays in this browser’s storage.

The machine is the Nakajima ES-210N: a NEC V20 at 9.83 MHz, 128KB of battery-backed SRAM, a 480×64 LCD, a 10×8 keyboard matrix, and a beeper. MAME 0.289 reaches the main menu with this ROM and then ignores the keyboard. This emulator follows the v2.0 handlers instead of that mask. Port `0x60` is an active-low source mask (bit 0 is IRQ `F8`, bit 7 is IRQ `FF`). Port `0x90` clears the opposite bit order. The row scanner is armed by the `0xFE`/`0xFF` pulse on port `0x61`, and IRQ `FB` reads port `0xB0` once per row.

## Open it on a Mac

No clone step and no Node are required for the finished page. Copy `DreamWriter325.html` onto the Mac and double-click it. Safari and Chrome both open it with `file://`. Use **Import ROM** or drop `nts_325_basic.ic303` onto the text box. The ROM is not inside the HTML file. The page checks SHA-1 `8838dcbcd7f6be282bb8ed1d7f97187b45f00a58` with its own hasher, because `crypto.subtle` is unavailable from a local file.

To rebuild that file from this project:

```bash
npm install
npm run standalone
```

The result is `dist/DreamWriter325.html`.

## Run the dev server

On Apple Silicon or any current Mac, install [Node.js](https://nodejs.org) 20 or newer and, in this directory:

```bash
npm install
npm run dev
```

Open the URL Vite prints (it is [http://127.0.0.1:43117](http://127.0.0.1:43117) when that port is free). Load `nts_325_basic.ic303` with **Import ROM** or drop the file on the text box. The app checks the SHA-1 and remembers the image locally. A cold boot shows **ORGANIZER MENU** and **WORD PROCESSOR MENU**.

| What you want | Keys |
| --- | --- |
| Move between icons, files, and the text cursor | Host arrow keys |
| Organizer (calculator, calendar, scheduler, clock, address book) | F1 (ORGN) |
| Word processor | F2 (WP) |
| BASIC | F2, then `6` (Others), then `4` (BASIC) |
| Cancel / back | Esc (CAN) |
| Power | F12, or the Power button |

**Double Tall**, in the header beside the title, draws the LCD twice as high and keeps the full width with crisp pixels. Press it again for the true 480×64 proportion. The choice is saved in this browser.

The LCD sits in a light lavender frame, about half an inch at a typical window, with the red DreamWriter wordmark centered above the glass. The glass still spans the window, and the page around the machine is light. Under the screen is the function strip and the full keyboard, matched to a photograph of an NTS 325: CTRL is cyan and its legends are blue, ALT is green and its legends are green. Up sits above Down at the right. Click a modifier to latch it, or double-click to lock it. A strip label sends that CTRL or ALT combination.

The ROM menu in Select ROM And DreamWriter Model, under the keyboard, lists every image opened in this browser, most recently used first. Picker, drag-and-drop, and zip files are added automatically. Each ROM keeps its own memory. Known hashes include the 325, Walther ES-210, Dator 3000, Nakajima ES-210, T100, T400, 450, and T200; those V20 images reach a main menu. The DreamWriter 225 is an Amstrad NC100 (Z80) and is listed as not runnable.

### Run a BASIC program

v2.0 BASIC executes a stored text file. It does not open a live `Ok` prompt.

1. F2, Enter, and type:

   ```basic
   10 PRINT "HELLO"
   ```

2. Esc, `2` (File), `2` (Store), type `HELLO`, Enter.
3. Esc, Esc, `6`, `4` to open BASIC. `HELLO` is in the list. Enter runs it.
4. Press `1` (View screen). The LCD shows `HELLO`.

Or use **Upload Text Box To DreamWriter's Storage** with the sample in the text box, then open BASIC and press Enter. The name has to fit the machine's 8-character file system, and an existing file is replaced only after you confirm. **Import Text File To Text Box** loads a `.txt` or `.bas` into that box, and so does dropping one on the box. Dropping a ROM there adds it to the library. **Download File From DreamWriter's Storage** saves a stored file back to your computer. **Download Text Box To Text File** saves the box to your computer. **Type Text Box To DreamWriter** sends the box as keystrokes, which is how you answer a prompt that is already on screen. While that is running, the same button becomes **Cancel Typing** and stops the keystrokes.

Imported files are wrapped the way the word processor stores them (native header, lines separated by the editor’s `0x0C` marker) so both WP Recall and BASIC can open them. **Download File From DreamWriter's Storage** turns the selected document back into plain text.

Built-in memory is 64KB at physical `0x10000`: FAT12 at `+0x80`, 64 directory entries at `+0x380`, 128-byte clusters starting at `+0xB80`. Saving one file frees 128 fewer bytes, which is the cluster size. SRAM and the CPU state are written to IndexedDB every few seconds. **Restart (Clear Memory)** clears that session, including stored files, but keeps the ROM.

The square-wave beeper follows ports `0x50`–`0x52` (`(19.66 MHz / 64) / divisor`, gate `0x7F`). Volume and mute are in the header. Printer bytes (Centronics latch on port `0x40`, strobe on port `0x30` bit 5) and serial bytes (8251 at `0xC0`/`0xC1`, CTS and DSR held active) show up together in **Printer / Serial Output**. **Download Printer/Serial Capture** saves the view that is selected there. A plain **Send file** from the word processor’s Communicate menu captures the document on the 325 (v1.02, v1.03, and v2.0), the Walther ES-210, the Dator 3000, and the Nakajima ES-210. The T100, T400, 450, and T200 use the same 8251 and their ROMs contain that menu, but a completed document capture was not verified on those models.

## Burning a 27C040

**Export Exact Image** downloads the loaded image unchanged.

| | |
| --- | --- |
| Chip | 27C040 or 27C4001, 32-pin DIP, 512KB / 4 Mbit |
| File | Exactly 524288 bytes |
| Order | Straight bytes, the same order as a read of IC303. Do not swap bytes and do not invert the image. |
| Socket | IC303 on the ES-210N / DreamWriter 325 board. Match the notch and pin 1. |
| Programmer | A 27C040-capable EPROM programmer at the chip’s Vpp. Verify the device after programming. |
| Stock hash | SHA-1 `8838dcbcd7f6be282bb8ed1d7f97187b45f00a58`, CRC-32 `feb40854` |

The v2.0 image has no boot checksum over the whole chip. **Import ROM** adds a ROM image to your library. **Export Exact Image** saves the ROM unchanged. **Export ROM With Files Included** saves a copy with the files in DreamWriter's storage packed into the chip's unused space, and they're restored automatically on Restart (Clear Memory) in this emulator. A real DreamWriter ignores that space, so use Export Exact Image for a chip you will power on.

Screenshots from a cold boot of the v2.0 image are in `docs/screenshots/`: the full-width layout, Double Tall, the main menu, the BASIC directory after importing `10 PRINT "HELLO"`, and the view screen that prints `HELLO`.

## Layout

`src/cpu.js` is the V20. `src/machine.js` is the memory map, LCD, keyboard scanner, RTC, beeper, and a small 8251. `src/files.js` reads and writes the built-in store. `npm test` boots a ROM from disk for a few emulated seconds (pass the image path and a duration). It does not ship a ROM.
