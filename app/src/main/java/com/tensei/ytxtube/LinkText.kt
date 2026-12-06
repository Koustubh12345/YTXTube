package com.tensei.ytxtube

import android.content.Intent
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.TextUnit

/**
 * Text with tappable links (#35).
 *
 * - http(s) / www links open in the browser.
 * - YouTube watch / youtu.be / shorts links open inside the app when
 *   [onOpenVideo] is supplied.
 * - Timestamps like 1:23 or 1:02:03 seek the current video when
 *   [onSeek] is supplied.
 */
@Composable
fun LinkifiedText(
    text: String,
    modifier: Modifier = Modifier,
    fontSize: TextUnit = TextUnit.Unspecified,
    lineHeight: TextUnit = TextUnit.Unspecified,
    fontWeight: FontWeight? = null,
    color: androidx.compose.ui.graphics.Color = androidx.compose.ui.graphics.Color.Unspecified,
    onSeek: ((Long) -> Unit)? = null,
    onOpenVideo: ((String) -> Unit)? = null,
) {
    val context = LocalContext.current
    val linkColor = MaterialTheme.colorScheme.primary
    val annotated = remember(text, onSeek != null, onOpenVideo != null) {
        buildLinkified(
            text = text,
            linkColor = linkColor,
            onOpenUrl = { url ->
                runCatching {
                    context.startActivity(
                        Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url))
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    )
                }
            },
            onSeek = onSeek,
            onOpenVideo = onOpenVideo,
        )
    }
    Text(
        annotated,
        modifier = modifier,
        fontSize = fontSize,
        lineHeight = lineHeight,
        fontWeight = fontWeight,
        color = color,
    )
}

private val URL_REGEX = Regex("""https?://[^\s<>()\[\]{}"']+|www\.[^\s<>()\[\]{}"']+""")
private val TIMESTAMP_REGEX = Regex("""(?<![\d:])(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:])""")
private val YT_ID_REGEX = Regex("""(?:youtube\.com/(?:watch\?[^ \n]*v=|shorts/|live/|embed/)|youtu\.be/)([A-Za-z0-9_-]{11})""")

private fun buildLinkified(
    text: String,
    linkColor: androidx.compose.ui.graphics.Color,
    onOpenUrl: (String) -> Unit,
    onSeek: ((Long) -> Unit)?,
    onOpenVideo: ((String) -> Unit)?,
): AnnotatedString {
    data class Span(val start: Int, val end: Int, val action: () -> Unit)
    val spans = ArrayList<Span>()
    val urlRanges = ArrayList<IntRange>()
    for (m in URL_REGEX.findAll(text)) {
        val raw = m.value.trimEnd('.', ',', ';', '!', '?', ')')
        if (raw.isEmpty()) continue
        val url = if (raw.startsWith("www.")) "https://$raw" else raw
        val end = m.range.first + raw.length
        urlRanges += m.range.first until end
        val videoId = YT_ID_REGEX.find(url)?.groupValues?.get(1)
        val action: () -> Unit = when {
            videoId != null && onOpenVideo != null -> ({ onOpenVideo(videoId) })
            else -> ({ onOpenUrl(url) })
        }
        spans += Span(m.range.first, end, action)
    }
    if (onSeek != null) {
        for (m in TIMESTAMP_REGEX.findAll(text)) {
            if (urlRanges.any { m.range.first in it }) continue
            val a = m.groupValues[1].toLongOrNull() ?: continue
            val b = m.groupValues[2].toLongOrNull() ?: continue
            val c = m.groupValues[3].toLongOrNull()
            val seconds = if (c != null) a * 3600 + b * 60 + c else a * 60 + b
            spans += Span(m.range.first, m.range.last + 1) { onSeek(seconds * 1000) }
        }
    }
    if (spans.isEmpty()) return AnnotatedString(text)
    spans.sortBy { it.start }
    return buildAnnotatedString {
        append(text)
        val styles = TextLinkStyles(
            style = SpanStyle(color = linkColor, fontWeight = FontWeight.SemiBold, textDecoration = TextDecoration.Underline)
        )
        for (span in spans) {
            addLink(
                LinkAnnotation.Clickable(
                    tag = "link-${span.start}",
                    styles = styles,
                    linkInteractionListener = { span.action() },
                ),
                span.start, span.end,
            )
        }
    }
}
