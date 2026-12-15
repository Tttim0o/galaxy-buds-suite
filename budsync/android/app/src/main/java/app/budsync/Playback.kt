package app.budsync

import android.content.Context
import android.media.AudioManager

/**
 * This phone's audio state, debounced into stable playing/call flags — the mirror of the PC's
 * playback sensor. `isMusicActive()` and the audio mode are public APIs (no root).
 */
class Playback(context: Context) {
    private val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    private var reportedPlaying = false
    private var highSince = 0L
    private var lowSince = 0L

    private val playDebounceMs = 400L
    private val silenceHoldMs = 3_000L

    /** True while a voice/VoIP call is up — these take switching priority. */
    fun inCall(): Boolean =
        am.mode == AudioManager.MODE_IN_CALL || am.mode == AudioManager.MODE_IN_COMMUNICATION

    private fun rawPlaying(): Boolean = am.isMusicActive || inCall()

    /** Call periodically. Returns the debounced playing flag. */
    fun pollPlaying(now: Long = System.currentTimeMillis()): Boolean {
        val raw = rawPlaying()
        if (raw) {
            lowSince = 0L
            if (highSince == 0L) highSince = now
            if (!reportedPlaying && now - highSince >= playDebounceMs) reportedPlaying = true
        } else {
            highSince = 0L
            if (lowSince == 0L) lowSince = now
            if (reportedPlaying && now - lowSince >= silenceHoldMs) reportedPlaying = false
        }
        return reportedPlaying
    }

    /** Pause our own media so the buds' multipoint hands audio to the other device (no root). */
    fun pauseSelf() {
        am.dispatchMediaKeyEvent(keyEvent(android.view.KeyEvent.KEYCODE_MEDIA_PAUSE, true))
        am.dispatchMediaKeyEvent(keyEvent(android.view.KeyEvent.KEYCODE_MEDIA_PAUSE, false))
    }

    /** Resume, to claim the buds back for this phone. */
    fun resumeSelf() {
        am.dispatchMediaKeyEvent(keyEvent(android.view.KeyEvent.KEYCODE_MEDIA_PLAY, true))
        am.dispatchMediaKeyEvent(keyEvent(android.view.KeyEvent.KEYCODE_MEDIA_PLAY, false))
    }

    private fun keyEvent(code: Int, down: Boolean) = android.view.KeyEvent(
        if (down) android.view.KeyEvent.ACTION_DOWN else android.view.KeyEvent.ACTION_UP, code
    )
}
