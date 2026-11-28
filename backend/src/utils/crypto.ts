import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "crypto";

function derivePasswordKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (err, key) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await derivePasswordKey(password, salt)).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, originalHex] = parts;
  if (!/^[\da-f]{32}$/i.test(salt) || !/^[\da-f]{128}$/i.test(originalHex)) {
    return false;
  }
  const derived = await derivePasswordKey(password, salt);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return timingSafeEqual(derived, original);
}

export function newUuid(): string {
  return randomUUID();
}
