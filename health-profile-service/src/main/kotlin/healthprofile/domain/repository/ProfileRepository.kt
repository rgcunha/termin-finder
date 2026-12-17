package healthprofile.domain.repository

import healthprofile.domain.model.HealthProfile
import org.springframework.data.repository.CrudRepository

interface ProfileRepository : CrudRepository<HealthProfile, Long> {
    fun findByUserId(userId: String): HealthProfile?
}
