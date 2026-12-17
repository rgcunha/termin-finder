package healthprofile

import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import kotlin.test.assertEquals

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration::class)
class HealthIntTest
    @Autowired
    constructor(
        private val mockMvc: MockMvc,
        private val jdbcClient: JdbcClient,
    ) {
        @Test
        fun `is healthy when the database is reachable`() {
            mockMvc.get("/actuator/health").andExpect {
                status { isOk() }
                jsonPath("$.status") { value("UP") }
            }
        }

        @Test
        fun `creates the tables at startup`() {
            val profiles = jdbcClient.sql("select count(*) from health_profile").query(Int::class.java).single()
            val lastCheckups = jdbcClient.sql("select count(*) from last_checkup").query(Int::class.java).single()

            assertEquals(0, profiles)
            assertEquals(0, lastCheckups)
        }
    }
