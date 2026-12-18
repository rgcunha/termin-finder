package healthprofile.domain.service

import org.springframework.http.HttpStatus.BAD_REQUEST
import org.springframework.http.HttpStatus.NOT_FOUND
import org.springframework.web.bind.annotation.ResponseStatus

// Messages can end up in the logs, so they never contain a user ID or an answer.

@ResponseStatus(NOT_FOUND)
class ProfileNotFound : Exception("There is no profile for this user")

@ResponseStatus(BAD_REQUEST)
class UnknownCheckup : Exception("There is no such check-up")

@ResponseStatus(BAD_REQUEST)
class InvalidPeriod : Exception("A period counts in the wrong unit or is in the future")
