// @ladwan/database - Rider PIN & Authentication Security Helpers
// Pure-JS cryptographic PIN hashing (SHA-256 iterated), validation, and brute-force lockout.
// Works identically in Node.js, HTTPS browsers, and HTTP local-network PWAs without requiring WebCrypto.

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 6;
export const PIN_MAX_ATTEMPTS = 5;
export const PIN_BASE_LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes
export const PIN_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes of inactivity

export const DEMO_RIDER_EMAIL = "raju.delivery@ladwan.test";
export const DEMO_RIDER_TEST_PIN = "4829";
const DEMO_RIDER_SALT = "ladwan_demo_sandbox_v1";

const WEAK_PINS = new Set([
  "0000", "1111", "2222", "3333", "4444", "5555", "6666", "7777", "8888", "9999",
  "1234", "4321", "0123", "3210", "2345", "3456", "4567", "5678", "6789", "9876",
  "12345", "54321", "01234", "123456", "654321", "012345",
  "1122", "2211", "1212", "2121", "1010", "0101", "2020", "2580", "0852", "2468", "0007",
]);

// Standard FIPS 180-4 SHA-256 round constants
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

function utf8ToBytes(str) {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(String(str));
  }
  const s = unescape(encodeURIComponent(String(str)));
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    bytes[i] = s.charCodeAt(i);
  }
  return bytes;
}

function rotr(value, shift) {
  return (value >>> shift) | (value << (32 - shift));
}

/**
 * Pure-JS FIPS 180-4 SHA-256 hex digest.
 * @param {string} input
 * @returns {string}
 */
export function sha256Hex(input) {
  const bytes = utf8ToBytes(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((val) => val.toString(16).padStart(8, "0"))
    .join("");
}

/**
 * Constant-time string comparison to avoid timing side-channels.
 */
export function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Generates a cryptographically random salt hex string when crypto.getRandomValues is available.
 */
export function generatePinSalt(byteLength = 16) {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis !== "undefined" && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Stretches a PIN or password with 1024 salted SHA-256 rounds.
 */
export function hashSecretWithSalt(secret, salt, iterations = 1024) {
  const cleanSecret = String(secret ?? "");
  const cleanSalt = String(salt ?? "");
  let digest = sha256Hex(`ladwan-pin-v1:${cleanSalt}:${cleanSecret}`);
  for (let i = 0; i < iterations; i++) {
    digest = sha256Hex(`r${i}:${digest}:${cleanSalt}`);
  }
  return digest;
}

function isStrictSequentialDigits(pin) {
  if (pin.length < 4) return false;
  let asc = true;
  let desc = true;
  for (let i = 1; i < pin.length; i++) {
    const prev = Number(pin[i - 1]);
    const curr = Number(pin[i]);
    if (curr !== prev + 1) asc = false;
    if (curr !== prev - 1) desc = false;
  }
  return asc || desc;
}

/**
 * Validates that a Rider Security PIN is 4-6 digits and not trivially guessable.
 * @param {string} rawPin
 * @returns {{ valid: boolean, normalized: string, errorHi?: string, errorEn?: string }}
 */
export function validateRiderPin(rawPin) {
  const normalized = String(rawPin ?? "").replace(/\s+/g, "");
  if (!/^\d{4,6}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      errorHi: `कृपया ${PIN_MIN_LENGTH} से ${PIN_MAX_LENGTH} अंकों का मान्य संख्यात्मक पिन (PIN) दर्ज करें।`,
      errorEn: `Please enter a valid ${PIN_MIN_LENGTH}-${PIN_MAX_LENGTH} digit numeric PIN.`,
    };
  }

  if (
    /^(\d)\1+$/.test(normalized) ||
    WEAK_PINS.has(normalized) ||
    isStrictSequentialDigits(normalized)
  ) {
    return {
      valid: false,
      normalized,
      errorHi: "यह पिन बहुत आसान है (जैसे 0000 या 1234 अमान्य हैं)। कृपया एक मजबूत पिन चुनें।",
      errorEn: "This PIN is too weak or sequential (e.g. 0000 or 1234 are not allowed). Choose a stronger PIN.",
    };
  }

  return { valid: true, normalized };
}

/**
 * Validates and creates a salted hashed PIN record suitable for Firestore/local profile persistence.
 * Never returns or stores the plaintext PIN.
 */
export function createPinRecord(rawPin) {
  const check = validateRiderPin(rawPin);
  if (!check.valid) {
    throw new Error(check.errorEn);
  }
  const salt = generatePinSalt(16);
  const hash = hashSecretWithSalt(check.normalized, salt);
  return {
    hash,
    salt,
    algo: "sha256-1024",
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Verifies a candidate numeric PIN against a stored `{ hash, salt }` record.
 */
export function verifyPinAgainstRecord(candidatePin, record) {
  if (!record || typeof record.hash !== "string" || typeof record.salt !== "string") {
    return false;
  }
  if (!record.hash || !record.salt) return false;
  const clean = String(candidatePin ?? "").replace(/\s+/g, "");
  if (!/^\d{4,6}$/.test(clean)) return false;
  const candidateHash = hashSecretWithSalt(clean, record.salt);
  return constantTimeEqual(candidateHash, record.hash);
}

/**
 * Creates a salted hash record for demo/local password authentication.
 */
export function createPasswordRecord(password) {
  const raw = String(password ?? "");
  const salt = generatePinSalt(16);
  const hash = hashSecretWithSalt(raw, salt);
  return { hash, salt, algo: "sha256-1024" };
}

/**
 * Verifies a password against a stored `{ hash, salt }` record.
 */
export function verifyPasswordAgainstRecord(password, record) {
  if (!record || !record.hash || !record.salt) return false;
  const candidateHash = hashSecretWithSalt(String(password ?? ""), record.salt);
  return constantTimeEqual(candidateHash, record.hash);
}

/**
 * Computes live brute-force lockout state from persisted attempt metadata.
 * @param {object} [attemptState]
 * @param {number} [nowMs]
 */
export function getPinLockoutState(attemptState = {}, nowMs = Date.now()) {
  const lockedUntil = Number(attemptState?.lockedUntil || 0);
  const lockoutCount = Number(attemptState?.lockoutCount || 0);

  if (lockedUntil && nowMs < lockedUntil) {
    const remainingMs = lockedUntil - nowMs;
    return {
      isLocked: true,
      failedCount: PIN_MAX_ATTEMPTS,
      attemptsLeft: 0,
      lockedUntil,
      remainingMs,
      remainingSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
      lockoutCount,
    };
  }

  // After a temporary lock expires, grant a fresh window while keeping escalated lockoutCount
  const effectiveFailed = lockedUntil && nowMs >= lockedUntil
    ? 0
    : Math.max(0, Number(attemptState?.failedCount || 0));

  return {
    isLocked: false,
    failedCount: effectiveFailed,
    attemptsLeft: Math.max(0, PIN_MAX_ATTEMPTS - effectiveFailed),
    lockedUntil: 0,
    remainingMs: 0,
    remainingSeconds: 0,
    lockoutCount,
  };
}

/**
 * Records a failed PIN verification attempt and activates escalating lockout after PIN_MAX_ATTEMPTS.
 * Multiplier schedule: 5 min -> 15 min -> 30 min.
 */
export function registerFailedPinAttempt(prevState = {}, nowMs = Date.now()) {
  const status = getPinLockoutState(prevState, nowMs);
  if (status.isLocked) {
    return {
      failedCount: status.failedCount,
      lockoutCount: status.lockoutCount,
      lockedUntil: status.lockedUntil,
      lastFailedAt: prevState?.lastFailedAt || nowMs,
    };
  }

  const nextFailed = status.failedCount + 1;
  if (nextFailed >= PIN_MAX_ATTEMPTS) {
    const nextLockoutCount = status.lockoutCount + 1;
    const multiplier = nextLockoutCount === 1 ? 1 : nextLockoutCount === 2 ? 3 : 6;
    return {
      failedCount: 0,
      lockoutCount: nextLockoutCount,
      lockedUntil: nowMs + PIN_BASE_LOCKOUT_MS * multiplier,
      lastFailedAt: nowMs,
    };
  }

  return {
    failedCount: nextFailed,
    lockoutCount: status.lockoutCount,
    lockedUntil: 0,
    lastFailedAt: nowMs,
  };
}

/**
 * Resets PIN attempt counters upon successful verification or password-verified PIN reset.
 */
export function resetPinAttemptsState() {
  return {
    failedCount: 0,
    lockoutCount: 0,
    lockedUntil: 0,
    lastFailedAt: 0,
  };
}

/**
 * Returns the salted hash record for the local non-Firebase demo rider sandbox account.
 */
export function getDemoRiderDefaultPinRecord() {
  return {
    hash: hashSecretWithSalt(DEMO_RIDER_TEST_PIN, DEMO_RIDER_SALT),
    salt: DEMO_RIDER_SALT,
    algo: "sha256-1024",
    isDemoSandbox: true,
  };
}

