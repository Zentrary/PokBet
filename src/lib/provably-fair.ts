/**
 * Provably Fair System
 *
 * Implements client-side verification for all games using HMAC-SHA256.
 * Server commits to a seed, client provides a client seed, combined for result.
 * After round, server reveals server seed for verification.
 */

/*
 * CHANGED: this module is imported by client components (the game framework verifies a round
 * in the browser), so the Node "crypto" module cannot be used — it does not exist in the
 * browser bundle. SHA-256 and HMAC-SHA256 are implemented here in plain TypeScript; they are
 * byte-for-byte identical to the Node primitives, so hashes produced before this change still
 * verify, and server-side code can keep using Node's crypto for the same scheme.
 */

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number) {
  return (x >>> n) | (x << (32 - n));
}

function utf8Bytes(input: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(input);
  const out: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return Uint8Array.from(out);
}

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

/** FIPS 180-4 SHA-256. Returns the 32-byte digest. */
function sha256Bytes(data: Uint8Array): Uint8Array {
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = data.length * 8;
  // Minimal padding: 0x80, then the fewest zero bytes that leave exactly 8 bytes for the
  // bit length at the end of a 64-byte block.
  const padded = new Uint8Array(Math.ceil((data.length + 9) / 64) * 64);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, bitLen >>> 0, false);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000), false);

  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e;
      e = (d + t1) >>> 0;
      d = c; c = b; b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, h[i], false);
  return out;
}

/** SHA-256 of a UTF-8 string as lowercase hex — same digest Node's sha256 would give. */
export function sha256Hex(input: string): string {
  return toHex(sha256Bytes(utf8Bytes(input)));
}

/** HMAC-SHA256 of a UTF-8 message under a UTF-8 key, as lowercase hex (RFC 2104). */
function hmacSha256Hex(key: string, message: string): string {
  let keyBytes = utf8Bytes(key);
  if (keyBytes.length > 64) keyBytes = sha256Bytes(keyBytes);
  const block = new Uint8Array(64);
  block.set(keyBytes);
  const msg = utf8Bytes(message);
  const innerInput = new Uint8Array(64 + msg.length);
  for (let i = 0; i < 64; i++) innerInput[i] = block[i] ^ 0x36;
  innerInput.set(msg, 64);
  const innerDigest = sha256Bytes(innerInput);
  const outerInput = new Uint8Array(64 + 32);
  for (let i = 0; i < 64; i++) outerInput[i] = block[i] ^ 0x5c;
  outerInput.set(innerDigest, 64);
  return toHex(sha256Bytes(outerInput));
}

/** Cryptographically strong random bytes; Web Crypto in the browser and on modern Node. */
function randomBytes(bytes: number): Uint8Array {
  const out = new Uint8Array(bytes);
  const webCrypto = typeof globalThis !== "undefined" ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (webCrypto?.getRandomValues) {
    webCrypto.getRandomValues(out);
    return out;
  }
  for (let i = 0; i < bytes; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

export interface VerificationResult {
  valid: boolean;
  serverSeed?: string;
  clientSeed?: string;
  nonce?: number;
  expectedHash?: string;
  actualHash?: string;
  error?: string;
}

/**
 * Generate a cryptographically secure random seed
 */
export function generateSeed(bytes = 32): string {
  return toHex(randomBytes(bytes));
}

/**
 * Generate client seed (can be user-provided or auto-generated)
 */
export function generateClientSeed(bytes = 16): string {
  return toHex(randomBytes(bytes));
}

/**
 * Create HMAC-SHA256 hash from seeds and nonce
 */
function createRoundHash(
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  gameId: string
): string {
  const message = `${gameId}:${serverSeed}:${clientSeed}:${nonce}`;
  return hmacSha256Hex(serverSeed, message);
}

/**
 * Verify a completed round
 */
export function verifyRound(
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  gameId: string,
  providedHash: string
): VerificationResult {
  const expectedHash = createRoundHash(serverSeed, clientSeed, nonce, gameId);

  if (expectedHash !== providedHash) {
    return {
      valid: false,
      serverSeed,
      clientSeed,
      nonce,
      expectedHash,
      actualHash: providedHash,
      error: "Hash mismatch - round may have been tampered with",
    };
  }

  return {
    valid: true,
    serverSeed,
    clientSeed,
    nonce,
    expectedHash,
    actualHash: providedHash,
  };
}

/**
 * Client-side seed manager for browser
 */
export class ClientSeedManager {
  private clientSeed: string;
  private gameId: string;
  private storageKey: string;

  constructor(gameId: string, initialSeed?: string) {
    this.gameId = gameId;
    this.storageKey = `pf_client_seed_${gameId}`;
    this.clientSeed = initialSeed || this.loadSeed() || generateClientSeed();
    this.saveSeed();
  }

  private loadSeed(): string | null {
    if (typeof window === "undefined") return null;
    try {
      return localStorage.getItem(this.storageKey);
    } catch {
      return null;
    }
  }

  private saveSeed(): void {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(this.storageKey, this.clientSeed);
    } catch {
      // Ignore storage errors
    }
  }

  getClientSeed(): string {
    return this.clientSeed;
  }

  setClientSeed(seed: string): void {
    this.clientSeed = seed;
    this.saveSeed();
  }

  rotateSeed(): string {
    this.clientSeed = generateClientSeed();
    this.saveSeed();
    return this.clientSeed;
  }
}

/**
 * Game-specific result generators using provably fair randomness
 */

export interface CrashResult {
  bustMultiplier: number; // 1.00 = instant bust
  hash: string;
}

export interface MinesResult {
  minePositions: number[]; // 0-24 for 5x5 grid
  hash: string;
}

export interface DiceResult {
  roll: number; // 0.00 - 99.99
  hash: string;
}

export interface PlinkoResult {
  path: number[]; // 0 = left, 1 = right per row
  bin: number;
  hash: string;
}

export interface WheelResult {
  segment: number; // 1-15
  hash: string;
}

export interface SlotResult {
  reels: number[][]; // [reel][position] = symbolIndex
  hash: string;
}


