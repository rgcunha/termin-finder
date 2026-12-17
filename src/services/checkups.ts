import {
  client as defaultHealthProfileClient,
  HealthProfileError,
  type IClient as IHealthProfileClient,
} from "../clients/health-profile";
import type { Reply } from "./commands";
import { logger as defaultLogger, type ILogger } from "./logger";
import { formatCoverages } from "./message";

export type Checkups = {
  showCheckups(chatId: string): Promise<Reply>;
};

export type CheckupsDeps = {
  healthProfileClient?: IHealthProfileClient;
  logger?: Pick<ILogger, "error">;
  now?: () => Date;
};

const SERVICE_DOWN: Reply = {
  text: "I can't reach your check-up answers right now. Please try again later.",
};

function createCheckups({
  healthProfileClient = defaultHealthProfileClient,
  logger = defaultLogger,
}: CheckupsDeps = {}): Checkups {
  function toConsent(): Reply {
    const text = [
      "🩺 I can show which check-ups public insurance covers for you, and from when.",
      "For that I store your age group and the year you last had each check-up, until you send /stop.",
      "This is a test version: please don't enter real health data.",
    ].join(" ");
    return { text };
  }

  async function toOverview(chatId: string): Promise<Reply> {
    const [profile, coverages] = await Promise.all([
      healthProfileClient.getProfile(chatId),
      healthProfileClient.getCoverages(chatId),
    ]);
    if (!profile || !coverages) return toConsent();
    return { text: formatCoverages(profile.ageGroup, coverages) };
  }

  // The error's message names neither the user nor the answers, so it's safe to log.
  async function withService(getReply: () => Promise<Reply>): Promise<Reply> {
    try {
      return await getReply();
    } catch (err) {
      if (!(err instanceof HealthProfileError)) throw err;
      logger.error("Health profile service failed", { error: err.message });
      return SERVICE_DOWN;
    }
  }

  async function showCheckups(chatId: string): Promise<Reply> {
    return withService(() => toOverview(chatId));
  }

  return {
    showCheckups,
  };
}

export const checkups = createCheckups();
export default createCheckups;
