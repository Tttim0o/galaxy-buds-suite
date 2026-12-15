#!/usr/bin/env python3
"""Buds air mouse helper (Linux).

Creates a virtual mouse via /dev/uinput and moves it based on messages from the
web page over a local WebSocket. Python standard library only. Works on X11 and Wayland.

Messages (text frames):  "m <dx> <dy>"   move
                         "c left|right|middle"   click
                         "w <steps>"   vertical scroll

Usage:  python3 budsmouse.py [--port 8766] [--origin http://localhost:8765] [--dry-run]
Needs write access to /dev/uinput (e.g. run once: sudo setfacl -m u:$USER:rw /dev/uinput).
"""
import argparse, base64, fcntl, hashlib, os, socket, struct, sys, threading, time

# ---------- uinput ----------
EV_SYN, EV_KEY, EV_REL = 0, 1, 2
REL_X, REL_Y, REL_WHEEL = 0, 1, 8
BTN = {"left": 0x110, "right": 0x111, "middle": 0x112}
UI_SET_EVBIT, UI_SET_KEYBIT, UI_SET_RELBIT, UI_DEV_CREATE, UI_DEV_DESTROY = 0x40045564, 0x40045565, 0x40045566, 0x5501, 0x5502
BUS_VIRTUAL = 0x06


class VirtualMouse:
    def __init__(self):
        self.fd = os.open("/dev/uinput", os.O_WRONLY | os.O_NONBLOCK)
        fcntl.ioctl(self.fd, UI_SET_EVBIT, EV_KEY)
        fcntl.ioctl(self.fd, UI_SET_EVBIT, EV_REL)
        for b in BTN.values():
            fcntl.ioctl(self.fd, UI_SET_KEYBIT, b)
        for r in (REL_X, REL_Y, REL_WHEEL):
            fcntl.ioctl(self.fd, UI_SET_RELBIT, r)
        # legacy struct uinput_user_dev: name[80], input_id (4x u16), ff_effects_max, 4x abs[64]
        dev = struct.pack("80sHHHHi", b"Buds Air Mouse", BUS_VIRTUAL, 0x04E8, 0xB0D5, 1, 0) + b"\0" * (4 * 64 * 4)
        os.write(self.fd, dev)
        fcntl.ioctl(self.fd, UI_DEV_CREATE)
        time.sleep(0.3)  # let the compositor pick up the new device
        self.lock = threading.Lock()

    def _emit(self, *events):
        t = time.time()
        sec, usec = int(t), int((t % 1) * 1e6)
        data = b"".join(struct.pack("llHHi", sec, usec, typ, code, val) for typ, code, val in events)
        with self.lock:
            os.write(self.fd, data + struct.pack("llHHi", sec, usec, EV_SYN, 0, 0))

    def move(self, dx, dy):
        self._emit((EV_REL, REL_X, dx), (EV_REL, REL_Y, dy))

    def click(self, button):
        self._emit((EV_KEY, BTN[button], 1))
        self._emit((EV_KEY, BTN[button], 0))

    def scroll(self, steps):
        self._emit((EV_REL, REL_WHEEL, steps))

    def close(self):
        fcntl.ioctl(self.fd, UI_DEV_DESTROY)
        os.close(self.fd)


class DryRunMouse:
    def move(self, dx, dy): print(f"move {dx:+d} {dy:+d}")
    def click(self, b): print(f"click {b}")
    def scroll(self, s): print(f"scroll {s:+d}")
    def close(self): pass


# ---------- minimal WebSocket server (RFC 6455, text frames only) ----------
GUID = b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def handshake(conn, allowed_origins):
    req = b""
    while b"\r\n\r\n" not in req:
        chunk = conn.recv(4096)
        if not chunk or len(req) > 16384:
            return False
        req += chunk
    lines = req.decode("latin-1").split("\r\n")
    headers = {k.strip().lower(): v.strip() for k, v in (l.split(":", 1) for l in lines[1:] if ":" in l)}
    origin = headers.get("origin", "")
    if origin not in allowed_origins:
        # Any website could otherwise open ws://127.0.0.1 and drive your mouse.
        print(f"Rejected connection from origin {origin!r}", file=sys.stderr)
        conn.sendall(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n")
        return False
    key = headers.get("sec-websocket-key")
    if not key:
        return False
    accept = base64.b64encode(hashlib.sha1(key.encode() + GUID).digest()).decode()
    conn.sendall(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                  f"Sec-WebSocket-Accept: {accept}\r\n\r\n").encode())
    return True


def recv_exact(conn, n):
    buf = b""
    while len(buf) < n:
        chunk = conn.recv(n - len(buf))
        if not chunk:
            raise ConnectionError
        buf += chunk
    return buf


def frames(conn):
    while True:
        b1, b2 = recv_exact(conn, 2)
        opcode, masked, ln = b1 & 0x0F, b2 & 0x80, b2 & 0x7F
        if ln == 126:
            ln = struct.unpack(">H", recv_exact(conn, 2))[0]
        elif ln == 127:
            ln = struct.unpack(">Q", recv_exact(conn, 8))[0]
        if ln > 4096 or (opcode >= 8 and ln > 125):  # control frames are limited to 125 bytes
            raise ConnectionError("frame too large")
        mask = recv_exact(conn, 4) if masked else b"\0\0\0\0"
        data = bytes(c ^ mask[i % 4] for i, c in enumerate(recv_exact(conn, ln)))
        if opcode == 8:  # close: reply with a close frame
            conn.sendall(b"\x88\x00")
            return
        if opcode == 9:  # ping → pong
            conn.sendall(bytes([0x8A, len(data)]) + data)
        elif opcode == 1:
            yield data.decode("utf-8", "replace")


def clamp(v, lim):
    return max(-lim, min(lim, v))


def handle_client(conn, addr, mouse, allowed_origins):
    try:
        conn.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        if not handshake(conn, allowed_origins):
            return
        print(f"Page connected from {addr[0]}:{addr[1]}")
        for msg in frames(conn):
            parts = msg.split()
            try:
                if parts[0] == "m" and len(parts) == 3:
                    mouse.move(clamp(int(parts[1]), 500), clamp(int(parts[2]), 500))
                elif parts[0] == "c" and len(parts) == 2 and parts[1] in BTN:
                    mouse.click(parts[1])
                elif parts[0] == "w" and len(parts) == 2:
                    mouse.scroll(clamp(int(parts[1]), 20))
            except (ValueError, IndexError):
                pass
    except (ConnectionError, OSError, ValueError):
        pass
    finally:
        conn.close()
        print("Page disconnected")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8766)
    ap.add_argument("--origin", action="append", help="allowed page origin (repeatable); default http://localhost:8765 and http://127.0.0.1:8765")
    ap.add_argument("--dry-run", action="store_true", help="print events instead of moving the mouse")
    args = ap.parse_args()
    sys.stdout.reconfigure(line_buffering=True)
    origins = set(args.origin or ["http://localhost:8765", "http://127.0.0.1:8765"])

    try:
        mouse = DryRunMouse() if args.dry_run else VirtualMouse()
    except FileNotFoundError:
        sys.exit("/dev/uinput not found. Load the module:  sudo modprobe uinput")
    except PermissionError:
        sys.exit("No permission for /dev/uinput. Run:  sudo setfacl -m u:$USER:rw /dev/uinput  (resets on reboot), then retry.")

    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("127.0.0.1", args.port))  # local only
    srv.listen(2)
    print(f"Buds air mouse helper on ws://127.0.0.1:{args.port}  (allowed origins: {', '.join(sorted(origins))})")
    try:
        while True:
            conn, addr = srv.accept()
            threading.Thread(target=handle_client, args=(conn, addr, mouse, origins), daemon=True).start()
    except KeyboardInterrupt:
        pass
    finally:
        mouse.close()


if __name__ == "__main__":
    main()
