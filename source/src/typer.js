// Types into the emulated editor one key at a time, and can stop mid-stream.
import { CPU_HZ } from "./machine.js";
import { charToKey, keyById } from "./keyboard.js";

export const TYPE_LABEL = "Type Text Box To DreamWriter";

export function typeControlLabel({ typing, typed = 0, total = 0 } = {}) {
  if (!typing) return TYPE_LABEL;
  const pct = total > 0 ? Math.min(100, Math.round((typed / total) * 100)) : 0;
  return `Cancel Typing — ${pct}%`;
}

export function createTyper(machine, options = {}) {
  const cpuHz = options.cpuHz || CPU_HZ;
  const editorText = options.editorText || (() => "");
  const onProgress = options.onProgress || (() => {});
  const onHeld = options.onHeld || (() => {});
  const wait = options.wait || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

  let typing = false;
  let cancelRequested = false;
  let typed = 0;
  const held = [];

  function track(key, down) {
    if (!key) return;
    machine.setKey(key.row, key.bit, down);
    const index = held.findIndex((item) => item.row === key.row && item.bit === key.bit);
    if (down) {
      if (index < 0) held.push(key);
    } else if (index >= 0) held.splice(index, 1);
  }

  function releaseHeld() {
    for (const key of held) machine.setKey(key.row, key.bit, false);
    held.length = 0;
  }

  function cancel() {
    if (!typing) return typed;
    cancelRequested = true;
    releaseHeld();
    return typed;
  }

  async function pumpUntil(pred, maxMs) {
    let elapsed = 0;
    while (elapsed < maxMs) {
      if (cancelRequested) {
        releaseHeld();
        return false;
      }
      machine.run(Math.floor(cpuHz * 0.002));
      elapsed += 2;
      if (pred()) return true;
      if (elapsed % 20 === 0) await wait(0);
    }
    return false;
  }

  async function holdForEditor(id, shift, timeout) {
    const key = keyById(id);
    const shiftKey = keyById("lshift");
    const before = editorText();
    if (cancelRequested) {
      releaseHeld();
      return false;
    }
    if (shift) track(shiftKey, true);
    machine.run(Math.floor(cpuHz * 0.02));
    if (cancelRequested) {
      releaseHeld();
      return false;
    }
    track(key, true);
    machine.run(Math.floor(cpuHz * 0.02));
    onHeld();
    if (cancelRequested) {
      releaseHeld();
      return false;
    }
    await wait(0);
    if (cancelRequested) {
      releaseHeld();
      return false;
    }
    machine.run(Math.floor(cpuHz * 0.025));
    track(key, false);
    if (shift) track(shiftKey, false);
    if (cancelRequested) {
      releaseHeld();
      return true;
    }
    await pumpUntil(() => editorText() !== before, id === "enter" ? 900 : timeout);
    if (cancelRequested) {
      releaseHeld();
      return true;
    }
    if (id === "enter") machine.run(Math.floor(cpuHz * 0.08));
    await wait(0);
    return true;
  }

  async function type(text) {
    if (typing) return { status: "busy", typed, skipped: "" };
    typing = true;
    cancelRequested = false;
    typed = 0;
    const chars = [...text];
    const total = chars.length;
    let skipped = "";
    let status = "done";
    onProgress({ typed: 0, total, typing: true });
    const layout = machine.layout || "us";
    try {
      for (const ch of chars) {
        if (cancelRequested) break;
        if (ch === "\n" || ch === "\r") {
          if (await holdForEditor("enter", false, 900)) typed += 1;
        } else {
          const spec = charToKey(ch, layout);
          if (!spec) {
            if (!skipped.includes(ch)) skipped += ch;
            typed += 1;
          } else if (await holdForEditor(spec.id, !!spec.shift, ch === " " ? 500 : 650)) {
            typed += 1;
          }
        }
        if (cancelRequested) break;
        onProgress({ typed, total, typing: true });
      }
      if (cancelRequested) status = "canceled";
    } finally {
      releaseHeld();
      const count = typed;
      const canceled = status === "canceled" || cancelRequested;
      typing = false;
      cancelRequested = false;
      onProgress({ typed: count, total, typing: false, canceled });
    }
    return { status, typed, skipped };
  }

  return {
    type,
    cancel,
    isTyping: () => typing,
  };
}
