package healthprofile

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration
class AppConfig {
    // Tests replace it to choose today's date.
    @Bean
    fun clock(): Clock = Clock.systemUTC()
}
