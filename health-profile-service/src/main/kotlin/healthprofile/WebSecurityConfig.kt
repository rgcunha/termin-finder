package healthprofile

import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.config.Customizer.withDefaults
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity
import org.springframework.security.config.http.SessionCreationPolicy.STATELESS
import org.springframework.security.core.userdetails.User
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.provisioning.InMemoryUserDetailsManager
import org.springframework.security.web.SecurityFilterChain

private const val USERNAME = "termin-finder"
private const val MIN_PASSWORD_LENGTH = 32

@Configuration
@EnableWebSecurity
class WebSecurityConfig(
    @Value("\${health-profile.password}") private val password: String,
) {
    init {
        require(password.length >= MIN_PASSWORD_LENGTH) {
            "HEALTH_PROFILE_PASSWORD must have at least $MIN_PASSWORD_LENGTH characters"
        }
    }

    @Bean
    fun filterChain(http: HttpSecurity): SecurityFilterChain =
        http
            .authorizeHttpRequests {
                it.requestMatchers("/actuator/health").permitAll()
                it.anyRequest().authenticated()
            }.httpBasic(withDefaults())
            // Every request carries the password, so there are no sessions or cookies to protect.
            .sessionManagement { it.sessionCreationPolicy(STATELESS) }
            .csrf { it.disable() }
            .build()

    @Bean
    fun passwordEncoder(): PasswordEncoder = BCryptPasswordEncoder()

    @Bean
    fun users(passwordEncoder: PasswordEncoder): InMemoryUserDetailsManager {
        val user =
            User
                .withUsername(USERNAME)
                .password(passwordEncoder.encode(password))
                .build()
        return InMemoryUserDetailsManager(user)
    }
}
