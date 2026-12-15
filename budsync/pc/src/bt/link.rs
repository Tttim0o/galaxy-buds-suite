//! The phone↔PC link: a length-prefixed stream of `proto::WireMsg` frames over RFCOMM.
//! The PC is the arbiter, so it listens; the phone connects in.

use super::rfcomm::{BdAddr, RfcommListener, RfcommStream};
use budsync_core::proto::{self, WireMsg};
use budsync_core::traits::Transport;
use std::io;

/// Default RFCOMM channel for the BudSync phone link. Pair the phone and PC first; the
/// phone connects to this channel. (A production build would register an SDP record.)
pub const BUDSYNC_CHANNEL: u8 = 23;

/// A connected phone link. Frames are `[len:u16 big-endian][proto bytes]`.
pub struct PhoneLink {
    stream: RfcommStream,
    inbuf: Vec<u8>,
    peer: BdAddr,
}

impl PhoneLink {
    /// Block until the phone connects on [`BUDSYNC_CHANNEL`].
    pub fn accept() -> io::Result<PhoneLink> {
        let listener = RfcommListener::bind(BUDSYNC_CHANNEL)?;
        let (stream, peer) = listener.accept()?;
        stream.set_nonblocking(true)?;
        Ok(PhoneLink { stream, inbuf: Vec::new(), peer })
    }

    pub fn peer(&self) -> BdAddr {
        self.peer
    }

    pub fn send_msg(&mut self, msg: &WireMsg) -> io::Result<()> {
        let body = proto::encode(msg);
        let mut frame = Vec::with_capacity(body.len() + 2);
        frame.extend_from_slice(&(body.len() as u16).to_be_bytes());
        frame.extend_from_slice(&body);
        self.stream.write_all(&frame)
    }

    /// Non-blocking: decode the next complete WireMsg if one has fully arrived.
    pub fn recv_msg(&mut self) -> io::Result<Option<WireMsg>> {
        let mut tmp = [0u8; 256];
        if let Some(n) = self.stream.try_read(&mut tmp)? {
            if n == 0 {
                return Err(io::Error::new(io::ErrorKind::UnexpectedEof, "phone link closed"));
            }
            self.inbuf.extend_from_slice(&tmp[..n]);
        }
        if self.inbuf.len() < 2 {
            return Ok(None);
        }
        let len = u16::from_be_bytes([self.inbuf[0], self.inbuf[1]]) as usize;
        if self.inbuf.len() < 2 + len {
            return Ok(None);
        }
        let body: Vec<u8> = self.inbuf[2..2 + len].to_vec();
        self.inbuf.drain(..2 + len);
        Ok(proto::decode(&body))
    }
}

impl Transport for PhoneLink {
    fn send(&mut self, frame: &[u8]) {
        let mut out = Vec::with_capacity(frame.len() + 2);
        out.extend_from_slice(&(frame.len() as u16).to_be_bytes());
        out.extend_from_slice(frame);
        let _ = self.stream.write_all(&out);
    }
    fn recv(&mut self) -> Option<Vec<u8>> {
        let mut tmp = [0u8; 256];
        if let Ok(Some(n)) = self.stream.try_read(&mut tmp) {
            if n > 0 {
                self.inbuf.extend_from_slice(&tmp[..n]);
            }
        }
        if self.inbuf.len() < 2 {
            return None;
        }
        let len = u16::from_be_bytes([self.inbuf[0], self.inbuf[1]]) as usize;
        if self.inbuf.len() < 2 + len {
            return None;
        }
        let body = self.inbuf[2..2 + len].to_vec();
        self.inbuf.drain(..2 + len);
        Some(body)
    }
}
