package healthprofile.domain.service

import healthprofile.domain.model.CheckupId
import healthprofile.domain.model.Coverage
import healthprofile.domain.model.DueReminder
import healthprofile.domain.model.HealthProfile
import healthprofile.domain.model.Period
import healthprofile.domain.repository.ProfileRepository
import healthprofile.domain.repository.ReminderRepository
import org.springframework.stereotype.Service

@Service
class ProfileService(
    private val profileRepository: ProfileRepository,
    private val reminderRepository: ReminderRepository,
    private val coverageService: CoverageService,
) {
    /** Replaces the user's earlier profile, if there is one. */
    fun saveProfile(profile: HealthProfile): HealthProfile {
        profile.lastCheckups.forEach { checkPeriod(it.checkupId, it.period) }
        val existingProfile = profileRepository.findByUserId(profile.userId)
        return profileRepository.save(profile.copy(id = existingProfile?.id))
    }

    fun getProfile(userId: String): HealthProfile = profileRepository.findByUserId(userId) ?: throw ProfileNotFound()

    fun deleteProfile(userId: String) {
        val profile = profileRepository.findByUserId(userId) ?: return
        profileRepository.delete(profile)
    }

    fun getCoverages(userId: String): List<Coverage> = getCoverages(getProfile(userId))

    private fun getCoverages(profile: HealthProfile): List<Coverage> {
        val lastCheckups = profile.lastCheckups.associate { it.checkupId to it.period }
        return coverageService.getCoverages(profile.ageGroup, lastCheckups)
    }

    fun getReminders(profile: HealthProfile): Set<CheckupId> = reminderRepository.findCheckupIds(profile.requireId())

    fun addReminder(
        userId: String,
        checkupId: CheckupId,
    ) = reminderRepository.add(getProfileId(userId), checkupId)

    /** Also without a reminder or a profile: the result is the same. */
    fun deleteReminder(
        userId: String,
        checkupId: CheckupId,
    ) {
        val profileId = profileRepository.findByUserId(userId)?.id ?: return
        reminderRepository.delete(profileId, checkupId)
    }

    /** One query per user with reminders, which is fine for a handful of users. */
    fun getDueReminders(): List<DueReminder> = reminderRepository.findUserIdsWithReminders().flatMap(::getDueReminders)

    private fun getDueReminders(userId: String): List<DueReminder> {
        val profile = getProfile(userId)
        val reminders = getReminders(profile)
        return getCoverages(profile)
            .filter { it.coveredNow && it.checkupId in reminders }
            .map { DueReminder(userId, it.checkupId) }
    }

    private fun getProfileId(userId: String): Long = getProfile(userId).requireId()

    private fun HealthProfile.requireId(): Long = id ?: throw ProfileNotFound()

    private fun checkPeriod(
        checkupId: CheckupId,
        period: Period,
    ) {
        val currentPeriod = coverageService.getCurrentPeriod(checkupId)
        if (period.unit != currentPeriod.unit || period > currentPeriod) throw InvalidPeriod()
    }
}
