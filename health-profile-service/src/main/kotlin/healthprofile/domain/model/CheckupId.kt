package healthprofile.domain.model

import com.fasterxml.jackson.annotation.JsonValue

// The values match the service IDs in the bot's src/config/preventive-services.ts.
enum class CheckupId(
    @get:JsonValue val value: String,
) {
    SKIN("skin"),
    CHECKUP("checkup"),
    DENTIST("dentist"),
}
