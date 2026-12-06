package com.tensei.ytxtube

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject

/**
 * On-device playlists (#40): save videos/music to playlists without a
 * Google account. Stored locally; shown in the Library alongside account
 * playlists (ids are prefixed "LP:" so the feed layer can tell them apart).
 */
object LocalPlaylists {
    private const val PREFS = "local_playlists"
    private const val KEY = "playlists"
    const val ID_PREFIX = "LP:"

    data class LocalPlaylist(val name: String, val videos: List<VideoItem>)

    private val prefs by lazy {
        YTXTubeApplication.appContext.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE)
    }

    var playlists by mutableStateOf<List<LocalPlaylist>>(emptyList())
        private set

    private var loaded = false

    fun load() {
        if (loaded) return
        loaded = true
        val raw = prefs.getString(KEY, null) ?: return
        runCatching {
            val array = JSONArray(raw)
            val out = ArrayList<LocalPlaylist>(array.length())
            for (i in 0 until array.length()) {
                val json = array.optJSONObject(i) ?: continue
                val name = json.optString("name")
                if (name.isBlank()) continue
                val vids = ArrayList<VideoItem>()
                val vArray = json.optJSONArray("videos") ?: JSONArray()
                for (j in 0 until vArray.length()) {
                    val v = vArray.optJSONObject(j) ?: continue
                    val id = v.optString("id")
                    if (id.isBlank()) continue
                    vids += VideoItem(
                        id = id,
                        title = v.optString("title"),
                        channel = v.optString("channel"),
                        channelUrl = v.optString("channelUrl").takeIf { it.isNotBlank() && it != "null" },
                        thumbnail = v.optString("thumb").takeIf { it.isNotBlank() && it != "null" },
                        avatar = null,
                        durationSec = v.optLong("duration"),
                        views = v.optLong("views", -1),
                        uploaded = v.optString("uploaded").takeIf { it.isNotBlank() && it != "null" },
                    )
                }
                out += LocalPlaylist(name, vids)
            }
            playlists = out
        }
    }

    fun create(name: String): LocalPlaylist {
        load()
        val clean = name.trim().ifBlank { "Playlist ${playlists.size + 1}" }
        val unique = if (playlists.any { it.name == clean }) "$clean (${playlists.count { it.name.startsWith(clean) } + 1})" else clean
        val created = LocalPlaylist(unique, emptyList())
        playlists = playlists + created
        persist()
        return created
    }

    /** Adds the video; returns true when it was newly added. */
    fun add(playlistName: String, video: VideoItem): Boolean {
        load()
        val index = playlists.indexOfFirst { it.name == playlistName }
        if (index < 0) return false
        val current = playlists[index]
        if (current.videos.any { it.id == video.id }) return false
        val updated = current.copy(videos = listOf(video.copy(localUri = null)) + current.videos)
        playlists = playlists.toMutableList().also { it[index] = updated }
        persist()
        return true
    }

    fun videosFor(id: String): List<VideoItem> {
        load()
        val name = id.removePrefix(ID_PREFIX)
        return playlists.firstOrNull { it.name == name }?.videos.orEmpty()
    }

    fun refs(): List<PlaylistRef> {
        load()
        return playlists.map { p ->
            PlaylistRef(
                id = ID_PREFIX + p.name,
                title = p.name,
                thumbnail = p.videos.firstOrNull()?.thumbnail,
                subtitle = "${p.videos.size} videos · On device",
            )
        }
    }

    private fun persist() {
        runCatching {
            val array = JSONArray()
            playlists.forEach { p ->
                val vArray = JSONArray()
                p.videos.forEach { v ->
                    vArray.put(
                        JSONObject()
                            .put("id", v.id).put("title", v.title).put("channel", v.channel)
                            .put("channelUrl", v.channelUrl ?: "").put("thumb", v.thumbnail ?: "")
                            .put("duration", v.durationSec).put("views", v.views).put("uploaded", v.uploaded ?: "")
                    )
                }
                array.put(JSONObject().put("name", p.name).put("videos", vArray))
            }
            prefs.edit().putString(KEY, array.toString()).apply()
        }
    }
}
