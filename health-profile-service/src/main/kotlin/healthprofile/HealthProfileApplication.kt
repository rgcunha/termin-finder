package healthprofile

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication
class HealthProfileApplication

fun main(args: Array<String>) {
    runApplication<HealthProfileApplication>(*args)
}
