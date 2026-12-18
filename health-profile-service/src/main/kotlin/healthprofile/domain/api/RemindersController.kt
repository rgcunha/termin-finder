package healthprofile.domain.api

import healthprofile.domain.converter.toCheckupId
import healthprofile.domain.converter.toDTO
import healthprofile.domain.service.ProfileService
import org.springframework.http.HttpStatus.NO_CONTENT
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
class RemindersController(
    private val profileService: ProfileService,
) {
    @PutMapping("/profiles/{userId}/reminders/{checkupId}")
    @ResponseStatus(NO_CONTENT)
    fun addReminder(
        @PathVariable userId: String,
        @PathVariable checkupId: String,
    ) = profileService.addReminder(userId, checkupId.toCheckupId())

    @DeleteMapping("/profiles/{userId}/reminders/{checkupId}")
    @ResponseStatus(NO_CONTENT)
    fun deleteReminder(
        @PathVariable userId: String,
        @PathVariable checkupId: String,
    ) = profileService.deleteReminder(userId, checkupId.toCheckupId())

    @GetMapping("/reminders/due")
    fun getDueReminders(): List<DueReminderDTO> = profileService.getDueReminders().map { it.toDTO() }
}
