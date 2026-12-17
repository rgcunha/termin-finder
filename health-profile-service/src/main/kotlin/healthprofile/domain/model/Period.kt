package healthprofile.domain.model

import java.time.LocalDate

/** A calendar year, such as `2025`, or half of one, such as `2026-H2`. */
data class Period(
    val year: Int,
    val half: Int? = null,
) {
    /** Adds years to a year, and half-years to a half-year. */
    operator fun plus(count: Int): Period {
        if (half == null) return Period(year + count)
        val halfYears = year * 2 + (half - 1) + count
        return Period(year = halfYears / 2, half = halfYears % 2 + 1)
    }

    fun isAfter(other: Period): Boolean = compareValuesBy(this, other, Period::year, Period::half) > 0

    override fun toString(): String = if (half == null) "$year" else "$year-H$half"

    companion object {
        private val FORMAT = Regex("""(\d{4})(?:-H([12]))?""")

        fun parse(text: String): Period? {
            val (year, half) = FORMAT.matchEntire(text)?.destructured ?: return null
            return Period(year.toInt(), half.toIntOrNull())
        }
    }
}

enum class PeriodUnit {
    YEAR,
    HALF_YEAR,
    ;

    fun periodOf(date: LocalDate): Period =
        when (this) {
            YEAR -> Period(date.year)
            HALF_YEAR -> Period(date.year, half = if (date.monthValue <= 6) 1 else 2)
        }
}
