import { observe, logger } from "@/lib/logger";
import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { hasOptionalTable } from "@/db/capabilities";
import { getEnv } from "@/lib/env";
import { createMemoryRateLimiter } from "./memoryRateLimit";

export const ratePolicies = { login: 10, logout: 30, reveal: 60, admin: 120 } as const;
export type RateBucket = keyof typeof ratePolicies;
const memory = createMemoryRateLimiter();
let warned = false;
let nextPrune = 0;

export function rateLimitKey(bucket: RateBucket, subject: string) {
  return createHmac("sha256", Buffer.from(getEnv().revealTokenEncryptionKey, "base64"))
    .update(`rate-limit:v1\0${bucket}\0${subject.slice(0, 256)}`).digest("hex");
}

export async function checkRateLimit(bucket: RateBucket, subject: string) {
  return observe("security.rate_limit", { bucket }, async () => {
    const key = rateLimitKey(bucket, subject);
    const limit = ratePolicies[bucket];
    if (!await hasOptionalTable("request_rate_limits")) {
      if (!warned) { logger.warn("security.rate_limit_memory_fallback", { distributed: false }); warned = true; }
      return memory(key, limit);
    }
    const now = Date.now();
    const started = new Date(Math.floor(now / 60_000) * 60_000);
    const expires = new Date(started.getTime() + 120_000);
    const shouldPrune = now >= nextPrune;
    if (shouldPrune) nextPrune = now + 60_000;
    const pruning = shouldPrune ? sql`with pruned as (
      delete from request_rate_limits where expires_at < ${new Date(now).toISOString()}::timestamptz and key_hash in (
        select key_hash from request_rate_limits where expires_at < ${new Date(now).toISOString()}::timestamptz
          and key_hash <> ${key} limit 200
      ) returning key_hash
    )` : sql``;
    const [row] = await db.execute<{ attempts: number }>(sql`${pruning}
      insert into request_rate_limits (key_hash, window_started_at, attempts, expires_at)
      values (${key}, ${started.toISOString()}::timestamptz, 1, ${expires.toISOString()}::timestamptz)
      on conflict (key_hash) do update set
        attempts = case when request_rate_limits.window_started_at < excluded.window_started_at then 1 else request_rate_limits.attempts + 1 end,
        window_started_at = greatest(request_rate_limits.window_started_at, excluded.window_started_at),
        expires_at = excluded.expires_at
      returning attempts
    `);
    return { allowed: row.attempts <= limit, retryAfter: Math.max(1, Math.ceil((started.getTime() + 60_000 - now) / 1000)) };

  }, r => ({ allowed: r.allowed, retryAfterSeconds: r.retryAfter }), { debug: true });
}
