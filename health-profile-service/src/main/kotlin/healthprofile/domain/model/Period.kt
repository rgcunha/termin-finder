package healthprofile.domain.model

import com.fasterxml.jackson.annotation.JsonCreator
import com.fasterxml.jackson.annotation.JsonValue
import java.time.LocalDate

/** A calendar year, such as `2025`, or half of one, such as `2026-H2`. */
data class Period(
    val year: Int,
    val half: Int? = null,
) : Comparable<Period> {
    val unit: PeriodUnit get() = if (half == null) PeriodUnit.YEAR else PeriodUnit.HALF_YEAR

    /** Adds years to a year, and half-years to a half-year. */
    operator fun plus(count: Int): Period {
        if (half == null) return Period(year + count)
        val halfYears = year * 2 + (half - 1) + count
        return Period(year = halfYears / 2, half = halfYears % 2 + 1)
    }

    override fun compareTo(other: Period): Int = compareValuesBy(this, other, Period::year, Period::half)

    @JsonValue
    override fun toString(): String = if (half == null) "$year" else "$year-H$half"

    companion object {
        private val FORMAT = Regex("""(\d{4})(?:-H([12]))?""")

        fun parse(text: String): Period? {
            val (year, half) = FORMAT.matchEntire(text)?.destructured ?: return null
            return Period(year.toInt(), half.toIntOrNull())
        }

        /** Reads a period from JSON or the database. The message never repeats the text. */
        @JvmStatic
        @JsonCreator
        fun fromText(text: String): Period = parse(text) ?: throw IllegalArgumentException("Not a period")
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
