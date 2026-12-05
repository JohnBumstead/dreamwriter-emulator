// DreamWriter 325 matrix, from the Nakajima wiring (active high).
// Host arrow keys are the cursor cluster: Left/Right/Up/Down.

export const KEYS = [
  { id: "lshift", name: "Left Shift", host: "ShiftLeft", label: "Left Shift", row: 0, bit: 0x01, group: "mods" },
  { id: "rshift", name: "Right Shift", host: "ShiftRight", label: "Right Shift", row: 0, bit: 0x02, group: "mods" },
  { id: "left", name: "LEFT", host: "ArrowLeft", label: "←", row: 0, bit: 0x08, group: "cursor" },
  { id: "enter", name: "ENTER", host: "Enter", label: "Enter", row: 0, bit: 0x10, group: "action" },
  { id: "alt", name: "ALT", host: "AltLeft", label: "Alt", row: 1, bit: 0x01, group: "mods" },
  { id: "grave", name: "`", host: "Backquote", label: "`", row: 1, bit: 0x02, group: "symbol" },
  { id: "can", name: "CAN", host: "Escape", label: "Esc", row: 1, bit: 0x04, group: "action" },
  { id: "space", name: "SPACE", host: "Space", label: "Space", row: 1, bit: 0x08, group: "action" },
  { id: "5", name: "5", host: "Digit5", label: "5", row: 1, bit: 0x40, group: "digit" },
  { id: "ctrl", name: "CTRL", host: "ControlLeft", label: "Ctrl", row: 2, bit: 0x01, group: "mods" },
  { id: "caps", name: "CAPS", host: "CapsLock", label: "Caps", row: 2, bit: 0x02, group: "action" },
  { id: "1", name: "1", host: "Digit1", label: "1", row: 2, bit: 0x04, group: "digit" },
  { id: "tab", name: "TAB", host: "Tab", label: "Tab", row: 2, bit: 0x08, group: "action" },
  { id: "3", name: "3", host: "Digit3", label: "3", row: 3, bit: 0x01, group: "digit" },
  { id: "2", name: "2", host: "Digit2", label: "2", row: 3, bit: 0x02, group: "digit" },
  { id: "q", name: "Q", host: "KeyQ", label: "Q", row: 3, bit: 0x04, group: "letter" },
  { id: "w", name: "W", host: "KeyW", label: "W", row: 3, bit: 0x08, group: "letter" },
  { id: "e", name: "E", host: "KeyE", label: "E", row: 3, bit: 0x10, group: "letter" },
  { id: "s", name: "S", host: "KeyS", label: "S", row: 3, bit: 0x40, group: "letter" },
  { id: "d", name: "D", host: "KeyD", label: "D", row: 3, bit: 0x80, group: "letter" },
  { id: "4", name: "4", host: "Digit4", label: "4", row: 4, bit: 0x01, group: "digit" },
  { id: "z", name: "Z", host: "KeyZ", label: "Z", row: 4, bit: 0x04, group: "letter" },
  { id: "x", name: "X", host: "KeyX", label: "X", row: 4, bit: 0x08, group: "letter" },
  { id: "a", name: "A", host: "KeyA", label: "A", row: 4, bit: 0x10, group: "letter" },
  { id: "r", name: "R", host: "KeyR", label: "R", row: 4, bit: 0x40, group: "letter" },
  { id: "f", name: "F", host: "KeyF", label: "F", row: 4, bit: 0x80, group: "letter" },
  { id: "b", name: "B", host: "KeyB", label: "B", row: 5, bit: 0x04, group: "letter" },
  { id: "v", name: "V", host: "KeyV", label: "V", row: 5, bit: 0x08, group: "letter" },
  { id: "t", name: "T", host: "KeyT", label: "T", row: 5, bit: 0x10, group: "letter" },
  { id: "y", name: "Y", host: "KeyY", label: "Y", row: 5, bit: 0x20, group: "letter" },
  { id: "g", name: "G", host: "KeyG", label: "G", row: 5, bit: 0x40, group: "letter" },
  { id: "c", name: "C", host: "KeyC", label: "C", row: 5, bit: 0x80, group: "letter" },
  { id: "6", name: "6", host: "Digit6", label: "6", row: 6, bit: 0x01, group: "digit" },
  { id: "down", name: "DOWN", host: "ArrowDown", label: "↓", row: 6, bit: 0x02, group: "cursor" },
  { id: "ins", name: "INS", host: "Insert", label: "Ins", row: 6, bit: 0x04, group: "action" },
  { id: "right", name: "RIGHT", host: "ArrowRight", label: "→", row: 6, bit: 0x08, group: "cursor" },
  { id: "backslash", name: "\\", host: "Backslash", label: "\\", row: 6, bit: 0x10, group: "symbol" },
  { id: "slash", name: "/", host: "Slash", label: "/", row: 6, bit: 0x20, group: "symbol" },
  { id: "h", name: "H", host: "KeyH", label: "H", row: 6, bit: 0x40, group: "letter" },
  { id: "n", name: "N", host: "KeyN", label: "N", row: 6, bit: 0x80, group: "letter" },
  { id: "equal", name: "=", host: "Equal", label: "=", row: 7, bit: 0x01, group: "symbol" },
  { id: "7", name: "7", host: "Digit7", label: "7", row: 7, bit: 0x02, group: "digit" },
  { id: "orgn", name: "ORGN", host: "F1", label: "F1", row: 7, bit: 0x04, group: "menu" },
  { id: "up", name: "UP", host: "ArrowUp", label: "↑", row: 7, bit: 0x08, group: "cursor" },
  { id: "wp", name: "WP", host: "F2", label: "F2", row: 7, bit: 0x10, group: "menu" },
  { id: "u", name: "U", host: "KeyU", label: "U", row: 7, bit: 0x20, group: "letter" },
  { id: "m", name: "M", host: "KeyM", label: "M", row: 7, bit: 0x40, group: "letter" },
  { id: "k", name: "K", host: "KeyK", label: "K", row: 7, bit: 0x80, group: "letter" },
  { id: "8", name: "8", host: "Digit8", label: "8", row: 8, bit: 0x01, group: "digit" },
  { id: "minus", name: "-", host: "Minus", label: "-", row: 8, bit: 0x02, group: "symbol" },
  { id: "rbrack", name: "]", host: "BracketRight", label: "]", row: 8, bit: 0x04, group: "symbol" },
  { id: "lbrack", name: "[", host: "BracketLeft", label: "[", row: 8, bit: 0x08, group: "symbol" },
  { id: "quote", name: "'", host: "Quote", label: "'", row: 8, bit: 0x10, group: "symbol" },
  { id: "i", name: "I", host: "KeyI", label: "I", row: 8, bit: 0x20, group: "letter" },
  { id: "j", name: "J", host: "KeyJ", label: "J", row: 8, bit: 0x40, group: "letter" },
  { id: "comma", name: ",", host: "Comma", label: ",", row: 8, bit: 0x80, group: "symbol" },
  { id: "0", name: "0", host: "Digit0", label: "0", row: 9, bit: 0x01, group: "digit" },
  { id: "9", name: "9", host: "Digit9", label: "9", row: 9, bit: 0x02, group: "digit" },
  { id: "back", name: "BACK", host: "Backspace", label: "Backspace", row: 9, bit: 0x04, group: "action" },
  { id: "p", name: "P", host: "KeyP", label: "P", row: 9, bit: 0x08, group: "letter" },
  { id: "semi", name: ";", host: "Semicolon", label: ";", row: 9, bit: 0x10, group: "symbol" },
  { id: "l", name: "L", host: "KeyL", label: "L", row: 9, bit: 0x20, group: "letter" },
  { id: "o", name: "O", host: "KeyO", label: "O", row: 9, bit: 0x40, group: "letter" },
  { id: "dot", name: ".", host: "Period", label: ".", row: 9, bit: 0x80, group: "symbol" },
];

const BY_HOST = new Map();
for (const key of KEYS) {
  if (!BY_HOST.has(key.host)) BY_HOST.set(key.host, []);
  BY_HOST.get(key.host).push(key);
}

export function keysForCode(code, layout = "qwerty") {
  if (layout === "qwertz") {
    if (code === "KeyY") return [keyById("z")];
    if (code === "KeyZ") return [keyById("y")];
  }
  return BY_HOST.get(code) || [];
}

export function keyById(id) {
  return KEYS.find((key) => key.id === id);
}

// Unshifted and shifted symbol characters, measured from each ROM's editor buffer.
// A blank string means that shift of the key does not produce a printable ASCII character.
const LAYOUT_SYMBOLS = {
  us: {
    grave: ["`", "~"], "1": ["1", "!"], "2": ["2", "@"], "3": ["3", "#"], "4": ["4", "$"],
    "5": ["5", "%"], "6": ["6", "^"], "7": ["7", "&"], "8": ["8", "*"], "9": ["9", "("], "0": ["0", ")"],
    minus: ["-", "_"], equal: ["=", "+"], lbrack: ["[", "{"], rbrack: ["]", "}"],
    backslash: ["\\", "|"], semi: [";", ":"], quote: ["'", "\""], comma: [",", "<"], dot: [".", ">"], slash: ["/", "?"],
  },
  uk: {
    grave: ["#", "~"], "1": ["1", "!"], "2": ["2", "\""], "3": ["3", ""], "4": ["4", "$"],
    "5": ["5", "%"], "6": ["6", "^"], "7": ["7", "&"], "8": ["8", "*"], "9": ["9", "("], "0": ["0", ")"],
    minus: ["-", "_"], equal: ["=", "+"], lbrack: ["[", "{"], rbrack: ["]", "}"],
    backslash: ["\\", "|"], semi: [";", ":"], quote: ["'", "@"], comma: [",", "<"], dot: [".", ">"], slash: ["/", "?"],
  },
  es: {
    grave: ["", ""], "1": ["1", "!"], "2": ["2", "\""], "3": ["3", "#"], "4": ["4", "$"],
    "5": ["5", "%"], "6": ["6", "&"], "7": ["7", "/"], "8": ["8", "("], "9": ["9", ")"], "0": ["0", "="],
    minus: ["'", "?"], equal: ["", ""], lbrack: ["`", "^"], rbrack: ["", "*"],
    backslash: ["", ""], semi: ["", ""], quote: ["", ""], comma: ["", ";"], dot: [".", ":"], slash: ["-", "_"],
  },
  de: {
    grave: ["<", ">"], "1": ["1", "!"], "2": ["2", "\""], "3": ["3", ""], "4": ["4", "$"],
    "5": ["5", "%"], "6": ["6", "&"], "7": ["7", "/"], "8": ["8", "("], "9": ["9", ")"], "0": ["0", "="],
    minus: ["", "?"], equal: ["", "`"], lbrack: ["", ""], rbrack: ["+", "*"],
    backslash: ["#", "'"], semi: ["", ""], quote: ["", ""], comma: [",", ";"], dot: [".", ":"], slash: ["-", "_"],
    y: ["z", "Z"], z: ["y", "Y"],
  },
};

export function normalizeLayout(layout) {
  if (layout === "de" || layout === "qwertz") return "de";
  if (layout === "uk") return "uk";
  if (layout === "es") return "es";
  return "us";
}

const BY_LAYOUT = new Map();
for (const [name, symbols] of Object.entries(LAYOUT_SYMBOLS)) {
  const map = new Map();
  map.set(" ", { id: "space", shift: false });
  map.set("\n", { id: "enter", shift: false });
  map.set("\r", { id: "enter", shift: false });
  map.set("\t", { id: "tab", shift: false });
  for (let i = 0; i < 26; i++) {
    const lower = String.fromCharCode(97 + i);
    const upper = String.fromCharCode(65 + i);
    const swapped = symbols[lower];
    const id = swapped ? lower : lower;
    if (name === "de" && lower === "y") {
      map.set("z", { id: "y", shift: false });
      map.set("Z", { id: "y", shift: true });
      continue;
    }
    if (name === "de" && lower === "z") {
      map.set("y", { id: "z", shift: false });
      map.set("Y", { id: "z", shift: true });
      continue;
    }
    map.set(lower, { id, shift: false });
    map.set(upper, { id, shift: true });
  }
  for (const [id, pair] of Object.entries(symbols)) {
    if (pair[0]) map.set(pair[0], { id, shift: false });
    if (pair[1]) map.set(pair[1], { id, shift: true });
  }
  BY_LAYOUT.set(name, map);
}

export function charToKey(ch, layout = "us") {
  return BY_LAYOUT.get(normalizeLayout(layout)).get(ch) || null;
}

export function symbolLegend(layout, id) {
  const symbols = LAYOUT_SYMBOLS[normalizeLayout(layout)];
  return symbols[id] || null;
}

export function missingAscii(layout) {
  const map = BY_LAYOUT.get(normalizeLayout(layout));
  const missing = [];
  for (let code = 0x20; code <= 0x7e; code++) {
    const ch = String.fromCharCode(code);
    if (!map.has(ch)) missing.push(ch);
  }
  return missing;
}

const HOST_SYMBOL = {
  Backquote: ["`", "~"],
  Digit1: ["1", "!"], Digit2: ["2", "@"], Digit3: ["3", "#"], Digit4: ["4", "$"], Digit5: ["5", "%"],
  Digit6: ["6", "^"], Digit7: ["7", "&"], Digit8: ["8", "*"], Digit9: ["9", "("], Digit0: ["0", ")"],
  Minus: ["-", "_"], Equal: ["=", "+"],
  BracketLeft: ["[", "{"], BracketRight: ["]", "}"], Backslash: ["\\", "|"],
  Semicolon: [";", ":"], Quote: ["'", "\""], Comma: [",", "<"], Period: [".", ">"], Slash: ["/", "?"],
  Space: [" ", " "],
};

export function hostCharacter(event) {
  if (event.ctrlKey || event.altKey || event.metaKey) return null;
  if (event.code.startsWith("Key") && event.code.length === 4) {
    const letter = event.code.slice(3).toLowerCase();
    return event.shiftKey ? letter.toUpperCase() : letter;
  }
  const pair = HOST_SYMBOL[event.code];
  if (!pair) return null;
  return event.shiftKey ? pair[1] : pair[0];
}

// Keycap ink from the NTS 325 photograph. Blue text is the CTRL/calculator color.
// Green text is the ALT color. The bezel strip (STRIP) is separate from the keycaps.
export const LEGENDS = {
  grave: { shift: "~" },
  "1": { shift: "!" },
  "2": { shift: "@" },
  "3": { shift: "#" },
  "4": { shift: "$" },
  "5": { shift: "%" },
  "6": { shift: "^" },
  "7": { shift: "&", blue: "7" },
  "8": { shift: "*", blue: "8" },
  "9": { shift: "(", blue: "9" },
  "0": { shift: ")", blue: "0 ÷" },
  minus: { shift: "–", blue: "M−" },
  equal: { shift: "+", blue: "M+" },
  q: { blue: "SUPER" },
  w: { blue: "SUB" },
  e: { blue: "P END" },
  r: { blue: "R FLUSH" },
  u: { blue: "4" },
  i: { blue: "5" },
  o: { blue: "6" },
  p: { blue: "×" },
  a: { blue: "NEXT" },
  s: { blue: "SEARCH" },
  d: { blue: "REPLACE" },
  g: { blue: "REQ HYP" },
  h: { blue: "SYL HYP" },
  j: { blue: "1" },
  k: { blue: "2" },
  l: { blue: "3" },
  z: { blue: "EXPAND" },
  x: { blue: "XXX" },
  c: { blue: "CENTER" },
  v: { blue: "V LINE" },
  b: { blue: "BOLD" },
  m: { blue: "0" },
  lbrack: { shift: "{", blue: "RM" },
  rbrack: { shift: "}", blue: "SM" },
  semi: { shift: ":" },
  quote: { shift: '"', blue: "√" },
  comma: { shift: "<" },
  dot: { shift: ">", blue: "%" },
  slash: { shift: "?", blue: "+" },
  tab: { blue: "DEC TAB" },
  ins: { blue: "CE" },
  back: { blue: "CA" },
  left: { blue: "EXPRS", alt: "WORD L" },
  right: { blue: "EXPRS", alt: "WORD R" },
  up: { blue: "BEGIN", alt: "PREV P" },
  down: { blue: "END", alt: "NEXT P" },
};

// Bezel under the LCD, left to right, aligned with keys 1 through BACK.
export const STRIP = [
  { id: "1", ctrl: "PITCH", alt: "MARK" },
  { id: "2", ctrl: "LINE SPACE", alt: "COPY" },
  { id: "3", ctrl: "FORMAT", alt: "MOVE" },
  { id: "4", ctrl: "PRINT PAGE", alt: "DELETE" },
  { id: "5", ctrl: "TAB SET", alt: "SPELL TEXT" },
  { id: "6", ctrl: "TAB CLEAR", alt: "SPELL WORD" },
  { id: "7", ctrl: "INDENT", alt: "DICTIONARY" },
  { id: "8", ctrl: "INDENT CLR", alt: "THESAURUS" },
  { id: "9", ctrl: "FRAMING", alt: "REFORMAT" },
  { id: "0", ctrl: "ZOOM", alt: "JUSTIFY" },
  { id: "minus", ctrl: "OVERLAY", alt: "DELETE WORD" },
  { id: "equal", ctrl: "EURO CHAR", alt: "DELETE LINE" },
  { id: "ins", ctrl: "AUTO RET", alt: "INSERT LINE" },
  { id: "back", ctrl: "UNDELETE", alt: "DEL→" },
];

export const HOST_HINT = {
  orgn: "F1",
  wp: "F2",
  can: "Esc",
  ins: "Ins",
  back: "Bksp",
  caps: "Caps",
};

export const MODIFIERS = new Set(["lshift", "rshift", "ctrl", "alt"]);

export const BOARD = [
  ["can", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "minus", "equal", "ins", "back"],
  ["tab", "q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "lbrack", "rbrack", "backslash"],
  ["ctrl", "a", "s", "d", "f", "g", "h", "j", "k", "l", "semi", "quote", "enter"],
  ["lshift", "z", "x", "c", "v", "b", "n", "m", "comma", "dot", "slash", "rshift", "up"],
  ["alt", "grave", "caps", "space", "orgn", "wp", "left", "right", "down"],
];
