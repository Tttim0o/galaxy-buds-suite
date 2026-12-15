//! Bluetooth Classic RFCOMM sockets in pure Rust via libc (Linux `AF_BLUETOOTH`).
//!
//! No `bluer`/D-Bus/tokio — just the kernel socket interface. This is what carries both
//! the SPP control link to the buds and the wire link to the phone. Blocking I/O with an
//! optional non-blocking mode for polling.

use std::io;
use std::os::unix::io::{AsRawFd, FromRawFd, OwnedFd, RawFd};

const AF_BLUETOOTH: libc::sa_family_t = 31;
const BTPROTO_RFCOMM: libc::c_int = 3;

/// A Bluetooth address, most-significant byte first (as printed: AA:BB:CC:DD:EE:FF).
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct BdAddr(pub [u8; 6]);

impl BdAddr {
    /// Parse "AA:BB:CC:DD:EE:FF" (case-insensitive).
    pub fn parse(s: &str) -> Option<BdAddr> {
        let mut b = [0u8; 6];
        let mut n = 0;
        for part in s.split(':') {
            if n == 6 || part.len() != 2 {
                return None;
            }
            b[n] = u8::from_str_radix(part, 16).ok()?;
            n += 1;
        }
        if n == 6 {
            Some(BdAddr(b))
        } else {
            None
        }
    }
    /// Kernel order is little-endian (reversed from the printed form).
    fn to_kernel(self) -> [u8; 6] {
        let mut r = self.0;
        r.reverse();
        r
    }
}

impl std::fmt::Display for BdAddr {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let b = self.0;
        write!(
            f,
            "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
            b[0], b[1], b[2], b[3], b[4], b[5]
        )
    }
}

// struct sockaddr_rc { sa_family_t rc_family; bdaddr_t rc_bdaddr; uint8_t rc_channel; }
#[repr(C)]
struct SockaddrRc {
    rc_family: libc::sa_family_t,
    rc_bdaddr: [u8; 6],
    rc_channel: u8,
}

fn last_os_error() -> io::Error {
    io::Error::last_os_error()
}

fn new_rfcomm_socket() -> io::Result<OwnedFd> {
    // SAFETY: plain socket(2) call; fd is wrapped in OwnedFd for RAII close.
    let fd = unsafe { libc::socket(AF_BLUETOOTH as libc::c_int, libc::SOCK_STREAM, BTPROTO_RFCOMM) };
    if fd < 0 {
        return Err(last_os_error());
    }
    Ok(unsafe { OwnedFd::from_raw_fd(fd) })
}

fn set_nonblocking(fd: RawFd, on: bool) -> io::Result<()> {
    // SAFETY: fcntl on a valid fd we own.
    let flags = unsafe { libc::fcntl(fd, libc::F_GETFL) };
    if flags < 0 {
        return Err(last_os_error());
    }
    let new = if on {
        flags | libc::O_NONBLOCK
    } else {
        flags & !libc::O_NONBLOCK
    };
    if unsafe { libc::fcntl(fd, libc::F_SETFL, new) } < 0 {
        return Err(last_os_error());
    }
    Ok(())
}

/// A connected RFCOMM stream.
pub struct RfcommStream {
    fd: OwnedFd,
}

impl RfcommStream {
    /// Connect to `addr` on RFCOMM `channel` (1..=30). Blocking connect.
    pub fn connect(addr: BdAddr, channel: u8) -> io::Result<RfcommStream> {
        let fd = new_rfcomm_socket()?;
        let sa = SockaddrRc {
            rc_family: AF_BLUETOOTH,
            rc_bdaddr: addr.to_kernel(),
            rc_channel: channel,
        };
        // SAFETY: sa is a correctly-sized sockaddr_rc; len matches.
        let rc = unsafe {
            libc::connect(
                fd.as_raw_fd(),
                &sa as *const SockaddrRc as *const libc::sockaddr,
                std::mem::size_of::<SockaddrRc>() as libc::socklen_t,
            )
        };
        if rc < 0 {
            return Err(last_os_error());
        }
        Ok(RfcommStream { fd })
    }

    pub fn set_nonblocking(&self, on: bool) -> io::Result<()> {
        set_nonblocking(self.fd.as_raw_fd(), on)
    }

    pub fn write_all(&mut self, mut buf: &[u8]) -> io::Result<()> {
        while !buf.is_empty() {
            // SAFETY: valid fd, buf pointer/len.
            let n = unsafe {
                libc::write(
                    self.fd.as_raw_fd(),
                    buf.as_ptr() as *const libc::c_void,
                    buf.len(),
                )
            };
            if n < 0 {
                return Err(last_os_error());
            }
            if n == 0 {
                return Err(io::Error::new(io::ErrorKind::WriteZero, "rfcomm closed"));
            }
            buf = &buf[n as usize..];
        }
        Ok(())
    }

    /// Read available bytes. In non-blocking mode, `Ok(0)` with `WouldBlock` is mapped to
    /// `Ok(None)`; a clean close returns `Ok(Some(0))`-style EOF via `Ok(0)`.
    pub fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        // SAFETY: valid fd, buf pointer/len.
        let n = unsafe {
            libc::read(
                self.fd.as_raw_fd(),
                buf.as_mut_ptr() as *mut libc::c_void,
                buf.len(),
            )
        };
        if n < 0 {
            return Err(last_os_error());
        }
        Ok(n as usize)
    }

    /// Non-blocking read helper: `Ok(None)` means "no data right now".
    pub fn try_read(&mut self, buf: &mut [u8]) -> io::Result<Option<usize>> {
        match self.read(buf) {
            Ok(n) => Ok(Some(n)),
            Err(e) if e.kind() == io::ErrorKind::WouldBlock => Ok(None),
            Err(e) => Err(e),
        }
    }
}

/// An RFCOMM listener — used for the phone↔PC link when this host is the server side.
pub struct RfcommListener {
    fd: OwnedFd,
}

impl RfcommListener {
    /// Bind and listen on a local RFCOMM `channel` (any local adapter).
    pub fn bind(channel: u8) -> io::Result<RfcommListener> {
        let fd = new_rfcomm_socket()?;
        let sa = SockaddrRc {
            rc_family: AF_BLUETOOTH,
            rc_bdaddr: [0u8; 6], // BDADDR_ANY
            rc_channel: channel,
        };
        // SAFETY: correctly-sized sockaddr_rc.
        let rc = unsafe {
            libc::bind(
                fd.as_raw_fd(),
                &sa as *const SockaddrRc as *const libc::sockaddr,
                std::mem::size_of::<SockaddrRc>() as libc::socklen_t,
            )
        };
        if rc < 0 {
            return Err(last_os_error());
        }
        if unsafe { libc::listen(fd.as_raw_fd(), 1) } < 0 {
            return Err(last_os_error());
        }
        Ok(RfcommListener { fd })
    }

    /// Accept one connection (blocking).
    pub fn accept(&self) -> io::Result<(RfcommStream, BdAddr)> {
        let mut sa = SockaddrRc {
            rc_family: 0,
            rc_bdaddr: [0u8; 6],
            rc_channel: 0,
        };
        let mut len = std::mem::size_of::<SockaddrRc>() as libc::socklen_t;
        // SAFETY: accept writes into sa/len which are correctly sized.
        let cfd = unsafe {
            libc::accept(
                self.fd.as_raw_fd(),
                &mut sa as *mut SockaddrRc as *mut libc::sockaddr,
                &mut len,
            )
        };
        if cfd < 0 {
            return Err(last_os_error());
        }
        let mut printed = sa.rc_bdaddr;
        printed.reverse();
        Ok((
            RfcommStream {
                fd: unsafe { OwnedFd::from_raw_fd(cfd) },
            },
            BdAddr(printed),
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bdaddr_parse_and_display() {
        let a = BdAddr::parse("A0:AF:BD:7E:4A:40").unwrap();
        assert_eq!(a.0, [0xA0, 0xAF, 0xBD, 0x7E, 0x4A, 0x40]);
        assert_eq!(a.to_string(), "A0:AF:BD:7E:4A:40");
    }

    #[test]
    fn bdaddr_kernel_order_is_reversed() {
        let a = BdAddr::parse("A0:AF:BD:7E:4A:40").unwrap();
        assert_eq!(a.to_kernel(), [0x40, 0x4A, 0x7E, 0xBD, 0xAF, 0xA0]);
    }

    #[test]
    fn bdaddr_rejects_bad() {
        assert!(BdAddr::parse("A0:AF:BD:7E:4A").is_none());
        assert!(BdAddr::parse("ZZ:AF:BD:7E:4A:40").is_none());
        assert!(BdAddr::parse("").is_none());
    }
}
