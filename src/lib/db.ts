import mongoose from "mongoose";

/**
 * Cached Mongoose connection (survives hot reloads in dev and is reused across requests on the server).
 * Server-side only. Indexes are never built from the web app (autoIndex off): they are managed by scripts.
 */
const globalForMongoose = globalThis as unknown as { mongooseConn?: Promise<typeof mongoose> };

export function connectDb(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  globalForMongoose.mongooseConn ??= mongoose
    .connect(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10_000 })
    .catch((err) => {
      globalForMongoose.mongooseConn = undefined; // allow a retry on the next request
      throw err;
    });
  return globalForMongoose.mongooseConn;
}
