import { V20 } from "./cpu.js";

export const ROM_SIZE = 0x80000;
export const RAM_SIZE = 0x20000;
export const EXPECTED_SHA1 = "8838dcbcd7f6be282bb8ed1d7f97187b45f00a58";
export const ROM_LENGTHS = [0x80000, 0x100000];
const CPU_HZ = 19660000 / 2;
const KB_CYCLES = 10240;

export class Machine {
  constructor() {
    this.rom = new Uint8Array(ROM_SIZE);
    this.ram = new Uint8Array(RAM_SIZE);
    this.lcdRows = 64;
    this.powerMode = "irq";
    this.pccard = true;
    this.profile = null;
    this.card = null;
    this.cardPresent = false;
    this.win = Array.from({ length: 8 }, () => ({ type: "rom", bank: 3 }));
    this.bankVal = new Uint8Array(8);
    this.cpu = new V20(this);
    this.matrix = new Uint8Array(10);
    this.kbRow = 0;
    this.port61 = 0xff;
    this.irqActive = 0;
    this.irqMask = 0xff;
    this.lcdOn = true;
    this.lcdBase = 0;
    this.powered = true;
    this.buzzerLo = 0;
    this.buzzerHi = 0;
    this.buzzerOn = false;
    this.beepCount = 0;
    this.ctrl30 = 0;
    this.printer = [];
    this.printerLatch = 0xff;
    this.uart = newUart();
    this.rtc = newRtc();
    this.nextKb = KB_CYCLES;
    this.f9 = null;
    this.log = [];
    this.listeners = new Set();
  }

  applyProfile(profile) {
    this.profile = profile;
    this.lcdRows = profile.lcdRows;
    this.powerMode = profile.power;
    this.pccard = profile.pccard !== false;
    this.bit3Ram = profile.bit3Ram || "none";
    if (this.ram.length !== profile.ram) this.ram = new Uint8Array(profile.ram);
  }

  loadRom(bytes) {
    if (!ROM_LENGTHS.includes(bytes.length)) {
      throw new Error(`ROM must be 512KB or 1MB, got ${bytes.length} bytes`);
    }
    this.rom = new Uint8Array(bytes);
  }

  reset() {
    this.ram.fill(0);
    const banks = Math.max(1, this.rom.length >> 17);
    const bank = 7 % banks;
    this.win = Array.from({ length: 8 }, () => ({ type: "rom", bank, page: 0 }));
    this.bankVal.fill(0);
    this.matrix.fill(0);
    this.kbRow = 0;
    this.port61 = 0xff;
    this.irqActive = 0;
    this.irqMask = 0xff;
    this.lcdOn = true;
    this.lcdBase = 0;
    this.powered = true;
    this.buzzerLo = 0;
    this.buzzerHi = 0;
    this.buzzerOn = false;
    this.beepCount = 0;
    this.ctrl30 = 0;
    this.printer = [];
    this.printerLatch = 0xff;
    this.uart = newUart();
    this.rtc = newRtc();
    this.cpu.reset();
    this.nextKb = KB_CYCLES;
    this.f9 = null;
    this.emit();
  }

  snapshot() {
    return {
      ram: this.ram.slice(),
      card: this.card ? this.card.slice() : null,
      cardPresent: this.cardPresent,
      win: this.win.map((w) => ({ ...w })),
      bankVal: Array.from(this.bankVal),
      cpu: this.cpu.snapshot(),
      kbRow: this.kbRow,
      port61: this.port61,
      irqActive: this.irqActive,
      irqMask: this.irqMask,
      lcdOn: this.lcdOn,
      lcdBase: this.lcdBase,
      powered: this.powered,
      rtc: { ...this.rtc },
      nextKb: this.nextKb,
      f9: this.f9,
    };
  }

  restore(state) {
    this.ram.set(state.ram);
    this.card = state.card ? Uint8Array.from(state.card) : null;
    this.cardPresent = !!state.cardPresent;
    this.win = state.win.map((w) => ({ ...w }));
    this.bankVal.set(state.bankVal);
    this.cpu.restore(state.cpu);
    this.kbRow = state.kbRow;
    this.port61 = state.port61;
    this.irqActive = state.irqActive;
    this.irqMask = state.irqMask;
    this.lcdOn = state.lcdOn;
    this.lcdBase = state.lcdBase;
    this.powered = state.powered;
    this.rtc = { ...state.rtc };
    this.nextKb = state.nextKb;
    this.f9 = state.f9;
    this.emit();
  }

  setKey(row, bit, down) {
    if (down) this.matrix[row] |= bit;
    else this.matrix[row] &= ~bit;
  }

  powerButton() {
    if (!this.powered || !this.lcdOn) {
      this.powered = true;
      this.lcdOn = true;
      this.cpu.halted = false;
      this.reset();
      return;
    }
    if (this.powerMode === "nmi") {
      this.cpu.nmiPending = true;
      this.cpu.halted = false;
      return;
    }
    this.irqActive |= 0x01;
  }

  run(cycles) {
    const end = this.cpu.cycles + cycles;
    let guard = 0;
    while (this.cpu.cycles < end && !this.cpu.fault && guard++ < cycles) {
      this.cpu.step();
    }
  }

  nextDeadline(cycles) {
    let next = this.nextKb;
    if (this.f9 != null) next = Math.min(next, this.f9);
    return next <= cycles ? cycles + 1 : next;
  }

  poll(cycles) {
    let spins = 0;
    while (cycles >= this.nextKb && spins++ < 4) {
      this.nextKb += KB_CYCLES;
      this.keyboardTick();
    }
    if (this.f9 != null && cycles >= this.f9) {
      this.f9 = null;
      this.irqActive |= 0x40;
    }
    this.uartTick(cycles);
  }

  keyboardTick() {
    if ((this.port61 & 1) === 0) {
      this.irqActive |= 0x20;
      return;
    }
    if (this.kbRow > 9) {
      this.kbRow = 0;
      this.irqActive |= 0x20;
    } else {
      this.kbRow = (this.kbRow + 1) & 0xff;
      this.irqActive |= 0x10;
    }
  }

  pendingVector() {
    for (let vector = 0xff; vector >= 0xf8; vector--) {
      const bit90 = 1 << (0xff - vector);
      if ((this.irqActive & bit90) === 0) continue;
      const bit60 = 1 << (vector - 0xf8);
      if (this.irqMask & bit60) continue;
      return vector;
    }
    return null;
  }

  read8(addr) {
    addr &= 0xfffff;
    const slot = this.win[addr >>> 17];
    const off = addr & 0x1ffff;
    if (slot.type === "rom") {
      const banks = this.rom.length >> 17;
      const bank = banks ? slot.bank % banks : 0;
      const pos = (bank << 17) + off;
      return pos < this.rom.length ? this.rom[pos] : 0xff;
    }
    if (slot.type === "ram") {
      const pos = ((slot.page || 0) << 17) + off;
      return pos < this.ram.length ? this.ram[pos] : 0xff;
    }
    if (slot.type === "card" && this.card) {
      const index = (slot.page << 17) + off;
      return index < this.card.length ? this.card[index] : 0xff;
    }
    return 0xff;
  }

  write8(addr, value) {
    addr &= 0xfffff;
    const slot = this.win[addr >>> 17];
    const off = addr & 0x1ffff;
    if (slot.type === "ram") {
      const pos = ((slot.page || 0) << 17) + off;
      if (pos < this.ram.length) this.ram[pos] = value & 0xff;
    }
    else if (slot.type === "card" && this.card) {
      const index = (slot.page << 17) + off;
      if (index < this.card.length) this.card[index] = value & 0xff;
    }
  }

  in8(port) {
    port &= 0xff;
    if (port === 0x60) return this.irqMask;
    if (port === 0xa0) return this.status();
    if (port === 0xb0) return this.kbRow > 0 && this.kbRow <= 10 ? this.matrix[this.kbRow - 1] : 0;
    if (port === 0xc0) return this.uartRead();
    if (port === 0xc1) return this.uartStatus();
    if (port >= 0xd0 && port <= 0xdf) return this.rtcRead(port - 0xd0);
    return 0xff;
  }

  out8(port, value) {
    port &= 0xff;
    value &= 0xff;
    if (port === 0x00) {
      this.lcdOn = true;
      this.lcdBase = value;
      return;
    }
    if (port >= 0x10 && port <= 0x17) {
      this.mapWindow(port - 0x10, value);
      return;
    }
    if (port === 0x20 || port === 0x40) {
      if (port === 0x40) this.printerLatch = value;
      return;
    }
    if (port === 0x30) {
      const prev = this.ctrl30;
      this.ctrl30 = value;
      if (!(prev & 0x20) && value & 0x20) this.capturePrinter();
      if ((prev & 0x08) && !(value & 0x08)) this.resetUart();
      const bauds = [19200, 9600, 4800, 2400, 1200, 600, 300, 150];
      this.uart.baud = bauds[value & 7] || 1200;
      return;
    }
    if (port === 0x50) {
      this.buzzerLo = value;
      this.emit();
      return;
    }
    if (port === 0x51) {
      this.buzzerHi = value;
      this.emit();
      return;
    }
    if (port === 0x52) {
      const on = value === 0x7f;
      if (on && !this.buzzerOn) this.beepCount++;
      this.buzzerOn = on;
      this.emit();
      return;
    }
    if (port === 0x53) {
      this.f9 = value ? this.cpu.cycles + value * KB_CYCLES : null;
      return;
    }
    if (port === 0x60) {
      this.irqMask = value;
      return;
    }
    if (port === 0x61) {
      this.write61(value);
      return;
    }
    if (port === 0x70) {
      if (value & 1) {
        this.lcdOn = false;
        this.powered = false;
        this.cpu.halted = true;
        this.buzzerOn = false;
        this.emit();
      }
      return;
    }
    if (port === 0x90) {
      this.irqActive &= ~value;
      return;
    }
    if (port === 0xc0) {
      this.uartWriteData(value);
      return;
    }
    if (port === 0xc1) {
      this.uartWriteCmd(value);
      return;
    }
    if (port >= 0xd0 && port <= 0xdf) this.rtcWrite(port - 0xd0, value);
  }

  write61(value) {
    const was = !!(this.port61 & 1);
    const enabled = !!(value & 1);
    this.port61 = value;
    if (enabled && !was && this.win[0].type === "ram") {
      for (let row = 0; row < 10; row++) this.ram[0x7605 + row] = this.matrix[row];
    }
    if (!enabled || !was) {
      this.kbRow = 0;
      this.irqActive &= ~0x30;
    }
  }

  mapWindow(index, value) {
    this.bankVal[index] = value;
    const bit4 = value & 0x10;
    const bit3 = value & 0x08;
    if (!bit4) {
      if (bit3) {
        if (this.bit3Ram === "page1" && this.ram.length >= 0x40000) this.win[index] = { type: "ram", page: 1 };
        else if (this.bit3Ram === "page0") this.win[index] = { type: "ram", page: 0 };
        else this.win[index] = { type: "none" };
      } else {
        const banks = Math.max(1, this.rom.length >> 17);
        let entry = (value & 0x07) ^ 0x07;
        if (banks < 8) entry %= banks;
        this.win[index] = { type: "rom", bank: entry, page: 0 };
      }
      return;
    }
    if (bit3 && this.pccard) {
      this.win[index] = { type: "card", page: 0x0f - (value & 0x0f) };
      return;
    }
    this.win[index] = { type: "ram", page: 0 };
  }

  status() {
    let value = 0;
    if (!this.cardPresent) value |= 0x80;
    return value;
  }

  capturePrinter() {
    this.printer.push(this.printerLatch);
    if (this.printer.length > 200000) this.printer.splice(0, this.printer.length - 200000);
    this.irqActive |= 0x02;
  }

  txReady() {
    const uart = this.uart;
    return !!(uart.cmd & 0x01) && uart.cts && !uart.holding;
  }

  uartStatus() {
    let status = 0;
    if (this.txReady()) status |= 0x01;
    if (this.uart.rx.length) status |= 0x02;
    if (this.uart.txEmpty && !this.uart.holding) status |= 0x04;
    if (this.uart.dsr) status |= 0x80;
    return status;
  }

  uartRead() {
    if (!this.uart.rx.length) return 0;
    const byte = this.uart.rx.shift();
    if (!this.uart.rx.length) this.uart.rxRdy = false;
    return byte & 0xff;
  }

  noteTxReady() {
    const ready = this.txReady();
    if (ready && !this.uart.txRdyLatched) this.irqActive |= 0x08;
    this.uart.txRdyLatched = ready;
  }

  uartWriteCmd(value) {
    const uart = this.uart;
    if (uart.state === "mode") {
      uart.mode = value;
      if (value & 0x03) uart.state = "cmd";
      else {
        uart.syncLeft = value & 0x80 ? 1 : 2;
        uart.state = "sync";
      }
      return;
    }
    if (uart.state === "sync") {
      uart.syncLeft -= 1;
      if (uart.syncLeft <= 0) uart.state = "cmd";
      return;
    }
    const was = this.txReady();
    uart.cmd = value;
    if (value & 0x10) uart.errors = 0;
    if (value & 0x40) {
      const tx = uart.tx;
      const baud = uart.baud;
      this.uart = newUart();
      this.uart.tx = tx;
      this.uart.baud = baud;
      this.uart.state = "mode";
      return;
    }
    if (!was && this.txReady()) this.noteTxReady();
    else this.uart.txRdyLatched = this.txReady();
  }

  uartWriteData(value) {
    const uart = this.uart;
    if (!(uart.cmd & 0x01) || !uart.cts || uart.holding) return;
    uart.tx.push(value & 0xff);
    if (uart.tx.length > 200000) uart.tx.splice(0, uart.tx.length - 200000);
    uart.holding = true;
    uart.txEmpty = false;
    uart.txRdyLatched = false;
    const bits = 10;
    const baud = uart.baud || 9600;
    uart.txBusyUntil = this.cpu.cycles + Math.max(1500, Math.floor((CPU_HZ / baud) * bits));
  }

  uartTick(cycles) {
    const uart = this.uart;
    if (uart.txBusyUntil == null || cycles < uart.txBusyUntil) return;
    uart.txBusyUntil = null;
    uart.holding = false;
    uart.txEmpty = true;
    // Vector FD (bit 0x04) is the shift-complete pulse. The firmware sets a
    // software busy flag when it loads a byte and this IRQ clears it.
    this.irqActive |= 0x04;
    this.noteTxReady();
  }

  resetUart() {
    const tx = this.uart.tx;
    const baud = this.uart.baud;
    this.uart = newUart();
    this.uart.tx = tx;
    this.uart.baud = baud;
  }

  pushSerial(bytes) {
    for (const byte of bytes) this.uart.rx.push(byte & 0xff);
    if (this.uart.rx.length && !this.uart.rxRdy) {
      this.uart.rxRdy = true;
      this.irqActive |= 0x08;
    }
  }

  takeSerial() {
    const out = this.uart.tx.slice();
    this.uart.tx.length = 0;
    return out;
  }

  rtcRead(index) {
    if (index === 0x0d) return this.rtc.mode & 0x0f;
    if (index === 0x0e) return this.rtc.test & 0x0f;
    if (index === 0x0f) return this.rtc.reset & 0x0f;
    const mode = this.rtc.mode & 3;
    if (mode === 0 && this.rtc.mode & 0x08) this.syncRtc();
    const bank = this.rtc.bank[mode] || this.rtc.bank[0];
    return bank[index] & 0x0f;
  }

  rtcWrite(index, value) {
    value &= 0x0f;
    if (index === 0x0d) {
      this.rtc.mode = value;
      return;
    }
    if (index === 0x0e) {
      this.rtc.test = value;
      return;
    }
    if (index === 0x0f) {
      this.rtc.reset = value;
      return;
    }
    const mode = this.rtc.mode & 3;
    this.rtc.bank[mode][index] = value;
    if (mode === 0) this.rtc.manual = true;
  }

  syncRtc() {
    if (this.rtc.manual) return;
    const now = new Date();
    const parts = [
      now.getSeconds() % 10,
      Math.floor(now.getSeconds() / 10),
      now.getMinutes() % 10,
      Math.floor(now.getMinutes() / 10),
      now.getHours() % 10,
      Math.floor(now.getHours() / 10),
      now.getDay() + 1,
      now.getDate() % 10,
      Math.floor(now.getDate() / 10),
      (now.getMonth() + 1) % 10,
      Math.floor((now.getMonth() + 1) / 10),
      (now.getFullYear() % 100) % 10,
      Math.floor((now.getFullYear() % 100) / 10),
    ];
    for (let i = 0; i < parts.length; i++) this.rtc.bank[0][i] = parts[i];
  }

  beepHz() {
    if (!this.buzzerOn) return 0;
    const divisor = this.buzzerLo | (this.buzzerHi << 8);
    if (!divisor) return 0;
    return 19660000 / 64 / divisor;
  }

  framebuffer(target) {
    const rows = this.lcdRows || 64;
    const out = target && target.length === 480 * rows ? target : new Uint8Array(480 * rows);
    out.fill(0);
    if (!this.lcdOn) return out;
    const base = (this.lcdBase << 9) & 0xfffff;
    const slot = this.win[base >>> 17];
    if (!slot || slot.type !== "ram") return out;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < 60; x++) {
        let data = this.read8(base + y * 64 + x);
        const pixel = y * 480 + x * 8;
        for (let bit = 0; bit < 8; bit++) {
          out[pixel + bit] = data & 0x80 ? 1 : 0;
          data <<= 1;
        }
      }
    }
    return out;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn();
  }
}

function newUart() {
  return {
    state: "mode",
    syncLeft: 0,
    mode: 0,
    cmd: 0,
    rx: [],
    tx: [],
    holding: false,
    txEmpty: true,
    txRdyLatched: false,
    rxRdy: false,
    cts: true,
    dsr: true,
    baud: 9600,
    txBusyUntil: null,
    errors: 0,
  };
}

function newRtc() {
  return {
    mode: 0x08,
    test: 0,
    reset: 0,
    manual: false,
    bank: [new Uint8Array(16), new Uint8Array(16), new Uint8Array(16), new Uint8Array(16)],
  };
}

export { CPU_HZ };
