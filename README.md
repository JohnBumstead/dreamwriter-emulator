# DreamWriter Emulator

A browser emulator for the NTS DreamWriter family of portable computers, by [John Bumstead](https://github.com/JohnBumstead).

[Run it in your browser](https://johnbumstead.github.io/dreamwriter-emulator/)

## Please read

### ROMs

No ROM images are included in this repository. ROM dumps are available online for those who want to search for them.

### About model names

The model name the emulator shows is approximate. It auto-detects the model from the ROM and builds matching hardware, so a ROM running under a given model does **not** mean that image works on that real machine.

### ROM export and burning

ROM burning is mostly untested. **Export Exact Image** is byte-identical to the loaded ROM, and that is the one to use if you ever write a chip you will power on. **Export ROM With Files Included** packs files into unused space that a real DreamWriter ignores, so that export especially may not work on a real machine. It is meant mainly for use within this emulator — for example, to share programs and files with someone else running the emulator.

![The DreamWriter Emulator, showing the LCD, keyboard, and the ROM, input, and output tools](docs/images/emulator.png)

## What it is

This is a standalone web app that emulates NTS DreamWriter portable computers in your browser. It covers the 325 (v1.02, v1.03, and v2.0 BASIC), T100, T400, 450, and T200, plus the Walther ES-210 and Dator 3000 rebadges and Nakajima's own ES-210. The Windows CE–based DreamWriter IT is not included.

It is built on the hardware documentation in MAME's `nakajies.cpp` driver. The machines it emulates use an NEC V20 CPU. Most models have a 480×64 LCD; the T200 uses a taller 480×128 display. The 325 family has 128KB of SRAM, a 512KB ROM, and a PC Card slot. The T100 is similar, without a PC Card. The T400, 450, and T200 have 256KB of SRAM and a ROM up to 1MB. The T200's floppy controller is not emulated. The DreamWriter 225 (an Amstrad NC100) uses a Z80 instead of a V20, and this emulator cannot run it.

## Why emulate a DreamWriter

A DreamWriter is a small, self-contained portable computer with its own word processor and, on some models, BASIC. This emulator lets you try that machine, and its BASIC, without the original hardware. You can preserve and share files and programs, test ROM images, or just spend time with a machine you remember — or one you never got to use.

## Features

![The emulated 480×64 LCD, in its DreamWriter bezel](docs/images/lcd.png)

### ROM library

Under **Select ROM And DreamWriter Model** you can import, export, duplicate, and rename images in your library:

- **Import Library**
- **Export Library**
- **Duplicate ROM**
- **Rename ROM**

You can also **Delete ROM**, **Power On / Off**, and **Restart (Clear Memory)**.

### Input / Output

- **Import Text File To Text Box**
- **Download Text Box To Text File**
- **Type Text Box To DreamWriter**
- **Upload Text Box To DreamWriter's Storage**
- **Download File From DreamWriter's Storage**

### Printer / Serial Output

The **Printer / Serial Output** panel captures what the machine sends to the printer or the serial port. You can show **Both**, **Printer**, or **Serial**, then **Download Printer/Serial Capture** or **Clear** the log.

### ROM Import / Export

- **Import ROM** adds a ROM image to your library.
- **Export Exact Image** saves the ROM unchanged — a byte-identical copy of the loaded image.
- **Export ROM With Files Included** saves a copy with the files in DreamWriter's storage packed into unused space on the chip.

![The on-screen keyboard and the rest of the emulator tools](docs/images/keyboard.png)

## Getting started

[Run it in your browser](https://johnbumstead.github.io/dreamwriter-emulator/), or download [`DreamWriter.html`](DreamWriter.html) from this repository and open it locally. Then use **Import ROM** to load a ROM image. The emulator accepts 512KB or 1MB images (`.bin`, `.ic303`, `.rom`, or a `.zip` containing one).

## Video

My video overview of the DreamWriter and the ROM situation is here:

https://www.youtube.com/watch?v=x6M6TuwWKDo&t=872s

## Building from source

The Vite project that produces the standalone page is in the [`source/`](source/) folder.

You need [Node.js](https://nodejs.org) 20 or newer. In `source/`:

```bash
npm install
npm run dev          # local development server
npm run build        # Vite production build
npm run standalone   # writes a single HTML file to dist/DreamWriter.html
```

`npm test` boots a ROM in a headless check. Both arguments are optional: the ROM path defaults to `/tmp/dw/nts_325_basic.ic303`, and the duration defaults to 3 seconds. For example:

```bash
npm test -- /path/to/your-rom.bin 5
```

No ROM images are included in this repository; you supply your own. The GitHub Pages site serves the prebuilt `index.html` at the repository root, not a fresh build from `source/`.

## Credits

Hardware documentation comes from MAME's [`nakajies.cpp`](https://github.com/mamedev/mame/blob/master/src/mame/nakajima/nakajies.cpp) driver. The driver file is licensed BSD-3-Clause, copyright Wilbert Pol and Sandro Ronco.

The on-screen DreamWriter wordmark uses the Yellowtail typeface by Brian J. Bonislawsky (Astigmatic), embedded in `source/src/style.css` and licensed under the Apache License 2.0.

The source repository for this project is [github.com/JohnBumstead/dreamwriter-emulator](https://github.com/JohnBumstead/dreamwriter-emulator).

## License

This project is licensed under the [GNU General Public License v3.0](LICENSE).
