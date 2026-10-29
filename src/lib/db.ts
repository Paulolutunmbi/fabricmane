import mongoose from "mongoose";

/**
 * Cached Mongoose connection. The promise lives on globalThis, so hot reloads in dev and repeated requests on
 * the server reuse ONE connection instead of opening a new one each time. Server-side only.
 *
 * Fail fast: if the database is unreachable (for example an IP allowlist problem) a page fails within about
 * 10 seconds and shows its error state, instead of hanging indefinitely. After a failed attempt, further
 * attempts in the next 3 seconds fail immediately (so every section of one page fails together instead of each
 * waiting its own 10 seconds); after that the database is tried again, so a recovery is picked up on its own
 * and a "Try again" click works almost straight away.
 *
 * `next build` is the exception: it uses 30 seconds, so one slow handshake does not fail a whole build.
 *
 * Indexes are never built from the web app (autoIndex off): they are managed by scripts.
 */
const COOLDOWN_MS = 3000;
const IS_BUILD = process.env.NEXT_PHASE === "phase-production-build";
const TIMEOUT_MS = IS_BUILD ? 30_000 : 10_000;

const globalForMongoose = globalThis as unknown as {
  mongooseConn?: Promise<typeof mongoose>;
  mongooseFailedAt?: number;
};

export function connectDb(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");

  const failedAt = globalForMongoose.mongooseFailedAt;
  if (failedAt && Date.now() - failedAt < COOLDOWN_MS) {
    return Promise.reject(new Error("Database is unavailable, retrying shortly"));
  }

  globalForMongoose.mongooseConn ??= mongoose
    .connect(uri, {
      autoIndex: false,
      autoCreate: false,
      serverSelectionTimeoutMS: TIMEOUT_MS,
      connectTimeoutMS: TIMEOUT_MS,
      socketTimeoutMS: 20_000,
      maxPoolSize: 5,
    })
    .then((m) => {
      globalForMongoose.mongooseFailedAt = undefined;
      return m;
    })
    .catch((err) => {
      globalForMongoose.mongooseConn = undefined; // a failed attempt is not kept: it is retried after the cooldown
      globalForMongoose.mongooseFailedAt = Date.now();
      throw err;
    });
  return globalForMongoose.mongooseConn;
}
