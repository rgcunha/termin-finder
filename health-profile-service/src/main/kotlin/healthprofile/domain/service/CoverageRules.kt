package healthprofile.domain.service

import healthprofile.domain.model.AgeGroup
import healthprofile.domain.model.AgeGroup.AGE_18_34
import healthprofile.domain.model.AgeGroup.AGE_35_59
import healthprofile.domain.model.AgeGroup.AGE_60_74
import healthprofile.domain.model.AgeGroup.AGE_75_PLUS
import healthprofile.domain.model.CheckupId
import healthprofile.domain.model.PeriodUnit
import healthprofile.domain.service.Frequency.Every
import healthprofile.domain.service.Frequency.NotYet
import healthprofile.domain.service.Frequency.Once
import java.time.LocalDate

/** How often public insurance covers a check-up for one age group. */
sealed interface Frequency {
    data class NotYet(
        val fromAge: Int,
    ) : Frequency

    data class Once(
        val againFromAge: Int,
    ) : Frequency

    /** Counted in the rule's period unit: every 2 years, or every half-year. */
    data class Every(
        val periods: Int,
    ) : Frequency
}

data class CoverageRule(
    val checkupId: CheckupId,
    val periodUnit: PeriodUnit,
    val frequencies: Map<AgeGroup, Frequency>,
    val sourceUrl: String,
    val sourceCheckedOn: LocalDate,
)

/** The only place that knows the rules. After checking a source again, update its date. */
val coverageRules =
    listOf(
        // § 29: every second year from 35, counted in calendar years.
        CoverageRule(
            checkupId = CheckupId.SKIN,
            periodUnit = PeriodUnit.YEAR,
            frequencies =
                mapOf(
                    AGE_18_34 to NotYet(fromAge = 35),
                    AGE_35_59 to Every(2),
                    AGE_60_74 to Every(2),
                    AGE_75_PLUS to Every(2),
                ),
            sourceUrl = "https://www.g-ba.de/downloads/62-492-4074/KFE-RL_2025-12-18_iK-2026-03-12.pdf",
            sourceCheckedOn = LocalDate.of(2026, 12, 17),
        ),
        // § 2: once from 18 to 34. From 35, not in the two calendar years after the last one.
        CoverageRule(
            checkupId = CheckupId.CHECKUP,
            periodUnit = PeriodUnit.YEAR,
            frequencies =
                mapOf(
                    AGE_18_34 to Once(againFromAge = 35),
                    AGE_35_59 to Every(3),
                    AGE_60_74 to Every(3),
                    AGE_75_PLUS to Every(3),
                ),
            sourceUrl = "https://www.g-ba.de/downloads/62-492-2383/GU-RL_2020-11-20_iK-2021-02-12.pdf",
            sourceCheckedOn = LocalDate.of(2026, 12, 17),
        ),
        // From 18, once per half calendar year.
        CoverageRule(
            checkupId = CheckupId.DENTIST,
            periodUnit = PeriodUnit.HALF_YEAR,
            frequencies = AgeGroup.entries.associateWith { Every(1) },
            sourceUrl = "https://www.bundesgesundheitsministerium.de/zahnvorsorgeuntersuchungen",
            sourceCheckedOn = LocalDate.of(2026, 12, 17),
        ),
    )
