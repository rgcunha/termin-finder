package healthprofile.domain.api

import org.slf4j.LoggerFactory
import org.springframework.dao.DataAccessException
import org.springframework.data.relational.core.conversion.DbActionExecutionException
import org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestControllerAdvice

@RestControllerAdvice
class DatabaseErrorHandler {
    private val logger = LoggerFactory.getLogger(javaClass)

    // The message of a database error can contain the stored data, so only its type is logged.
    @ExceptionHandler(DataAccessException::class, DbActionExecutionException::class)
    @ResponseStatus(INTERNAL_SERVER_ERROR)
    fun handle(error: Exception) {
        val types = generateSequence<Throwable>(error) { it.cause }.map { it.javaClass.simpleName }
        logger.error("Database error: {}", types.joinToString(" < "))
    }
}
