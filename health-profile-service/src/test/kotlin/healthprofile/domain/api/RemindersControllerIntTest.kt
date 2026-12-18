package healthprofile.domain.api

import healthprofile.TestcontainersConfiguration
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType.APPLICATION_JSON
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.security.test.context.support.WithMockUser
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import kotlin.test.assertEquals

private const val PROFILE_PATH = "/profiles/12345"

// On 17 December 2026, skin cancer screening is covered again and the dentist isn't.
private const val PROFILE = """{"ageGroup":"35-59","lastCheckups":{"skin":"2024","dentist":"2026-H2"}}"""

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration::class, RemindersControllerIntTest.FixedClock::class)
@WithMockUser
class RemindersControllerIntTest
    @Autowired
    constructor(
        private val mockMvc: MockMvc,
        private val jdbcClient: JdbcClient,
    ) {
        @TestConfiguration
        class FixedClock {
            @Bean
            @Primary
            fun december2026(): Clock = Clock.fixed(Instant.parse("2026-12-17T12:00:00Z"), ZoneOffset.UTC)
        }

        @BeforeEach
        fun deleteProfiles() {
            jdbcClient.sql("delete from health_profile").update()
        }

        private fun putProfile(path: String = PROFILE_PATH) {
            mockMvc
                .put(path) {
                    contentType = APPLICATION_JSON
                    content = PROFILE
                }.andExpect { status { isOk() } }
        }

        private fun putReminder(
            checkupId: String,
            path: String = PROFILE_PATH,
        ) = mockMvc.put("$path/reminders/$checkupId")

        private fun assertReminders(reminders: String) {
            mockMvc.get(PROFILE_PATH).andExpect {
                status { isOk() }
                content { json("""{"reminders":$reminders}""") }
            }
        }

        private fun countReminders(): Int =
            jdbcClient.sql("select count(*) from reminder").query(Int::class.java).single()

        @Test
        fun `stores reminders, once each, and returns them with the profile`() {
            putProfile()
            putReminder("dentist").andExpect { status { isNoContent() } }
            putReminder("dentist").andExpect { status { isNoContent() } }
            putReminder("skin").andExpect { status { isNoContent() } }

            assertReminders("""["dentist","skin"]""")
            assertEquals(2, countReminders())
        }

        @Test
        fun `returns no reminders for a new profile`() {
            putProfile()

            assertReminders("[]")
        }

        @Test
        fun `deletes a reminder, also twice and without a profile`() {
            putProfile()
            putReminder("dentist")
            repeat(2) {
                mockMvc.delete("$PROFILE_PATH/reminders/dentist").andExpect { status { isNoContent() } }
            }
            mockMvc.delete("/profiles/nobody/reminders/dentist").andExpect { status { isNoContent() } }

            assertReminders("[]")
        }

        @Test
        fun `answers 404 for a reminder without a profile`() {
            putReminder("dentist").andExpect { status { isNotFound() } }
        }

        @ParameterizedTest
        @ValueSource(strings = ["DENTIST", "flu"])
        fun `answers 400 for an unknown check-up`(checkupId: String) {
            putProfile()

            putReminder(checkupId).andExpect { status { isBadRequest() } }
            mockMvc.delete("$PROFILE_PATH/reminders/$checkupId").andExpect { status { isBadRequest() } }
            assertEquals(0, countReminders())
        }

        @Test
        fun `keeps reminders when the profile is replaced`() {
            putProfile()
            putReminder("dentist")
            putProfile()

            assertReminders("""["dentist"]""")
        }

        @Test
        fun `deletes reminders with the profile`() {
            putProfile()
            putReminder("dentist")
            mockMvc.delete(PROFILE_PATH).andExpect { status { isNoContent() } }

            assertEquals(0, countReminders())
        }

        @Test
        fun `lists only reminders whose check-up is covered now`() {
            putProfile()
            putReminder("skin")
            putReminder("dentist")
            putProfile("/profiles/without-reminders")

            mockMvc.get("/reminders/due").andExpect {
                status { isOk() }
                content { json("""[{"userId":"12345","checkupId":"skin"}]""", strict = true) }
            }
        }
    }
