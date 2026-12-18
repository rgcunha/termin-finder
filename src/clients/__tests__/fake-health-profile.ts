import type { CheckupId } from "../../config/preventive-services";
import { type Coverage, HealthProfileError, type IClient, type Profile } from "../health-profile";

// In-memory stand-in for the health profile client. Every stored profile gets the same
// `coverages`; with `isDown` set, every call fails as when the service can't be reached.
export function createFakeHealthProfile(coverages: Coverage[] = []) {
  const profiles = new Map<string, Profile>();
  const reminders = new Map<string, Set<CheckupId>>();
  const state = { isDown: false };

  function failIfDown(method: string): void {
    if (state.isDown) throw new HealthProfileError(method);
  }

  function toReminders(userId: string): CheckupId[] {
    return [...(reminders.get(userId) ?? [])];
  }

  function isDue(userId: string, { checkupId, coveredNow }: Coverage): boolean {
    return coveredNow && toReminders(userId).includes(checkupId);
  }

  const client: IClient = {
    async getProfile(userId) {
      failIfDown("getProfile");
      const profile = profiles.get(userId);
      return profile ? { ...profile, reminders: toReminders(userId) } : null;
    },
    // Like the service, it ignores the reminders in a profile it's sent.
    async updateProfile(userId, { reminders: _reminders, ...profile }) {
      failIfDown("updateProfile");
      profiles.set(userId, profile);
      return { ...profile, reminders: toReminders(userId) };
    },
    async delProfile(userId) {
      failIfDown("delProfile");
      profiles.delete(userId);
      reminders.delete(userId);
    },
    async getCoverages(userId) {
      failIfDown("getCoverages");
      return profiles.has(userId) ? coverages : null;
    },
    async addReminder(userId, checkupId) {
      failIfDown("addReminder");
      if (!profiles.has(userId)) return;
      reminders.set(userId, new Set([...toReminders(userId), checkupId]));
    },
    async delReminder(userId, checkupId) {
      failIfDown("delReminder");
      reminders.get(userId)?.delete(checkupId);
    },
    async getDueReminders() {
      failIfDown("getDueReminders");
      return [...reminders.keys()].flatMap((userId) =>
        coverages
          .filter((coverage) => isDue(userId, coverage))
          .map(({ checkupId }) => ({ userId, checkupId }))
      );
    },
  };

  return { client, profiles, reminders, state };
}
