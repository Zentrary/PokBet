import { MPEGDecoder } from "mpg123-decoder";
import { readFile } from "node:fs/promises";
import { readdirSync } from "node:fs";

const dir = "google_drive";
const files = readdirSync(dir).filter((f) => f.endsWith(".mp3"));
const dec = new MPEGDecoder();
await dec.ready;

for (const f of files) {
  const buf = await readFile(`${dir}/${f}`);
  const { channelData, samplesDecoded, sampleRate, errors } = dec.decode(new Uint8Array(buf));
  const ch = channelData[0];
  const dur = samplesDecoded / sampleRate;
  // envelope in 100ms windows
  const win = Math.floor(sampleRate * 0.1);
  const env = [];
  for (let i = 0; i + win < ch.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += ch[j] * ch[j];
    env.push(Math.sqrt(s / win));
  }
  const max = Math.max(...env);
  const mean = env.reduce((a, b) => a + b, 0) / env.length;
  // silence trim
  const first = env.findIndex((v) => v > max * 0.1);
  const last = env.length - 1 - [...env].reverse().findIndex((v) => v > max * 0.1);
  // onset count: rising edges above 40% of max
  let onsets = 0;
  for (let i = 1; i < env.length; i++) if (env[i] > max * 0.4 && env[i - 1] <= max * 0.4) onsets++;
  const cv = Math.sqrt(env.reduce((a, b) => a + (b - mean) ** 2, 0) / env.length) / (mean || 1);
  console.log(
    [
      f.slice(0, 8),
      `${dur.toFixed(2)}s`,
      `env[${first}-${last}]`,
      `onsets ${onsets}`,
      `dyn ${(max / (mean || 1)).toFixed(2)}`,
      `cv ${cv.toFixed(2)}`,
      `err ${errors?.length ?? 0}`,
    ].join("  "),
  );
}
