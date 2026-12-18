import { type Coverage, HealthProfileError, type IClient, type Profile } from "../health-profile";

// In-memory stand-in for the health profile client. Every stored profile gets the same
// `coverages`; with `isDown` set, every call fails as when the service can't be reached.
export function createFakeHealthProfile(coverages: Coverage[] = []) {
  const profiles = new Map<string, Profile>();
  const state = { isDown: false };

  function failIfDown(method: string): void {
    if (state.isDown) throw new HealthProfileError(method);
  }

  const client: IClient = {
    async getProfile(userId) {
      failIfDown("getProfile");
      return profiles.get(userId) ?? null;
    },
    async updateProfile(userId, profile) {
      failIfDown("updateProfile");
      profiles.set(userId, profile);
    },
    async delProfile(userId) {
      failIfDown("delProfile");
      profiles.delete(userId);
    },
    async getCoverages(userId) {
      failIfDown("getCoverages");
      return profiles.has(userId) ? coverages : null;
    },
  };

  return { client, profiles, state };
}
