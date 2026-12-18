package healthprofile.domain.converter

import healthprofile.domain.api.CoverageDTO
import healthprofile.domain.api.DueReminderDTO
import healthprofile.domain.api.ProfileDTO
import healthprofile.domain.model.CheckupId
import healthprofile.domain.model.Coverage
import healthprofile.domain.model.DueReminder
import healthprofile.domain.model.HealthProfile
import healthprofile.domain.model.LastCheckup

fun ProfileDTO.toEntity(userId: String) =
    HealthProfile(
        userId = userId,
        ageGroup = ageGroup,
        lastCheckups = lastCheckups.map { (checkupId, period) -> LastCheckup(checkupId, period) }.toSet(),
    )

fun HealthProfile.toDTO(reminders: Set<CheckupId> = emptySet()) =
    ProfileDTO(
        ageGroup = ageGroup,
        lastCheckups = lastCheckups.associate { it.checkupId to it.period },
        reminders = reminders,
    )

fun DueReminder.toDTO() = DueReminderDTO(userId = userId, checkupId = checkupId)

fun Coverage.toDTO() =
    CoverageDTO(
        checkupId = checkupId,
        coveredNow = coveredNow,
        coveredFrom = coveredFrom,
        coveredFromAge = coveredFromAge,
        sourceUrl = sourceUrl,
        sourceCheckedOn = sourceCheckedOn,
    )
