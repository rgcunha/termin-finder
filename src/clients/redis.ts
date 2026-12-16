import Redis from "ioredis";

export interface IClient {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  setKey<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  setKeyIfAbsent<T>(key: string, value: T, ttlSeconds: number): Promise<boolean>;
  replaceKey<T>(key: string, value: T): Promise<void>;
  delKey(key: string): Promise<void>;
  getValue<T>(key: string): Promise<T | null>;
  getKeys(pattern: string): Promise<string[]>;
  getAllKeys(): Promise<string[]>;
  flushAllKeys(): Promise<void>;
}

function createClient(): IClient {
  const redisUrl = process.env.REDIS_URL as string;
  const redisClient = new Redis(redisUrl, { lazyConnect: true });

  async function connect(): Promise<void> {
    return redisClient.connect();
  }

  async function disconnect(): Promise<void> {
    return redisClient.disconnect();
  }

  async function setKey<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) await redisClient.set(key, JSON.stringify(value), "EX", ttlSeconds);
    else await redisClient.set(key, JSON.stringify(value));
  }

  // Returns whether the key was set.
  async function setKeyIfAbsent<T>(key: string, value: T, ttlSeconds: number): Promise<boolean> {
    const reply = await redisClient.set(key, JSON.stringify(value), "EX", ttlSeconds, "NX");
    return reply === "OK";
  }

  // Updates a key that still exists and keeps its expiry.
  async function replaceKey<T>(key: string, value: T): Promise<void> {
    await redisClient.set(key, JSON.stringify(value), "KEEPTTL", "XX");
  }

  async function delKey(key: string): Promise<void> {
    await redisClient.del(key);
  }

  async function getValue<T>(key: string): Promise<T | null> {
    const value = await redisClient.get(key);
    return value === null ? null : JSON.parse(value);
  }

  async function getKeys(pattern: string): Promise<string[]> {
    const keys = await redisClient.keys(pattern);
    return keys;
  }

  async function flushAllKeys(): Promise<void> {
    await redisClient.flushall();
  }

  async function getAllKeys(): Promise<string[]> {
    const pattern = "*";
    const allKeys = await getKeys(pattern);
    return allKeys;
  }

  return {
    connect,
    disconnect,
    setKey,
    setKeyIfAbsent,
    replaceKey,
    delKey,
    getValue,
    getKeys,
    getAllKeys,
    flushAllKeys,
  };
}

export const client = createClient();
export default createClient;
