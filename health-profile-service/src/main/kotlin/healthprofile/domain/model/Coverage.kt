package healthprofile.domain.model

import java.time.LocalDate

/** Either covered now, or from a period, or from an age. */
data class Coverage(
    val checkupId: CheckupId,
    val coveredNow: Boolean,
    val coveredFrom: Period?,
    val coveredFromAge: Int?,
    val sourceUrl: String,
    val sourceCheckedOn: LocalDate,
)
