package healthprofile.domain.service

import healthprofile.domain.api.InvalidPeriod
import healthprofile.domain.api.ProfileDTO
import healthprofile.domain.api.ProfileNotFound
import healthprofile.domain.converter.toEntity
import healthprofile.domain.model.CheckupId
import healthprofile.domain.model.Coverage
import healthprofile.domain.model.HealthProfile
import healthprofile.domain.model.Period
import healthprofile.domain.repository.ProfileRepository
import org.springframework.stereotype.Service

@Service
class ProfileService(
    private val profileRepository: ProfileRepository,
    private val coverageService: CoverageService,
) {
    /** Replaces the user's earlier profile, if there is one. */
    fun saveProfile(
        userId: String,
        profile: ProfileDTO,
    ): HealthProfile {
        profile.lastCheckups.forEach { (checkupId, period) -> checkPeriod(checkupId, period) }
        val existingProfile = profileRepository.findByUserId(userId)
        return profileRepository.save(profile.toEntity(existingProfile?.id, userId))
    }

    fun getProfile(userId: String): HealthProfile = profileRepository.findByUserId(userId) ?: throw ProfileNotFound()

    fun deleteProfile(userId: String) {
        val profile = profileRepository.findByUserId(userId) ?: return
        profileRepository.delete(profile)
    }

    fun getCoverages(userId: String): List<Coverage> {
        val profile = getProfile(userId)
        val lastCheckups = profile.lastCheckups.associate { it.checkupId to toPeriod(it.period) }
        return coverageService.getCoverages(profile.ageGroup, lastCheckups)
    }

    private fun checkPeriod(
        checkupId: CheckupId,
        text: String,
    ) {
        val period = toPeriod(text)
        val currentPeriod = coverageService.getCurrentPeriod(checkupId)
        val isSameUnit = (period.half == null) == (currentPeriod.half == null)
        if (!isSameUnit || period.isAfter(currentPeriod)) throw InvalidPeriod()
    }

    private fun toPeriod(text: String): Period = Period.parse(text) ?: throw InvalidPeriod()
}
