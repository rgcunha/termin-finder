import { describe, expect, it } from "bun:test";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { PassThrough } from "node:stream";
import express, { type ErrorRequestHandler, type Handler } from "express";
import winston from "winston";
import { logger } from "../../services/logger";
import { errorLogger, requestLogger } from "../logger";

const succeed: Handler = (_req, res) => void res.sendStatus(200);
const fail: Handler = () => {
  throw new Error("broken handler");
};

async function sendRequest(url: string, handlers: (Handler | ErrorRequestHandler)[]) {
  const server = express().use(handlers).listen(0);
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  await fetch(`http://127.0.0.1:${port}${url}`, { method: "POST" });
  server.close();
}

// Returns the log entry that one request leaves behind.
async function getLog(url: string, handlers: (Handler | ErrorRequestHandler)[]): Promise<string> {
  const output = new PassThrough();
  const transport = new winston.transports.Stream({ stream: output, level: "info" });
  logger.getNativeLogger().add(transport);
  const [[log]] = await Promise.all([once(output, "data"), sendRequest(url, handlers)]);
  logger.getNativeLogger().remove(transport);
  return String(log);
}

describe("request and error loggers", () => {
  it("hides the webhook secret of a request", async () => {
    const log = await getLog("/api/hooks/top-secret", [requestLogger(), succeed]);

    expect(log).toContain("POST /api/hooks/");
    expect(log).not.toContain("top-secret");
  });

  it("hides the webhook secret of a failed request", async () => {
    const log = await getLog("/api/hooks/top-secret", [fail, errorLogger()]);

    expect(log).toContain("broken handler");
    expect(log).not.toContain("top-secret");
  });

  it("logs other addresses in full", async () => {
    const log = await getLog("/api/health?full=1", [requestLogger(), succeed]);

    expect(log).toContain("POST /api/health?full=1 200");
  });

  it("never runs code from the address", async () => {
    const log = await getLog("/api/health?{{6*7}}", [requestLogger(), succeed]);

    expect(log).toContain("POST /api/health?{{6*7}} 200");
  });
});
