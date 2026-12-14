import { MPEGDecoder } from "mpg123-decoder";
import { readFile, writeFile } from "node:fs/promises";

const dec = new MPEGDecoder();
await dec.ready;
const buf = await readFile("google_drive/aef67769-4c48-42ea-b7cc-df63b14b6d8f.7dba1.mp3");
const { channelData, sampleRate } = dec.decode(new Uint8Array(buf));
const ch = channelData[0];
const win = Math.floor(sampleRate * 0.01); // 10ms
const env = [];
for (let i = 0; i + win < ch.length; i += win) {
  let s = 0;
  for (let j = i; j < i + win; j++) s += ch[j] * ch[j];
  env.push(Math.sqrt(s / win));
}
const max = Math.max(...env);
const thr = max * 0.06;
const segs = [];
let start = -1;
for (let i = 0; i < env.length; i++) {
  if (env[i] > thr && start < 0) start = i;
  if (env[i] <= thr && start >= 0) {
    if (i - start > 2) segs.push([start * 0.01, (i - start) * 0.01]);
    start = -1;
  }
}
if (start >= 0) segs.push([start * 0.01, (env.length - start) * 0.01]);
console.log("sampleRate", sampleRate, "dur", (ch.length / sampleRate).toFixed(2));
console.log("segments:", segs.map(([s, d]) => `${s.toFixed(2)}+${d.toFixed(2)}`).join("  "));

// export each segment as a mono 16-bit wav with 20ms pre-roll / tail
const out = [];
for (let i = 0; i < segs.length; i++) {
  const [s, d] = segs[i];
  const a = Math.max(0, Math.floor((s - 0.02) * sampleRate));
  const b = Math.min(ch.length, Math.floor((s + d + 0.05) * sampleRate));
  const pcm = Buffer.alloc((b - a) * 2);
  for (let j = a; j < b; j++) {
    const v = Math.max(-1, Math.min(1, ch[j]));
    pcm.writeInt16LE(Math.round(v * 32767), (j - a) * 2);
  }
  const hdr = Buffer.alloc(44);
  hdr.write("RIFF", 0);
  hdr.writeUInt32LE(36 + pcm.length, 4);
  hdr.write("WAVEfmt ", 8);
  hdr.writeUInt32LE(16, 16);
  hdr.writeUInt16LE(1, 20);
  hdr.writeUInt16LE(1, 22);
  hdr.writeUInt32LE(sampleRate, 24);
  hdr.writeUInt32LE(sampleRate * 2, 28);
  hdr.writeUInt16LE(2, 32);
  hdr.writeUInt16LE(16, 34);
  hdr.write("data", 36);
  hdr.writeUInt32LE(pcm.length, 40);
  await writeFile(`public/games/aztec/sound/ui-${i + 1}.wav`, Buffer.concat([hdr, pcm]));
  out.push(`ui-${i + 1}.wav ${((b - a) / 2).toFixed(0)}kB  @${s.toFixed(2)}s d=${d.toFixed(2)}s`);
}
console.log(out.join("\n"));
