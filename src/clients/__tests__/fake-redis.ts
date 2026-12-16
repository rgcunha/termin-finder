import type { IClient } from "../redis";

// In-memory stand-in for the Redis client. `ttls` holds the expiry given for each key, in seconds.
export function createFakeRedis() {
  const values = new Map<string, string>();
  const ttls = new Map<string, number>();

  const client: Pick<
    IClient,
    "setKey" | "setKeyIfAbsent" | "replaceKey" | "delKey" | "getValue" | "getKeys"
  > = {
    async setKey(key, value, ttlSeconds) {
      values.set(key, JSON.stringify(value));
      if (ttlSeconds) ttls.set(key, ttlSeconds);
    },
    async setKeyIfAbsent(key, value, ttlSeconds) {
      if (values.has(key)) return false;
      await client.setKey(key, value, ttlSeconds);
      return true;
    },
    async replaceKey(key, value) {
      if (values.has(key)) await client.setKey(key, value);
    },
    async delKey(key) {
      values.delete(key);
    },
    async getValue(key) {
      return JSON.parse(values.get(key) ?? "null");
    },
    async getKeys(pattern) {
      return [...values.keys()].filter((key) => key.startsWith(pattern.replace("*", "")));
    },
  };

  return { client, values, ttls };
}
