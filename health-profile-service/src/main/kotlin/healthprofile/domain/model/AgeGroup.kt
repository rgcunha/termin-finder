package healthprofile.domain.model

import com.fasterxml.jackson.annotation.JsonValue

enum class AgeGroup(
    @get:JsonValue val value: String,
) {
    AGE_18_34("18-34"),
    AGE_35_59("35-59"),
    AGE_60_74("60-74"),
    AGE_75_PLUS("75+"),
}
