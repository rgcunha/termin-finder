import {
  client as defaultHealthProfileClient,
  HealthProfileError,
  type IClient as IHealthProfileClient,
} from "../clients/health-profile";
import { parseAnswers, toAgeQuestion, toNextQuestion, toProfile } from "./checkup-questions";
import type { Reply } from "./commands";
import { logger as defaultLogger, type ILogger } from "./logger";
import { formatCoverages } from "./message";

export type Checkups = {
  showCheckups(chatId: string): Promise<Reply>;
  decline(): Promise<Reply>;
  askQuestions(): Promise<Reply>;
  isAnswers(answersText: string): boolean;
  answer(chatId: string, answersText: string): Promise<Reply>;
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
  now = () => new Date(),
}: CheckupsDeps = {}): Checkups {
  function toConsent(): Reply {
    const text = [
      "🩺 I can show which check-ups public insurance covers for you, and from when.",
      "For that I store your age group and the year you last had each check-up, until you send /stop.",
      "This is a test version: please don't enter real health data.",
    ].join(" ");
    const buttons = [
      { text: "I agree", action: "checkups:agree" },
      { text: "No thanks", action: "checkups:decline" },
    ];
    return { text, buttons };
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

  async function decline(): Promise<Reply> {
    return { text: "OK, I haven't stored anything. /termin works without answers." };
  }

  async function askQuestions(): Promise<Reply> {
    return toAgeQuestion();
  }

  function isAnswers(answersText: string): boolean {
    return parseAnswers(answersText, now()) !== null;
  }

  // Stores the answers only once the last question is answered.
  async function saveAnswers(chatId: string, answersText: string): Promise<Reply> {
    const answers = parseAnswers(answersText, now());
    if (!answers) return toAgeQuestion();
    const question = toNextQuestion(answers, now());
    if (question) return question;
    await healthProfileClient.updateProfile(chatId, toProfile(answers));
    return toOverview(chatId);
  }

  async function answer(chatId: string, answersText: string): Promise<Reply> {
    return withService(() => saveAnswers(chatId, answersText));
  }

  return {
    showCheckups,
    decline,
    askQuestions,
    isAnswers,
    answer,
  };
}

export const checkups = createCheckups();
export default createCheckups;
