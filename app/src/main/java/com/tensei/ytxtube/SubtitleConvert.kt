package com.tensei.ytxtube

import java.util.Locale

/** Turns downloaded caption text (SRT, WebVTT or TTML) into plain .srt text. */
object SubtitleConvert {
    fun toSrt(raw: String, extension: String): String? {
        val text = raw.replace("\r\n", "\n").replace('\r', '\n').trim()
        if (text.isBlank()) return null
        val result = when (extension.lowercase(Locale.US)) {
            "srt" -> text
            "vtt", "webvtt" -> fromVtt(text)
            "ttml", "xml" -> fromTtml(text)
            else -> null
        }
        return result?.takeIf { it.isNotBlank() }
    }

    private val tag = Regex("<[^>]+>")

    private fun fromVtt(text: String): String {
        val out = StringBuilder()
        var n = 1
        for (block in text.split(Regex("\n\\s*\n"))) {
            val lines = block.lines()
            val timeIdx = lines.indexOfFirst { it.contains("-->") }
            if (timeIdx < 0) continue
            val parts = lines[timeIdx].split("-->")
            if (parts.size < 2) continue
            val start = vttTime(parts[0].trim().substringBefore(' ')) ?: continue
            val end = vttTime(parts[1].trim().substringBefore(' ')) ?: continue
            val body = lines.drop(timeIdx + 1)
                .map { decode(it.replace(tag, "")).trim() }
                .filter { it.isNotEmpty() }
            if (body.isEmpty()) continue
            append(out, n++, start, end, body.joinToString("\n"))
        }
        return out.toString()
    }

    private fun fromTtml(text: String): String {
        val out = StringBuilder()
        var n = 1
        val paragraph = Regex("<p\\b([^>]*)>(.*?)</p>", RegexOption.DOT_MATCHES_ALL)
        for (m in paragraph.findAll(text)) {
            val attrs = m.groupValues[1]
            val start = ttmlTime(attr(attrs, "begin") ?: continue) ?: continue
            val end = ttmlTime(attr(attrs, "end") ?: continue) ?: continue
            val body = decode(
                m.groupValues[2].replace(Regex("<br\\s*/?>"), "\n").replace(tag, ""),
            ).lines().map { it.trim() }.filter { it.isNotEmpty() }
            if (body.isEmpty()) continue
            append(out, n++, start, end, body.joinToString("\n"))
        }
        return out.toString()
    }

    private fun attr(attrs: String, name: String): String? =
        Regex("\\b$name=\"([^\"]*)\"").find(attrs)?.groupValues?.get(1)

    private fun vttTime(t: String): Long? {
        val p = t.replace(',', '.').split(':')
        return try {
            when (p.size) {
                3 -> ((p[0].toLong() * 60 + p[1].toLong()) * 60_000) + (p[2].toDouble() * 1000).toLong()
                2 -> (p[0].toLong() * 60_000) + (p[1].toDouble() * 1000).toLong()
                else -> null
            }
        } catch (_: NumberFormatException) { null }
    }

    private fun ttmlTime(t: String): Long? {
        if (t.endsWith("ms")) return t.removeSuffix("ms").toDoubleOrNull()?.toLong()
        if (t.endsWith("s")) return t.removeSuffix("s").toDoubleOrNull()?.let { (it * 1000).toLong() }
        return vttTime(t)
    }

    private fun append(out: StringBuilder, n: Int, start: Long, end: Long, body: String) {
        out.append(n).append('\n')
            .append(stamp(start)).append(" --> ").append(stamp(end)).append('\n')
            .append(body).append("\n\n")
    }

    private fun stamp(ms: Long): String {
        val h = ms / 3_600_000
        val m = ms / 60_000 % 60
        val s = ms / 1000 % 60
        return String.format(Locale.US, "%02d:%02d:%02d,%03d", h, m, s, ms % 1000)
    }

    private fun decode(s: String): String = s
        .replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
        .replace("&quot;", "\"").replace("&#39;", "'").replace("&apos;", "'").replace("&nbsp;", " ")
}
