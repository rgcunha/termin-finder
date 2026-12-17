package healthprofile

import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType.APPLICATION_JSON
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration::class)
class SecurityIntTest
    @Autowired
    constructor(
        private val mockMvc: MockMvc,
        private val jdbcClient: JdbcClient,
        @Value("\${health-profile.password}") private val password: String,
    ) {
        @Test
        fun `rejects a request without a password`() {
            mockMvc.get("/unknown").andExpect { status { isUnauthorized() } }
            mockMvc.put("/unknown").andExpect { status { isUnauthorized() } }
        }

        @Test
        fun `rejects a wrong password or username`() {
            mockMvc
                .get("/unknown") { with(httpBasic("termin-finder", "wrong")) }
                .andExpect { status { isUnauthorized() } }
            mockMvc
                .get("/unknown") { with(httpBasic("someone-else", password)) }
                .andExpect { status { isUnauthorized() } }
        }

        @Test
        fun `does not touch profiles without the password`() {
            mockMvc
                .put("/profiles/someone") {
                    contentType = APPLICATION_JSON
                    content = """{"ageGroup":"35-59","lastCheckups":{}}"""
                }.andExpect { status { isUnauthorized() } }
            mockMvc.delete("/profiles/someone").andExpect { status { isUnauthorized() } }

            assertEquals(0, jdbcClient.sql("select count(*) from health_profile").query(Int::class.java).single())
        }

        @Test
        fun `lets a request with the password through`() {
            mockMvc
                .get("/unknown") { with(httpBasic("termin-finder", password)) }
                .andExpect { status { isNotFound() } }
            mockMvc
                .put("/unknown") { with(httpBasic("termin-finder", password)) }
                .andExpect { status { isNotFound() } }
        }

        @Test
        fun `answers the health check without a password, but no other actuator route`() {
            mockMvc.get("/actuator/health").andExpect { status { isOk() } }
            mockMvc.get("/actuator").andExpect { status { isUnauthorized() } }
        }

        @ParameterizedTest
        @ValueSource(strings = ["", "1234567890123456789012345678901"])
        fun `does not start with a short password, and does not show it`(shortPassword: String) {
            val error = assertFailsWith<IllegalArgumentException> { WebSecurityConfig(shortPassword) }

            assertFalse(shortPassword.isNotEmpty() && error.message!!.contains(shortPassword))
        }
    }
