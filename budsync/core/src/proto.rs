//! Phone <-> PC wire protocol for the Galaxy Buds seamless-switch controller.
//!
//! Messages are exchanged over a Bluetooth RFCOMM link, so they must be tiny,
//! self-describing, and robust against truncation or corruption. This module
//! hand-rolls a minimal binary framing with ZERO external dependencies (std
//! only): no serde, no CBOR, nothing.
//!
//! # Framing
//!
//! Every message is a byte buffer whose first byte is a **type tag**. The
//! remaining bytes are the type's fields, laid out in a fixed order. All
//! multi-field layouts are fixed-size except the `name` field of `Hello`,
//! which is length-prefixed.
//!
//! ```text
//! tag 0x01  Hello    : [0x01][node:u8][name_len:u8][name_utf8 ... name_len bytes]
//! tag 0x02  State    : [0x02][node:u8][playing:u8][call:u8][holder:u8][battery:u8]
//! tag 0x03  Command  : [0x03][grab:u8]
//! tag 0x04  Decision : [0x04][allow:u8]
//! tag 0x05  Ping     : [0x05]
//! ```
//!
//! Conventions:
//! * Booleans are encoded as a single byte, `1` for true and `0` for false.
//!   On decode any non-zero byte is treated as true, so we never reject a frame
//!   over a stray bool value.
//! * `name` is capped at [`MAX_NAME_LEN`] (64) bytes. On encode it is truncated
//!   on a UTF-8 character boundary so we never split a multibyte char. The
//!   1-byte length prefix therefore always fits in a `u8`.
//! * Decoding is total: any malformed, short, or invalid-UTF-8 input yields
//!   `None` rather than panicking. No slice indexing that can panic is used;
//!   every byte is reached through `.get()`.

use crate::engine::NodeId; // NodeId = u8, defined in engine.rs

/// Maximum number of bytes allowed in a `Hello` name field.
///
/// Chosen so the length always fits in the single-byte length prefix.
pub const MAX_NAME_LEN: usize = 64;

// Type tags. One byte each; the first byte of every encoded frame.
const TAG_HELLO: u8 = 0x01;
const TAG_STATE: u8 = 0x02;
const TAG_COMMAND: u8 = 0x03;
const TAG_DECISION: u8 = 0x04;
const TAG_PING: u8 = 0x05;

/// A single message on the phone <-> PC wire.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum WireMsg {
    /// Announce self when a link is established.
    Hello { node: NodeId, name: String },
    /// Periodic state broadcast from a node.
    State {
        node: NodeId,
        playing: bool,
        call: bool,
        holder: bool,
        battery: u8,
    },
    /// Arbiter -> node: `true` = grab the buds, `false` = yield them.
    Command { grab: bool },
    /// The user's answer to a prompt, relayed across the link.
    Decision { allow: bool },
    /// Keep-alive.
    Ping,
}

/// Encode a bool as a single `0`/`1` byte.
#[inline]
fn enc_bool(b: bool) -> u8 {
    if b {
        1
    } else {
        0
    }
}

/// Decode a bool byte: any non-zero value is treated as true.
#[inline]
fn dec_bool(b: u8) -> bool {
    b != 0
}

/// Return the largest length `<= max` that lands on a UTF-8 char boundary of
/// `s`, so truncating `s` to that length never splits a multibyte character.
fn truncate_on_boundary(s: &str, max: usize) -> usize {
    if s.len() <= max {
        return s.len();
    }
    // Walk back from `max` until we hit a char boundary. `is_char_boundary`
    // is true at 0 and at s.len(), so this always terminates.
    let mut end = max;
    while end > 0 && !s.is_char_boundary(end) {
        end -= 1;
    }
    end
}

/// Serialize a [`WireMsg`] into a freshly allocated byte buffer.
///
/// For `Hello`, the name is truncated to [`MAX_NAME_LEN`] bytes on a UTF-8
/// character boundary before encoding.
pub fn encode(msg: &WireMsg) -> Vec<u8> {
    match msg {
        WireMsg::Hello { node, name } => {
            let end = truncate_on_boundary(name, MAX_NAME_LEN);
            let name_bytes = &name.as_bytes()[..end];
            // tag + node + len + name
            let mut out = Vec::with_capacity(3 + name_bytes.len());
            out.push(TAG_HELLO);
            out.push(*node);
            out.push(name_bytes.len() as u8); // fits: end <= MAX_NAME_LEN (64)
            out.extend_from_slice(name_bytes);
            out
        }
        WireMsg::State {
            node,
            playing,
            call,
            holder,
            battery,
        } => {
            let mut out = Vec::with_capacity(6);
            out.push(TAG_STATE);
            out.push(*node);
            out.push(enc_bool(*playing));
            out.push(enc_bool(*call));
            out.push(enc_bool(*holder));
            out.push(*battery);
            out
        }
        WireMsg::Command { grab } => {
            vec![TAG_COMMAND, enc_bool(*grab)]
        }
        WireMsg::Decision { allow } => {
            vec![TAG_DECISION, enc_bool(*allow)]
        }
        WireMsg::Ping => {
            vec![TAG_PING]
        }
    }
}

/// Parse a byte buffer into a [`WireMsg`].
///
/// Returns `None` on any malformed, short, trailing-garbage, or invalid-UTF-8
/// input. Never panics: every byte is reached via `.get()`.
pub fn decode(bytes: &[u8]) -> Option<WireMsg> {
    let tag = *bytes.get(0)?;
    match tag {
        TAG_HELLO => {
            let node = *bytes.get(1)?;
            let len = *bytes.get(2)? as usize;
            // Name occupies bytes [3, 3 + len). Require the buffer to hold
            // exactly that many bytes (no trailing garbage).
            let start = 3usize;
            let end = start.checked_add(len)?;
            if bytes.len() != end {
                return None;
            }
            let name_bytes = bytes.get(start..end)?;
            let name = std::str::from_utf8(name_bytes).ok()?.to_string();
            Some(WireMsg::Hello { node, name })
        }
        TAG_STATE => {
            // Fixed 6-byte layout: tag + node + 3 bools + battery.
            if bytes.len() != 6 {
                return None;
            }
            let node = *bytes.get(1)?;
            let playing = dec_bool(*bytes.get(2)?);
            let call = dec_bool(*bytes.get(3)?);
            let holder = dec_bool(*bytes.get(4)?);
            let battery = *bytes.get(5)?;
            Some(WireMsg::State {
                node,
                playing,
                call,
                holder,
                battery,
            })
        }
        TAG_COMMAND => {
            if bytes.len() != 2 {
                return None;
            }
            let grab = dec_bool(*bytes.get(1)?);
            Some(WireMsg::Command { grab })
        }
        TAG_DECISION => {
            if bytes.len() != 2 {
                return None;
            }
            let allow = dec_bool(*bytes.get(1)?);
            Some(WireMsg::Decision { allow })
        }
        TAG_PING => {
            if bytes.len() != 1 {
                return None;
            }
            Some(WireMsg::Ping)
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Encode then decode must reproduce the original message exactly.
    fn round_trip(msg: &WireMsg) {
        let bytes = encode(msg);
        let back = decode(&bytes).expect("decode should succeed");
        assert_eq!(&back, msg, "round-trip mismatch for {:?}", msg);
    }

    #[test]
    fn round_trip_hello_ascii() {
        round_trip(&WireMsg::Hello {
            node: 7,
            name: "Pixel".to_string(),
        });
    }

    #[test]
    fn round_trip_hello_empty_name() {
        round_trip(&WireMsg::Hello {
            node: 0,
            name: String::new(),
        });
    }

    #[test]
    fn round_trip_hello_multibyte_name() {
        // Mix of multibyte scripts and an emoji (4-byte char).
        round_trip(&WireMsg::Hello {
            node: 255,
            name: "Galaxy Buds — 음악 🎧".to_string(),
        });
    }

    #[test]
    fn round_trip_state() {
        round_trip(&WireMsg::State {
            node: 3,
            playing: true,
            call: false,
            holder: true,
            battery: 87,
        });
        round_trip(&WireMsg::State {
            node: 1,
            playing: false,
            call: true,
            holder: false,
            battery: 0,
        });
    }

    #[test]
    fn round_trip_command() {
        round_trip(&WireMsg::Command { grab: true });
        round_trip(&WireMsg::Command { grab: false });
    }

    #[test]
    fn round_trip_decision() {
        round_trip(&WireMsg::Decision { allow: true });
        round_trip(&WireMsg::Decision { allow: false });
    }

    #[test]
    fn round_trip_ping() {
        round_trip(&WireMsg::Ping);
    }

    #[test]
    fn type_tag_is_correct() {
        // Spot-check the tag byte of a couple of encodings.
        let hello = encode(&WireMsg::Hello {
            node: 9,
            name: "x".to_string(),
        });
        assert_eq!(hello.get(0), Some(&0x01));

        assert_eq!(encode(&WireMsg::Ping).as_slice(), &[0x05]);
    }

    #[test]
    fn decode_empty_is_none() {
        assert_eq!(decode(&[]), None);
    }

    #[test]
    fn decode_unknown_tag_is_none() {
        assert_eq!(decode(&[0xFF, 0x00, 0x00]), None);
    }

    #[test]
    fn decode_truncated_hello_is_none() {
        // Claims a 5-byte name but supplies only 2 bytes of it.
        let bad = [TAG_HELLO, 1, 5, b'a', b'b'];
        assert_eq!(decode(&bad), None);
    }

    #[test]
    fn decode_hello_trailing_garbage_is_none() {
        // Length says 1 but there are 2 name bytes present.
        let bad = [TAG_HELLO, 1, 1, b'a', b'b'];
        assert_eq!(decode(&bad), None);
    }

    #[test]
    fn decode_hello_invalid_utf8_is_none() {
        // 0xFF is never valid UTF-8.
        let bad = [TAG_HELLO, 1, 1, 0xFF];
        assert_eq!(decode(&bad), None);
    }

    #[test]
    fn decode_wrong_length_fixed_frames_is_none() {
        // State is exactly 6 bytes.
        assert_eq!(decode(&[TAG_STATE, 1, 1, 0, 1]), None); // too short
        assert_eq!(decode(&[TAG_STATE, 1, 1, 0, 1, 50, 99]), None); // too long
        // Command / Decision are exactly 2 bytes.
        assert_eq!(decode(&[TAG_COMMAND]), None);
        assert_eq!(decode(&[TAG_COMMAND, 1, 1]), None);
        assert_eq!(decode(&[TAG_DECISION]), None);
        // Ping is exactly 1 byte.
        assert_eq!(decode(&[TAG_PING, 0]), None);
    }

    #[test]
    fn decode_garbage_is_none() {
        assert_eq!(decode(&[0x00]), None);
        assert_eq!(decode(&[0x42, 0x13, 0x37, 0x99]), None);
    }

    #[test]
    fn long_name_truncated_on_utf8_boundary() {
        // Build a name longer than MAX_NAME_LEN whose chars straddle byte 64.
        // Use 3-byte chars ('가' is U+AC00, 3 bytes in UTF-8). 64 / 3 = 21
        // chars fit fully (63 bytes); the 22nd char would cross byte 64, so
        // encode must stop at 63 bytes rather than split it.
        let name: String = std::iter::repeat('가').take(40).collect();
        assert!(name.len() > MAX_NAME_LEN);

        let bytes = encode(&WireMsg::Hello {
            node: 2,
            name: name.clone(),
        });
        let decoded = decode(&bytes).expect("decode should succeed");

        match decoded {
            WireMsg::Hello { node, name: got } => {
                assert_eq!(node, 2);
                // Must be valid UTF-8 (guaranteed by String) and not exceed the cap.
                assert!(got.len() <= MAX_NAME_LEN);
                // 21 whole 3-byte chars = 63 bytes; the 22nd would hit byte 66.
                assert_eq!(got.len(), 63);
                assert_eq!(got.chars().count(), 21);
                // It must be a clean prefix of the original.
                assert!(name.starts_with(&got));
            }
            other => panic!("expected Hello, got {:?}", other),
        }
    }

    #[test]
    fn name_exactly_max_len_preserved() {
        // 64 single-byte chars: exactly MAX_NAME_LEN, nothing truncated.
        let name: String = std::iter::repeat('a').take(MAX_NAME_LEN).collect();
        let bytes = encode(&WireMsg::Hello {
            node: 1,
            name: name.clone(),
        });
        assert_eq!(
            decode(&bytes),
            Some(WireMsg::Hello { node: 1, name })
        );
    }
}
