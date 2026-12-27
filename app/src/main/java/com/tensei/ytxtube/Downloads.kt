package com.tensei.ytxtube

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat as AndroidMediaFormat
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.SystemClock
import android.util.Log
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.util.Locale
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import org.schabi.newpipe.extractor.MediaFormat as StreamFormat
import org.schabi.newpipe.extractor.stream.AudioStream
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.VideoStream
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.max
import kotlin.math.min

private const val TAG = "YTXTubeDl"

enum class DownloadStatus { Queued, Downloading, Processing, Paused, Complete, Failed }





@Stable
class DownloadTask(
    val videoId: String,
    val title: String,
    val channel: String,
    val thumbnail: String?,
    val durationSec: Long,
    val height: Int,
    val fileName: String,
    val container: String = "mp4",
    val hdr: Boolean = false,
    downloaded: Long = 0L,
    total: Long = -1L,
    status: DownloadStatus = DownloadStatus.Queued,
) {
    val key: String get() = "$videoId@$height"

    var downloaded by mutableStateOf(downloaded)
        internal set
    var total by mutableStateOf(total)
        internal set
    var status by mutableStateOf(status)
        internal set
    var error by mutableStateOf<String?>(null)
        internal set
    /** How many parts download at once. A manual retry can lower it. */
    var lanes: Int = 12
        internal set
    /** Local copy of the thumbnail, saved with the download so it shows offline. */
    var thumbFile by mutableStateOf<String?>(null)
        internal set

    val progress: Float
        get() = when {
            status == DownloadStatus.Complete || status == DownloadStatus.Processing -> 1f
            total > 0L -> (downloaded.toFloat() / total).coerceIn(0f, 1f)
            else -> 0f
        }

    val file: File get() = Downloads.fileFor(fileName)
    val localUri: String get() = Uri.fromFile(file).toString()
    val played: Boolean get() = status == DownloadStatus.Complete && file.exists()
}


data class DownloadOption(
    val height: Int,
    val muxed: VideoStream?,
    val video: VideoStream?,
    val audio: AudioStream?,
    val estimatedBytes: Long,
    val container: String = "mp4",
    val hdr: Boolean = false,
) {
    val needsMux: Boolean get() = muxed == null
    val label: String get() = "${height}p${if (hdr) " HDR" else ""}"
    val containerLabel: String get() = if (container == "webm") "WebM" else "MP4"
}









object Downloads {
    private const val MAX_ACTIVE = 2
    private const val PERSIST_KEY = "tasks"
    private const val PREFS = "downloads"

    val tasks: SnapshotStateList<DownloadTask> = mutableStateListOf()
    var initialized by mutableStateOf(false)
        private set

    val busy: Boolean
        get() = tasks.any {
            it.status == DownloadStatus.Downloading || it.status == DownloadStatus.Queued ||
                it.status == DownloadStatus.Processing
        }


    val progress: Float
        get() {
            val active = tasks.filter {
                it.status == DownloadStatus.Downloading || it.status == DownloadStatus.Queued ||
                    it.status == DownloadStatus.Processing
            }
            return if (active.isEmpty()) 0f else active.map { it.progress }.average().toFloat()
        }

    private lateinit var dir: File
    private var appContext: Context? = null
    private lateinit var prefs: android.content.SharedPreferences

    /**
     * Downloads must NOT inherit the shared client's 45-second call timeout:
     * it killed every long download mid-stream, and the retry then wiped the
     * partial file — the "downloads crawl, then cancel and restart at ~5%"
     * bug. This client shares the pool but has no call timeout.
     */
    private val downloadClient: okhttp3.OkHttpClient by lazy {
        Net.client.newBuilder()
            .callTimeout(0, TimeUnit.MILLISECONDS)
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .writeTimeout(60, TimeUnit.SECONDS)
            // The shared client's dispatcher caps at 5 requests per host,
            // which strangled the parallel chunk lanes. Downloads get their
            // own dispatcher so all lanes really run at once — the video
            // server throttles per connection, so lanes are what make
            // downloads fast.
            .dispatcher(
                okhttp3.Dispatcher().apply {
                    maxRequests = 32
                    maxRequestsPerHost = 12
                },
            )
            .build()
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val jobs = ConcurrentHashMap<String, kotlinx.coroutines.Job>()
    private val pumpLock = Any()
    private val lastPersist = ConcurrentHashMap<String, Long>()
    private val lastReport = ConcurrentHashMap<String, Long>()

    private const val KEY_CUSTOM_DIR = "custom_download_dir"

    val currentDownloadDir: File get() = if (::dir.isInitialized) dir else defaultDownloadDir()

    fun defaultDownloadDir(): File {
        val pubDownloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
        return File(pubDownloads, "YTXTube Downloads")
    }

    fun init(context: Context) {
        if (initialized) return
        appContext = context.applicationContext
        prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val customPath = prefs.getString(KEY_CUSTOM_DIR, null)
        val targetDir = if (!customPath.isNullOrBlank()) {
            File(customPath)
        } else {
            defaultDownloadDir()
        }
        dir = targetDir.apply { runCatching { mkdirs() } }
        saveSubtitles = prefs.getBoolean("save_subtitles", false)
        initialized = true
        restore()
        persist()
    }

    fun setCustomDownloadDir(newDir: File) {
        runCatching { newDir.mkdirs() }
        dir = newDir
        prefs.edit().putString(KEY_CUSTOM_DIR, newDir.absolutePath).apply()
    }

    fun resetToDefaultDownloadDir() {
        val def = defaultDownloadDir().apply { runCatching { mkdirs() } }
        dir = def
        prefs.edit().remove(KEY_CUSTOM_DIR).apply()
    }

    fun fileFor(name: String): File = File(dir, name)


    suspend fun options(id: String): List<DownloadOption> = withContext(Dispatchers.IO) {
        val info = StreamCache.getOrLoad(id)
        HdrFormats.install(id, info)
        optionsFor(info)
    }

    private fun optionsFor(info: StreamInfo): List<DownloadOption> {
        val audioMp4 = bestAudio(info, webm = false)
        val audioOpus = bestAudio(info, webm = true)
        val muxed = info.videoStreams.filter {
            it.isUrl && it.height > 0 && it.format == StreamFormat.MPEG_4 &&
                it.codec.orEmpty().startsWith("avc")
        }
        val videos = info.videoOnlyStreams.filter {
            it.isUrl && it.deliveryMethod == org.schabi.newpipe.extractor.stream.DeliveryMethod.PROGRESSIVE_HTTP &&
                it.height > 0
        }
        val heights = sortedSetOf<Int>()
        muxed.forEach { heights.add(qualityTier(it.width, it.height)) }
        videos.forEach { heights.add(qualityTier(it.width, it.height)) }

        return heights.sortedDescending().mapNotNull { height ->
            val atHeight = videos.filter { qualityTier(it.width, it.height) == height }
            val sdr = atHeight.filterNot(HdrSupport::isHdrCodec)
            val hdr = atHeight.filter(HdrSupport::isHdrCodec)

            val muxedAt = muxed.filter { qualityTier(it.width, it.height) == height }
                .maxByOrNull { it.bitrate }
            if (muxedAt != null) {
                return@mapNotNull option(height, muxedAt, null, null, info, "mp4", false)
            }

            // MP4/H.264 is the most compatible choice through 1080p.
            val avc = sdr.filter {
                it.format == StreamFormat.MPEG_4 && it.codec.orEmpty().startsWith("avc")
            }.maxByOrNull { it.bitrate }
            if (height <= 1080 && avc != null && audioMp4 != null) {
                return@mapNotNull option(height, null, avc, audioMp4, info, "mp4", false)
            }

            // 1440p/2160p: VP9 WebM + Opus, muxed by MediaMuxer on Android 10+.
            val vp9 = sdr.filter {
                it.format == StreamFormat.WEBM && it.codec.orEmpty().startsWith("vp9")
            }.maxByOrNull { it.bitrate }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && vp9 != null && audioOpus != null) {
                return@mapNotNull option(height, null, vp9, audioOpus, info, "webm", false)
            }

            val av1 = sdr.filter {
                it.format == StreamFormat.MPEG_4 && it.codec.orEmpty().startsWith("av01")
            }.maxByOrNull { it.bitrate }
            if (Build.VERSION.SDK_INT >= 34 && av1 != null && audioMp4 != null) {
                return@mapNotNull option(height, null, av1, audioMp4, info, "mp4", false)
            }

            // A video that only ships HDR at this height is still downloadable.
            val hdrVp9 = hdr.filter {
                it.format == StreamFormat.WEBM && it.codec.orEmpty().startsWith("vp9")
            }.maxByOrNull { it.bitrate }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && hdrVp9 != null && audioOpus != null) {
                return@mapNotNull option(height, null, hdrVp9, audioOpus, info, "webm", true)
            }
            val hdrAv1 = hdr.filter {
                it.format == StreamFormat.MPEG_4 && it.codec.orEmpty().startsWith("av01")
            }.maxByOrNull { it.bitrate }
            if (Build.VERSION.SDK_INT >= 34 && hdrAv1 != null && audioMp4 != null) {
                return@mapNotNull option(height, null, hdrAv1, audioMp4, info, "mp4", true)
            }
            null
        }
    }

    private fun option(
        height: Int,
        muxed: VideoStream?,
        video: VideoStream?,
        audio: AudioStream?,
        info: StreamInfo,
        container: String,
        hdr: Boolean,
    ): DownloadOption {
        val bits = if (muxed != null) muxed.bitrate.toLong()
        else (video?.bitrate ?: 0).toLong() + (audio?.averageBitrate ?: 0)
        val estimate = if (bits > 0 && info.duration > 0) bits * info.duration / 8 else -1L
        return DownloadOption(height, muxed, video, audio, estimate, container, hdr)
    }

    private fun bestAudio(info: StreamInfo, webm: Boolean): AudioStream? = info.audioStreams
        .filter {
            if (webm) {
                it.format == StreamFormat.WEBMA_OPUS || it.format == StreamFormat.OPUS ||
                    (it.format == StreamFormat.WEBMA && it.codec.orEmpty().startsWith("opus"))
            } else {
                it.format == StreamFormat.M4A
            }
        }
        .maxByOrNull { max(it.averageBitrate, it.bitrate) }

    val musicDownloads: List<DownloadTask>
        get() = tasks.filter { (it.height == 0 || it.fileName.endsWith(".m4a")) && it.status == DownloadStatus.Complete }

    fun enqueueMusic(video: VideoItem): Boolean = enqueueAudio(video)

    fun enqueueAudio(video: VideoItem, atEnd: Boolean = false): Boolean {
        if (!initialized) return false
        val key = "${video.id}@0"
        if (tasks.any { it.key == key }) return false
        val name = fileNameFor(video, 0)
        val task = DownloadTask(
            videoId = video.id,
            title = video.title,
            channel = video.channel,
            thumbnail = video.thumbnail,
            durationSec = video.durationSec,
            height = 0,
            fileName = name,
            status = DownloadStatus.Queued,
        )
        if (atEnd) tasks.add(task) else tasks.add(0, task)
        persist()
        pump()
        return true
    }

    fun enqueue(video: VideoItem, option: DownloadOption, atEnd: Boolean = false): Boolean {
        if (!initialized) return false
        val key = "${video.id}@${option.height}"
        if (tasks.any { it.key == key }) return false
        val name = fileNameFor(video, option.height, option.container, option.hdr)
        val task = DownloadTask(
            videoId = video.id,
            title = video.title,
            channel = video.channel,
            thumbnail = video.thumbnail,
            durationSec = video.durationSec,
            height = option.height,
            fileName = name,
            container = option.container,
            hdr = option.hdr,
            status = DownloadStatus.Queued,
        )
        if (atEnd) tasks.add(task) else tasks.add(0, task)
        persist()
        pump()
        return true
    }

    fun pause(task: DownloadTask) {
        if (task.status != DownloadStatus.Downloading && task.status != DownloadStatus.Queued &&
            task.status != DownloadStatus.Processing
        ) return
        task.status = DownloadStatus.Paused
        jobs.remove(task.key)?.cancel()
        persist()
        pump()
    }

    fun resume(task: DownloadTask) {
        if (task.status != DownloadStatus.Paused && task.status != DownloadStatus.Failed) return
        // Keep the partial files: the transfer resumes from the bytes on
        // disk instead of starting the whole download over.
        task.error = null
        task.status = DownloadStatus.Queued
        persist()
        pump()
    }

    /** Runs this waiting download before the other waiting ones. */
    fun moveToTop(task: DownloadTask) {
        if (task.status != DownloadStatus.Queued) return
        tasks.remove(task)
        tasks.add(0, task)
        persist()
        pump()
    }

    /** Removes every download that is only waiting; running ones are not touched. */
    fun cancelQueued() {
        tasks.filter { it.status == DownloadStatus.Queued }.forEach { remove(it) }
    }

    /** Manual retry of a failed download using fewer parallel connections. */
    fun retryWithFewerConnections(task: DownloadTask) {
        if (task.status != DownloadStatus.Failed && task.status != DownloadStatus.Paused) return
        task.lanes = 4
        resume(task)
    }

    /**
     * Adds many videos from a playlist. The quality is the best one that is
     * not higher than [maxHeight] (0 = audio only). Videos are added one by
     * one in the playlist order and run after what is already waiting.
     */
    fun enqueuePlaylist(videos: List<VideoItem>, maxHeight: Int) {
        if (!initialized) return
        scope.launch {
            for (video in videos) {
                if (maxHeight == 0) {
                    withContext(Dispatchers.Main) { enqueueAudio(video, atEnd = true) }
                    continue
                }
                val opts = runCatching { options(video.id) }.getOrNull().orEmpty()
                val pick = opts.filter { it.height <= maxHeight }.maxByOrNull { it.height }
                    ?: opts.minByOrNull { it.height }
                if (pick != null) withContext(Dispatchers.Main) { enqueue(video, pick, atEnd = true) }
            }
        }
    }

    var saveSubtitles by mutableStateOf(false)
        private set

    fun updateSaveSubtitles(value: Boolean) {
        saveSubtitles = value
        if (::prefs.isInitialized) prefs.edit().putBoolean("save_subtitles", value).apply()
    }

    private fun saveSubtitleFile(task: DownloadTask) {
        if (!saveSubtitles || task.height == 0) return
        val info = StreamCache.get(task.videoId) ?: return
        val chosen = StreamSelection.subtitleFor(info) ?: return
        val sameTrack = info.subtitles.filter {
            it.isUrl && it.content.isNotBlank() &&
                it.languageTag == chosen.languageTag && it.isAutoGenerated == chosen.isAutoGenerated
        }
        val order = listOf("srt", "vtt", "webvtt", "ttml", "xml")
        val stream = sameTrack.minByOrNull { order.indexOf(it.extension.lowercase(Locale.US)).let { i -> if (i < 0) 99 else i } }
            ?: chosen
        val raw = downloadClient.newCall(Request.Builder().url(stream.content).build()).execute().use { r ->
            if (!r.isSuccessful) return
            r.body?.string().orEmpty()
        }
        val srt = SubtitleConvert.toSrt(raw, stream.extension) ?: return
        File(task.file.parentFile, task.file.nameWithoutExtension + ".srt").writeText(srt)
    }

    fun remove(task: DownloadTask) {
        jobs.remove(task.key)?.cancel()
        tasks.remove(task)
        deleteWork(task)
        task.file.delete()
        persist()
        pump()
    }


    fun clearAll() {
        if (!initialized) return
        jobs.values.forEach { it.cancel() }
        jobs.clear()
        tasks.toList().forEach { task ->
            deleteWork(task)
            runCatching { task.file.delete() }
        }
        tasks.clear()
        lastPersist.clear()
        lastReport.clear()
        prefs.edit().putString(PERSIST_KEY, "[]").apply()

        runCatching { dir.listFiles()?.forEach { if (it.isFile && it.name.endsWith(".part")) it.delete() } }
    }

    /** Permanently deletes all downloaded video/music files and clears all tasks. */
    fun deleteAllDownloadsAndWork() {
        clearAll()
        runCatching {
            val d = currentDownloadDir
            if (d.exists() && d.isDirectory) {
                d.listFiles()?.forEach { file ->
                    if (file.isFile) file.delete()
                }
            }
        }
    }

    private fun pump() {
        synchronized(pumpLock) {
            while (jobs.size < MAX_ACTIVE) {
                val next = tasks.firstOrNull { it.status == DownloadStatus.Queued } ?: break
                next.status = DownloadStatus.Downloading
                val job = scope.launch(start = CoroutineStart.LAZY) { execute(next) }
                jobs[next.key] = job
                job.start()
            }
        }
        // Keep the process alive in the background while anything is
        // transferring; stop the service when the queue drains.
        DownloadService.sync(appContext)
    }

    private suspend fun execute(task: DownloadTask) {
        var attempt = 0
        try {
            while (true) {
                try {
                    runDownload(task)
                    fetchThumbnail(task)
                    runCatching { saveSubtitleFile(task) }
                    return
                } catch (e: CancellationException) {
                    throw e
                } catch (t: Throwable) {
                    if (attempt < 3) {
                        attempt++
                        StreamCache.invalidate(task.videoId)
                        // Deliberately keep the .part files — the retry
                        // resumes from them (fresh stream URLs, same bytes),
                        // it does not restart from zero.
                        kotlinx.coroutines.delay(1000L * attempt)
                        continue
                    }
                    throw t
                }
            }
        } catch (e: CancellationException) {
            if (task.status == DownloadStatus.Downloading || task.status == DownloadStatus.Processing) {
                task.status = DownloadStatus.Paused
            }
        } catch (t: Throwable) {
            Log.w(TAG, "download ${task.key} failed", t)
            task.error = t.message ?: "Download failed"
            task.status = DownloadStatus.Failed
            // Partial files stay on disk so Resume continues where it stopped.
        } finally {
            jobs.remove(task.key)
            persist()
            pump()
        }
    }

    private suspend fun runDownload(task: DownloadTask) {
        task.status = DownloadStatus.Downloading
        StreamCache.invalidate(task.videoId)
        val info = StreamCache.getOrLoad(task.videoId)
        HdrFormats.install(task.videoId, info)

        if (task.height == 0) {
            val audio = bestAudio(info, webm = false) ?: throw IOException("Audio stream not available")
            val work = workFile(task, "audio")
            val remote = probe(audio.content)
            task.total = remote.total
            val aDone = AtomicLong(0)
            val received = transfer(audio.content, work, remote, task.lanes) { n -> report(task, aDone.addAndGet(n)) }
            if (received != remote.total || work.length() != remote.total) {
                throw IOException("Audio download incomplete (${work.length()} of ${remote.total} bytes)")
            }
            val target = task.file
            target.delete()
            if (!work.renameTo(target)) {
                work.copyTo(target, overwrite = true)
                work.delete()
            }
            File(work.path + ".chunks").delete()
            task.total = target.length()
            task.downloaded = task.total
            task.status = DownloadStatus.Complete
            return
        }

        val option = optionsFor(info).firstOrNull { it.height == task.height }
            ?: throw IOException("That quality is no longer available")
        val muxed = option.muxed

        if (muxed != null) {
            task.total = option.estimatedBytes
            val work = workFile(task, "video")
            val remote = probe(muxed.content)
            task.total = remote.total
            val mDone = AtomicLong(0)
            val received = transfer(muxed.content, work, remote, task.lanes) { n -> report(task, mDone.addAndGet(n)) }
            if (received != remote.total || work.length() != remote.total) {
                throw IOException("Download incomplete (${work.length()} of ${remote.total} bytes)")
            }
            val target = task.file
            target.delete()
            if (!work.renameTo(target)) {
                work.copyTo(target, overwrite = true)
                work.delete()
            }
            File(work.path + ".chunks").delete()
            task.total = target.length()
            task.downloaded = task.total
        } else {
            val video = option.video ?: throw IOException("No video stream")
            val audio = option.audio ?: throw IOException("No audio stream")
            task.total = option.estimatedBytes
            val vWork = workFile(task, "video")
            val aWork = workFile(task, "audio")
            // Existing .part files are resumed by the transfer, not wiped.

            val vRemote = probe(video.content)
            val aRemote = probe(audio.content)
            task.total = vRemote.total + aRemote.total
            val vDone = AtomicLong(0)
            val aDone = AtomicLong(0)
            coroutineScope {
                launch {
                    val n = transfer(video.content, vWork, vRemote, task.lanes) { n ->
                        report(task, vDone.addAndGet(n) + aDone.get())
                    }
                    if (n != vRemote.total || vWork.length() != vRemote.total) {
                        throw IOException("Video download incomplete (${vWork.length()} of ${vRemote.total} bytes)")
                    }
                }
                launch {
                    val n = transfer(audio.content, aWork, aRemote, task.lanes) { n ->
                        report(task, aDone.addAndGet(n) + vDone.get())
                    }
                    if (n != aRemote.total || aWork.length() != aRemote.total) {
                        throw IOException("Audio download incomplete (${aWork.length()} of ${aRemote.total} bytes)")
                    }
                }
            }
            task.downloaded = task.total
            task.status = DownloadStatus.Processing
            persist()

            val target = task.file
            target.delete()
            muxFast(vWork, aWork, target, option.container)
            vWork.delete()
            aWork.delete()
            File(vWork.path + ".chunks").delete()
            File(aWork.path + ".chunks").delete()
            if (!target.exists() || target.length() <= 0L) throw IOException("Could not finish the download")
            task.total = target.length()
            task.downloaded = task.total
        }

        task.error = null
        task.status = DownloadStatus.Complete
        persist()
        Log.i(TAG, "download ${task.key} complete: ${task.file.length()} bytes")
    }

    private fun report(task: DownloadTask, done: Long) {
        val now = SystemClock.elapsedRealtime()
        val last = lastReport[task.key] ?: 0L
        if (now - last >= 120L) {
            lastReport[task.key] = now
            task.downloaded = done.coerceAtMost(if (task.total > 0) task.total else done)
            val lastSaved = lastPersist[task.key] ?: 0L
            if (now - lastSaved >= 2_000L) {
                lastPersist[task.key] = now
                persist()
            }
        }
    }



    private data class Remote(val total: Long, val ranges: Boolean)


    private fun probe(url: String): Remote {
        fun makeProbeRequest(u: String, addRangeQuery: Boolean): Request {
            val finalUrl = if (addRangeQuery) withRange(u, 0L, 0L) else u
            return Request.Builder()
                .url(finalUrl)
                .header("Range", "bytes=0-0")
                .header("User-Agent", Net.USER_AGENT)
                .header("Referer", "https://www.youtube.com/")
                .build()
        }

        var res = runCatching { downloadClient.newCall(makeProbeRequest(url, false)).execute() }.getOrNull()
        if (res == null || !res.isSuccessful) {
            res?.close()
            res = runCatching { downloadClient.newCall(makeProbeRequest(url, true)).execute() }.getOrNull()
        }
        val response = res ?: throw IOException("Could not connect to video server")
        response.use {
            if (!it.isSuccessful) throw HttpStatusException(it.code)
            val contentRange = it.header("Content-Range")
            val total = contentRange?.substringAfterLast('/')?.toLongOrNull()
                ?: it.body?.contentLength()?.takeIf { len -> len > 0L }
                ?: -1L
            if (total <= 0L) throw IOException("Could not determine the video size")
            return Remote(total, ranges = it.code == 206)
        }
    }

    /**
     * Moves bytes for one stream into [file]. When the server honours range
     * requests (googlevideo does), the file is fetched as parallel chunks —
     * a single connection is throttled to a trickle, several together are
     * not — with each chunk resumable via a sidecar bitmap. Otherwise it
     * falls back to a single resumable stream. [onProgress] receives byte
     * deltas, starting with the already-on-disk baseline.
     */
    private suspend fun transfer(
        url: String,
        file: File,
        remote: Remote,
        lanes: Int,
        onProgress: (Long) -> Unit,
    ): Long {
        val total = remote.total
        if (total > 0 && remote.ranges) return transferChunked(url, file, total, lanes, onProgress)
        return transferSequential(url, file, remote, onProgress)
    }

    private suspend fun transferSequential(
        url: String,
        file: File,
        remote: Remote,
        onProgress: (Long) -> Unit,
    ): Long {
        var downloaded = if (file.exists()) file.length() else 0L
        if (remote.total > 0 && downloaded >= remote.total) return downloaded
        if (downloaded > 0) onProgress(downloaded)

        var attempts = 0
        val maxAttempts = 5
        val buffer = ByteArray(128 * 1024)

        while (remote.total <= 0 || downloaded < remote.total) {
            try {
                val reqBuilder = Request.Builder()
                    .url(url)
                    .header("User-Agent", Net.USER_AGENT)
                    .header("Referer", "https://www.youtube.com/")

                if (downloaded > 0) {
                    reqBuilder.header("Range", "bytes=$downloaded-")
                }

                downloadClient.newCall(reqBuilder.build()).execute().use { response ->
                    if (response.code != 200 && response.code != 206) {
                        throw HttpStatusException(response.code)
                    }
                    val body = response.body ?: throw IOException("Empty response body")
                    val isPartial = response.code == 206
                    val source = body.source()

                    RandomAccessFile(file, "rw").use { raf ->
                        if (isPartial && downloaded > 0) {
                            raf.seek(downloaded)
                        } else {
                            raf.seek(0)
                            raf.setLength(0)
                            if (downloaded > 0) {
                                // The server ignored the Range and restarted
                                // the body — the baseline bytes are being
                                // fetched again, so don't double-count them.
                                onProgress(-downloaded)
                                downloaded = 0L
                            }
                        }

                        while (true) {
                            val read = source.read(buffer)
                            if (read <= 0) break
                            raf.write(buffer, 0, read)
                            downloaded += read
                            onProgress(read.toLong())
                            attempts = 0
                        }
                    }
                }

                if (remote.total <= 0 || downloaded >= remote.total) {
                    break
                }
            } catch (e: CancellationException) {
                throw e
            } catch (t: Throwable) {
                attempts++
                Log.w(TAG, "Download interrupted at $downloaded/${remote.total}, attempt $attempts of $maxAttempts", t)
                if (attempts >= maxAttempts) {
                    throw IOException("Download failed at $downloaded of ${remote.total} bytes: ${t.message}", t)
                }
                kotlinx.coroutines.delay(1000L * attempts)
            }
        }

        if (remote.total > 0 && downloaded < remote.total) {
            throw IOException("Incomplete download: received $downloaded of ${remote.total} bytes")
        }
        return downloaded
    }

    private fun chunkLength(index: Int, chunkSize: Long, total: Long): Long {
        val start = index * chunkSize
        return min(chunkSize, total - start).coerceAtLeast(0L)
    }

    private suspend fun transferChunked(
        url: String,
        file: File,
        total: Long,
        lanes: Int,
        onProgress: (Long) -> Unit,
    ): Long {
        val laneGate = kotlinx.coroutines.sync.Semaphore(lanes.coerceIn(1, 12))
        val chunkSize = CHUNK_BYTES
        val chunkCount = ((total + chunkSize - 1) / chunkSize).toInt()
        val sidecar = File(file.path + ".chunks")
        val done = java.util.Collections.synchronizedSet(HashSet<Int>())
        // Bytes already on disk inside a half-finished chunk (Flow-style
        // mid-block resume): a stopped chunk continues from these bytes
        // instead of restarting the whole 2 MB block.
        val partials = java.util.Collections.synchronizedMap(HashMap<Int, Long>())

        // Resume only from a partial file of exactly the right size whose
        // sidecar matches this chunking; anything else starts clean.
        val resumable = file.exists() && file.length() == total && sidecar.exists()
        if (resumable) {
            runCatching {
                val parts = sidecar.readText().split(',')
                if (parts.firstOrNull()?.toLongOrNull() == chunkSize) {
                    parts.drop(1).forEach { entry ->
                        val idx = entry.substringBefore(':').toIntOrNull() ?: return@forEach
                        if (idx !in 0 until chunkCount) return@forEach
                        val bytes = entry.substringAfter(':', "").toLongOrNull()
                        if (bytes != null && bytes > 0 && bytes < chunkLength(idx, chunkSize, total)) {
                            partials[idx] = bytes
                        } else {
                            done.add(idx)
                        }
                    }
                }
            }
        }
        if (!resumable) {
            RandomAccessFile(file, "rw").use { it.setLength(total) }
            sidecar.delete()
            done.clear()
            partials.clear()
        }

        val alreadyDone = synchronized(done) { done.sumOf { chunkLength(it, chunkSize, total) } } +
            synchronized(partials) { partials.values.sum() }
        if (alreadyDone > 0) onProgress(alreadyDone)
        val counter = AtomicLong(alreadyDone)

        fun persistChunks() {
            val entries = synchronized(done) {
                val list = ArrayList<String>()
                done.sorted().forEach { list.add(it.toString()) }
                synchronized(partials) {
                    partials.entries.sortedBy { it.key }.forEach { (i, b) -> if (i !in done) list.add("$i:$b") }
                }
                list
            }
            runCatching {
                sidecar.writeText(chunkSize.toString() + "," + entries.joinToString(","))
            }
        }

        val pending = (0 until chunkCount).filter { it !in done }
        coroutineScope {
            // All chunks in flight at once (bounded by the download
            // dispatcher's per-host limit) — batching them in groups meant
            // one throttled lane held up every lane behind it.
            pending.map { index ->
                async {
                  laneGate.withPermit {
                    val startBytes = synchronized(partials) { partials[index] } ?: 0L
                    downloadChunk(url, file, index, chunkSize, total, initialBytes = startBytes,
                        onPartial = { b ->
                            synchronized(partials) { partials[index] = b }
                            persistChunks()
                        },
                    ) { n ->
                        counter.addAndGet(n)
                        onProgress(n)
                    }
                    synchronized(done) { done.add(index) }
                    synchronized(partials) { partials.remove(index) }
                    persistChunks()
                  }
                }
            }.awaitAll()
        }

        val got = counter.get()
        if (got != total) throw IOException("Incomplete download: received $got of $total bytes")
        // The sidecar stays: it is the record that this file is complete, so
        // a retry of a sibling stream (e.g. audio after video) doesn't
        // download this one again. deleteWork() removes it with the part.
        return got
    }

    private suspend fun downloadChunk(
        url: String,
        file: File,
        index: Int,
        chunkSize: Long,
        total: Long,
        initialBytes: Long = 0L,
        onPartial: (Long) -> Unit = {},
        onBytes: (Long) -> Unit,
    ) {
        val start = index * chunkSize
        val length = chunkLength(index, chunkSize, total)
        var fetched = initialBytes.coerceIn(0L, length)
        var attempts = 0
        var lastPartialReport = fetched
        val buffer = ByteArray(128 * 1024)
        while (fetched < length) {
            try {
                val request = Request.Builder()
                    .url(url)
                    .header("User-Agent", Net.USER_AGENT)
                    .header("Referer", "https://www.youtube.com/")
                    .header("Range", "bytes=${start + fetched}-${start + length - 1}")
                    .build()
                downloadClient.newCall(request).execute().use { response ->
                    if (response.code != 206) throw HttpStatusException(response.code)
                    val body = response.body ?: throw IOException("Empty response body")
                    val source = body.source()
                    RandomAccessFile(file, "rw").use { raf ->
                        raf.seek(start + fetched)
                        while (fetched < length) {
                            val want = min(buffer.size.toLong(), length - fetched).toInt()
                            val read = source.read(buffer, 0, want)
                            if (read <= 0) break
                            raf.write(buffer, 0, read)
                            fetched += read
                            onBytes(read.toLong())
                            // Record mid-block progress every ~512 KB so a
                            // stopped download resumes inside the block.
                            if (fetched - lastPartialReport >= 512L * 1024) {
                                lastPartialReport = fetched
                                onPartial(fetched)
                            }
                        }
                    }
                }
                if (fetched < length) throw IOException("Chunk ended early")
            } catch (e: CancellationException) {
                throw e
            } catch (t: Throwable) {
                attempts++
                if (attempts >= 5) throw IOException("Download failed at ${start + fetched} of $total bytes: ${t.message}", t)
                kotlinx.coroutines.delay(600L * attempts)
            }
        }
    }

    private const val CHUNK_BYTES = 2L * 1024 * 1024
    private const val PARALLEL_CHUNKS = 8

    private fun withRange(url: String, start: Long, end: Long): String {
        val parsed = url.toHttpUrlOrNull() ?: return url
        return parsed.newBuilder()
            .removeAllQueryParameters("range")
            .addQueryParameter("range", "$start-$end")
            .build()
            .toString()
    }



    /** One compressed video sample held in the muxer's reorder window. */
    private class MuxSample(val data: ByteArray, val pts: Long, val flags: Int)

    /**
     * Combine on the fast path: stage both parts and the output in the app's
     * private cache (native filesystem) and only stream the finished file to
     * the download folder once. Sample-by-sample extractor/muxer access
     * directly against the shared Downloads folder goes through the slow
     * FUSE layer and could take an hour for a few hundred MB; sequential
     * copies and internal-storage muxing finish in seconds-to-minutes.
     * Falls back to a direct mux if staging fails (e.g. low internal space).
     */
    private fun muxFast(video: File, audio: File, out: File, container: String) {
        val cache = appContext?.cacheDir
        if (cache == null) {
            mux(video, audio, out, container)
            return
        }
        val tmpV = File(cache, "mux_in_v_${video.name}")
        val tmpA = File(cache, "mux_in_a_${audio.name}")
        val tmpOut = File(cache, "mux_out_${out.name}")
        try {
            copyFast(video, tmpV)
            copyFast(audio, tmpA)
            // MP4 downloads merge with Media3's Mp4Muxer (the Flow app's
            // approach): one sequential pass, samples interleaved in true
            // timestamp order, moov at the front (faststart) so the file
            // plays instantly. The platform muxer below stays as fallback.
            if (container == "mp4") {
                remuxMp4Flow(tmpV, tmpA, tmpOut)
            } else {
                mux(tmpV, tmpA, tmpOut, container)
            }
            copyFast(tmpOut, out)
        } catch (t: Throwable) {
            if (t is CancellationException) throw t
            out.delete()
            mux(video, audio, out, container)
        } finally {
            tmpV.delete()
            tmpA.delete()
            tmpOut.delete()
        }
    }

    private fun copyFast(from: File, to: File) {
        from.inputStream().buffered(1024 * 1024).use { input ->
            to.outputStream().buffered(1024 * 1024).use { output ->
                input.copyTo(output, 1024 * 1024)
            }
        }
    }

    /**
     * Flow-style remux: Media3 Mp4Muxer over two MediaExtractor inputs.
     * Samples are written interleaved in presentation-timestamp order (the
     * smallest sampleTime across both inputs goes next — no timestamp
     * rewriting), and streamable output puts the moov index at the front of
     * the file so the result starts playing instantly anywhere. Accepts
     * H.264/HEVC/VP9/AV1 video and AAC audio only; anything else throws and
     * the caller falls back to the platform muxer.
     */
    @OptIn(androidx.media3.common.util.UnstableApi::class)
    private fun remuxMp4Flow(video: File, audio: File, out: File) {
        val supportedVideo = setOf(
            androidx.media3.common.MimeTypes.VIDEO_H264,
            androidx.media3.common.MimeTypes.VIDEO_H265,
            androidx.media3.common.MimeTypes.VIDEO_VP9,
            androidx.media3.common.MimeTypes.VIDEO_AV1,
        )

        class Input(val extractor: MediaExtractor, val format: android.media.MediaFormat, val isVideo: Boolean) {
            var muxerTrack = -1
            var done = false
        }

        fun open(file: File, isVideo: Boolean): Input {
            if (!file.isFile || file.length() == 0L) throw IOException("Missing download part: ${file.name}")
            val extractor = MediaExtractor()
            try {
                extractor.setDataSource(file.path)
                val prefix = if (isVideo) "video/" else "audio/"
                val index = (0 until extractor.trackCount).firstOrNull {
                    extractor.getTrackFormat(it).getString(android.media.MediaFormat.KEY_MIME)?.startsWith(prefix) == true
                } ?: throw IOException("No $prefix track in ${file.name}")
                val format = extractor.getTrackFormat(index)
                val mime = format.getString(android.media.MediaFormat.KEY_MIME).orEmpty()
                if (isVideo && mime !in supportedVideo) throw IOException("Video codec $mime cannot go into MP4")
                if (!isVideo && mime != androidx.media3.common.MimeTypes.AUDIO_AAC) {
                    throw IOException("Audio codec $mime is not AAC")
                }
                extractor.selectTrack(index)
                extractor.seekTo(0L, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
                return Input(extractor, format, isVideo)
            } catch (t: Throwable) {
                extractor.release()
                throw t
            }
        }

        val inputs = mutableListOf<Input>()
        var completed = false
        try {
            inputs += open(video, isVideo = true)
            inputs += open(audio, isVideo = false)
            out.parentFile?.mkdirs()
            java.io.FileOutputStream(out).use { stream ->
                val muxer = androidx.media3.muxer.Mp4Muxer
                    .Builder(androidx.media3.muxer.SeekableMuxerOutput.of(stream))
                    .setAttemptStreamableOutputEnabled(true)
                    .build()
                var closed = false
                try {
                    inputs.forEach { input ->
                        input.muxerTrack = muxer.addTrack(
                            androidx.media3.common.util.MediaFormatUtil.createFormatFromMediaFormat(input.format),
                        )
                    }
                    var buffer = java.nio.ByteBuffer.allocateDirect(1 shl 20)
                    var samples = 0L
                    while (true) {
                        var next: Input? = null
                        var timeUs = Long.MAX_VALUE
                        for (input in inputs) {
                            if (input.done) continue
                            val sampleTimeUs = input.extractor.sampleTime
                            if (sampleTimeUs == -1L) {
                                input.done = true
                            } else if (next == null || sampleTimeUs < timeUs) {
                                next = input
                                timeUs = sampleTimeUs
                            }
                        }
                        if (next == null) break
                        val extractor = next.extractor
                        // getSampleSize() is API 28+; older devices fall back
                        // to the format's declared max input size.
                        val sampleSize: Long = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                            extractor.sampleSize
                        } else {
                            runCatching { next.format.getInteger(android.media.MediaFormat.KEY_MAX_INPUT_SIZE) }
                                .getOrDefault(8 * 1024 * 1024).toLong()
                        }
                        if (sampleSize > buffer.capacity()) {
                            val grown = (sampleSize + sampleSize / 4).toInt()
                            buffer = java.nio.ByteBuffer.allocateDirect(grown)
                        }
                        buffer.clear()
                        val size = extractor.readSampleData(buffer, 0)
                        if (size < 0) {
                            next.done = true
                            continue
                        }
                        buffer.position(0).limit(size)
                        val flags = if (extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) {
                            androidx.media3.common.C.BUFFER_FLAG_KEY_FRAME
                        } else {
                            0
                        }
                        muxer.writeSampleData(
                            next.muxerTrack,
                            buffer,
                            androidx.media3.muxer.BufferInfo(timeUs, size, flags),
                        )
                        samples++
                        extractor.advance()
                    }
                    if (samples == 0L) throw IOException("No samples to write")
                    muxer.close()
                    closed = true
                } finally {
                    if (!closed) runCatching { muxer.close() }
                }
            }
            completed = true
        } finally {
            inputs.forEach { runCatching { it.extractor.release() } }
            if (!completed) out.delete()
        }
    }

    private fun mux(video: File, audio: File, out: File, container: String) {
        if (container == "webm" && Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            throw IOException("WebM downloads need Android 10 or newer")
        }
        val videoEx = MediaExtractor()
        val audioEx = MediaExtractor()
        var muxer: MediaMuxer? = null
        try {
            videoEx.setDataSource(video.absolutePath)
            audioEx.setDataSource(audio.absolutePath)
            val vTrack = findTrack(videoEx, "video/") ?: throw IOException("No video track")
            val aTrack = findTrack(audioEx, "audio/") ?: throw IOException("No audio track")
            videoEx.selectTrack(vTrack)
            audioEx.selectTrack(aTrack)

            val outputFormat = if (container == "webm") {
                MediaMuxer.OutputFormat.MUXER_OUTPUT_WEBM
            } else {
                MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4
            }
            muxer = MediaMuxer(out.absolutePath, outputFormat)
            val m = muxer
            val vOut = m.addTrack(videoEx.getTrackFormat(vTrack))
            val aOut = m.addTrack(audioEx.getTrackFormat(aTrack))
            m.start()

            val vBuffer = ByteBuffer.allocateDirect(4 * 1024 * 1024)
            val aBuffer = ByteBuffer.allocateDirect(4 * 1024 * 1024)
            val info = MediaCodec.BufferInfo()

            // Video samples arrive in DECODE order. With B-frames their
            // presentation timestamps are not monotonic, and the old code
            // forced them monotonic (+1µs steps) — that wrecked the frame
            // timing, so downloads played back juddering like ~10 fps even
            // though the bytes were the original quality. Instead, hold a
            // small reorder window and emit video samples in true timestamp
            // order; the muxed file then keeps the original timing exactly.
            val reorder = java.util.PriorityQueue<MuxSample>(compareBy { it.pts })
            var videoEof = false
            fun fillVideo() {
                while (!videoEof && reorder.size <= 24) {
                    val size = videoEx.readSampleData(vBuffer, 0)
                    if (size < 0) {
                        videoEof = true
                        break
                    }
                    val data = ByteArray(size)
                    val dup = vBuffer.duplicate()
                    dup.position(0)
                    dup.limit(size)
                    dup.get(data)
                    reorder.add(MuxSample(data, videoEx.sampleTime, videoEx.sampleFlags))
                    videoEx.advance()
                }
            }
            fillVideo()
            var aSize = audioEx.readSampleData(aBuffer, 0)
            val base = when {
                reorder.isNotEmpty() && aSize >= 0 -> min(reorder.peek()!!.pts, audioEx.sampleTime)
                reorder.isNotEmpty() -> reorder.peek()!!.pts
                aSize >= 0 -> audioEx.sampleTime
                else -> 0L
            }

            var lastATime = -1L
            var vCur: MuxSample? = reorder.poll()
            while (vCur != null || aSize >= 0) {
                if (Thread.interrupted()) throw CancellationException("Muxing cancelled")
                val vTime = vCur?.pts ?: Long.MAX_VALUE
                val aTime = if (aSize >= 0) audioEx.sampleTime else Long.MAX_VALUE
                if (vTime <= aTime) {
                    val s = vCur!!
                    vBuffer.clear()
                    vBuffer.put(s.data)
                    info.set(0, s.data.size, (s.pts - base).coerceAtLeast(0L), s.flags)
                    m.writeSampleData(vOut, vBuffer, info)
                    fillVideo()
                    vCur = reorder.poll()
                } else {
                    val pts = (aTime - base).coerceAtLeast(lastATime + 1)
                    lastATime = pts
                    info.set(0, aSize, pts, audioEx.sampleFlags)
                    m.writeSampleData(aOut, aBuffer, info)
                    audioEx.advance()
                    aSize = audioEx.readSampleData(aBuffer, 0)
                }
            }

            m.stop()
        } catch (t: Throwable) {
            out.delete()
            throw IOException("Could not combine video and audio", t)
        } finally {
            runCatching { muxer?.release() }
            runCatching { videoEx.release() }
            runCatching { audioEx.release() }
        }
    }

    private fun findTrack(extractor: MediaExtractor, prefix: String): Int? {
        for (i in 0 until extractor.trackCount) {
            val mime = extractor.getTrackFormat(i).getString(AndroidMediaFormat.KEY_MIME).orEmpty()
            if (mime.startsWith(prefix)) return i
        }
        return null
    }



    private fun fileNameFor(video: VideoItem, height: Int, container: String = "mp4", hdr: Boolean = false): String {
        val safe = video.title
            .replace(Regex("[\\\\/:*?\"<>|\\n\\r\\t]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(64)
            .ifBlank { video.id }
        if (height == 0) return "$safe [Audio] ${video.id}.m4a"
        val hdrTag = if (hdr) " HDR" else ""
        val extension = if (container == "webm") "webm" else "mp4"
        return "$safe [${height}p$hdrTag] ${video.id}.$extension"
    }

    private fun workFile(task: DownloadTask, kind: String): File =
        File(dir, "${task.videoId}_${task.height}_$kind.part")

    private fun deleteWork(task: DownloadTask) {
        workFile(task, "video").delete()
        workFile(task, "audio").delete()
        File(workFile(task, "video").path + ".chunks").delete()
        File(workFile(task, "audio").path + ".chunks").delete()
    }

    private fun persist() {
        if (!initialized) return
        runCatching {
            val array = JSONArray()
            tasks.forEach { task ->
                array.put(
                    JSONObject()
                        .put("id", task.videoId)
                        .put("title", task.title)
                        .put("channel", task.channel)
                        .put("thumb", task.thumbnail)
                        .put("thumbFile", task.thumbFile ?: JSONObject.NULL)
                        .put("duration", task.durationSec)
                        .put("height", task.height)
                        .put("file", task.fileName)
                        .put("container", task.container)
                        .put("hdr", task.hdr)
                        .put("downloaded", task.downloaded)
                        .put("total", task.total)
                        .put("status", task.status.name),
                )
            }
            prefs.edit().putString(PERSIST_KEY, array.toString()).apply()
        }
    }

    private fun restore() {
        val raw = prefs.getString(PERSIST_KEY, null)
        if (raw != null) runCatching {
            val array = JSONArray(raw)
            for (i in 0 until array.length()) {
                val json = array.getJSONObject(i)
                val height = json.optInt("height")
                val name = json.optString("file")

                if (height < 0 || name.isBlank()) continue
                val status = runCatching {
                    DownloadStatus.valueOf(json.optString("status"))
                }.getOrDefault(DownloadStatus.Paused)
                val container = json.optString("container")
                    .ifBlank { if (name.endsWith(".webm")) "webm" else "mp4" }
                val task = DownloadTask(
                    videoId = json.optString("id"),
                    title = json.optString("title"),
                    channel = json.optString("channel"),
                    thumbnail = json.optString("thumb").takeIf { it.isNotBlank() && it != "null" },
                    durationSec = json.optLong("duration"),
                    height = height,
                    fileName = name,
                    container = container,
                    hdr = json.optBoolean("hdr", name.contains(" HDR]")),
                    downloaded = json.optLong("downloaded"),
                    total = json.optLong("total", -1L),
                    status = if (status == DownloadStatus.Complete) status else DownloadStatus.Paused,
                )
                task.thumbFile = json.optString("thumbFile")
                    .takeIf { it.isNotBlank() && it != "null" && File(it).exists() }
                if (status == DownloadStatus.Complete && !task.file.exists()) continue
                if (tasks.any { it.fileName == name }) continue
                tasks.add(task)
            }
        }.onFailure { Log.w(TAG, "could not restore downloads", it) }



        runCatching {
            val existing = tasks.mapTo(HashSet()) { it.fileName }
            dir.listFiles()?.forEach { f ->
                if (!f.isFile || f.length() <= 0L) return@forEach
                val name = f.name
                if (name.endsWith(".part") || name.startsWith(".")) return@forEach
                if (!existing.add(name)) return@forEach
                val audio = name.endsWith(".m4a")
                val ext = when {
                    audio -> ".m4a"
                    name.endsWith(".webm") -> ".webm"
                    else -> ".mp4"
                }
                if (!name.endsWith(ext)) return@forEach
                val stem = name.removeSuffix(ext)
                val id = stem.takeLast(11)
                if (id.length != 11) return@forEach
                val label = stem.dropLast(12).trim()
                val cut = label.lastIndexOf(" [")
                val title = (if (cut > 0) label.substring(0, cut) else label).trim()
                val height = Regex("\\[(\\d+)p]").find(label)?.groupValues?.get(1)?.toIntOrNull()
                    ?: if (audio) 0 else -1
                if (height < 0) return@forEach
                tasks.add(
                    DownloadTask(
                        videoId = id,
                        title = title.ifBlank { "Downloaded video" },
                        channel = "",
                        thumbnail = feedThumbnailUrl(id),
                        durationSec = 0L,
                        height = height,
                        fileName = name,
                        container = if (ext == ".webm") "webm" else "mp4",
                        hdr = label.contains(" HDR]"),
                        downloaded = f.length(),
                        total = f.length(),
                        status = DownloadStatus.Complete,
                    ),
                )
            }
        }.onFailure { Log.w(TAG, "could not scan downloads", it) }
        backfillThumbnails()
    }

    fun clearFinished() {
        tasks.filter { it.status == DownloadStatus.Complete }.forEach { task ->
            tasks.remove(task)
            task.file.delete()
            task.thumbFile?.let { File(it).delete() }
        }
        persist()
    }

    /**
     * Save the video's thumbnail next to the download so the Downloads list
     * shows artwork with no internet. Best-effort: any failure just leaves
     * the remote URL as the artwork source.
     */
    private suspend fun fetchThumbnail(task: DownloadTask) {
        val url = task.thumbnail?.takeIf { it.isNotBlank() } ?: return
        if (task.thumbFile?.let { File(it).exists() } == true) return
        runCatching {
            withContext(Dispatchers.IO) {
                val thumbsDir = File(dir, "thumbs").apply { mkdirs() }
                val out = File(thumbsDir, "${task.videoId}.jpg")
                if (!out.exists() || out.length() == 0L) {
                    val request = Request.Builder().url(url).header("User-Agent", Net.USER_AGENT).build()
                    downloadClient.newCall(request).execute().use { response ->
                        if (!response.isSuccessful) return@withContext
                        val body = response.body ?: return@withContext
                        out.outputStream().buffered().use { sink -> body.byteStream().copyTo(sink) }
                    }
                }
                if (out.exists() && out.length() > 0L) {
                    task.thumbFile = out.absolutePath
                    persist()
                }
            }
        }
    }

    /** Backfill local thumbnails for downloads finished before they existed. */
    private fun backfillThumbnails() {
        tasks.filter { it.status == DownloadStatus.Complete && it.thumbFile == null }
            .forEach { task -> scope.launch { fetchThumbnail(task) } }
    }

    private class HttpStatusException(val code: Int) : IOException("HTTP $code")
}


fun DownloadTask.toVideoItem(): VideoItem = VideoItem(
    id = videoId,
    title = title,
    channel = channel,
    channelUrl = null,
    thumbnail = thumbnail,
    avatar = null,
    durationSec = durationSec,
    views = 0L,
    uploaded = null,
    localUri = localUri,
)
