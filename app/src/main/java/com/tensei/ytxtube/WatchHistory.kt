package com.tensei.ytxtube

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject

/**
 * Local watch history (#54).
 *
 * Until now the Library history came only from the signed-in YouTube account
 * (InnerTube FEhistory): signed-out users saw an empty Library no matter what
 * they played, and nothing on the device ever recorded a play. This store
 * records every video/Short actually opened, on-device, account or not. The
 * Library shows it when signed out, and it is also the fallback when the
 * account history comes back empty.
 */
object WatchHistory {
    private const val PREFS = "watch_history"
    private const val KEY = "videos"
    private const val MAX = 200

    private val prefs by lazy {
        YTXTubeApplication.appContext.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE)
    }

    var videos by mutableStateOf<List<VideoItem>>(emptyList())
        private set

    private var loaded = false

    fun load() {
        if (loaded) return
        loaded = true
        val raw = prefs.getString(KEY, null) ?: return
        runCatching {
            val array = JSONArray(raw)
            val out = ArrayList<VideoItem>(array.length())
            for (i in 0 until array.length()) {
                val json = array.optJSONObject(i) ?: continue
                val id = json.optString("id")
                if (id.isBlank()) continue
                out += VideoItem(
                    id = id,
                    title = json.optString("title"),
                    channel = json.optString("channel"),
                    channelUrl = json.optString("channelUrl").takeIf { it.isNotBlank() && it != "null" },
                    thumbnail = json.optString("thumb").takeIf { it.isNotBlank() && it != "null" },
                    avatar = json.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                    durationSec = json.optLong("duration"),
                    views = json.optLong("views", -1),
                    uploaded = json.optString("uploaded").takeIf { it.isNotBlank() && it != "null" },
                    isLive = json.optBoolean("live"),
                    isShort = json.optBoolean("short"),
                )
            }
            videos = out
        }
    }

    fun record(video: VideoItem) {
        if (video.id.isBlank() || video.id.length != 11) return
        load()
        val fresh = video.copy(localUri = null)
        videos = (listOf(fresh) + videos.filter { it.id != fresh.id }).take(MAX)
        persist()
    }

    /** Shorts get their own Library history row, split from video history. */
    fun recordShort(video: VideoItem) = record(video.copy(isShort = true))

    fun clear() {
        load()
        videos = emptyList()
        prefs.edit().remove(KEY).apply()
    }

    private fun persist() {
        runCatching {
            val array = JSONArray()
            videos.forEach { item ->
                array.put(
                    JSONObject()
                        .put("id", item.id)
                        .put("title", item.title)
                        .put("channel", item.channel)
                        .put("channelUrl", item.channelUrl ?: "")
                        .put("thumb", item.thumbnail ?: "")
                        .put("avatar", item.avatar ?: "")
                        .put("duration", item.durationSec)
                        .put("views", item.views)
                        .put("uploaded", item.uploaded ?: "")
                        .put("live", item.isLive)
                        .put("short", item.isShort),
                )
            }
            prefs.edit().putString(KEY, array.toString()).apply()
        }
    }
}
