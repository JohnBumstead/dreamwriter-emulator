// NEC V20 real-mode core (8086 plus the 80186 additions the DreamWriter ROM uses).
// Cycle counts are approximate; keyboard and timer IRQs are scheduled from the same counter.

const PARITY = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let bits = 0;
  for (let b = i; b; b >>= 1) bits ^= b & 1;
  PARITY[i] = bits ^ 1;
}

const SEG_ES = 0;
const SEG_CS = 1;
const SEG_SS = 2;
const SEG_DS = 3;

export class V20 {
  constructor(bus) {
    this.bus = bus;
    this.r = new Uint16Array(8);
    this.s = new Uint16Array(4);
    this.ip = 0;
    this.cycles = 0;
    this.halted = false;
    this.fault = null;
    this.irqDelay = 0;
    this.segOvr = -1;
    this.rep = 0;
    this.instStart = 0;
    this.trace = [];
    this.cf = false;
    this.pf = false;
    this.af = false;
    this.zf = false;
    this.sf = false;
    this.tf = false;
    this.iflag = false;
    this.df = false;
    this.of = false;
    this.reset();
  }

  reset() {
    this.r.fill(0);
    this.s.fill(0);
    this.s[SEG_CS] = 0xffff;
    this.ip = 0;
    this.cycles = 0;
    this.halted = false;
    this.fault = null;
    this.irqDelay = 0;
    this.nmiPending = false;
    this.segOvr = -1;
    this.rep = 0;
    this.cf = false;
    this.pf = false;
    this.af = false;
    this.zf = false;
    this.sf = false;
    this.tf = false;
    this.iflag = false;
    this.df = false;
    this.of = false;
  }

  get flags() {
    return (
      (this.cf ? 1 : 0) |
      2 |
      (this.pf ? 4 : 0) |
      (this.af ? 0x10 : 0) |
      (this.zf ? 0x40 : 0) |
      (this.sf ? 0x80 : 0) |
      (this.tf ? 0x100 : 0) |
      (this.iflag ? 0x200 : 0) |
      (this.df ? 0x400 : 0) |
      (this.of ? 0x800 : 0)
    );
  }

  set flags(v) {
    this.cf = !!(v & 1);
    this.pf = !!(v & 4);
    this.af = !!(v & 0x10);
    this.zf = !!(v & 0x40);
    this.sf = !!(v & 0x80);
    this.tf = !!(v & 0x100);
    this.iflag = !!(v & 0x200);
    this.df = !!(v & 0x400);
    this.of = !!(v & 0x800);
  }

  snapshot() {
    return {
      r: Array.from(this.r),
      s: Array.from(this.s),
      ip: this.ip,
      cycles: this.cycles,
      halted: this.halted,
      flags: this.flags,
      irqDelay: this.irqDelay,
    };
  }

  restore(state) {
    this.r.set(state.r);
    this.s.set(state.s);
    this.ip = state.ip;
    this.cycles = state.cycles || 0;
    this.halted = !!state.halted;
    this.flags = state.flags;
    this.irqDelay = state.irqDelay || 0;
    this.fault = null;
  }

  phys(seg, off) {
    return ((seg << 4) + (off & 0xffff)) & 0xfffff;
  }

  read8(addr) {
    return this.bus.read8(addr & 0xfffff);
  }

  read16(addr) {
    addr &= 0xfffff;
    return this.read8(addr) | (this.read8(addr + 1) << 8);
  }

  write8(addr, value) {
    this.bus.write8(addr & 0xfffff, value & 0xff);
  }

  write16(addr, value) {
    addr &= 0xfffff;
    this.write8(addr, value);
    this.write8(addr + 1, value >> 8);
  }

  fetch8() {
    const value = this.read8(this.phys(this.s[SEG_CS], this.ip));
    this.ip = (this.ip + 1) & 0xffff;
    return value;
  }

  fetch8s() {
    const value = this.fetch8();
    return value & 0x80 ? value - 256 : value;
  }

  fetch16() {
    const value = this.fetch8() | (this.fetch8() << 8);
    return value & 0xffff;
  }

  fetch16s() {
    const value = this.fetch16();
    return value & 0x8000 ? value - 65536 : value;
  }

  reg8(index) {
    const word = this.r[index & 3];
    return index & 4 ? (word >> 8) & 0xff : word & 0xff;
  }

  setReg8(index, value) {
    value &= 0xff;
    const ri = index & 3;
    if (index & 4) this.r[ri] = (this.r[ri] & 0x00ff) | (value << 8);
    else this.r[ri] = (this.r[ri] & 0xff00) | value;
  }

  push16(value) {
    this.r[4] = (this.r[4] - 2) & 0xffff;
    this.write16(this.phys(this.s[SEG_SS], this.r[4]), value);
  }

  pop16() {
    const value = this.read16(this.phys(this.s[SEG_SS], this.r[4]));
    this.r[4] = (this.r[4] + 2) & 0xffff;
    return value;
  }

  setLogic8(value) {
    this.cf = false;
    this.of = false;
    this.zf = (value & 0xff) === 0;
    this.sf = !!(value & 0x80);
    this.pf = !!PARITY[value & 0xff];
  }

  setLogic16(value) {
    this.cf = false;
    this.of = false;
    this.zf = (value & 0xffff) === 0;
    this.sf = !!(value & 0x8000);
    this.pf = !!PARITY[value & 0xff];
  }

  setSZP8(value) {
    this.zf = (value & 0xff) === 0;
    this.sf = !!(value & 0x80);
    this.pf = !!PARITY[value & 0xff];
  }

  setSZP16(value) {
    this.zf = (value & 0xffff) === 0;
    this.sf = !!(value & 0x8000);
    this.pf = !!PARITY[value & 0xff];
  }

  add8(a, b, carry = 0) {
    const sum = (a & 0xff) + (b & 0xff) + carry;
    const result = sum & 0xff;
    this.cf = sum > 0xff;
    this.af = ((a ^ b ^ result) & 0x10) !== 0;
    this.of = ((~(a ^ b) & (a ^ result)) & 0x80) !== 0;
    this.setSZP8(result);
    return result;
  }

  add16(a, b, carry = 0) {
    const sum = (a & 0xffff) + (b & 0xffff) + carry;
    const result = sum & 0xffff;
    this.cf = sum > 0xffff;
    this.af = ((a ^ b ^ result) & 0x10) !== 0;
    this.of = ((~(a ^ b) & (a ^ result)) & 0x8000) !== 0;
    this.setSZP16(result);
    return result;
  }

  sub8(a, b, carry = 0) {
    const diff = (a & 0xff) - (b & 0xff) - carry;
    const result = diff & 0xff;
    this.cf = diff < 0;
    this.af = ((a ^ b ^ result) & 0x10) !== 0;
    this.of = (((a ^ b) & (a ^ result)) & 0x80) !== 0;
    this.setSZP8(result);
    return result;
  }

  sub16(a, b, carry = 0) {
    const diff = (a & 0xffff) - (b & 0xffff) - carry;
    const result = diff & 0xffff;
    this.cf = diff < 0;
    this.af = ((a ^ b ^ result) & 0x10) !== 0;
    this.of = (((a ^ b) & (a ^ result)) & 0x8000) !== 0;
    this.setSZP16(result);
    return result;
  }

  logic8(op, a, b) {
    a &= 0xff;
    b &= 0xff;
    let result = 0;
    if (op === 1) result = a | b;
    else if (op === 4) result = a & b;
    else if (op === 6) result = a ^ b;
    this.setLogic8(result);
    this.af = false;
    return result;
  }

  logic16(op, a, b) {
    a &= 0xffff;
    b &= 0xffff;
    let result = 0;
    if (op === 1) result = a | b;
    else if (op === 4) result = a & b;
    else if (op === 6) result = a ^ b;
    this.setLogic16(result);
    this.af = false;
    return result;
  }

  alu8(op, a, b) {
    const carry = this.cf ? 1 : 0;
    if (op === 0) return this.add8(a, b, 0);
    if (op === 2) return this.add8(a, b, carry);
    if (op === 3) return this.sub8(a, b, carry);
    if (op === 5) return this.sub8(a, b, 0);
    if (op === 7) {
      this.sub8(a, b, 0);
      return a;
    }
    return this.logic8(op, a, b);
  }

  alu16(op, a, b) {
    const carry = this.cf ? 1 : 0;
    if (op === 0) return this.add16(a, b, 0);
    if (op === 2) return this.add16(a, b, carry);
    if (op === 3) return this.sub16(a, b, carry);
    if (op === 5) return this.sub16(a, b, 0);
    if (op === 7) {
      this.sub16(a, b, 0);
      return a;
    }
    return this.logic16(op, a, b);
  }

  modrm() {
    const byte = this.fetch8();
    return { mod: byte >> 6, reg: (byte >> 3) & 7, rm: byte & 7 };
  }

  effective(mod, rm) {
    if (mod === 3) return { reg: true, index: rm };
    let base = 0;
    let seg = SEG_DS;
    let disp = 0;
    if (mod === 1) disp = this.fetch8s();
    else if (mod === 2) disp = this.fetch16s();
    switch (rm) {
      case 0:
        base = this.r[3] + this.r[6];
        break;
      case 1:
        base = this.r[3] + this.r[7];
        break;
      case 2:
        base = this.r[5] + this.r[6];
        seg = SEG_SS;
        break;
      case 3:
        base = this.r[5] + this.r[7];
        seg = SEG_SS;
        break;
      case 4:
        base = this.r[6];
        break;
      case 5:
        base = this.r[7];
        break;
      case 6:
        if (mod === 0) {
          base = this.fetch16();
          disp = 0;
        } else {
          base = this.r[5];
          seg = SEG_SS;
        }
        break;
      default:
        base = this.r[3];
        break;
    }
    if (this.segOvr >= 0) seg = this.segOvr;
    const off = (base + disp) & 0xffff;
    return { reg: false, off, addr: this.phys(this.s[seg], off) };
  }

  readRM8(ea) {
    return ea.reg ? this.reg8(ea.index) : this.read8(ea.addr);
  }

  readRM16(ea) {
    return ea.reg ? this.r[ea.index] : this.read16(ea.addr);
  }

  writeRM8(ea, value) {
    if (ea.reg) this.setReg8(ea.index, value);
    else this.write8(ea.addr, value);
  }

  writeRM16(ea, value) {
    if (ea.reg) this.r[ea.index] = value & 0xffff;
    else this.write16(ea.addr, value);
  }

  condition(code) {
    switch (code & 0xf) {
      case 0:
        return this.of;
      case 1:
        return !this.of;
      case 2:
        return this.cf;
      case 3:
        return !this.cf;
      case 4:
        return this.zf;
      case 5:
        return !this.zf;
      case 6:
        return this.cf || this.zf;
      case 7:
        return !this.cf && !this.zf;
      case 8:
        return this.sf;
      case 9:
        return !this.sf;
      case 0xa:
        return this.pf;
      case 0xb:
        return !this.pf;
      case 0xc:
        return this.sf !== this.of;
      case 0xd:
        return this.sf === this.of;
      case 0xe:
        return this.zf || this.sf !== this.of;
      default:
        return !this.zf && this.sf === this.of;
    }
  }

  doIntr(vector) {
    const pushed = (this.flags & 0x0fd5) | 0xf002;
    this.iflag = false;
    this.tf = false;
    this.halted = false;
    this.irqDelay = 0;
    this.push16(pushed);
    this.push16(this.s[SEG_CS]);
    this.push16(this.ip);
    const addr = (vector & 0xff) * 4;
    this.ip = this.read16(addr);
    this.s[SEG_CS] = this.read16((addr + 2) & 0xfffff);
    this.cycles += 32;
  }

  shift8(op, value, count) {
    count &= 0x1f;
    value &= 0xff;
    if (!count) return value;
    if (op === 0) {
      for (let i = 0; i < count; i++) {
        const carry = (value >> 7) & 1;
        value = ((value << 1) | carry) & 0xff;
        this.cf = !!carry;
      }
      if (count === 1) this.of = this.cf !== !!(value & 0x80);
      return value;
    }
    if (op === 1) {
      for (let i = 0; i < count; i++) {
        const carry = value & 1;
        value = ((value >> 1) | (carry << 7)) & 0xff;
        this.cf = !!carry;
      }
      if (count === 1) this.of = !!(value & 0x80) !== !!((value >> 6) & 1);
      return value;
    }
    if (op === 2) {
      for (let i = 0; i < count; i++) {
        const carry = this.cf ? 1 : 0;
        this.cf = !!(value & 0x80);
        value = ((value << 1) | carry) & 0xff;
      }
      if (count === 1) this.of = this.cf !== !!(value & 0x80);
      return value;
    }
    if (op === 3) {
      const oldSign = !!(value & 0x80);
      for (let i = 0; i < count; i++) {
        const carry = this.cf ? 1 : 0;
        this.cf = !!(value & 1);
        value = ((value >> 1) | (carry << 7)) & 0xff;
      }
      if (count === 1) this.of = oldSign !== !!(value & 0x80);
      return value;
    }
    if (op === 4 || op === 6) {
      for (let i = 0; i < count; i++) {
        this.cf = !!(value & 0x80);
        value = (value << 1) & 0xff;
      }
      if (count === 1) this.of = this.cf !== !!(value & 0x80);
      this.setSZP8(value);
      return value;
    }
    if (op === 5) {
      const oldSign = !!(value & 0x80);
      for (let i = 0; i < count; i++) {
        this.cf = !!(value & 1);
        value >>= 1;
      }
      if (count === 1) this.of = oldSign;
      this.setSZP8(value);
      return value;
    }
    const sign = value & 0x80;
    for (let i = 0; i < count; i++) {
      this.cf = !!(value & 1);
      value = (value >> 1) | sign;
    }
    if (count === 1) this.of = false;
    this.setSZP8(value);
    return value;
  }

  shift16(op, value, count) {
    count &= 0x1f;
    value &= 0xffff;
    if (!count) return value;
    if (op === 0) {
      for (let i = 0; i < count; i++) {
        const carry = (value >> 15) & 1;
        value = ((value << 1) | carry) & 0xffff;
        this.cf = !!carry;
      }
      if (count === 1) this.of = this.cf !== !!(value & 0x8000);
      return value;
    }
    if (op === 1) {
      for (let i = 0; i < count; i++) {
        const carry = value & 1;
        value = ((value >> 1) | (carry << 15)) & 0xffff;
        this.cf = !!carry;
      }
      if (count === 1) this.of = !!(value & 0x8000) !== !!((value >> 14) & 1);
      return value;
    }
    if (op === 2) {
      for (let i = 0; i < count; i++) {
        const carry = this.cf ? 1 : 0;
        this.cf = !!(value & 0x8000);
        value = ((value << 1) | carry) & 0xffff;
      }
      if (count === 1) this.of = this.cf !== !!(value & 0x8000);
      return value;
    }
    if (op === 3) {
      const oldSign = !!(value & 0x8000);
      for (let i = 0; i < count; i++) {
        const carry = this.cf ? 1 : 0;
        this.cf = !!(value & 1);
        value = ((value >> 1) | (carry << 15)) & 0xffff;
      }
      if (count === 1) this.of = oldSign !== !!(value & 0x8000);
      return value;
    }
    if (op === 4 || op === 6) {
      for (let i = 0; i < count; i++) {
        this.cf = !!(value & 0x8000);
        value = (value << 1) & 0xffff;
      }
      if (count === 1) this.of = this.cf !== !!(value & 0x8000);
      this.setSZP16(value);
      return value;
    }
    if (op === 5) {
      const oldSign = !!(value & 0x8000);
      for (let i = 0; i < count; i++) {
        this.cf = !!(value & 1);
        value = (value >> 1) & 0x7fff;
      }
      if (count === 1) this.of = oldSign;
      this.setSZP16(value);
      return value;
    }
    const sign = value & 0x8000;
    for (let i = 0; i < count; i++) {
      this.cf = !!(value & 1);
      value = ((value >> 1) & 0x7fff) | sign;
    }
    if (count === 1) this.of = false;
    this.setSZP16(value);
    return value;
  }

  mul8(value) {
    const result = (this.r[0] & 0xff) * (value & 0xff);
    this.r[0] = result & 0xffff;
    this.cf = this.of = (result & 0xff00) !== 0;
  }

  imul8(value) {
    const result = (this.reg8(0) << 24 >> 24) * (value << 24 >> 24);
    this.r[0] = result & 0xffff;
    this.cf = this.of = result !== (result << 24 >> 24);
  }

  mul16(value) {
    const result = this.r[0] * (value & 0xffff);
    this.r[0] = result & 0xffff;
    this.r[2] = (result >>> 16) & 0xffff;
    this.cf = this.of = this.r[2] !== 0;
  }

  imul16(value) {
    const result = (this.r[0] << 16 >> 16) * (value << 16 >> 16);
    this.r[0] = result & 0xffff;
    this.r[2] = (result >> 16) & 0xffff;
    this.cf = this.of = result !== (this.r[0] << 16 >> 16);
  }

  div8(value) {
    value &= 0xff;
    if (!value) return this.doIntr(0);
    const quotient = Math.floor(this.r[0] / value);
    if (quotient > 0xff) return this.doIntr(0);
    const remainder = this.r[0] % value;
    this.setReg8(0, quotient);
    this.setReg8(4, remainder);
  }

  idiv8(value) {
    const divisor = value << 24 >> 24;
    if (!divisor) return this.doIntr(0);
    const dividend = this.r[0] << 16 >> 16;
    const quotient = Math.trunc(dividend / divisor);
    if (quotient > 127 || quotient < -128) return this.doIntr(0);
    const remainder = dividend % divisor;
    this.setReg8(0, quotient & 0xff);
    this.setReg8(4, remainder & 0xff);
  }

  div16(value) {
    value &= 0xffff;
    if (!value) return this.doIntr(0);
    const dividend = this.r[2] * 0x10000 + this.r[0];
    const quotient = Math.floor(dividend / value);
    if (quotient > 0xffff) return this.doIntr(0);
    this.r[0] = quotient & 0xffff;
    this.r[2] = dividend % value;
  }

  idiv16(value) {
    const divisor = value << 16 >> 16;
    if (!divisor) return this.doIntr(0);
    const dividend = (this.r[2] << 16) | this.r[0];
    const signed = dividend | 0;
    const quotient = Math.trunc(signed / divisor);
    if (quotient > 32767 || quotient < -32768) return this.doIntr(0);
    this.r[0] = quotient & 0xffff;
    this.r[2] = (signed % divisor) & 0xffff;
  }

  stringInterrupt() {
    if (!this.iflag || this.irqDelay) return false;
    this.bus.poll(this.cycles);
    const vector = this.bus.pendingVector();
    if (vector == null) return false;
    this.ip = this.instStart;
    this.doIntr(vector);
    return true;
  }

  stringStep(kind) {
    const delta = this.df ? -1 : 1;
    const srcSeg = this.segOvr >= 0 ? this.segOvr : SEG_DS;
    const rep = this.rep;
    const compare = kind === "cmps" || kind === "scas";
    do {
      if (rep && this.r[1] === 0) break;
      if (kind === "movs") {
        const width = this._width;
        const src = this.phys(this.s[srcSeg], this.r[6]);
        const dst = this.phys(this.s[SEG_ES], this.r[7]);
        if (width === 2) this.write16(dst, this.read16(src));
        else this.write8(dst, this.read8(src));
        this.r[6] = (this.r[6] + delta * width) & 0xffff;
        this.r[7] = (this.r[7] + delta * width) & 0xffff;
      } else if (kind === "stos") {
        const width = this._width;
        const dst = this.phys(this.s[SEG_ES], this.r[7]);
        if (width === 2) this.write16(dst, this.r[0]);
        else this.write8(dst, this.r[0]);
        this.r[7] = (this.r[7] + delta * width) & 0xffff;
      } else if (kind === "lods") {
        const width = this._width;
        const src = this.phys(this.s[srcSeg], this.r[6]);
        if (width === 2) this.r[0] = this.read16(src);
        else this.setReg8(0, this.read8(src));
        this.r[6] = (this.r[6] + delta * width) & 0xffff;
      } else if (kind === "cmps") {
        const width = this._width;
        const src = this.phys(this.s[srcSeg], this.r[6]);
        const dst = this.phys(this.s[SEG_ES], this.r[7]);
        if (width === 2) this.sub16(this.read16(src), this.read16(dst), 0);
        else this.sub8(this.read8(src), this.read8(dst), 0);
        this.r[6] = (this.r[6] + delta * width) & 0xffff;
        this.r[7] = (this.r[7] + delta * width) & 0xffff;
      } else if (kind === "scas") {
        const width = this._width;
        const dst = this.phys(this.s[SEG_ES], this.r[7]);
        if (width === 2) this.sub16(this.r[0], this.read16(dst), 0);
        else this.sub8(this.r[0] & 0xff, this.read8(dst), 0);
        this.r[7] = (this.r[7] + delta * width) & 0xffff;
      } else if (kind === "ins") {
        const width = this._width;
        const port = this.r[2];
        const dst = this.phys(this.s[SEG_ES], this.r[7]);
        if (width === 2) {
          const value = this.bus.in8(port) | (this.bus.in8((port + 1) & 0xffff) << 8);
          this.write16(dst, value);
        } else this.write8(dst, this.bus.in8(port));
        this.r[7] = (this.r[7] + delta * width) & 0xffff;
      } else if (kind === "outs") {
        const width = this._width;
        const port = this.r[2];
        const src = this.phys(this.s[srcSeg], this.r[6]);
        if (width === 2) {
          const value = this.read16(src);
          this.bus.out8(port, value);
          this.bus.out8((port + 1) & 0xffff, value >> 8);
        } else this.bus.out8(port, this.read8(src));
        this.r[6] = (this.r[6] + delta * width) & 0xffff;
      }
      this.cycles += 8;
      if (!rep) break;
      this.r[1] = (this.r[1] - 1) & 0xffff;
      if (this.r[1] === 0) break;
      if (compare && rep === 1 && !this.zf) break;
      if (compare && rep === 2 && this.zf) break;
      if (this.stringInterrupt()) return;
    } while (rep);
  }

  fail(op, extra = "") {
    const ip = (this.ip - 1) & 0xffff;
    this.fault = `unimplemented ${op.toString(16).padStart(2, "0")}${extra} at ${this.s[SEG_CS].toString(16)}:${ip.toString(16)}`;
    this.halted = true;
  }

  step() {
    if (this.fault) {
      this.cycles += 4;
      return;
    }
    this.bus.uartTick(this.cycles);
    if (this.nmiPending) {
      this.nmiPending = false;
      this.halted = false;
      this.doIntr(2);
      return;
    }
    if (this.halted) {
      const next = this.bus.nextDeadline(this.cycles);
      this.cycles = Math.max(this.cycles + 1, next);
      this.bus.poll(this.cycles);
      if (this.iflag) {
        const vector = this.bus.pendingVector();
        if (vector != null) {
          this.halted = false;
          this.doIntr(vector);
        }
      }
      return;
    }
    if (this.irqDelay) this.irqDelay--;
    else if (this.iflag) {
      this.bus.poll(this.cycles);
      const vector = this.bus.pendingVector();
      if (vector != null) {
        this.doIntr(vector);
        return;
      }
    }
    this.instStart = this.ip;
    this.segOvr = -1;
    this.rep = 0;
    let op = this.fetch8();
    let guard = 0;
    while (guard++ < 8) {
      if (op === 0x26) this.segOvr = SEG_ES;
      else if (op === 0x2e) this.segOvr = SEG_CS;
      else if (op === 0x36) this.segOvr = SEG_SS;
      else if (op === 0x3e) this.segOvr = SEG_DS;
      else if (op === 0xf0) {
        /* LOCK */
      } else if (op === 0xf2) this.rep = 2;
      else if (op === 0xf3) this.rep = 1;
      else break;
      op = this.fetch8();
    }
    this.exec(op);
    this.cycles += 2;
    if (this.tf && !this.fault && !this.halted) this.doIntr(1);
  }

  exec(op) {
    if (op < 0x40 && (op & 7) < 6) {
      const alu = op >> 3;
      const form = op & 7;
      if (form === 4) {
        const imm = this.fetch8();
        const result = this.alu8(alu, this.r[0], imm);
        if (alu !== 7) this.setReg8(0, result);
        return;
      }
      if (form === 5) {
        const imm = this.fetch16();
        const result = this.alu16(alu, this.r[0], imm);
        if (alu !== 7) this.r[0] = result;
        return;
      }
      const mr = this.modrm();
      const ea = this.effective(mr.mod, mr.rm);
      if (form === 0) {
        const result = this.alu8(alu, this.readRM8(ea), this.reg8(mr.reg));
        if (alu !== 7) this.writeRM8(ea, result);
      } else if (form === 1) {
        const result = this.alu16(alu, this.readRM16(ea), this.r[mr.reg]);
        if (alu !== 7) this.writeRM16(ea, result);
      } else if (form === 2) {
        const result = this.alu8(alu, this.reg8(mr.reg), this.readRM8(ea));
        if (alu !== 7) this.setReg8(mr.reg, result);
      } else {
        const result = this.alu16(alu, this.r[mr.reg], this.readRM16(ea));
        if (alu !== 7) this.r[mr.reg] = result;
      }
      return;
    }

    switch (op) {
      case 0x06:
        this.push16(this.s[SEG_ES]);
        return;
      case 0x07:
        this.s[SEG_ES] = this.pop16();
        return;
      case 0x0e:
        this.push16(this.s[SEG_CS]);
        return;
      case 0x0f:
        this.execV20();
        return;
      case 0x16:
        this.push16(this.s[SEG_SS]);
        return;
      case 0x17:
        this.s[SEG_SS] = this.pop16();
        this.irqDelay = 1;
        return;
      case 0x1e:
        this.push16(this.s[SEG_DS]);
        return;
      case 0x1f:
        this.s[SEG_DS] = this.pop16();
        return;
      case 0x27:
        this.daa();
        return;
      case 0x2f:
        this.das();
        return;
      case 0x37:
        this.aaa();
        return;
      case 0x3f:
        this.aas();
        return;
      case 0x60:
        this.pusha();
        return;
      case 0x61:
        this.popa();
        return;
      case 0x62:
        this.bound();
        return;
      case 0x68:
        this.push16(this.fetch16());
        return;
      case 0x69:
        this.imulImm(false);
        return;
      case 0x6a:
        this.push16(this.fetch8s() & 0xffff);
        return;
      case 0x6b:
        this.imulImm(true);
        return;
      case 0x6c:
        this._width = 1;
        this.stringStep("ins");
        return;
      case 0x6d:
        this._width = 2;
        this.stringStep("ins");
        return;
      case 0x6e:
        this._width = 1;
        this.stringStep("outs");
        return;
      case 0x6f:
        this._width = 2;
        this.stringStep("outs");
        return;
      case 0x90:
      case 0x91:
      case 0x92:
      case 0x93:
      case 0x94:
      case 0x95:
      case 0x96:
      case 0x97: {
        const index = op & 7;
        const value = this.r[index];
        this.r[index] = this.r[0];
        this.r[0] = value;
        return;
      }
      case 0x98:
        this.r[0] = (this.r[0] & 0x80 ? this.r[0] | 0xff00 : this.r[0] & 0x00ff);
        return;
      case 0x99:
        this.r[2] = this.r[0] & 0x8000 ? 0xffff : 0;
        return;
      case 0x9a: {
        const off = this.fetch16();
        const seg = this.fetch16();
        this.push16(this.s[SEG_CS]);
        this.push16(this.ip);
        this.ip = off;
        this.s[SEG_CS] = seg;
        return;
      }
      case 0x9b:
        return;
      case 0x9c:
        this.push16((this.flags & 0x0fd5) | 0xf002);
        return;
      case 0x9d:
        this.flags = this.pop16();
        return;
      case 0x9e: {
        const value = this.r[0] >> 8;
        const cf = this.cf;
        this.flags = (this.flags & ~0xd5) | (value & 0xd5);
        return;
      }
      case 0x9f:
        this.setReg8(4, this.flags & 0xff);
        return;
      case 0xa0:
      case 0xa1:
      case 0xa2:
      case 0xa3: {
        const off = this.fetch16();
        const seg = this.segOvr >= 0 ? this.segOvr : SEG_DS;
        const addr = this.phys(this.s[seg], off);
        if (op === 0xa0) this.setReg8(0, this.read8(addr));
        else if (op === 0xa1) this.r[0] = this.read16(addr);
        else if (op === 0xa2) this.write8(addr, this.r[0]);
        else this.write16(addr, this.r[0]);
        return;
      }
      case 0xa4:
        this._width = 1;
        this.stringStep("movs");
        return;
      case 0xa5:
        this._width = 2;
        this.stringStep("movs");
        return;
      case 0xa6:
        this._width = 1;
        this.stringStep("cmps");
        return;
      case 0xa7:
        this._width = 2;
        this.stringStep("cmps");
        return;
      case 0xa8: {
        const imm = this.fetch8();
        this.logic8(4, this.r[0], imm);
        return;
      }
      case 0xa9: {
        const imm = this.fetch16();
        this.logic16(4, this.r[0], imm);
        return;
      }
      case 0xaa:
        this._width = 1;
        this.stringStep("stos");
        return;
      case 0xab:
        this._width = 2;
        this.stringStep("stos");
        return;
      case 0xac:
        this._width = 1;
        this.stringStep("lods");
        return;
      case 0xad:
        this._width = 2;
        this.stringStep("lods");
        return;
      case 0xae:
        this._width = 1;
        this.stringStep("scas");
        return;
      case 0xaf:
        this._width = 2;
        this.stringStep("scas");
        return;
      case 0xc0:
      case 0xc1:
      case 0xd0:
      case 0xd1:
      case 0xd2:
      case 0xd3:
        this.shiftOp(op);
        return;
      case 0xc2: {
        const n = this.fetch16();
        this.ip = this.pop16();
        this.r[4] = (this.r[4] + n) & 0xffff;
        return;
      }
      case 0xc3:
        this.ip = this.pop16();
        return;
      case 0xc4:
      case 0xc5: {
        const mr = this.modrm();
        const ea = this.effective(mr.mod, mr.rm);
        if (ea.reg) return this.fail(op);
        this.r[mr.reg] = this.read16(ea.addr);
        this.s[op === 0xc4 ? SEG_ES : SEG_DS] = this.read16(ea.addr + 2);
        return;
      }
      case 0xc6:
      case 0xc7: {
        const mr = this.modrm();
        const ea = this.effective(mr.mod, mr.rm);
        if (op === 0xc6) this.writeRM8(ea, this.fetch8());
        else this.writeRM16(ea, this.fetch16());
        return;
      }
      case 0xc8:
        this.enter();
        return;
      case 0xc9:
        this.r[4] = this.r[5];
        this.r[5] = this.pop16();
        return;
      case 0xca: {
        const n = this.fetch16();
        this.ip = this.pop16();
        this.s[SEG_CS] = this.pop16();
        this.r[4] = (this.r[4] + n) & 0xffff;
        return;
      }
      case 0xcb:
        this.ip = this.pop16();
        this.s[SEG_CS] = this.pop16();
        return;
      case 0xcc:
        this.doIntr(3);
        return;
      case 0xcd:
        this.doIntr(this.fetch8());
        return;
      case 0xce:
        if (this.of) this.doIntr(4);
        return;
      case 0xcf:
        this.ip = this.pop16();
        this.s[SEG_CS] = this.pop16();
        this.flags = this.pop16();
        return;
      case 0xd4: {
        const base = this.fetch8() || 10;
        const al = this.r[0] & 0xff;
        this.setReg8(4, Math.floor(al / base));
        this.setReg8(0, al % base);
        this.setLogic8(this.r[0]);
        return;
      }
      case 0xd5: {
        const base = this.fetch8() || 10;
        const al = ((this.r[0] & 0xff) + ((this.r[0] >> 8) & 0xff) * base) & 0xff;
        this.r[0] = al;
        this.setLogic8(al);
        return;
      }
      case 0xd6:
        this.setReg8(0, this.cf ? 0xff : 0);
        return;
      case 0xd7: {
        const seg = this.segOvr >= 0 ? this.segOvr : SEG_DS;
        const addr = this.phys(this.s[seg], (this.r[3] + (this.r[0] & 0xff)) & 0xffff);
        this.setReg8(0, this.read8(addr));
        return;
      }
      case 0xe0:
      case 0xe1:
      case 0xe2:
      case 0xe3: {
        const rel = this.fetch8s();
        this.r[1] = op === 0xe3 ? this.r[1] : (this.r[1] - 1) & 0xffff;
        let take = false;
        if (op === 0xe2) take = this.r[1] !== 0;
        else if (op === 0xe1) take = this.r[1] !== 0 && this.zf;
        else if (op === 0xe0) take = this.r[1] !== 0 && !this.zf;
        else take = this.r[1] === 0;
        if (take) this.ip = (this.ip + rel) & 0xffff;
        return;
      }
      case 0xe4:
        this.setReg8(0, this.bus.in8(this.fetch8()));
        return;
      case 0xe5: {
        const port = this.fetch8();
        this.r[0] = this.bus.in8(port) | (this.bus.in8((port + 1) & 0xffff) << 8);
        return;
      }
      case 0xe6:
        this.bus.out8(this.fetch8(), this.r[0]);
        return;
      case 0xe7: {
        const port = this.fetch8();
        this.bus.out8(port, this.r[0]);
        this.bus.out8((port + 1) & 0xffff, this.r[0] >> 8);
        return;
      }
      case 0xe8: {
        const rel = this.fetch16s();
        this.push16(this.ip);
        this.ip = (this.ip + rel) & 0xffff;
        return;
      }
      case 0xe9: {
        const rel = this.fetch16s();
        this.ip = (this.ip + rel) & 0xffff;
        return;
      }
      case 0xea: {
        const off = this.fetch16();
        const seg = this.fetch16();
        this.ip = off;
        this.s[SEG_CS] = seg;
        return;
      }
      case 0xeb: {
        const rel = this.fetch8s();
        this.ip = (this.ip + rel) & 0xffff;
        return;
      }
      case 0xec:
        this.setReg8(0, this.bus.in8(this.r[2]));
        return;
      case 0xed:
        this.r[0] = this.bus.in8(this.r[2]) | (this.bus.in8((this.r[2] + 1) & 0xffff) << 8);
        return;
      case 0xee:
        this.bus.out8(this.r[2], this.r[0]);
        return;
      case 0xef:
        this.bus.out8(this.r[2], this.r[0]);
        this.bus.out8((this.r[2] + 1) & 0xffff, this.r[0] >> 8);
        return;
      case 0xf4:
        this.halted = true;
        return;
      case 0xf5:
        this.cf = !this.cf;
        return;
      case 0xf6:
      case 0xf7:
        this.groupF6(op === 0xf7);
        return;
      case 0xf8:
        this.cf = false;
        return;
      case 0xf9:
        this.cf = true;
        return;
      case 0xfa:
        this.iflag = false;
        return;
      case 0xfb:
        this.iflag = true;
        this.irqDelay = 1;
        return;
      case 0xfc:
        this.df = false;
        return;
      case 0xfd:
        this.df = true;
        return;
      case 0xfe:
      case 0xff:
        this.groupFE(op === 0xff);
        return;
      default:
        break;
    }

    if (op >= 0x40 && op <= 0x47) {
      const index = op & 7;
      const cf = this.cf;
      this.r[index] = this.add16(this.r[index], 1, 0);
      this.cf = cf;
      return;
    }
    if (op >= 0x48 && op <= 0x4f) {
      const index = op & 7;
      const cf = this.cf;
      this.r[index] = this.sub16(this.r[index], 1, 0);
      this.cf = cf;
      return;
    }
    if (op >= 0x50 && op <= 0x57) {
      const index = op & 7;
      const value = this.r[index];
      this.push16(value);
      return;
    }
    if (op >= 0x58 && op <= 0x5f) {
      const index = op & 7;
      const value = this.pop16();
      this.r[index] = value;
      return;
    }
    if (op >= 0x70 && op <= 0x7f) {
      const rel = this.fetch8s();
      if (this.condition(op & 0xf)) this.ip = (this.ip + rel) & 0xffff;
      return;
    }
    if (op >= 0x80 && op <= 0x83) {
      this.group80(op);
      return;
    }
    if (op === 0x84 || op === 0x85 || op === 0x86 || op === 0x87) {
      const mr = this.modrm();
      const ea = this.effective(mr.mod, mr.rm);
      if (op === 0x84) this.logic8(4, this.readRM8(ea), this.reg8(mr.reg));
      else if (op === 0x85) this.logic16(4, this.readRM16(ea), this.r[mr.reg]);
      else if (op === 0x86) {
        const value = this.readRM8(ea);
        this.writeRM8(ea, this.reg8(mr.reg));
        this.setReg8(mr.reg, value);
      } else {
        const value = this.readRM16(ea);
        this.writeRM16(ea, this.r[mr.reg]);
        this.r[mr.reg] = value;
      }
      return;
    }
    if (op >= 0x88 && op <= 0x8b) {
      const mr = this.modrm();
      const ea = this.effective(mr.mod, mr.rm);
      if (op === 0x88) this.writeRM8(ea, this.reg8(mr.reg));
      else if (op === 0x89) this.writeRM16(ea, this.r[mr.reg]);
      else if (op === 0x8a) this.setReg8(mr.reg, this.readRM8(ea));
      else this.r[mr.reg] = this.readRM16(ea);
      return;
    }
    if (op === 0x8c || op === 0x8e) {
      const mr = this.modrm();
      const ea = this.effective(mr.mod, mr.rm);
      const seg = mr.reg & 3;
      if (op === 0x8c) this.writeRM16(ea, this.s[seg]);
      else {
        const value = this.readRM16(ea);
        this.s[seg] = value;
        if (seg === SEG_SS) this.irqDelay = 1;
      }
      return;
    }
    if (op === 0x8d) {
      const mr = this.modrm();
      const ea = this.effective(mr.mod, mr.rm);
      if (!ea.reg) this.r[mr.reg] = ea.off & 0xffff;
      return;
    }
    if (op === 0x8f) {
      const mr = this.modrm();
      const ea = this.effective(mr.mod, mr.rm);
      const value = this.pop16();
      this.writeRM16(ea, value);
      return;
    }
    if (op >= 0xb0 && op <= 0xb7) {
      this.setReg8(op & 7, this.fetch8());
      return;
    }
    if (op >= 0xb8 && op <= 0xbf) {
      this.r[op & 7] = this.fetch16();
      return;
    }
    if (op >= 0xd8 && op <= 0xdf) {
      const mr = this.modrm();
      this.effective(mr.mod, mr.rm);
      return;
    }
    if (op === 0xf1) {
      this.doIntr(1);
      return;
    }
    this.fail(op);
  }

  group80(op) {
    const mr = this.modrm();
    const ea = this.effective(mr.mod, mr.rm);
    const wide = op === 0x81 || op === 0x83;
    let imm;
    if (op === 0x81) imm = this.fetch16();
    else {
      imm = this.fetch8();
      if (op === 0x83 && imm & 0x80) imm |= 0xff00;
    }
    if (!wide) {
      const result = this.alu8(mr.reg, this.readRM8(ea), imm);
      if (mr.reg !== 7) this.writeRM8(ea, result);
    } else {
      const result = this.alu16(mr.reg, this.readRM16(ea), imm);
      if (mr.reg !== 7) this.writeRM16(ea, result);
    }
  }

  groupF6(wide) {
    const mr = this.modrm();
    const ea = this.effective(mr.mod, mr.rm);
    const kind = mr.reg;
    if (!wide) {
      if (kind === 0 || kind === 1) {
        this.logic8(4, this.readRM8(ea), this.fetch8());
        return;
      }
      const value = this.readRM8(ea);
      if (kind === 2) this.writeRM8(ea, (~value) & 0xff);
      else if (kind === 3) this.writeRM8(ea, this.sub8(0, value, 0));
      else if (kind === 4) this.mul8(value);
      else if (kind === 5) this.imul8(value);
      else if (kind === 6) this.div8(value);
      else if (kind === 7) this.idiv8(value);
      return;
    }
    if (kind === 0 || kind === 1) {
      this.logic16(4, this.readRM16(ea), this.fetch16());
      return;
    }
    const value = this.readRM16(ea);
    if (kind === 2) this.writeRM16(ea, (~value) & 0xffff);
    else if (kind === 3) {
      const cf = value !== 0;
      const result = this.sub16(0, value, 0);
      this.cf = cf;
      this.writeRM16(ea, result);
    } else if (kind === 4) this.mul16(value);
    else if (kind === 5) this.imul16(value);
    else if (kind === 6) this.div16(value);
    else if (kind === 7) this.idiv16(value);
  }

  groupFE(wide) {
    const mr = this.modrm();
    const ea = this.effective(mr.mod, mr.rm);
    const kind = mr.reg;
    if (!wide) {
      const cf = this.cf;
      const value = this.readRM8(ea);
      if (kind === 0) this.writeRM8(ea, this.add8(value, 1, 0));
      else if (kind === 1) this.writeRM8(ea, this.sub8(value, 1, 0));
      else this.fail(0xfe, `/${kind}`);
      this.cf = cf;
      return;
    }
    if (kind === 0 || kind === 1) {
      const cf = this.cf;
      const value = this.readRM16(ea);
      if (kind === 0) this.writeRM16(ea, this.add16(value, 1, 0));
      else this.writeRM16(ea, this.sub16(value, 1, 0));
      this.cf = cf;
      return;
    }
    if (kind === 2) {
      const next = this.readRM16(ea);
      this.push16(this.ip);
      this.ip = next;
      return;
    }
    if (kind === 3) {
      if (ea.reg) return this.fail(0xff, "/3");
      const off = this.read16(ea.addr);
      const seg = this.read16(ea.addr + 2);
      this.push16(this.s[SEG_CS]);
      this.push16(this.ip);
      this.ip = off;
      this.s[SEG_CS] = seg;
      return;
    }
    if (kind === 4) {
      this.ip = this.readRM16(ea);
      return;
    }
    if (kind === 5) {
      if (ea.reg) return this.fail(0xff, "/5");
      const off = this.read16(ea.addr);
      const seg = this.read16(ea.addr + 2);
      this.ip = off;
      this.s[SEG_CS] = seg;
      return;
    }
    if (kind === 6) {
      this.push16(this.readRM16(ea));
      return;
    }
    this.fail(0xff, `/${kind}`);
  }

  shiftOp(op) {
    const mr = this.modrm();
    const ea = this.effective(mr.mod, mr.rm);
    const wide = op === 0xc1 || op === 0xd1 || op === 0xd3;
    let count = 1;
    if (op === 0xc0 || op === 0xc1) count = this.fetch8();
    else if (op === 0xd2 || op === 0xd3) count = this.r[1] & 0xff;
    if (wide) this.writeRM16(ea, this.shift16(mr.reg, this.readRM16(ea), count));
    else this.writeRM8(ea, this.shift8(mr.reg, this.readRM8(ea), count));
  }

  pusha() {
    const sp = this.r[4];
    this.push16(this.r[0]);
    this.push16(this.r[1]);
    this.push16(this.r[2]);
    this.push16(this.r[3]);
    this.push16(sp);
    this.push16(this.r[5]);
    this.push16(this.r[6]);
    this.push16(this.r[7]);
  }

  popa() {
    this.r[7] = this.pop16();
    this.r[6] = this.pop16();
    this.r[5] = this.pop16();
    this.pop16();
    this.r[3] = this.pop16();
    this.r[2] = this.pop16();
    this.r[1] = this.pop16();
    this.r[0] = this.pop16();
  }

  bound() {
    const mr = this.modrm();
    const ea = this.effective(mr.mod, mr.rm);
    if (ea.reg) return this.fail(0x62);
    const index = this.r[mr.reg] << 16 >> 16;
    const low = this.read16(ea.addr) << 16 >> 16;
    const high = this.read16(ea.addr + 2) << 16 >> 16;
    if (index < low || index > high) this.doIntr(5);
  }

  imulImm(byteImm) {
    const mr = this.modrm();
    const ea = this.effective(mr.mod, mr.rm);
    const src = this.readRM16(ea) << 16 >> 16;
    const imm = byteImm ? this.fetch8s() : this.fetch16s();
    const result = src * imm;
    this.r[mr.reg] = result & 0xffff;
    this.cf = this.of = result !== (result << 16 >> 16);
    this.setSZP16(this.r[mr.reg]);
  }

  enter() {
    const size = this.fetch16();
    const level = this.fetch8() & 0x1f;
    this.push16(this.r[5]);
    const frame = this.r[4];
    if (level > 0) {
      for (let i = 1; i < level; i++) {
        this.r[5] = (this.r[5] - 2) & 0xffff;
        this.push16(this.read16(this.phys(this.s[SEG_SS], this.r[5])));
      }
      this.push16(frame);
    }
    this.r[5] = frame;
    this.r[4] = (this.r[5] - size) & 0xffff;
  }

  daa() {
    let al = this.r[0] & 0xff;
    const old = al;
    let cf = this.cf;
    if ((al & 0x0f) > 9 || this.af) {
      al = (al + 6) & 0xff;
      this.af = true;
      if (old + 6 > 0xff) cf = true;
    } else this.af = false;
    if (old > 0x99 || this.cf) {
      al = (al + 0x60) & 0xff;
      cf = true;
    }
    this.setReg8(0, al);
    this.cf = cf;
    this.setSZP8(al);
  }

  das() {
    let al = this.r[0] & 0xff;
    const old = al;
    let cf = this.cf;
    if ((al & 0x0f) > 9 || this.af) {
      al = (al - 6) & 0xff;
      this.af = true;
      if (old < 6) cf = true;
    } else this.af = false;
    if (old > 0x99 || this.cf) {
      al = (al - 0x60) & 0xff;
      cf = true;
    }
    this.setReg8(0, al);
    this.cf = cf;
    this.setSZP8(al);
  }

  aaa() {
    if ((this.r[0] & 0x0f) > 9 || this.af) {
      this.r[0] = (this.r[0] + 0x106) & 0xffff;
      this.af = true;
      this.cf = true;
    } else {
      this.af = false;
      this.cf = false;
    }
    this.setReg8(0, this.r[0] & 0x0f);
  }

  aas() {
    if ((this.r[0] & 0x0f) > 9 || this.af) {
      this.r[0] = (this.r[0] - 6) & 0xffff;
      this.setReg8(4, ((this.r[0] >> 8) - 1) & 0xff);
      this.af = true;
      this.cf = true;
    } else {
      this.af = false;
      this.cf = false;
    }
    this.setReg8(0, this.r[0] & 0x0f);
  }

  execV20() {
    const ext = this.fetch8();
    // Bit-field and BCD instructions are implemented when the ROM actually
    // reaches them. Unknown 0F opcodes stop the core with a precise address.
    if (ext === 0x10 || ext === 0x11 || ext === 0x12 || ext === 0x13 ||
        ext === 0x14 || ext === 0x15 || ext === 0x16 || ext === 0x17 ||
        ext === 0x18 || ext === 0x19 || ext === 0x1a || ext === 0x1b ||
        ext === 0x1c || ext === 0x1d || ext === 0x1e || ext === 0x1f) {
      this.bitOp(ext);
      return;
    }
    if (ext === 0x20 || ext === 0x22 || ext === 0x26) {
      this.bcdString(ext);
      return;
    }
    if (ext === 0x28 || ext === 0x2a) {
      this.nibbleRotate(ext === 0x2a);
      return;
    }
    this.fail(0x0f, ` ${ext.toString(16).padStart(2, "0")}`);
  }

  bitOp(ext) {
    const mr = this.modrm();
    const ea = this.effective(mr.mod, mr.rm);
    const wide = !!(ext & 1);
    const group = ext & 0x18;
    const cl = this.r[1] & (wide ? 15 : 7);
    const value = wide ? this.readRM16(ea) : this.readRM8(ea);
    const mask = 1 << cl;
    this.zf = (value & mask) === 0;
    if (group === 0) return;
    let next = value;
    if (group === 0x08) next = value & ~mask;
    else if (group === 0x10) next = value | mask;
    else next = value ^ mask;
    if (wide) this.writeRM16(ea, next);
    else this.writeRM8(ea, next);
  }

  bcdString(ext) {
    // ADD4S / SUB4S / CMP4S. CL is the number of BCD digits.
    let digits = (this.r[1] & 0xff) || 1;
    let carry = 0;
    while (digits > 0) {
      const src = this.read8(this.phys(this.segOvr >= 0 ? this.segOvr : SEG_DS, this.r[6]));
      const dstAddr = this.phys(this.s[SEG_ES], this.r[7]);
      const dst = this.read8(dstAddr);
      const a = dst & 0x0f;
      const b = src & 0x0f;
      let low = ext === 0x20 ? a + b + carry : a - b - carry;
      carry = 0;
      if (ext === 0x20) {
        if (low > 9) {
          low -= 10;
          carry = 1;
        }
      } else if (low < 0) {
        low += 10;
        carry = 1;
      }
      if (ext !== 0x26) this.write8(dstAddr, (dst & 0xf0) | (low & 0x0f));
      this.r[6] = (this.r[6] + (this.df ? -1 : 1)) & 0xffff;
      this.r[7] = (this.r[7] + (this.df ? -1 : 1)) & 0xffff;
      digits--;
      this.zf = low === 0 && (digits === (this.r[1] & 0xff) - 1 ? this.zf : this.zf);
    }
    this.cf = !!carry;
    this.zf = !carry;
  }

  nibbleRotate(right) {
    const mr = this.modrm();
    const ea = this.effective(mr.mod, mr.rm);
    const value = this.readRM8(ea);
    const al = this.r[0] & 0xff;
    if (!right) {
      this.setReg8(0, (al & 0xf0) | (value & 0x0f));
      this.writeRM8(ea, ((value >> 4) & 0x0f) | ((al & 0x0f) << 4));
    } else {
      this.setReg8(0, (al & 0xf0) | ((value >> 4) & 0x0f));
      this.writeRM8(ea, ((value << 4) & 0xf0) | (al & 0x0f));
    }
  }
}
