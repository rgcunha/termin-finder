package healthprofile.domain.converter

import healthprofile.domain.model.CheckupId
import healthprofile.domain.service.UnknownCheckup

/** Reads a check-up ID in a path, such as "dentist", the way JSON does. */
fun String.toCheckupId(): CheckupId = CheckupId.entries.firstOrNull { it.value == this } ?: throw UnknownCheckup()
