package healthprofile

import healthprofile.domain.converter.PeriodToText
import healthprofile.domain.converter.TextToPeriod
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.data.jdbc.core.convert.JdbcCustomConversions
import java.time.Clock
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

private val BERLIN = ZoneId.of("Europe/Berlin")

@Configuration
class AppConfig {
    private val logger = LoggerFactory.getLogger(javaClass)

    // Tests replace it to choose today's date. HEALTH_PROFILE_TODAY does the same for a demo.
    @Bean
    fun clock(
        @Value("\${health-profile.today}") today: String,
    ): Clock {
        if (today.isBlank()) return Clock.systemUTC()
        val date = LocalDate.parse(today)
        logger.warn("Today's date is fixed at {}. Coverage is worked out for that day.", date)
        return Clock.fixed(date.atTime(LocalTime.NOON).atZone(BERLIN).toInstant(), BERLIN)
    }

    @Bean
    fun jdbcCustomConversions() = JdbcCustomConversions(listOf(PeriodToText, TextToPeriod))
}
