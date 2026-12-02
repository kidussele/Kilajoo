import crypto from 'node:crypto';

export function hashSecret(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function generateCredentials() {
  const tokenId = `kjo_${crypto.randomBytes(12).toString('hex')}`;
  const rawToken = `kjo_tok_${crypto.randomBytes(24).toString('hex')}`;
  const signingSecret = `kjo_sec_${crypto.randomBytes(24).toString('hex')}`;
  return {
    tokenId,
    rawToken,
    tokenHash: hashSecret(rawToken),
    signingSecret,
  };
}

export function signPayload(secret, timestamp, nonce, bodyString) {
  const message = `${timestamp}.${nonce}.${bodyString}`;
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

export async function verifyEaSignature({
  db,
  accountId,
  tokenHeader,
  timestampHeader,
  nonceHeader,
  signatureHeader,
  rawBody,
  maxSkewSeconds = 300,
}) {
  if (!accountId || !tokenHeader || !timestampHeader || !nonceHeader || !signatureHeader) {
    return { ok: false, status: 401, error: 'Missing MT5 authentication headers' };
  }

  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts)) {
    return { ok: false, status: 401, error: 'Invalid timestamp header' };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - ts) > maxSkewSeconds) {
    return { ok: false, status: 401, error: 'Request timestamp outside replay window' };
  }

  const cred = await db.get(
    'SELECT * FROM mt5_credentials WHERE account_id = ? AND is_active = 1',
    [accountId]
  );
  if (!cred) {
    return { ok: false, status: 401, error: 'Unknown or inactive MT5 account' };
  }

  const incomingHash = hashSecret(tokenHeader);
  if (!crypto.timingSafeEqual(Buffer.from(incomingHash), Buffer.from(cred.token_hash))) {
    return { ok: false, status: 401, error: 'Invalid account token' };
  }

  const expectedSig = signPayload(cred.signing_secret, timestampHeader, nonceHeader, rawBody);
  const sigBuf = Buffer.from(signatureHeader.toLowerCase());
  const expBuf = Buffer.from(expectedSig.toLowerCase());
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, status: 401, error: 'Invalid HMAC signature' };
  }

  // Replay protection via nonce uniqueness
  try {
    await db.run('INSERT INTO used_nonces (account_id, nonce, created_at) VALUES (?, ?, ?)', [
      accountId,
      nonceHeader,
      nowSec,
    ]);
  } catch {
    return { ok: false, status: 409, error: 'Duplicate nonce (replay detected)' };
  }

  // Prune expired nonces older than 10 minutes
  await db.run('DELETE FROM used_nonces WHERE created_at < ?', [nowSec - maxSkewSeconds * 2]);

  return { ok: true, credential: cred };
}

export function createRateLimiter({ windowMs = 60_000, maxRequests = 120 } = {}) {
  const buckets = new Map();
  return (key) => {
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || now - bucket.start > windowMs) {
      buckets.set(key, { start: now, count: 1 });
      return true;
    }
    bucket.count += 1;
    return bucket.count <= maxRequests;
  };
}
