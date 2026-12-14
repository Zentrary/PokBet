import { readFileSync } from "node:fs";
function readVarint(b, i) { let r = 0, s = 0, c; do { c = b[i++]; r += (c & 0x7f) * 2 ** s; s += 7; } while (c & 0x80); return [r, i]; }
function walk(b, depth = 0, max = 3, out = []) {
  let i = 0;
  while (i < b.length) {
    let key; [key, i] = readVarint(b, i);
    const field = key >> 3, wire = key & 7;
    if (wire === 0) { let v; [v, i] = readVarint(b, i); out.push(`${" ".repeat(depth)}${field}: ${v}`); }
    else if (wire === 2) {
      let len; [len, i] = readVarint(b, i);
      const slice = b.subarray(i, i + len); i += len;
      const txt = slice.toString("utf8");
      const printable = /^[\x20-\x7e]*$/.test(txt) && txt.length > 0;
      out.push(`${" ".repeat(depth)}${field}: ${printable ? JSON.stringify(txt.slice(0, 60)) : `<${len}B>`}`);
      if (!printable && depth < max) walk(slice, depth + 1, max, out);
    } else if (wire === 5) { out.push(`${" ".repeat(depth)}${field}: f32`); i += 4; }
    else if (wire === 1) { out.push(`${" ".repeat(depth)}${field}: f64`); i += 8; }
    else break;
  }
  return out;
}
for (const f of process.argv.slice(2)) {
  const b = readFileSync(f);
  console.log(`\n=== ${f} (${b.length}B)`);
  console.log(walk(b).slice(0, 60).join("\n"));
}
