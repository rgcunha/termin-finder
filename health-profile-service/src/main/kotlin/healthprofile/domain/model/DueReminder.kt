package healthprofile.domain.model

/** A reminder whose check-up is covered now. */
data class DueReminder(
    val userId: String,
    val checkupId: CheckupId,
)
