import { describe, expect, it, mock } from "bun:test";
import createTrendsProcessor from "../trends";

function setup(updateTrends = async () => {}) {
  const trendService = { updateTrends: mock(updateTrends) };
  const logger = {
    info: mock((_message: string, _payload?: Record<string, unknown>) => {}),
    error: mock((_message: string, _payload?: Record<string, unknown>) => {}),
  };
  const processor = createTrendsProcessor({ trendService, logger });
  return { processor, trendService, logger };
}

describe("trends job", () => {
  it("updates the trends", async () => {
    const { processor, trendService } = setup();

    await processor.execute();

    expect(trendService.updateTrends).toHaveBeenCalledTimes(1);
  });

  it("logs a failure and fails, so that the queue tries again", async () => {
    const { processor, logger } = setup(async () => {
      throw new Error("AMELAG download failed with status 503");
    });

    await expect(processor.execute()).rejects.toThrow("503");
    expect(logger.error).toHaveBeenCalledWith("Could not update the virus trends", {
      error: "AMELAG download failed with status 503",
    });
  });
});
