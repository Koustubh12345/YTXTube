package com.tensei.ytxtube

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * The "share to Crystal Play" entry. It opens only a small sheet over the app
 * you shared from (YouTube, a browser, a chat) to pick the quality, starts the
 * download in the background and closes. The main app is never opened.
 */
class ShareDownloadActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val text = intent?.getStringExtra(Intent.EXTRA_TEXT) ?: intent?.dataString
        val target = text?.let { parseYouTubeLink(it) }
        if (target == null) {
            Toast.makeText(this, "That is not a YouTube link", Toast.LENGTH_SHORT).show()
            finish()
            return
        }
        Toast.makeText(this, "Crystal Play: reading the link…", Toast.LENGTH_SHORT).show()
        setContent {
            YtxTubeTheme {
                androidx.compose.runtime.CompositionLocalProvider(LocalInlineSheet provides true) {
                    ShareDownloadContent(target) { finish() }
                }
            }
        }
    }
}

@Composable
private fun ShareDownloadContent(target: YouTubeLinkTarget, onDone: () -> Unit) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    val videoId = target.videoId
    val listId = target.playlistId
    if (videoId != null) {
        var video by remember {
            mutableStateOf(
                VideoItem(
                    id = videoId,
                    title = "Loading…",
                    channel = "",
                    channelUrl = null,
                    thumbnail = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg",
                    avatar = null,
                    durationSec = 0L,
                    views = 0L,
                    uploaded = null,
                ),
            )
        }
        LaunchedEffect(videoId) {
            runCatching { withContext(Dispatchers.IO) { StreamCache.getOrLoad(videoId) } }
                .onSuccess { info ->
                    video = video.copy(
                        title = info.name.orEmpty().ifBlank { videoId },
                        channel = info.uploaderName.orEmpty(),
                        durationSec = info.duration.coerceAtLeast(0L),
                    )
                }
        }
        DownloadQualitySheet(
            video = video,
            onDownloadStarted = { msg -> Toast.makeText(context, msg, Toast.LENGTH_SHORT).show() },
            onDismiss = onDone,
        )
    } else if (listId != null) {
        val feed = remember(listId) { FeedState(scope) { next -> loadPlaylistPage(listId, next) } }
        LaunchedEffect(listId) { feed.ensureLoaded() }
        PlaylistDownloadSheet(feed, onDone)
    }
}
