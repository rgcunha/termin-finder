package healthprofile.domain.api

import healthprofile.domain.converter.toDTO
import healthprofile.domain.converter.toEntity
import healthprofile.domain.service.ProfileService
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus.NO_CONTENT
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

private const val MAX_USER_ID_LENGTH = 64

@RestController
@RequestMapping("/profiles/{userId}")
class ProfilesController(
    private val profileService: ProfileService,
) {
    @PutMapping
    fun saveProfile(
        @PathVariable @Size(max = MAX_USER_ID_LENGTH) userId: String,
        @RequestBody profile: ProfileDTO,
    ): ProfileDTO {
        val savedProfile = profileService.saveProfile(profile.toEntity(userId))
        return savedProfile.toDTO(profileService.getReminders(savedProfile))
    }

    @GetMapping
    fun getProfile(
        @PathVariable userId: String,
    ): ProfileDTO {
        val profile = profileService.getProfile(userId)
        return profile.toDTO(profileService.getReminders(profile))
    }

    @DeleteMapping
    @ResponseStatus(NO_CONTENT)
    fun deleteProfile(
        @PathVariable userId: String,
    ) = profileService.deleteProfile(userId)

    @GetMapping("/coverage")
    fun getCoverages(
        @PathVariable userId: String,
    ): List<CoverageDTO> = profileService.getCoverages(userId).map { it.toDTO() }
}
