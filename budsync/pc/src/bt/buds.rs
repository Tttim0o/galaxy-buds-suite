//! The SPP control link to the buds over RFCOMM, feeding the engine their multipoint state.

use super::rfcomm::{BdAddr, RfcommStream};
use budsync_core::spp::{self, Framing, MultipointInfo};
use budsync_core::traits::BudsLink;
use std::io;

/// Reads SPP frames from the buds and surfaces the latest MULTIPOINT_INFO.
pub struct BudsRfcomm {
    stream: RfcommStream,
    framing: Framing,
    buf: Vec<u8>,
    last_multipoint: Option<MultipointInfo>,
}

impl BudsRfcomm {
    /// Connect to the buds. `channel` is the SPP RFCOMM channel (discover via
    /// `sdptool records <mac>`; commonly in the low single digits for the Samsung SPP).
    pub fn connect(buds: BdAddr, channel: u8, framing: Framing) -> io::Result<BudsRfcomm> {
        let stream = RfcommStream::connect(buds, channel)?;
        stream.set_nonblocking(true)?;
        Ok(BudsRfcomm {
            stream,
            framing,
            buf: Vec::new(),
            last_multipoint: None,
        })
    }

    /// Send a raw SPP request (id + payload) to the buds.
    pub fn send(&mut self, id: u8, payload: &[u8]) -> io::Result<()> {
        let frame = spp::encode(self.framing, id, payload, false);
        self.stream.write_all(&frame)
    }

    /// Pump any available bytes, decode whole frames, and update cached state.
    /// Returns the number of frames decoded this call.
    pub fn pump(&mut self) -> io::Result<usize> {
        let mut tmp = [0u8; 512];
        if let Some(n) = self.stream.try_read(&mut tmp)? {
            if n == 0 {
                return Err(io::Error::new(io::ErrorKind::UnexpectedEof, "buds link closed"));
            }
            self.buf.extend_from_slice(&tmp[..n]);
        }
        let mut decoded = 0;
        // Resync to a start-of-message marker, then try to decode one frame at a time.
        loop {
            let som = self.framing.som();
            let Some(start) = self.buf.iter().position(|&b| b == som) else {
                self.buf.clear();
                break;
            };
            if start > 0 {
                self.buf.drain(..start);
            }
            match spp::decode(self.framing, &self.buf) {
                Ok(frame) => {
                    if frame.id == spp::MSG_MULTIPOINT_INFO {
                        if let Some(mp) = MultipointInfo::parse(&frame.payload) {
                            self.last_multipoint = Some(mp);
                        }
                    }
                    // Consume this frame. decode validated the full length is present.
                    let consumed = 3 + (frame.payload.len() + 3) + 1; // hdr + (id+payload+crc) + eom
                    if consumed <= self.buf.len() {
                        self.buf.drain(..consumed);
                    } else {
                        self.buf.clear();
                    }
                    decoded += 1;
                }
                Err(spp::DecodeError::TooShort) | Err(spp::DecodeError::SizeMismatch) => break, // wait for more bytes
                Err(_) => {
                    // Bad frame at this SOM — skip it and resync on the next marker.
                    self.buf.drain(..1);
                }
            }
        }
        Ok(decoded)
    }
}

impl BudsLink for BudsRfcomm {
    fn multipoint(&mut self) -> Option<MultipointInfo> {
        let _ = self.pump();
        self.last_multipoint.clone()
    }
}
