package healthprofile.domain.repository

import healthprofile.domain.model.CheckupId
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository

/** Reminders aren't part of the profile aggregate, so each change is one statement. */
@Repository
class ReminderRepository(
    private val jdbcClient: JdbcClient,
) {
    fun findCheckupIds(profileId: Long): Set<CheckupId> =
        jdbcClient
            .sql("select checkup_id from reminder where profile_id = :profileId")
            .param("profileId", profileId)
            .query(String::class.java)
            .list()
            .mapNotNull { it?.let(CheckupId::valueOf) }
            .toSet()

    fun add(
        profileId: Long,
        checkupId: CheckupId,
    ) {
        jdbcClient
            .sql("insert into reminder (profile_id, checkup_id) values (:profileId, :checkupId) on conflict do nothing")
            .param("profileId", profileId)
            .param("checkupId", checkupId.name)
            .update()
    }

    fun delete(
        profileId: Long,
        checkupId: CheckupId,
    ) {
        jdbcClient
            .sql("delete from reminder where profile_id = :profileId and checkup_id = :checkupId")
            .param("profileId", profileId)
            .param("checkupId", checkupId.name)
            .update()
    }

    fun findUserIdsWithReminders(): List<String> =
        jdbcClient
            .sql("select distinct p.user_id from health_profile p join reminder r on r.profile_id = p.id")
            .query(String::class.java)
            .list()
            .filterNotNull()
}
