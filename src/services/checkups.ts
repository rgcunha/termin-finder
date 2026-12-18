import {
  type Coverage,
  client as defaultHealthProfileClient,
  HealthProfileError,
  type IClient as IHealthProfileClient,
  type Profile,
} from "../clients/health-profile";
import type { CheckupId } from "../config/preventive-services";
import { toConsentReply, toOverviewReply } from "./checkup-overview";
import {
  type Answers,
  parseAnswers as parseAnswersAt,
  toAgeQuestion,
  toCurrentPeriod,
  toNextQuestion,
  toProfile,
} from "./checkup-questions";
import type { Reply } from "./commands";
import { logger as defaultLogger, type ILogger } from "./logger";

export type Checkups = {
  showCheckups(chatId: string): Promise<Reply>;
  decline(): Promise<Reply>;
  askQuestions(): Promise<Reply>;
  // Button data comes from outside: null when the bot can't have sent it.
  parseAnswers(answersText: string): Answers | null;
  answer(chatId: string, answers: Answers): Promise<Reply>;
  changeAnswers(chatId: string): Promise<Reply>;
  markDone(chatId: string, checkupId: CheckupId): Promise<Reply>;
  remind(chatId: string, checkupId: CheckupId): Promise<Reply>;
  unremind(chatId: string, checkupId: CheckupId): Promise<Reply>;
  delAnswers(chatId: string): Promise<boolean>;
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
  async function getOverviewData(chatId: string) {
    return Promise.all([
      healthProfileClient.getProfile(chatId),
      healthProfileClient.getCoverages(chatId),
    ]);
  }

  function toReply(profile: Profile | null, coverages: Coverage[] | null): Reply {
    if (!profile || !coverages) return toConsentReply();
    return toOverviewReply(profile, coverages);
  }

  async function toOverview(chatId: string): Promise<Reply> {
    const [profile, coverages] = await getOverviewData(chatId);
    return toReply(profile, coverages);
  }

  // The stored profile comes back with the reminders the service keeps.
  async function saveProfile(chatId: string, profile: Profile): Promise<Reply> {
    const storedProfile = await healthProfileClient.updateProfile(chatId, profile);
    const coverages = await healthProfileClient.getCoverages(chatId);
    return toReply(storedProfile, coverages);
  }

  // The error's message names neither the user nor the answers, so it's safe to log.
  function logFailure(err: unknown): void {
    if (!(err instanceof HealthProfileError)) throw err;
    logger.error("Health profile service failed", { error: err.message });
  }

  async function withService(getReply: () => Promise<Reply>): Promise<Reply> {
    try {
      return await getReply();
    } catch (err) {
      logFailure(err);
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

  function parseAnswers(answersText: string): Answers | null {
    return parseAnswersAt(answersText, now());
  }

  // Stores the answers only once the last question is answered.
  async function answer(chatId: string, answers: Answers): Promise<Reply> {
    const question = toNextQuestion(answers, now());
    if (question) return question;
    return withService(() => saveProfile(chatId, toProfile(answers)));
  }

  // After /stop, an old overview's buttons must not store anything without consent.
  async function askAgain(chatId: string): Promise<Reply> {
    const profile = await healthProfileClient.getProfile(chatId);
    if (!profile) return toConsentReply();
    return toAgeQuestion();
  }

  async function changeAnswers(chatId: string): Promise<Reply> {
    return withService(() => askAgain(chatId));
  }

  async function saveCheckup(chatId: string, checkupId: CheckupId): Promise<Reply> {
    const profile = await healthProfileClient.getProfile(chatId);
    if (!profile) return toConsentReply();
    const period = toCurrentPeriod(checkupId, now());
    const lastCheckups = { ...profile.lastCheckups, [checkupId]: period };
    return saveProfile(chatId, { ...profile, lastCheckups });
  }

  async function markDone(chatId: string, checkupId: CheckupId): Promise<Reply> {
    return withService(() => saveCheckup(chatId, checkupId));
  }

  // A stale 🔔 for a check-up that is covered by now stores nothing.
  async function saveReminder(chatId: string, checkupId: CheckupId): Promise<Reply> {
    const [profile, coverages] = await getOverviewData(chatId);
    if (!profile || !coverages) return toConsentReply();
    const coverage = coverages.find((candidate) => candidate.checkupId === checkupId);
    if (!coverage?.coveredFrom) return toOverviewReply(profile, coverages);
    await healthProfileClient.addReminder(chatId, checkupId);
    const reminders = [...(profile.reminders ?? []), checkupId];
    return toOverviewReply({ ...profile, reminders }, coverages);
  }

  async function remind(chatId: string, checkupId: CheckupId): Promise<Reply> {
    return withService(() => saveReminder(chatId, checkupId));
  }

  async function delReminder(chatId: string, checkupId: CheckupId): Promise<Reply> {
    await healthProfileClient.delReminder(chatId, checkupId);
    return toOverview(chatId);
  }

  async function unremind(chatId: string, checkupId: CheckupId): Promise<Reply> {
    return withService(() => delReminder(chatId, checkupId));
  }

  // Returns false when the answers are still stored, so that /stop can say so.
  async function delAnswers(chatId: string): Promise<boolean> {
    try {
      await healthProfileClient.delProfile(chatId);
      return true;
    } catch (err) {
      logFailure(err);
      return false;
    }
  }

  return {
    showCheckups,
    decline,
    askQuestions,
    parseAnswers,
    answer,
    changeAnswers,
    markDone,
    remind,
    unremind,
    delAnswers,
  };
}

export const checkups = createCheckups();
export default createCheckups;
