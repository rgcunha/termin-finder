package healthprofile.domain.model

import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.ValueSource
import java.time.LocalDate
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PeriodTest {
    @ParameterizedTest
    @ValueSource(strings = ["2025", "2026-H1", "2026-H2"])
    fun `reads and writes the same text`(text: String) {
        assertEquals(text, Period.parse(text).toString())
    }

    @ParameterizedTest
    @ValueSource(strings = ["", "abc", "26", "02025", "2026-H0", "2026-H3", "2026-h1", "2026-12", " 2026"])
    fun `does not read other text`(text: String) {
        assertNull(Period.parse(text))
    }

    @ParameterizedTest
    @CsvSource(
        "2025, 2, 2027",
        "2026-H1, 1, 2026-H2",
        "2026-H2, 1, 2027-H1",
        "2026-H1, 2, 2027-H1",
        "2026-H2, 3, 2028-H1",
    )
    fun `adds years to a year and half-years to a half-year`(
        start: String,
        count: Int,
        expected: String,
    ) {
        assertEquals(expected, (Period.parse(start)!! + count).toString())
    }

    @Test
    fun `knows which period is later`() {
        assertTrue(Period(2027).isAfter(Period(2026)))
        assertFalse(Period(2026).isAfter(Period(2026)))
        assertTrue(Period(2026, 2).isAfter(Period(2026, 1)))
        assertFalse(Period(2026, 2).isAfter(Period(2027, 1)))
    }

    @ParameterizedTest
    @CsvSource(
        "2026-01-01, 2026, 2026-H1",
        "2026-06-30, 2026, 2026-H1",
        "2026-07-01, 2026, 2026-H2",
        "2026-12-31, 2026, 2026-H2",
    )
    fun `finds the period of a date`(
        date: LocalDate,
        year: String,
        halfYear: String,
    ) {
        assertEquals(year, PeriodUnit.YEAR.periodOf(date).toString())
        assertEquals(halfYear, PeriodUnit.HALF_YEAR.periodOf(date).toString())
    }
}
