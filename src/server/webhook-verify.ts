import { createHmac, timingSafeEqual } from "node:crypto";

function safeCompare(expected: string, received: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Verifies Flutterwave webhook authenticity via verif-hash and/or HMAC-SHA256 flutterwave-signature.
 */
export function verifyFlutterwaveWebhookSignature(params: {
  secretHash: string;
  rawBody: string;
  verifHash: string | null;
  hmacSignature: string | null;
}): boolean {
  const { secretHash, rawBody, verifHash, hmacSignature } = params;
  if (!verifHash && !hmacSignature) return false;
  if (verifHash && !safeCompare(secretHash, verifHash)) return false;
  if (hmacSignature) {
    const expectedHmac = createHmac("sha256", secretHash).update(rawBody, "utf8").digest("base64");
    if (!safeCompare(expectedHmac, hmacSignature.trim())) return false;
  }
  return true;
}

