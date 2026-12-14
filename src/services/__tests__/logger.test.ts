import { describe, expect, it } from "bun:test";
import createLogger from "../logger";

describe("createLogger", () => {
  it("returns a new logger", () => {
    const logger = createLogger();

    expect(Object.keys(logger)).not.toHaveLength(0);
    expect(logger.error).toBeInstanceOf(Function);
  });
});
