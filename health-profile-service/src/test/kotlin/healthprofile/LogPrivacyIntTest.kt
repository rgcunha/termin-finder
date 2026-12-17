package healthprofile

import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType.APPLICATION_JSON
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.web.servlet.client.RestTestClient
import kotlin.test.assertContains
import kotlin.test.assertFalse

private const val USER_ID = "secret-user-id"

/** Uses a real server, because Tomcat logs errors too. */
@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(TestcontainersConfiguration::class)
@ExtendWith(OutputCaptureExtension::class)
class LogPrivacyIntTest
    @Autowired
    constructor(
        private val jdbcClient: JdbcClient,
        @Value("\${health-profile.password}") password: String,
        @LocalServerPort port: Int,
    ) {
        private val client =
            RestTestClient
                .bindToServer()
                .baseUrl("http://localhost:$port")
                .defaultHeaders { it.setBasicAuth("termin-finder", password) }
                .build()

        private fun assertPutAnswers(
            status: Int,
            profile: String,
            userId: String = USER_ID,
        ) {
            client
                .put()
                .uri("/profiles/$userId")
                .contentType(APPLICATION_JSON)
                .body(profile)
                .exchange()
                .expectStatus()
                .isEqualTo(status)
        }

        private fun assertPrivate(output: CapturedOutput) {
            listOf(USER_ID, "35-59", "AGE_35_59", "2001", "2999", "secret-value").forEach {
                assertFalse(output.all.contains(it), "The logs contain $it")
            }
        }

        @Test
        fun `keeps profiles out of the logs when requests succeed`(output: CapturedOutput) {
            assertPutAnswers(200, """{"ageGroup":"35-59","lastCheckups":{"skin":"2001"}}""")
            client
                .get()
                .uri("/profiles/$USER_ID/coverage")
                .exchange()
                .expectStatus()
                .isOk
            client
                .delete()
                .uri("/profiles/$USER_ID")
                .exchange()
                .expectStatus()
                .isNoContent

            assertPrivate(output)
        }

        @Test
        fun `keeps rejected requests out of the logs`(output: CapturedOutput) {
            assertPutAnswers(400, "secret-value")
            assertPutAnswers(400, """{"ageGroup":"secret-value","lastCheckups":{}}""")
            assertPutAnswers(400, """{"ageGroup":"35-59","lastCheckups":{"secret-value":"2001"}}""")
            assertPutAnswers(400, """{"ageGroup":"35-59","lastCheckups":{"skin":"2999"}}""")
            assertPutAnswers(400, """{"ageGroup":"35-59","lastCheckups":{}}""", USER_ID.repeat(10))
            client
                .get()
                .uri("/profiles/$USER_ID")
                .exchange()
                .expectStatus()
                .isNotFound

            assertPrivate(output)
        }

        @Test
        fun `logs a database error without the data`(output: CapturedOutput) {
            // Postgres repeats the whole row when a check fails.
            jdbcClient.sql("alter table last_checkup add constraint no_2001 check (period <> '2001')").update()
            try {
                assertPutAnswers(500, """{"ageGroup":"35-59","lastCheckups":{"skin":"2001"}}""")
            } finally {
                jdbcClient.sql("alter table last_checkup drop constraint no_2001").update()
            }

            assertContains(output.all, "Database error")
            assertPrivate(output)
        }
    }
