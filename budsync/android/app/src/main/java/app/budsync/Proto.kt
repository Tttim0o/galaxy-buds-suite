package app.budsync

/**
 * Phone<->PC wire protocol — a byte-for-byte match of the Rust `budsync_core::proto`.
 * Keep the two in lockstep: tags, field order and the 64-byte name cap are identical.
 */
sealed class WireMsg {
    data class Hello(val node: Int, val name: String) : WireMsg()
    data class State(
        val node: Int,
        val playing: Boolean,
        val call: Boolean,
        val holder: Boolean,
        val battery: Int,
    ) : WireMsg()
    data class Command(val grab: Boolean) : WireMsg()   // from arbiter: true=grab, false=yield
    data class Decision(val allow: Boolean) : WireMsg()  // user's answer to a prompt
    object Ping : WireMsg()
}

object Proto {
    const val MAX_NAME_LEN = 64

    private const val TAG_HELLO: Byte = 0x01
    private const val TAG_STATE: Byte = 0x02
    private const val TAG_COMMAND: Byte = 0x03
    private const val TAG_DECISION: Byte = 0x04
    private const val TAG_PING: Byte = 0x05

    private fun b(flag: Boolean): Byte = if (flag) 1 else 0

    /** Truncate a UTF-8 string to at most [max] bytes without splitting a character. */
    private fun truncateUtf8(s: String, max: Int): ByteArray {
        val bytes = s.toByteArray(Charsets.UTF_8)
        if (bytes.size <= max) return bytes
        var end = max
        // Walk back off any UTF-8 continuation byte (0b10xxxxxx) so we cut on a boundary.
        while (end > 0 && (bytes[end].toInt() and 0xC0) == 0x80) end--
        return bytes.copyOfRange(0, end)
    }

    fun encode(msg: WireMsg): ByteArray = when (msg) {
        is WireMsg.Hello -> {
            val name = truncateUtf8(msg.name, MAX_NAME_LEN)
            ByteArray(3 + name.size).also {
                it[0] = TAG_HELLO
                it[1] = msg.node.toByte()
                it[2] = name.size.toByte()
                name.copyInto(it, 3)
            }
        }
        is WireMsg.State -> byteArrayOf(
            TAG_STATE, msg.node.toByte(), b(msg.playing), b(msg.call), b(msg.holder), msg.battery.toByte()
        )
        is WireMsg.Command -> byteArrayOf(TAG_COMMAND, b(msg.grab))
        is WireMsg.Decision -> byteArrayOf(TAG_DECISION, b(msg.allow))
        WireMsg.Ping -> byteArrayOf(TAG_PING)
    }

    /** Total, panic-free: returns null on any malformed/short/invalid input. */
    fun decode(bytes: ByteArray): WireMsg? {
        if (bytes.isEmpty()) return null
        val u = { i: Int -> bytes[i].toInt() and 0xFF }
        return when (bytes[0]) {
            TAG_HELLO -> {
                if (bytes.size < 3) return null
                val len = u(2)
                if (bytes.size != 3 + len) return null
                val name = try {
                    String(bytes, 3, len, Charsets.UTF_8)
                } catch (e: Exception) {
                    return null
                }
                WireMsg.Hello(u(1), name)
            }
            TAG_STATE -> if (bytes.size == 6)
                WireMsg.State(u(1), u(2) != 0, u(3) != 0, u(4) != 0, u(5)) else null
            TAG_COMMAND -> if (bytes.size == 2) WireMsg.Command(u(1) != 0) else null
            TAG_DECISION -> if (bytes.size == 2) WireMsg.Decision(u(1) != 0) else null
            TAG_PING -> if (bytes.size == 1) WireMsg.Ping else null
            else -> null
        }
    }
}
