package healthprofile.domain.service

import healthprofile.domain.model.AgeGroup
import healthprofile.domain.model.CheckupId
import healthprofile.domain.model.Coverage
import healthprofile.domain.model.Period
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.EnumSource
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class CoverageServiceTest {
    private val december2026 = "2026-12-17T12:00:00Z"

    private fun coverageOf(
        checkupId: CheckupId,
        ageGroup: AgeGroup,
        last: String? = null,
        now: String = december2026,
    ): Coverage {
        val coverageService = CoverageService(Clock.fixed(Instant.parse(now), ZoneOffset.UTC))
        val lastCheckups = last?.let { mapOf(checkupId to Period.parse(it)!!) } ?: emptyMap()
        return coverageService.getCoverages(ageGroup, lastCheckups).single { it.checkupId == checkupId }
    }

    private fun assertCoveredNow(coverage: Coverage) {
        assertEquals(Triple(true, null, null), coverage.toAnswer())
    }

    private fun assertCoveredFrom(
        period: String,
        coverage: Coverage,
    ) {
        assertEquals(Triple(false, period, null), coverage.toAnswer())
    }

    private fun assertCoveredFromAge(
        age: Int,
        coverage: Coverage,
    ) {
        assertEquals(Triple(false, null, age), coverage.toAnswer())
    }

    private fun Coverage.toAnswer() = Triple(coveredNow, coveredFrom?.toString(), coveredFromAge)

    @ParameterizedTest
    @EnumSource(AgeGroup::class)
    fun `answers for each check-up once, with its source`(ageGroup: AgeGroup) {
        val coverages = CoverageService(Clock.systemUTC()).getCoverages(ageGroup, emptyMap())

        assertEquals(CheckupId.entries, coverages.map { it.checkupId })
        val sources = coverages.associate { it.checkupId to it.sourceUrl }
        assertContains(sources.getValue(CheckupId.SKIN), "KFE-RL")
        assertContains(sources.getValue(CheckupId.CHECKUP), "GU-RL")
        assertContains(sources.getValue(CheckupId.DENTIST), "zahnvorsorgeuntersuchungen")
        assertTrue(coverages.all { it.sourceCheckedOn >= LocalDate.of(2026, 12, 17) })
    }

    @Test
    fun `covers skin cancer screening from 35`() {
        assertCoveredFromAge(35, coverageOf(CheckupId.SKIN, AgeGroup.AGE_18_34))
        assertCoveredFromAge(35, coverageOf(CheckupId.SKIN, AgeGroup.AGE_18_34, last = "2020"))
    }

    @ParameterizedTest
    @EnumSource(AgeGroup::class, names = ["AGE_18_34"], mode = EnumSource.Mode.EXCLUDE)
    fun `covers skin cancer screening every 2 years`(ageGroup: AgeGroup) {
        assertCoveredNow(coverageOf(CheckupId.SKIN, ageGroup))
        assertCoveredNow(coverageOf(CheckupId.SKIN, ageGroup, last = "2024"))
        assertCoveredFrom("2027", coverageOf(CheckupId.SKIN, ageGroup, last = "2025"))
        assertCoveredFrom("2028", coverageOf(CheckupId.SKIN, ageGroup, last = "2026"))
    }

    @Test
    fun `covers the general check-up once before 35`() {
        assertCoveredNow(coverageOf(CheckupId.CHECKUP, AgeGroup.AGE_18_34))
        assertCoveredFromAge(35, coverageOf(CheckupId.CHECKUP, AgeGroup.AGE_18_34, last = "2015"))
    }

    @ParameterizedTest
    @EnumSource(AgeGroup::class, names = ["AGE_18_34"], mode = EnumSource.Mode.EXCLUDE)
    fun `covers the general check-up every 3 years from 35`(ageGroup: AgeGroup) {
        assertCoveredNow(coverageOf(CheckupId.CHECKUP, ageGroup))
        assertCoveredNow(coverageOf(CheckupId.CHECKUP, ageGroup, last = "2023"))
        assertCoveredFrom("2027", coverageOf(CheckupId.CHECKUP, ageGroup, last = "2024"))
        assertCoveredFrom("2028", coverageOf(CheckupId.CHECKUP, ageGroup, last = "2025"))
    }

    @ParameterizedTest
    @EnumSource(AgeGroup::class)
    fun `covers the dentist once per half-year`(ageGroup: AgeGroup) {
        assertCoveredNow(coverageOf(CheckupId.DENTIST, ageGroup))
        assertCoveredNow(coverageOf(CheckupId.DENTIST, ageGroup, last = "2026-H1"))
        assertCoveredFrom("2027-H1", coverageOf(CheckupId.DENTIST, ageGroup, last = "2026-H2"))
    }

    // Berlin is an hour ahead of UTC in winter and two in summer.
    @ParameterizedTest
    @CsvSource(
        "SKIN, 2025, 2026-12-31T22:59:59Z, false",
        "SKIN, 2025, 2026-12-31T23:00:00Z, true",
        "DENTIST, 2026-H1, 2026-06-30T21:59:59Z, false",
        "DENTIST, 2026-H1, 2026-06-30T22:00:00Z, true",
    )
    fun `starts a new period at midnight in Berlin`(
        checkupId: CheckupId,
        last: String,
        now: String,
        coveredNow: Boolean,
    ) {
        assertEquals(coveredNow, coverageOf(checkupId, AgeGroup.AGE_35_59, last, now).coveredNow)
    }
}
