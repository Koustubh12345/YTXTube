package com.tensei.ytxtube

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.KeyEvent
import android.view.TextureView
import android.widget.Toast
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Comment
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.FastForward
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.material.icons.rounded.ThumbDown
import androidx.compose.material.icons.rounded.ThumbUp
import androidx.compose.material.icons.rounded.VolumeOff
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.foundation.focusGroup
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.C
import androidx.media3.exoplayer.dash.DashMediaSource
import androidx.media3.exoplayer.dash.manifest.DashManifestParser
import org.schabi.newpipe.extractor.services.youtube.dashmanifestcreators.YoutubeProgressiveDashManifestCreator
import org.schabi.newpipe.extractor.stream.Stream
import java.io.ByteArrayInputStream
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.source.MergingMediaSource
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import androidx.media3.exoplayer.source.preload.DefaultPreloadManager
import androidx.media3.exoplayer.source.preload.PreloadException
import androidx.media3.exoplayer.source.preload.PreloadManagerListener
import androidx.media3.exoplayer.source.preload.TargetPreloadStatusControl
import androidx.media3.exoplayer.upstream.DefaultAllocator
import coil.compose.AsyncImage
import com.kyant.backdrop.Backdrop
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.schabi.newpipe.extractor.stream.StreamInfo
import kotlin.math.absoluteValue


@Stable
/**
 * The first Shorts page, warmed in the background shortly after the app
 * opens (see the warm-up in MainActivity) so tapping the Shorts tab shows
 * Shorts immediately instead of waiting on feed requests + extraction.
 */
object ShortsWarmCache {
    @Volatile
    var page: FeedPage? = null

    @Volatile
    var atMs: Long = 0L

    fun freshPage(): FeedPage? {
        val p = page ?: return null
        return if (System.currentTimeMillis() - atMs < 3 * 60_000L) p else null
    }

    fun store(p: FeedPage) {
        page = p
        atMs = System.currentTimeMillis()
    }
}

private class ShortsFeedState(
    private val scope: kotlinx.coroutines.CoroutineScope,
    private val seed: VideoItem? = null,
) {
    var videos by mutableStateOf(seed?.let { listOf(it) } ?: emptyList())
        private set
    var loading by mutableStateOf(false)
        private set
    var refreshing by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    private var next: String? = null
    private var loaded = false

    private val seen = HashSet<String>()

    fun load(ctx: Context? = null) {
        if (loading || loaded) return
        loading = true
        error = null
        // Instant start from the warmed first page when there is one; a
        // fresh page is still fetched behind it and only appends new items,
        // so the pager never jumps under the user.
        val warm = if (seed == null) ShortsWarmCache.freshPage() else null
        if (warm != null && warm.videos.isNotEmpty()) {
            videos = merge(warm.videos)
            seen += videos.map { it.id }
            next = warm.next
            loaded = true
            StreamCache.prefetchAll(videos.take(8).map { it.id })
        }
        scope.launch {
            runCatching { InnerTube.shorts(null, seen) }
                .onSuccess { page ->
                    if (warm != null) {
                        val extra = page.videos.filter { it.id !in seen }
                        if (extra.isNotEmpty()) {
                            videos = videos + extra
                            seen += extra.map { it.id }
                        }
                        if (!page.next.isNullOrBlank()) next = page.next
                    } else {
                        videos = merge(page.videos)
                        seen += videos.map { it.id }
                        next = page.next
                        loaded = true
                        if (videos.isEmpty()) error = "No Shorts found for this account."
                        // Start resolving streams the moment the list lands,
                        // not when the pager settles — extraction is the
                        // slow part, and the first Shorts should be warm.
                        StreamCache.prefetchAll(videos.take(8).map { it.id })
                    }
                }
                .onFailure { if (warm == null) error = YouTube.friendlyError(it) }
            loading = false
        }
    }

    fun refresh(ctx: Context? = null) {
        if (refreshing || loading) return
        refreshing = true
        error = null
        scope.launch {
            val token = next
            val page = runCatching { InnerTube.newShorts(seen, token) }.getOrNull()
            if (page != null && page.videos.isNotEmpty()) {
                val fresh = page.videos.filter { it.id !in seen }
                val list = if (fresh.isNotEmpty()) fresh else page.videos
                videos = list
                seen += list.map { it.id }
                next = page.next ?: token
                loaded = true
                error = null
            } else {
                error = "Couldn't load new Shorts. Check your connection."
            }
            refreshing = false
        }
    }

    private fun merge(page: List<VideoItem>): List<VideoItem> {
        val merged = LinkedHashMap<String, VideoItem>()
        seed?.let { merged[it.id] = it }
        page.forEach { merged.putIfAbsent(it.id, it) }
        return merged.values.toList()
    }

    fun loadMore(ctx: Context? = null) {
        if (loading) return
        loading = true
        scope.launch {
            val token = next
            runCatching { InnerTube.shorts(token, seen) }
                .onSuccess { page ->
                    val known = videos.mapTo(HashSet()) { it.id }
                    val newItems = page.videos.filter { known.add(it.id) }
                    if (newItems.isNotEmpty()) {
                        videos = videos + newItems
                        seen += newItems.map { it.id }
                        StreamCache.prefetchAll(newItems.take(8).map { it.id })
                    }
                    next = page.next ?: "anon_shorts:${(videos.size / 10) % 9}:start"
                }
            loading = false
        }
    }
}

@Composable
fun ShortsScreen(
    onBack: () -> Unit,
    onSignIn: () -> Unit,
    onSearch: () -> Unit,
    bottomInset: Dp = 0.dp,
    startItem: VideoItem? = null,
    active: Boolean = true,
    onOpenChannel: (String) -> Unit = {},
    onCommentsOpenChange: (Boolean) -> Unit = {},
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val view = androidx.compose.ui.platform.LocalView.current
    val dark = isDarkTheme()
    DisposableEffect(dark) {
        val activity = view.context as? androidx.activity.ComponentActivity
        val window = activity?.window ?: (view.context as? android.app.Activity)?.window
        val controller = window?.let { androidx.core.view.WindowCompat.getInsetsController(it, view) }
        controller?.isAppearanceLightStatusBars = false
        controller?.isAppearanceLightNavigationBars = false
        onDispose {
            controller?.isAppearanceLightStatusBars = !dark
            controller?.isAppearanceLightNavigationBars = !dark
            if (activity != null) {
                val barStyle = if (dark) {
                    androidx.activity.SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                } else {
                    androidx.activity.SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT)
                }
                runCatching {
                    activity.enableEdgeToEdge(statusBarStyle = barStyle, navigationBarStyle = barStyle)
                    controller?.isAppearanceLightStatusBars = !dark
                    controller?.isAppearanceLightNavigationBars = !dark
                }
            }
        }
    }
    val feed = remember(startItem?.id) { ShortsFeedState(scope, startItem) }
    LaunchedEffect(feed) { feed.load(context) }

    val pager = rememberPagerState(pageCount = { feed.videos.size })
    val page = if (feed.videos.isEmpty()) 0 else pager.settledPage.coerceIn(0, feed.videos.lastIndex)
    // Where the pager is HEADING, known the moment the finger lifts. Flow
    // keys all preloading on this instead of the settled page — waiting for
    // the snap to finish started the next Short a snap late.
    val targetPage = if (feed.videos.isEmpty()) 0 else pager.targetPage.coerceIn(0, feed.videos.lastIndex)
    val current = feed.videos.getOrNull(page)

    LaunchedEffect(page, feed.videos.size) {
        if (feed.videos.isNotEmpty() && page >= feed.videos.lastIndex - 3) {
            feed.loadMore(context)
        }
    }

    // One shared preload manager and player: the next Short is prepared inside the
    // manager, and the wrapped source is handed to the player so a swipe starts on
    // samples that are already buffered instead of rebuilding the source.
    val preload = remember { ShortsPreloader(context) }
    val exo = preload.player
    DisposableEffect(Unit) {
        onDispose {
            exo.release()
            preload.release()
        }
    }

    val pip = LocalPictureInPicture.current
    val inPip = pip?.active == true

    DisposableEffect(exo) {
        (context as? MainActivity)?.shortsPlayerHolder = exo
        onDispose {
            if ((context as? MainActivity)?.shortsPlayerHolder == exo) {
                (context as? MainActivity)?.shortsPlayerHolder = null
            }
            pip?.updateAutoPip(false)
        }
    }

    LaunchedEffect(Unit) {
        pip?.updateAutoPip(false)
    }

    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner, exo) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_PAUSE || event == androidx.lifecycle.Lifecycle.Event.ON_STOP) {
                exo.pause()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    var resumeAfterOverlay by remember { mutableStateOf(false) }
    LaunchedEffect(active) {
        if (!active) {
            resumeAfterOverlay = exo.playWhenReady
            exo.pause()
        } else if (resumeAfterOverlay) {
            resumeAfterOverlay = false
            exo.playWhenReady = true
        }
    }

    var info by remember { mutableStateOf<StreamInfo?>(null) }
    var playError by remember { mutableStateOf<String?>(null) }
    // The Short whose first frame has actually rendered (Flow-style poster
    // handoff): the current page keeps its thumbnail over the surface until
    // this matches, so a swipe never flashes a black screen while the
    // preloaded source's first frame is still decoding.
    var renderedId by remember { mutableStateOf<String?>(null) }
    var playing by remember { mutableStateOf(true) }
    var buffering by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var muted by remember { mutableStateOf(false) }
    var position by remember { mutableLongStateOf(0L) }
    var duration by remember { mutableLongStateOf(0L) }
    var liked by remember { mutableStateOf(false) }
    var disliked by remember { mutableStateOf(false) }
    var likeCount by remember { mutableLongStateOf(-1L) }
    var dislikes by remember { mutableLongStateOf(-1L) }
    var likeBump by remember { mutableIntStateOf(0) }
    var dislikeBump by remember { mutableIntStateOf(0) }
    var subscribed by remember { mutableStateOf(false) }
    val comments = remember { CommentsState(scope) }
    var commentsOpen by remember { mutableStateOf(false) }
    LaunchedEffect(commentsOpen) { onCommentsOpenChange(commentsOpen) }
    var downloadOpen by remember { mutableStateOf(false) }
    var overlayWasPlaying by remember { mutableStateOf(false) }
    var scrubbing by remember { mutableStateOf(false) }
    var scrubPosition by remember { mutableLongStateOf(0L) }

    fun togglePlayback() {
        // While the player is buffering, a tap should keep playback wanted
        // instead of turning playWhenReady off and creating the old dead pause.
        if (exo.playWhenReady && exo.playbackState == Player.STATE_READY) {
            exo.pause()
        } else {
            exo.playWhenReady = true
        }
    }

    fun pauseForOverlay() {
        overlayWasPlaying = exo.playWhenReady
        if (overlayWasPlaying) exo.pause()
    }

    fun resumeAfterOverlayPanel() {
        if (overlayWasPlaying && active) exo.playWhenReady = true
        overlayWasPlaying = false
    }


    DisposableEffect(exo) {
        val listener = object : Player.Listener {
            // The pause/play overlay follows playWhenReady, not isPlaying. While
            // ExoPlayer is buffering isPlaying is false even though playback is
            // wanted, which used to show a dead pause button that could not resume.
            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
                playing = playWhenReady
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) playing = true
            }

            override fun onRenderedFirstFrame() {
                renderedId = exo.currentMediaItem?.mediaId
            }

            override fun onPlaybackStateChanged(state: Int) {
                buffering = state == Player.STATE_BUFFERING
                if (state == Player.STATE_READY) {
                    loading = false
                    playError = null
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                loading = false
                playError = error.message ?: "Playback failed."
            }

            override fun onTracksChanged(tracks: Tracks) {
                // The player now owns the period, so the preload manager can drop
                // its reference without clearing the samples the player is using.
                if (tracks.groups.isNotEmpty()) {
                    preload.releaseAdoptedIfCurrent(exo.currentMediaItem?.mediaId)
                }
            }
        }
        exo.addListener(listener)
        onDispose { exo.removeListener(listener) }
    }
    LaunchedEffect(exo) {
        while (true) {
            position = exo.currentPosition.coerceAtLeast(0L)
            duration = exo.duration.takeIf { it > 0 } ?: 0L
            delay(200)
        }
    }

    val currentId = current?.id
    LaunchedEffect(currentId) {
        if (currentId == null) return@LaunchedEffect
        SeenShorts.markSeen(context, currentId)
        loading = true
        exo.pause()
        info = null
        playError = null
        position = 0L
        duration = 0L
        liked = false
        disliked = false
        likeCount = -1L
        dislikes = -1L
        likeBump = 0
        dislikeBump = 0
        subscribed = false
        commentsOpen = false
        downloadOpen = false
        scrubbing = false

        launch {
            val count = withContext(Dispatchers.IO) { fetchDislikeCount(currentId) }
            if (current?.id == currentId) dislikes = count
        }
        val loaded = withContext(Dispatchers.IO) {
            runCatching { StreamCache.getOrLoad(currentId) }.getOrNull()
        }
        info = loaded
        if (loaded == null) {
            loading = false
            playError = "Couldn't load this Short."
            return@LaunchedEffect
        }
        likeCount = loaded.likeCount
        val source = preload.take(currentId) ?: shortsSource(context, loaded, currentId)
        if (source == null) {
            loading = false
            playError = "This Short has no playable stream."
            return@LaunchedEffect
        }
        exo.setMediaSource(source)
        exo.prepare()
        exo.play()
        current?.let { WatchHistory.recordShort(it) }
        if (Account.signedIn) {
            runCatching { InnerTube.videoState(currentId) }.getOrNull()?.let { st ->
                liked = st.like == LikeStatus.Like
                disliked = st.like == LikeStatus.Dislike
                subscribed = st.subscribed == true
            }
        }
    }

    // Resolve several Shorts ahead while this one plays and hand them to Media3's
    // preload manager. It buffers the first seconds of each source in rank order;
    // a swipe then adopts that wrapped source instead of rebuilding it. Keyed on
    // the pager's TARGET page so the incoming Short is already buffered when
    // the snap lands, not started after it.
    LaunchedEffect(feed.videos, targetPage) {
        val upcoming = feed.videos.drop(targetPage + 1).take(6)
        val keep = upcoming.mapTo(HashSet()) { it.id }
        feed.videos.getOrNull(targetPage)?.let { keep.add(it.id) }
        preload.setCurrentPlayingIndex(targetPage)
        preload.keepOnly(keep)
        if (upcoming.isEmpty()) return@LaunchedEffect

        withContext(Dispatchers.IO) { upcoming.forEach { StreamCache.prefetch(it.id) } }
        upcoming.forEachIndexed { index, item ->
            if (preload.has(item.id)) return@forEachIndexed
            val loaded = withContext(Dispatchers.IO) {
                runCatching { StreamCache.getOrLoad(item.id) }.getOrNull()
            } ?: return@forEachIndexed
            val source = shortsSource(context, loaded, item.id) ?: return@forEachIndexed
            preload.prepare(item.id, source, targetPage + 1 + index)
        }
    }

    LaunchedEffect(muted) { exo.volume = if (muted) 0f else 1f }

    fun requireSignIn(): Boolean {
        if (Account.signedIn) return true
        onSignIn()
        return false
    }

    fun share(item: VideoItem) {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "https://www.youtube.com/shorts/${item.id}")
        }
        context.startActivity(Intent.createChooser(intent, "Share Short"))
    }

    val glassTint = glassOverlayFill(0.5f)

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        if (feed.videos.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                if (feed.loading) {
                    CircularProgressIndicator(color = Color.White, strokeWidth = 2.5.dp)
                } else {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            feed.error ?: "No Shorts right now.",
                            color = Color.White.copy(alpha = 0.8f),
                            fontSize = 14.sp,
                        )
                        Spacer(Modifier.height(16.dp))
                        PillButton("Retry", { feed.load(context) })
                    }
                }
            }
        } else {
            VerticalPager(
                state = pager,
                modifier = Modifier.fillMaxSize(),
                beyondViewportPageCount = 1,
                pageSpacing = 0.dp,
            ) { index ->
                val item = feed.videos.getOrNull(index) ?: return@VerticalPager
                val pageOffset = ((pager.currentPage - index) + pager.currentPageOffsetFraction)
                    .absoluteValue.coerceIn(0f, 1f)
                val pageFocus = remember { FocusRequester() }
                val railFocus = remember { FocusRequester() }
                var selfFocused by remember { mutableStateOf(false) }
                LaunchedEffect(index, page) {
                    if (TvMode.isTv && index == page && feed.videos.isNotEmpty()) {
                        runCatching { pageFocus.requestFocus() }
                    }
                }
                val backdrop = rememberLayerBackdrop()
                val glass = glassSpec(
                    shape = CircleShape,
                    tint = glassTint,
                    blur = 16.dp,
                    refractionHeight = 9.dp,
                    refractionAmount = 14.dp,
                )
                Box(
                    Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            val s = 1f - 0.05f * pageOffset
                            scaleX = s
                            scaleY = s
                            alpha = 1f - 0.3f * pageOffset
                        }
                        .then(
                            if (TvMode.isTv) Modifier
                                .focusRequester(pageFocus)
                                .onFocusChanged { selfFocused = it.isFocused }
                                .onPreviewKeyEvent { e ->
                                    if (!selfFocused || e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                                    when (e.key) {
                                        Key.DirectionUp -> {
                                            if (pager.currentPage > 0) scope.launch { pager.animateScrollToPage(pager.currentPage - 1) }
                                            true
                                        }
                                        Key.DirectionDown -> {
                                            if (pager.currentPage < feed.videos.lastIndex) {
                                                scope.launch { pager.animateScrollToPage(pager.currentPage + 1) }
                                            }
                                            true
                                        }
                                        Key.DirectionCenter, Key.Enter, Key.NumPadEnter -> {
                                            togglePlayback()
                                            true
                                        }
                                        Key.MediaPlayPause -> {
                                            togglePlayback()
                                            true
                                        }
                                        Key.DirectionRight -> {
                                            // The rail is a child of this focused box; 2D search never enters it.
                                            runCatching { railFocus.requestFocus() }
                                            true
                                        }
                                        else -> false
                                    }
                                }
                                .focusable()
                            else Modifier,
                        )
                        .background(Color.Black),
                ) {
                    // Everything the glass samples lives in this layer. The buttons are drawn
                    // outside it so a backdrop can never contain the surface that samples it.
                    Box(Modifier.fillMaxSize().layerBackdrop(backdrop)) {
                    if (index == page && playError == null) {


                        ShortsVideo(exo, Modifier.fillMaxSize())
                        // Poster until this Short's first frame renders —
                        // the swipe feels instant instead of flashing black.
                        if (renderedId != item.id) {
                            AsyncImage(
                                model = item.thumbnail ?: feedThumbnailUrl(item.id),
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    } else {
                        AsyncImage(
                            model = item.thumbnail ?: feedThumbnailUrl(item.id),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.25f)))
                        if (index != page) {
                            Icon(
                                Icons.Rounded.PlayArrow,
                                contentDescription = null,
                                tint = Color.White.copy(alpha = 0.85f),
                                modifier = Modifier.size(64.dp).align(Alignment.Center),
                            )
                        }
                    }


                    if (!inPip) {
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .height(220.dp)
                                .align(Alignment.BottomCenter)
                                .background(
                                    Brush.verticalGradient(
                                        listOf(Color.Transparent, Color.Black.copy(alpha = 0.72f)),
                                    ),
                                ),
                        )
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .height(130.dp)
                                .background(
                                    Brush.verticalGradient(
                                        listOf(Color.Black.copy(alpha = 0.55f), Color.Transparent),
                                    ),
                                ),
                        )
                    }
                    }

                    var is2xSpeed by remember { mutableStateOf(false) }
                    Box(
                        Modifier
                            .fillMaxSize()
                            .pointerInput(index == page) {
                                if (index != page) return@pointerInput
                                detectTapGestures(
                                    onTap = { togglePlayback() },
                                    onPress = {
                                        var activated = false
                                        val holdJob = scope.launch {
                                            kotlinx.coroutines.delay(200)
                                            activated = true
                                            is2xSpeed = true
                                            exo.setPlaybackSpeed(2.0f)
                                        }
                                        try {
                                            tryAwaitRelease()
                                        } finally {
                                            holdJob.cancel()
                                            if (activated) {
                                                exo.setPlaybackSpeed(1.0f)
                                                is2xSpeed = false
                                            }
                                        }
                                    }
                                )
                            },
                    )

                    if (is2xSpeed && index == page) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopCenter)
                                .padding(top = 70.dp)
                                .clip(RoundedCornerShape(20.dp))
                                .background(Color.Black.copy(alpha = 0.65f))
                                .padding(horizontal = 14.dp, vertical = 7.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    Icons.Rounded.FastForward,
                                    contentDescription = null,
                                    tint = Color.White,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    "2X Speed",
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.5.sp,
                                )
                            }
                        }
                    }

                    if (index == page && playError == null && (loading || (buffering && exo.playWhenReady))) {
                        CircularProgressIndicator(
                            color = Color.White,
                            strokeWidth = 2.5.dp,
                            modifier = Modifier.size(36.dp).align(Alignment.Center),
                        )
                    }

                    if (index == page && !playing && !loading && playError == null) {
                        Box(
                            Modifier
                                .size(56.dp)
                                .align(Alignment.Center)
                                .pressable(pressedScale = 0.9f) { exo.playWhenReady = true }
                                .clip(CircleShape)
                                .liquidGlass(backdrop, glass),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                Icons.Rounded.PlayArrow,
                                contentDescription = "Play",
                                tint = Color.White,
                                modifier = Modifier.size(30.dp),
                            )
                        }
                    }

                    if (playError != null && index == page) {
                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(playError.orEmpty(), color = Color.White, fontSize = 14.sp)
                                Spacer(Modifier.height(12.dp))
                                PillButton("Retry", {
                                    info = null
                                    loading = true
                                    playError = null
                                    scope.launch {
                                        val retryId = item.id
                                        val loaded = withContext(Dispatchers.IO) {
                                            // Drop any stale/expired cached entry first,
                                            // otherwise Retry just fails the same way (#52).
                                            StreamCache.invalidate(retryId)
                                            runCatching { StreamCache.getOrLoad(retryId) }.getOrNull()
                                        }
                                        info = loaded
                                        val source = loaded?.let { shortsSource(context, it, retryId) }
                                        if (source != null) {
                                            playError = null
                                            exo.setMediaSource(source)
                                            exo.prepare()
                                            exo.play()
                                        } else {
                                            loading = false
                                        }
                                    }
                                })
                            }
                        }
                    }

                    if (!inPip) {
                        ShortsTopBar(
                            onBack = onBack,
                            muted = muted,
                            onToggleMute = { muted = !muted },
                            onSearch = onSearch,
                            refreshing = feed.refreshing,
                            onRefresh = {
                                feed.refresh(context)
                                scope.launch { if (feed.videos.isNotEmpty()) pager.scrollToPage(0) }
                            },
                            backdrop = backdrop,
                            glass = glass,
                        )
                    }

                    if (index == page && !inPip) {
                        val currentLikeCount = if (likeCount >= 0) (likeCount + likeBump).coerceAtLeast(0L) else if (liked) 1L else -1L
                        val currentDislikes = if (dislikes >= 0) (dislikes + dislikeBump).coerceAtLeast(0L) else if (disliked) 1L else -1L
                        ShortsRail(
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .padding(
                                    end = 8.dp,
                                    bottom = bottomInset + 22.dp,
                                )
                                .then(
                                    if (TvMode.isTv) Modifier
                                        .focusRequester(railFocus)
                                        .focusGroup()
                                        .onPreviewKeyEvent { e ->
                                            if (e.type == KeyEventType.KeyDown && e.key == Key.DirectionLeft) {
                                                runCatching { pageFocus.requestFocus() }
                                                true
                                            } else false
                                        }
                                    else Modifier,
                                ),
                            item = item,
                            info = info,
                            liked = liked,
                            disliked = disliked,
                            likeCount = currentLikeCount,
                            dislikes = currentDislikes,
                            onLike = {
                                val beforeLiked = liked
                                val beforeDisliked = disliked
                                val next = !beforeLiked
                                liked = next
                                if (next) disliked = false
                                likeBump += (if (next) 1 else 0) - (if (beforeLiked) 1 else 0)
                                if (beforeDisliked) dislikeBump -= 1
                                if (Account.signedIn) {
                                    val target = if (next) LikeStatus.Like else LikeStatus.None
                                    scope.launch {
                                        runCatching { InnerTube.setLike(item.id, target) }
                                    }
                                }
                            },
                            onDislike = {
                                val beforeLiked = liked
                                val beforeDisliked = disliked
                                val next = !beforeDisliked
                                disliked = next
                                if (next) liked = false
                                dislikeBump += (if (next) 1 else 0) - (if (beforeDisliked) 1 else 0)
                                if (beforeLiked) likeBump -= 1
                                if (Account.signedIn) {
                                    val target = if (next) LikeStatus.Dislike else LikeStatus.None
                                    scope.launch {
                                        runCatching { InnerTube.setLike(item.id, target) }
                                    }
                                }
                            },
                            onShare = { share(item) },
                            onComments = {
                                pauseForOverlay()
                                comments.load(item.id)
                                commentsOpen = true
                            },
                            onDownload = {
                                pauseForOverlay()
                                downloadOpen = true
                            },
                            backdrop = backdrop,
                            glass = glass,
                        )

                        ShortsDetails(
                            modifier = Modifier
                                .align(Alignment.BottomStart)
                                .padding(
                                    start = 16.dp,
                                    end = 82.dp,
                                    bottom = bottomInset + 20.dp,
                                ),
                            item = item,
                            info = info,
                            subscribed = subscribed,
                            onSubscribe = {
                                if (!requireSignIn()) return@ShortsDetails
                                val channelId = info?.uploaderUrl?.substringAfter("/channel/")?.substringBefore('?')
                                    ?.takeIf { it.startsWith("UC") }
                                if (channelId == null) {
                                    Toast.makeText(context, "Channel unavailable", Toast.LENGTH_SHORT).show()
                                    return@ShortsDetails
                                }
                                val target = !subscribed
                                subscribed = target
                                scope.launch {
                                    runCatching { InnerTube.setSubscribed(channelId, target) }.onFailure {
                                        subscribed = !target
                                        Toast.makeText(context, "Couldn't update subscription.", Toast.LENGTH_SHORT).show()
                                    }
                                }
                            },
                            onOpenChannel = {
                                val url = info?.uploaderUrl
                                    ?: item.channelUrl
                                    ?: item.channelId()?.let { "https://www.youtube.com/channel/$it" }
                                if (url != null) {
                                    exo.pause()
                                    onOpenChannel(url)
                                } else {
                                    Toast.makeText(context, "Channel unavailable", Toast.LENGTH_SHORT).show()
                                }
                            },
                        )


                        if (duration > 0) {
                            val shownPosition = if (scrubbing) scrubPosition else position
                            val fraction = (shownPosition.toFloat() / duration).coerceIn(0f, 1f)
                            Canvas(
                                Modifier
                                    .align(Alignment.BottomStart)
                                    .fillMaxWidth()
                                    .padding(bottom = bottomInset + 2.dp)
                                    .height(20.dp)
                                    .pointerInput(duration) {
                                        awaitEachGesture {
                                            val down = awaitFirstDown(requireUnconsumed = false)
                                            var target = (down.position.x / size.width * duration)
                                                .toLong().coerceIn(0L, duration)
                                            var moved = false
                                            scrubbing = true
                                            scrubPosition = target
                                            try {
                                                while (true) {
                                                    val event = awaitPointerEvent()
                                                    val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                                    if (!change.pressed) break
                                                    if (kotlin.math.abs(change.position.x - down.position.x) > 4f) moved = true
                                                    if (moved) {
                                                        target = (change.position.x / size.width * duration)
                                                            .toLong().coerceIn(0L, duration)
                                                        scrubPosition = target
                                                        exo.seekTo(target)
                                                        change.consume()
                                                    }
                                                }
                                                if (!moved) exo.seekTo(target)
                                                position = target
                                            } finally {
                                                scrubbing = false
                                            }
                                        }
                                    },
                            ) {
                                val y = size.height / 2f
                                val stroke = 2.5.dp.toPx()
                                drawLine(
                                    Color.White.copy(alpha = 0.24f),
                                    Offset(0f, y),
                                    Offset(size.width, y),
                                    strokeWidth = stroke,
                                    cap = StrokeCap.Round,
                                )
                                drawLine(
                                    Color.White.copy(alpha = 0.92f),
                                    Offset(0f, y),
                                    Offset(size.width * fraction, y),
                                    strokeWidth = stroke,
                                    cap = StrokeCap.Round,
                                )
                                drawCircle(
                                    Color.White,
                                    radius = if (scrubbing) 5.5.dp.toPx() else 4.dp.toPx(),
                                    center = Offset(size.width * fraction, y),
                                )
                            }
                        }
                    }
                }
            }
        }

        AnimatedVisibility(
            visible = feed.refreshing,
            enter = fadeIn(tween(160)) + slideInVertically(tween(220)) { -it / 2 },
            exit = fadeOut(tween(140)) + slideOutVertically(tween(160)) { -it / 2 },
            modifier = Modifier
                .align(Alignment.TopCenter)
                .statusBarsPadding()
                .padding(top = 58.dp),
        ) {
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(Color.Black.copy(alpha = 0.62f))
                    .padding(horizontal = 14.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CircularProgressIndicator(
                    modifier = Modifier.size(15.dp),
                    color = Color.White,
                    strokeWidth = 2.dp,
                )
                Spacer(Modifier.width(9.dp))
                Text(
                    I18n.t("finding_shorts", "Finding new Shorts…"),
                    color = Color.White,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        if (commentsOpen) {
            CommentsPanel(
                state = comments,
                partialTop = 0.dp,
                onClose = {
                    commentsOpen = false
                    resumeAfterOverlayPanel()
                },
                creatorAvatar = info?.uploaderAvatars?.maxByOrNull { it.width }?.url,
                creatorName = info?.uploaderName.orEmpty(),
            )
        }

        if (downloadOpen) {
            current?.let { short ->
                DownloadQualitySheet(
                    video = short,
                    onDownloadStarted = { message ->
                        Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
                    },
                    onDismiss = {
                        downloadOpen = false
                        resumeAfterOverlayPanel()
                    },
                )
            }
        }
    }
}

@Composable
private fun ShortsTopBar(
    onBack: () -> Unit,
    muted: Boolean,
    onToggleMute: () -> Unit,
    onSearch: () -> Unit,
    refreshing: Boolean,
    onRefresh: () -> Unit,
    backdrop: Backdrop,
    glass: GlassSpec,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(WindowInsets.statusBars.asPaddingValues())
            .padding(horizontal = 6.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ShortsCircleButton(Icons.AutoMirrored.Rounded.ArrowBack, "Back", onBack, backdrop, glass)
        Spacer(Modifier.width(8.dp))
        Text(
            "Shorts",
            color = Color.White,
            fontSize = 18.sp,
            fontWeight = FontWeight.Bold,
        )
        Spacer(Modifier.weight(1f))
        ShortsCircleButton(if (muted) Icons.Rounded.VolumeOff else Icons.Rounded.VolumeUp, "Sound", onToggleMute, backdrop, glass)
        Spacer(Modifier.width(6.dp))
        ShortsCircleButton(
            Icons.Rounded.Refresh,
            if (refreshing) "Loading new Shorts" else "Load new Shorts",
            onRefresh,
            backdrop,
            glass,
            loading = refreshing,
            enabled = !refreshing,
        )
        Spacer(Modifier.width(6.dp))
        ShortsCircleButton(Icons.Rounded.Search, "Search", onSearch, backdrop, glass)
    }
}

@Composable
private fun ShortsCircleButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit,
    backdrop: Backdrop,
    glass: GlassSpec,
    loading: Boolean = false,
    enabled: Boolean = true,
) {
    Box(
        Modifier
            .size(32.dp)
            .pressable(enabled = enabled, onClick = onClick)
            .clip(CircleShape)
            .liquidGlass(backdrop, glass),
        contentAlignment = Alignment.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(
                modifier = Modifier.size(15.dp),
                color = Color.White,
                strokeWidth = 2.dp,
            )
        } else {
            Icon(icon, contentDescription = label, tint = Color.White, modifier = Modifier.size(16.dp))
        }
    }
}

@Composable
private fun ShortsRail(
    modifier: Modifier,
    item: VideoItem,
    info: StreamInfo?,
    liked: Boolean,
    disliked: Boolean,
    likeCount: Long,
    dislikes: Long,
    onLike: () -> Unit,
    onDislike: () -> Unit,
    onShare: () -> Unit,
    onComments: () -> Unit,
    onDownload: () -> Unit,
    backdrop: Backdrop,
    glass: GlassSpec,
) {
    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        ShortsAction(
            icon = Icons.Rounded.ThumbUp,
            label = countLabel(likeCount, I18n.t("like", "Like")),
            tint = if (liked) Color(0xFFFF2D55) else Color.White,
            active = liked,
            backdrop = backdrop,
            glass = glass,
            onClick = onLike,
        )
        ShortsAction(
            icon = Icons.Rounded.ThumbDown,
            label = countLabel(dislikes, I18n.t("dislike", "Dislike")),
            tint = if (disliked) Color(0xFFFF2D55) else Color.White,
            active = disliked,
            backdrop = backdrop,
            glass = glass,
            onClick = onDislike,
        )
        ShortsAction(Icons.Rounded.Comment, I18n.t("comments", "Comments"), backdrop = backdrop, glass = glass, onClick = onComments)
        ShortsAction(Icons.Rounded.Download, I18n.t("download", "Download"), backdrop = backdrop, glass = glass, onClick = onDownload)
        ShortsAction(Icons.Rounded.Share, I18n.t("share", "Share"), backdrop = backdrop, glass = glass, onClick = onShare)
    }
}

@Composable
private fun ShortsAction(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    tint: Color = Color.White,
    active: Boolean = false,
    backdrop: Backdrop,
    glass: GlassSpec,
    onClick: () -> Unit,
) {
    val scale by animateFloatAsState(
        targetValue = if (active) 1.16f else 1f,
        animationSpec = spring(dampingRatio = 0.45f, stiffness = 450f),
        label = "actionScale",
    )
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            Modifier
                .size(38.dp)
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                }
                .pressable(onClick = onClick)
                .clip(CircleShape)
                .liquidGlass(backdrop, glass),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.height(3.dp))
        Text(
            label,
            color = Color.White,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
        )
    }
}

@Composable
private fun ShortsDetails(
    modifier: Modifier,
    item: VideoItem,
    info: StreamInfo?,
    subscribed: Boolean,
    onSubscribe: () -> Unit,
    onOpenChannel: () -> Unit,
) {
    val channel = info?.uploaderName?.ifBlank { null } ?: item.channel.ifBlank { "YouTube" }
    Column(modifier) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.pressable(onClick = onOpenChannel)) {
                ChannelAvatar(
                    info?.uploaderAvatars?.maxByOrNull { it.width }?.url ?: item.avatar,
                    channel,
                    size = 34,
                )
            }
            Spacer(Modifier.width(9.dp))
            Text(
                channel,
                color = Color.White,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .weight(1f, fill = false)
                    .pressable(onClick = onOpenChannel),
            )
            if (!subscribed) {
                Spacer(Modifier.width(10.dp))
                Box(
                    Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(Color.White)
                        .pressable(onClick = onSubscribe)
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Text(I18n.t("subscribe", "Subscribe"), color = Color.Black, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            } else {
                Spacer(Modifier.width(10.dp))
                Box(
                    Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .border(1.dp, Color.White.copy(alpha = 0.35f), RoundedCornerShape(8.dp))
                        .pressable(onClick = onSubscribe)
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Text(I18n.t("subscribed", "Subscribed"), color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        Text(
            info?.name?.ifBlank { null } ?: item.title,
            color = Color.White,
            fontSize = 14.sp,
            lineHeight = 19.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(7.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.MusicNote, contentDescription = null, tint = Color.White.copy(alpha = 0.9f), modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(5.dp))
            Text(
                "Shorts",
                color = Color.White.copy(alpha = 0.85f),
                fontSize = 11.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

@Composable
private fun countLabel(value: Long, fallback: String = "Like"): String = when {
    value < 0 -> fallback
    value >= 1_000_000 -> String.format("%.1fM", value / 1_000_000f).replace(".0M", "M")
    value >= 1_000 -> String.format("%.1fK", value / 1_000f).replace(".0K", "K")
    value <= 0 -> fallback
    else -> value.toString()
}





@Composable
private fun ShortsVideo(player: ExoPlayer, modifier: Modifier = Modifier) {
    var video by remember { mutableStateOf(VideoSize(0, 0)) }
    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onVideoSizeChanged(videoSize: VideoSize) {
                if (videoSize.width > 0 && videoSize.height > 0) video = videoSize
            }
        }
        player.addListener(listener)
        val current = player.videoSize
        if (current.width > 0 && current.height > 0) video = current
        onDispose { player.removeListener(listener) }
    }

    BoxWithConstraints(modifier, contentAlignment = Alignment.Center) {
        val ratio = if (video.width > 0 && video.height > 0) {
            video.width.toFloat() / video.height
        } else {
            9f / 16f
        }
        val containerRatio = if (maxHeight.value > 0f) maxWidth / maxHeight else ratio
        val videoWidth = if (ratio >= containerRatio) maxWidth else maxHeight * ratio
        val videoHeight = if (ratio >= containerRatio) maxWidth / ratio else maxHeight
        AndroidView(
            factory = { context ->



                TextureView(context).apply {


                    runCatching { player.setVideoTextureView(this) }
                }
            },
            modifier = Modifier.size(videoWidth, videoHeight),
            update = { },
            onRelease = { view -> runCatching { player.clearVideoTextureView(view) } },
        )
    }
}

/**
 * Owns the Shorts player and Media3's preload manager. Both come from one builder so
 * they share the playback looper, renderer capabilities, bandwidth meter and load
 * control; that is what lets [PreloadMediaSource] hand a prepared period straight to
 * the player on a swipe.
 */
@OptIn(UnstableApi::class)
private class ShortsPreloader(context: Context) {
    private val loadControl = DefaultLoadControl.Builder()
        .setAllocator(DefaultAllocator(true, 64 * 1024))
        .setBufferDurationsMs(
            500,
            6_000,
            150,
            300,
        )
        .setBackBuffer(2_000, true)
        .setPrioritizeTimeOverSizeThresholds(true)
        .setTargetBufferBytes(12 * 1024 * 1024)
        .build()

    @Volatile
    private var currentIndex = 0

    private val builder = DefaultPreloadManager.Builder(
        context,
        TargetPreloadStatusControl<Int, DefaultPreloadManager.PreloadStatus> { rank ->
            // Rank is the absolute feed position; the manager orders by distance
            // from the current page. The immediate next Short gets the deepest
            // head start, the ones after it progressively less.
            val distance = (rank - currentIndex).coerceAtLeast(1)
            val targetMs = when (distance) {
                1 -> 5_000L
                2 -> 3_000L
                else -> 1_500L
            }
            DefaultPreloadManager.PreloadStatus.specifiedRangeLoaded(targetMs)
        },
    )
        .setLoadControl(loadControl)
        .setBandwidthMeter(PlaybackBandwidth.get())
        .setDataSourceFactory(MediaCache.dataSourceFactory(context))

    private val manager = builder.build()

    val player: ExoPlayer = builder.buildExoPlayer(
        ExoPlayer.Builder(context).setBandwidthMeter(PlaybackBandwidth.get()),
    ).apply {
        videoScalingMode = C.VIDEO_SCALING_MODE_SCALE_TO_FIT_WITH_CROPPING
        repeatMode = Player.REPEAT_MODE_ONE
        playWhenReady = true
    }

    private val owned = HashMap<String, MediaSource>()
    private val wrapped = HashMap<String, MediaSource>()
    private var adoptedId: String? = null
    private var adoptedWrapped: MediaSource? = null
    private var released = false

    init {
        manager.addListener(object : PreloadManagerListener {
            override fun onError(error: PreloadException) {
                val id = error.mediaItem.mediaId
                if (id.isBlank() || id == adoptedId) return
                removeInternal(id)
            }
        })
    }

    /**
     * The preload manager keys its holders by the wrapped [PreloadMediaSource], not by
     * the source handed to [DefaultPreloadManager.add], so always remove the wrapper.
     */
    private fun removeInternal(id: String) {
        val prepared = wrapped.remove(id)
        val raw = owned.remove(id)
        when {
            prepared != null -> runCatching { manager.remove(prepared) }
            raw != null -> runCatching { manager.remove(raw.mediaItem) }
        }
    }

    fun has(id: String): Boolean = owned.containsKey(id) || wrapped.containsKey(id)

    fun prepare(id: String, source: MediaSource, rank: Int) {
        if (released || has(id)) return
        runCatching {
            manager.add(source, rank)
            owned[id] = source
            wrapped[id] = manager.getMediaSource(source.mediaItem)
                ?: throw IllegalStateException("No preload source")
            manager.invalidate()
        }.onFailure {
            removeInternal(id)
        }
    }

    /** Returns the prepared wrapper for [id], or null when it was never offered. */
    fun take(id: String): MediaSource? {
        if (released) return null
        releaseAdopted()
        val source = wrapped.remove(id) ?: run {
            owned.remove(id)
            return null
        }
        owned.remove(id)
        adoptedId = id
        adoptedWrapped = source
        return source
    }

    /** Called once the foreground player owns the period and its tracks are selected. */
    fun releaseAdoptedIfCurrent(mediaId: String?) {
        if (mediaId != null && mediaId == adoptedId) releaseAdopted()
    }

    fun releaseAdopted() {
        if (adoptedId == null) return
        adoptedId = null
        val source = adoptedWrapped
        adoptedWrapped = null
        if (source != null) runCatching { manager.remove(source) }
    }

    /** Drops preloads for pages that are no longer close to the current one. */
    fun keepOnly(ids: Set<String>) {
        if (released) return
        (owned.keys + wrapped.keys).toSet()
            .filter { it !in ids && it != adoptedId }
            .forEach(::removeInternal)
    }

    fun setCurrentPlayingIndex(index: Int) {
        if (released) return
        currentIndex = index
        manager.setCurrentPlayingIndex(index)
    }

    fun release() {
        if (released) return
        released = true
        adoptedId = null
        adoptedWrapped = null
        owned.clear()
        wrapped.clear()
        runCatching { manager.release() }
    }
}

@OptIn(UnstableApi::class)
private fun createStreamSource(context: Context, stream: Stream, mediaId: String): MediaSource {
    val url = stream.content
    val dsFactory = MediaCache.dataSourceFactory(context)
    val mediaItem = MediaItem.Builder()
        .setUri(url)
        .setMediaId(mediaId)
        .build()
    return ProgressiveMediaSource.Factory(dsFactory).createMediaSource(mediaItem)
}

@OptIn(UnstableApi::class)
private fun shortsSource(context: Context, info: StreamInfo, mediaId: String): MediaSource? {
    val picked = StreamSelection.pickShorts(info)

    val muxed = picked.muxed
    if (muxed != null && !muxed.content.isNullOrBlank()) {
        return createStreamSource(context, muxed, mediaId)
    }

    val video = picked.video
    val audio = picked.audio
    if (video != null && audio != null && !video.content.isNullOrBlank() && !audio.content.isNullOrBlank()) {
        val videoSource = createStreamSource(context, video, mediaId)
        val audioSource = createStreamSource(context, audio, mediaId)
        return MergingMediaSource(videoSource, audioSource)
    }

    val fallback = info.videoStreams.firstOrNull { it.isUrl }
        ?: info.videoOnlyStreams.firstOrNull { it.isUrl }
    return fallback?.let { createStreamSource(context, it, mediaId) }
}

