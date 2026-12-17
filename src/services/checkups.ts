import {
  type Coverage,
  client as defaultHealthProfileClient,
  HealthProfileError,
  type IClient as IHealthProfileClient,
  type Profile,
} from "../clients/health-profile";
import { type CheckupId, isCheckupId, preventiveServices } from "../config/preventive-services";
import {
  type Answers,
  parseAnswers as parseAnswersAt,
  toAgeQuestion,
  toCurrentPeriod,
  toNextQuestion,
  toProfile,
} from "./checkup-questions";
import type { Button, Reply } from "./commands";
import { logger as defaultLogger, type ILogger } from "./logger";
import { formatCoverages } from "./message";

export type Checkups = {
  showCheckups(chatId: string): Promise<Reply>;
  decline(): Promise<Reply>;
  askQuestions(): Promise<Reply>;
  // Button data comes from outside: null when the bot can't have sent it.
  parseAnswers(answersText: string): Answers | null;
  answer(chatId: string, answers: Answers): Promise<Reply>;
  changeAnswers(chatId: string): Promise<Reply>;
  markDone(chatId: string, checkupId: CheckupId): Promise<Reply>;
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

  // Only for check-ups covered now: the bot is about what insurance pays for.
  function toCheckupButtons({ checkupId }: Coverage): Button[] {
    const name = preventiveServices[checkupId].name.toLowerCase();
    return [
      { text: `🔎 Find a ${name}`, action: `termin:${checkupId}` },
      { text: `✅ I've had my ${name}`, action: `been:${checkupId}` },
    ];
  }

  function toOverviewButtons(coverages: Coverage[]): Button[] {
    const coveredNow = coverages.filter((coverage) => coverage.coveredNow);
    return [
      ...coveredNow.flatMap(toCheckupButtons),
      { text: "Change answers", action: "checkups:change" },
    ];
  }

  function toOverviewReply({ ageGroup }: Profile, coverages: Coverage[]): Reply {
    // The service may know check-ups that this version of the bot doesn't.
    const knownCoverages = coverages.filter(({ checkupId }) => isCheckupId(checkupId));
    const text = formatCoverages(ageGroup, knownCoverages);
    return { text, buttons: toOverviewButtons(knownCoverages) };
  }

  async function toOverview(chatId: string): Promise<Reply> {
    const [profile, coverages] = await Promise.all([
      healthProfileClient.getProfile(chatId),
      healthProfileClient.getCoverages(chatId),
    ]);
    if (!profile || !coverages) return toConsent();
    return toOverviewReply(profile, coverages);
  }

  // Shows the overview of the profile just stored, without reading it back.
  async function saveProfile(chatId: string, profile: Profile): Promise<Reply> {
    await healthProfileClient.updateProfile(chatId, profile);
    const coverages = await healthProfileClient.getCoverages(chatId);
    if (!coverages) return toConsent();
    return toOverviewReply(profile, coverages);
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
    if (!profile) return toConsent();
    return toAgeQuestion();
  }

  async function changeAnswers(chatId: string): Promise<Reply> {
    return withService(() => askAgain(chatId));
  }

  async function saveCheckup(chatId: string, checkupId: CheckupId): Promise<Reply> {
    const profile = await healthProfileClient.getProfile(chatId);
    if (!profile) return toConsent();
    const period = toCurrentPeriod(checkupId, now());
    const lastCheckups = { ...profile.lastCheckups, [checkupId]: period };
    return saveProfile(chatId, { ...profile, lastCheckups });
  }

  async function markDone(chatId: string, checkupId: CheckupId): Promise<Reply> {
    return withService(() => saveCheckup(chatId, checkupId));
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
    delAnswers,
  };
}

export const checkups = createCheckups();
export default createCheckups;
