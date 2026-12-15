package app.budsync

import kotlinx.coroutines.flow.MutableStateFlow

/** Shared, observable state between the service and the UI. */
object SwitchState {
    enum class Link { Disconnected, Connecting, Connected }

    val link = MutableStateFlow(Link.Disconnected)
    val phonePlaying = MutableStateFlow(false)
    val phoneHoldsAudio = MutableStateFlow(true)   // does this phone currently have the buds?
    val inCall = MutableStateFlow(false)

    /** Set when the PC asks us to yield while we're playing and "ask before interrupting" is on. */
    val pendingPrompt = MutableStateFlow(false)

    /** User preference: confirm before this phone gives up audio mid-playback. */
    val askBeforeYield = MutableStateFlow(true)
}
