package healthprofile.domain.api

import healthprofile.TestcontainersConfiguration
import org.hamcrest.Matchers.nullValue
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
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import kotlin.test.assertEquals

private const val PROFILE_PATH = "/profiles/12345"
private const val PROFILE = """{"ageGroup":"35-59","lastCheckups":{"skin":"2025","dentist":"2026-H2"}}"""

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration::class, ProfilesControllerIntTest.FixedClock::class)
@WithMockUser
class ProfilesControllerIntTest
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

        private fun putProfile(
            profile: String,
            path: String = PROFILE_PATH,
        ): ResultActionsDsl =
            mockMvc.put(path) {
                contentType = APPLICATION_JSON
                content = profile
            }

        private fun assertStored(
            profile: String,
            path: String = PROFILE_PATH,
        ) {
            mockMvc.get(path).andExpect {
                status { isOk() }
                content { json(profile) }
            }
        }

        private fun countRows(table: String): Int =
            jdbcClient.sql("select count(*) from $table").query(Int::class.java).single()

        @Test
        fun `stores a profile and returns it`() {
            putProfile(PROFILE).andExpect {
                status { isOk() }
                content { json(PROFILE) }
            }
            assertStored(PROFILE)
        }

        @Test
        fun `replaces the earlier profile`() {
            val newProfile = """{"ageGroup":"60-74","lastCheckups":{"checkup":"2024"}}"""
            putProfile(PROFILE)
            putProfile(newProfile).andExpect { status { isOk() } }

            assertStored(newProfile)
            assertEquals(1, countRows("health_profile"))
            assertEquals(1, countRows("last_checkup"))
        }

        @Test
        fun `keeps users apart`() {
            val otherProfile = """{"ageGroup":"75+","lastCheckups":{}}"""
            putProfile(PROFILE)
            putProfile(otherProfile, "/profiles/other-user")

            assertStored(PROFILE)
            assertStored(otherProfile, "/profiles/other-user")
        }

        @Test
        fun `answers 404 for a user without a profile`() {
            mockMvc.get(PROFILE_PATH).andExpect { status { isNotFound() } }
            mockMvc.get("$PROFILE_PATH/coverage").andExpect { status { isNotFound() } }
        }

        @Test
        fun `deletes everything about a user, and only that user`() {
            putProfile(PROFILE)
            putProfile(PROFILE, "/profiles/other-user")
            mockMvc.delete(PROFILE_PATH).andExpect { status { isNoContent() } }

            mockMvc.get(PROFILE_PATH).andExpect { status { isNotFound() } }
            assertStored(PROFILE, "/profiles/other-user")
            assertEquals(1, countRows("health_profile"))
            assertEquals(2, countRows("last_checkup"))
        }

        @Test
        fun `answers 204 when there is nothing to delete`() {
            mockMvc.delete(PROFILE_PATH).andExpect { status { isNoContent() } }
        }

        @Test
        fun `works out the coverage from the stored profile`() {
            putProfile(PROFILE)
            mockMvc.get("$PROFILE_PATH/coverage").andExpect {
                status { isOk() }
                jsonPath("$.length()") { value(3) }
                jsonPath("$[0].checkupId") { value("skin") }
                jsonPath("$[0].coveredNow") { value(false) }
                jsonPath("$[0].coveredFrom") { value("2027") }
                jsonPath("$[0].coveredFromAge") { value(nullValue()) }
                jsonPath("$[0].sourceUrl") { isString() }
                jsonPath("$[0].sourceCheckedOn") { value("2026-12-17") }
                jsonPath("$[1].checkupId") { value("checkup") }
                jsonPath("$[1].coveredNow") { value(true) }
                jsonPath("$[2].checkupId") { value("dentist") }
                jsonPath("$[2].coveredFrom") { value("2027-H1") }
            }
        }

        @ParameterizedTest
        @ValueSource(
            strings = [
                "not json",
                """{}""",
                """{"ageGroup":"35-59"}""",
                """{"ageGroup":"35-59","lastCheckup":{"skin":"2025"}}""",
                """{"lastCheckups":{}}""",
                """{"ageGroup":"35","lastCheckups":{}}""",
                """{"ageGroup":0,"lastCheckups":{}}""",
                """{"ageGroup":"35-59","lastCheckups":{"covid":"2025"}}""",
                """{"ageGroup":"35-59","lastCheckups":{"0":"2025"}}""",
                """{"ageGroup":"35-59","lastCheckups":{"skin":null}}""",
                """{"ageGroup":"35-59","lastCheckups":{"skin":"abc"}}""",
                """{"ageGroup":"35-59","lastCheckups":{"dentist":"2026-H3"}}""",
                """{"ageGroup":"35-59","lastCheckups":{"dentist":"2026"}}""",
                """{"ageGroup":"35-59","lastCheckups":{"skin":"2026-H1"}}""",
                """{"ageGroup":"35-59","lastCheckups":{"skin":"2027"}}""",
                """{"ageGroup":"35-59","lastCheckups":{"dentist":"2027-H1"}}""",
            ],
        )
        fun `rejects an invalid profile and keeps the stored one`(profile: String) {
            putProfile(PROFILE)
            putProfile(profile).andExpect { status { isBadRequest() } }

            assertStored(PROFILE)
        }

        @Test
        fun `accepts user IDs of up to 64 characters`() {
            putProfile(PROFILE, "/profiles/" + "a".repeat(64)).andExpect { status { isOk() } }
            putProfile(PROFILE, "/profiles/" + "a".repeat(65)).andExpect { status { isBadRequest() } }
        }
    }
