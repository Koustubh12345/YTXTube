package com.tensei.ytxtube

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import org.json.JSONArray
import org.json.JSONObject

/**
 * On-device subscriptions for users who don't sign in (#45).
 *
 * Imported from a YouTube Takeout `subscriptions.csv` (columns:
 * "Channel ID, Channel URL, Channel title") and stored locally. The
 * Subscriptions tab uses these channels to build a feed from each
 * channel's public videos page — no Google account needed.
 */
object LocalSubscriptions {
    private const val PREFS = "local_subscriptions"
    private const val KEY = "channels"
    private const val MAX_CHANNELS = 500
    private const val FEED_CHANNELS = 25
    private const val FEED_PER_CHANNEL = 4

    private val prefs by lazy {
        YTXTubeApplication.appContext.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE)
    }

    var channels by mutableStateOf<List<ChannelRef>>(emptyList())
        private set

    private var loaded = false

    fun load() {
        if (loaded) return
        loaded = true
        val raw = prefs.getString(KEY, null) ?: return
        runCatching {
            val array = JSONArray(raw)
            val out = ArrayList<ChannelRef>(array.length())
            for (i in 0 until array.length()) {
                val json = array.optJSONObject(i) ?: continue
                val id = json.optString("id")
                if (!id.startsWith("UC")) continue
                out += ChannelRef(id, json.optString("name"), json.optString("avatar").takeIf { it.isNotBlank() && it != "null" })
            }
            channels = out
        }
    }

    fun add(channel: ChannelRef) {
        load()
        if (channels.any { it.id == channel.id }) return
        channels = (channels + channel).take(MAX_CHANNELS)
        persist()
    }

    fun remove(id: String) {
        load()
        channels = channels.filter { it.id != id }
        persist()
    }

    fun isSubscribed(id: String): Boolean {
        load()
        return channels.any { it.id == id }
    }

    /**
     * Parse a Takeout subscriptions CSV (also tolerates plain
     * "UC…, name" lines and URLs). Returns how many NEW channels were added.
     */
    fun importCsv(text: String): Int {
        load()
        val before = channels.size
        val found = LinkedHashMap<String, ChannelRef>()
        for (rawLine in text.lineSequence()) {
            val line = rawLine.trim()
            if (line.isEmpty() || line.startsWith("Channel ID", ignoreCase = true)) continue
            val id = Regex("""UC[A-Za-z0-9_-]{22}""").find(line)?.value ?: continue
            // Title is the last CSV field in the Takeout format.
            val title = parseCsvLine(line).lastOrNull()?.trim()?.takeIf { it.isNotBlank() && !it.contains("youtube.com") && it != id } ?: ""
            found.putIfAbsent(id, ChannelRef(id, title, null))
        }
        val merged = LinkedHashMap<String, ChannelRef>()
        channels.forEach { merged[it.id] = it }
        found.forEach { (id, ref) ->
            val existing = merged[id]
            merged[id] = if (existing == null) ref else existing.copy(name = existing.name.ifBlank { ref.name })
        }
        channels = merged.values.take(MAX_CHANNELS)
        persist()
        return channels.size - before
    }

    private fun parseCsvLine(line: String): List<String> {
        val out = ArrayList<String>()
        val sb = StringBuilder()
        var inQuotes = false
        var i = 0
        while (i < line.length) {
            val ch = line[i]
            when {
                inQuotes && ch == '"' && i + 1 < line.length && line[i + 1] == '"' -> { sb.append('"'); i++ }
                ch == '"' -> inQuotes = !inQuotes
                ch == ',' && !inQuotes -> { out += sb.toString(); sb.clear() }
                else -> sb.append(ch)
            }
            i++
        }
        out += sb.toString()
        return out
    }

    /** Latest videos from the imported channels, round-robin merged. */
    suspend fun feed(): FeedPage {
        load()
        val mine = channels.take(FEED_CHANNELS)
        if (mine.isEmpty()) return FeedPage(emptyList(), null)
        val perChannel: List<List<VideoItem>> = coroutineScope {
            mine.map { ref ->
                async {
                    runCatching {
                        val details = ChannelDetails(
                            url = ref.url, id = ref.id, name = ref.name, avatar = ref.avatar,
                            banner = null, subscribers = -1, description = "", videosTab = null,
                        )
                        YouTube.channelVideos(details, null).videos.take(FEED_PER_CHANNEL)
                    }.getOrDefault(emptyList())
                }
            }.awaitAll()
        }
        val merged = ArrayList<VideoItem>()
        val seen = HashSet<String>()
        var index = 0
        while (true) {
            var added = false
            for (list in perChannel) {
                val item = list.getOrNull(index) ?: continue
                if (seen.add(item.id)) { merged += item; added = true }
            }
            if (!added) break
            index++
        }
        return FeedPage(merged, null)
    }

    private fun persist() {
        runCatching {
            val array = JSONArray()
            channels.forEach { ref ->
                array.put(JSONObject().put("id", ref.id).put("name", ref.name).put("avatar", ref.avatar ?: ""))
            }
            prefs.edit().putString(KEY, array.toString()).apply()
        }
    }
}
