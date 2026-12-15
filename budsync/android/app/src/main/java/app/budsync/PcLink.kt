package app.budsync

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothSocket
import java.io.InputStream
import java.io.OutputStream

/**
 * The RFCOMM link to the PC arbiter. Frames are `[len:u16 big-endian][proto body]`, matching
 * the Rust `PhoneLink`. The PC listens on [CHANNEL]; the phone connects in.
 *
 * The PC binds a bare RFCOMM channel (no SDP record), so we connect by channel number via the
 * hidden `createRfcommSocket(int)` — the standard way to reach a channel without a UUID record.
 */
class PcLink private constructor(private val socket: BluetoothSocket) {

    private val input: InputStream = socket.inputStream
    private val output: OutputStream = socket.outputStream
    private val inbuf = ArrayDeque<Byte>()

    companion object {
        const val CHANNEL = 23

        /** Connect to [device] on [CHANNEL]. Call off the main thread; needs BLUETOOTH_CONNECT. */
        @SuppressLint("MissingPermission")
        fun connect(device: BluetoothDevice): PcLink {
            val socket = createChannelSocket(device, CHANNEL)
            socket.connect() // blocking
            return PcLink(socket)
        }

        private fun createChannelSocket(device: BluetoothDevice, channel: Int): BluetoothSocket {
            val m = device.javaClass.getMethod("createRfcommSocket", Int::class.javaPrimitiveType)
            return m.invoke(device, channel) as BluetoothSocket
        }
    }

    fun send(msg: WireMsg) {
        val body = Proto.encode(msg)
        val frame = ByteArray(2 + body.size)
        frame[0] = ((body.size shr 8) and 0xFF).toByte()
        frame[1] = (body.size and 0xFF).toByte()
        body.copyInto(frame, 2)
        synchronized(output) {
            output.write(frame)
            output.flush()
        }
    }

    /** Blocking receive loop: calls [onMsg] for each decoded frame until the link closes. */
    fun receiveLoop(onMsg: (WireMsg) -> Unit) {
        val chunk = ByteArray(256)
        while (true) {
            val n = input.read(chunk)
            if (n < 0) break
            for (i in 0 until n) inbuf.addLast(chunk[i])
            drainFrames(onMsg)
        }
    }

    private fun drainFrames(onMsg: (WireMsg) -> Unit) {
        while (inbuf.size >= 2) {
            val hi = inbuf.elementAt(0).toInt() and 0xFF
            val lo = inbuf.elementAt(1).toInt() and 0xFF
            val len = (hi shl 8) or lo
            if (inbuf.size < 2 + len) return
            inbuf.removeFirst(); inbuf.removeFirst()
            val body = ByteArray(len) { inbuf.removeFirst() }
            Proto.decode(body)?.let(onMsg)
        }
    }

    fun close() {
        try { socket.close() } catch (_: Exception) {}
    }
}
