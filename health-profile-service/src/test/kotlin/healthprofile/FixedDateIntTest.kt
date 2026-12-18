package healthprofile

import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType.APPLICATION_JSON
import org.springframework.security.test.context.support.WithMockUser
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put
import java.time.format.DateTimeParseException
import kotlin.test.assertContains

@SpringBootTest(properties = ["health-profile.today=2027-01-04"])
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration::class)
@ExtendWith(OutputCaptureExtension::class)
@WithMockUser
class FixedDateIntTest
    @Autowired
    constructor(
        private val mockMvc: MockMvc,
    ) {
        @Test
        fun `works out coverage for the chosen date`() {
            // A dentist check-up in the second half of 2026 is covered again in 2027.
            mockMvc
                .put("/profiles/fixed-date") {
                    contentType = APPLICATION_JSON
                    content = """{"ageGroup":"35-59","lastCheckups":{"dentist":"2026-H2"}}"""
                }.andExpect { status { isOk() } }

            mockMvc.get("/profiles/fixed-date/coverage").andExpect {
                status { isOk() }
                jsonPath("$[?(@.checkupId == 'dentist')].coveredNow") { value(true) }
            }
        }

        @Test
        fun `warns that the date is fixed`(output: CapturedOutput) {
            // The context logs it once, at startup, which may be before this test's capture.
            AppConfig().clock("2027-01-04")

            assertContains(output.all, "Today's date is fixed at 2027-01-04")
        }

        @Test
        fun `refuses an invalid date`() {
            assertThrows<DateTimeParseException> { AppConfig().clock("4 January") }
        }
    }
