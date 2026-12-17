package healthprofile.domain.service

import healthprofile.domain.model.AgeGroup
import healthprofile.domain.model.CheckupId
import healthprofile.domain.model.Coverage
import healthprofile.domain.model.Period
import healthprofile.domain.service.Frequency.Every
import healthprofile.domain.service.Frequency.NotYet
import healthprofile.domain.service.Frequency.Once
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId

private val BERLIN = ZoneId.of("Europe/Berlin")

@Service
class CoverageService(
    private val clock: Clock,
) {
    fun getCoverages(
        ageGroup: AgeGroup,
        lastCheckups: Map<CheckupId, Period>,
    ): List<Coverage> = coverageRules.map { rule -> toCoverage(rule, ageGroup, lastCheckups[rule.checkupId]) }

    /** This year, or this half-year, depending on how the check-up's rule counts. */
    fun getCurrentPeriod(checkupId: CheckupId): Period =
        currentPeriod(coverageRules.first { it.checkupId == checkupId })

    private fun toCoverage(
        rule: CoverageRule,
        ageGroup: AgeGroup,
        last: Period?,
    ): Coverage =
        when (val frequency = rule.frequencies.getValue(ageGroup)) {
            is NotYet -> coverage(rule, coveredFromAge = frequency.fromAge)
            is Once -> coverageOnce(rule, frequency, last)
            is Every -> coverageEvery(rule, frequency, last)
        }

    private fun coverageOnce(
        rule: CoverageRule,
        frequency: Once,
        last: Period?,
    ): Coverage {
        if (last == null) return coverage(rule, coveredNow = true)
        return coverage(rule, coveredFromAge = frequency.againFromAge)
    }

    private fun coverageEvery(
        rule: CoverageRule,
        frequency: Every,
        last: Period?,
    ): Coverage {
        if (last == null) return coverage(rule, coveredNow = true)
        val next = last + frequency.periods
        if (next.isAfter(currentPeriod(rule))) return coverage(rule, coveredFrom = next)
        return coverage(rule, coveredNow = true)
    }

    private fun currentPeriod(rule: CoverageRule): Period {
        val today = LocalDate.now(clock.withZone(BERLIN))
        return rule.periodUnit.periodOf(today)
    }

    private fun coverage(
        rule: CoverageRule,
        coveredNow: Boolean = false,
        coveredFrom: Period? = null,
        coveredFromAge: Int? = null,
    ) = Coverage(
        checkupId = rule.checkupId,
        coveredNow = coveredNow,
        coveredFrom = coveredFrom,
        coveredFromAge = coveredFromAge,
        sourceUrl = rule.sourceUrl,
        sourceCheckedOn = rule.sourceCheckedOn,
    )
}
