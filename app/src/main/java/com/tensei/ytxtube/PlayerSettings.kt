package com.tensei.ytxtube

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

object PlayerControlSettings {
    private const val KEY_ENABLED = "show_quick_speed_quality"
    private var prefs: SharedPreferences? = null

    var showQuickControls by mutableStateOf(true)
        private set

    fun init(context: Context) {
        prefs = context.getSharedPreferences("playback", Context.MODE_PRIVATE)
        showQuickControls = prefs?.getBoolean(KEY_ENABLED, true) ?: true
    }

    fun set(on: Boolean) {
        showQuickControls = on
        prefs?.edit()?.putBoolean(KEY_ENABLED, on)?.apply()
    }
}

object PipSettings {
    private const val KEY_ENABLED = "app_pip_enabled"
    private var prefs: SharedPreferences? = null

    var enabled by mutableStateOf(true)
        private set

    fun init(context: Context) {
        prefs = context.getSharedPreferences("playback", Context.MODE_PRIVATE)
        enabled = prefs?.getBoolean(KEY_ENABLED, true) ?: true
    }

    fun set(on: Boolean) {
        enabled = on
        prefs?.edit()?.putBoolean(KEY_ENABLED, on)?.apply()
    }
}

object MiniPlayerSettings {
    private const val KEY_USE_LIQUID = "use_liquid_mini_player"
    private var prefs: SharedPreferences? = null

    var useLiquidMiniPlayer by mutableStateOf(false)
        private set

    fun init(context: Context) {
        prefs = context.getSharedPreferences("playback", Context.MODE_PRIVATE)
        useLiquidMiniPlayer = prefs?.getBoolean(KEY_USE_LIQUID, false) ?: false
    }

    fun set(on: Boolean) {
        useLiquidMiniPlayer = on
        prefs?.edit()?.putBoolean(KEY_USE_LIQUID, on)?.apply()
    }
}

/** #40: whether Shorts are suggested at all (Shorts tab in the bottom bar). */
object ShortsSuggestionSettings {
    private const val KEY_ENABLED = "shorts_suggestions"
    private var prefs: SharedPreferences? = null

    var enabled by mutableStateOf(true)
        private set

    fun init(context: Context) {
        prefs = context.getSharedPreferences("playback", Context.MODE_PRIVATE)
        enabled = prefs?.getBoolean(KEY_ENABLED, true) ?: true
    }

    fun set(on: Boolean) {
        enabled = on
        prefs?.edit()?.putBoolean(KEY_ENABLED, on)?.apply()
    }
}

/** Persists playback presets (autoplay, loop, shuffle, video aspect) across app restarts. */
object PlaybackPresets {
    private const val KEY_AUTOPLAY = "autoplay_enabled"
    private const val KEY_LOOP = "loop_enabled"
    private const val KEY_SHUFFLE = "shuffle_enabled"
    private const val KEY_ASPECT_MODE = "aspect_mode"
    private var prefs: SharedPreferences? = null

    var autoPlayEnabled by mutableStateOf(true)
        private set
    var loopEnabled by mutableStateOf(false)
        private set
    var shuffleEnabled by mutableStateOf(false)
        private set
    var aspectMode by mutableStateOf(VideoAspectMode.FIT)
        private set

    fun init(context: Context) {
        val p = context.getSharedPreferences("playback", Context.MODE_PRIVATE).also { prefs = it }
        autoPlayEnabled = p.getBoolean(KEY_AUTOPLAY, true)
        loopEnabled = p.getBoolean(KEY_LOOP, false)
        shuffleEnabled = p.getBoolean(KEY_SHUFFLE, false)
        val savedAspect = p.getString(KEY_ASPECT_MODE, null)
        aspectMode = VideoAspectMode.entries.firstOrNull { it.name == savedAspect } ?: VideoAspectMode.FIT
    }

    fun setAutoPlay(on: Boolean) {
        autoPlayEnabled = on
        prefs?.edit()?.putBoolean(KEY_AUTOPLAY, on)?.apply()
    }

    fun setLoop(on: Boolean) {
        loopEnabled = on
        prefs?.edit()?.putBoolean(KEY_LOOP, on)?.apply()
    }

    fun setShuffle(on: Boolean) {
        shuffleEnabled = on
        prefs?.edit()?.putBoolean(KEY_SHUFFLE, on)?.apply()
    }

    fun saveAspectMode(mode: VideoAspectMode) {
        aspectMode = mode
        prefs?.edit()?.putString(KEY_ASPECT_MODE, mode.name)?.apply()
    }
}

