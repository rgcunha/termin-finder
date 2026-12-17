package healthprofile.domain.model

import org.springframework.data.annotation.Id
import org.springframework.data.relational.core.mapping.MappedCollection

/** Only facts. What's covered is worked out from them on every request. */
data class HealthProfile(
    @Id val id: Long? = null,
    val userId: String,
    val ageGroup: AgeGroup,
    @MappedCollection(idColumn = "profile_id") val lastCheckups: Set<LastCheckup>,
)

data class LastCheckup(
    val checkupId: CheckupId,
    val period: String,
)
