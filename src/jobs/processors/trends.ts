import { logger as defaultLogger, errorMessage, type ILogger } from "../../services/logger";
import { trendService as defaultTrendService, type TrendService } from "../../services/trends";

export type TrendsDeps = {
  trendService?: Pick<TrendService, "updateTrends">;
  logger?: Pick<ILogger, "info" | "error">;
};

export interface ITrendsProcessor {
  execute(): Promise<void>;
}

function createTrendsProcessor({
  trendService = defaultTrendService,
  logger = defaultLogger,
}: TrendsDeps = {}): ITrendsProcessor {
  // Fails the job, so that the queue tries again; Redis keeps the trends stored before.
  async function execute(): Promise<void> {
    try {
      await trendService.updateTrends();
      logger.info("Virus trends updated");
    } catch (err) {
      logger.error("Could not update the virus trends", { error: errorMessage(err) });
      throw err;
    }
  }

  return { execute };
}

export default createTrendsProcessor;
