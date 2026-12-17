package healthprofile

import healthprofile.domain.converter.PeriodToText
import healthprofile.domain.converter.TextToPeriod
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.data.jdbc.core.convert.JdbcCustomConversions
import java.time.Clock

@Configuration
class AppConfig {
    // Tests replace it to choose today's date.
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun jdbcCustomConversions() = JdbcCustomConversions(listOf(PeriodToText, TextToPeriod))
}
