package healthprofile.domain.converter

import healthprofile.domain.model.Period
import org.springframework.core.convert.converter.Converter
import org.springframework.data.convert.ReadingConverter
import org.springframework.data.convert.WritingConverter

// The database stores a period as text, such as '2026-H2', the same as the API.

@WritingConverter
object PeriodToText : Converter<Period, String> {
    override fun convert(source: Period): String = source.toString()
}

@ReadingConverter
object TextToPeriod : Converter<String, Period> {
    override fun convert(source: String): Period = Period.fromText(source)
}
