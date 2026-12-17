package healthprofile.domain.api

import healthprofile.domain.model.AgeGroup
import healthprofile.domain.model.CheckupId
import healthprofile.domain.model.Period
import java.time.LocalDate

data class ProfileDTO(
    val ageGroup: AgeGroup,
    val lastCheckups: Map<CheckupId, Period>,
)

data class CoverageDTO(
    val checkupId: CheckupId,
    val coveredNow: Boolean,
    val coveredFrom: Period?,
    val coveredFromAge: Int?,
    val sourceUrl: String,
    val sourceCheckedOn: LocalDate,
)
