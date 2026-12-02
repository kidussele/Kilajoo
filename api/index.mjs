import { createDbAdapter } from '../server/dbClient.mjs';
import { createRateLimiter } from '../server/security.mjs';
import { handleApiRequest } from '../server/server.mjs';

const db = createDbAdapter();
const rateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 240 });

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  return handleApiRequest(req, res, db, rateLimit);
}
