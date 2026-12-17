package healthprofile.domain.model

// The values match the service IDs in the bot's src/config/preventive-services.ts.
enum class CheckupId(
    val value: String,
) {
    SKIN("skin"),
    CHECKUP("checkup"),
    DENTIST("dentist"),
}
