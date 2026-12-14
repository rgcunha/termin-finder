import axios from "axios";
import type Queue from "bull";
import { logger } from "../../services/logger";

export interface IHealthCheckProcessor {
  execute(job: Queue.Job): Promise<void>;
}

function createHealthCheckProcessor(): IHealthCheckProcessor {
  async function execute(job: Queue.Job): Promise<void> {
    const { url } = job.data;
    try {
      await axios.get(url);
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      logger.error(`Error processing job ${job.id}`, { error });
      throw err;
    }
  }

  return {
    execute,
  };
}

export default createHealthCheckProcessor;
