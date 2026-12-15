import axios from "axios";
import type Queue from "bull";

export interface IHealthCheckProcessor {
  execute(job: Queue.Job): Promise<void>;
}

function createHealthCheckProcessor(): IHealthCheckProcessor {
  async function execute(job: Queue.Job): Promise<void> {
    const { url } = job.data;
    await axios.get(url, { timeout: 10_000 });
  }

  return {
    execute,
  };
}

export default createHealthCheckProcessor;
