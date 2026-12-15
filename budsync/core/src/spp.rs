//! Galaxy Buds SPP framing, CRC and the handful of messages the switcher needs.
//! Ported from GalaxyBudsClient (Message/SppMessage.cs, Utils/Crc16.cs). No dependencies.

/// Start/end-of-message markers vary by generation.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Framing {
    /// 2019 Buds: 0xFE / 0xEE, 1-byte "type" + 1-byte size header.
    Legacy,
    /// Buds+ and later: 0xFD / 0xDD, 2-byte little-endian header.
    Standard,
    /// Buds3 and later "SMEP": 0xFC / 0xCC, otherwise like Standard.
    Smep,
}

impl Framing {
    pub fn som(self) -> u8 {
        match self {
            Framing::Legacy => 0xFE,
            Framing::Standard => 0xFD,
            Framing::Smep => 0xFC,
        }
    }
    pub fn eom(self) -> u8 {
        match self {
            Framing::Legacy => 0xEE,
            Framing::Standard => 0xDD,
            Framing::Smep => 0xCC,
        }
    }
    pub fn legacy(self) -> bool {
        matches!(self, Framing::Legacy)
    }
}

// Message IDs we care about here (full list lives in the protocol reference).
pub const MSG_EXTENDED_STATUS_UPDATED: u8 = 97;
pub const MSG_MULTIPOINT_INFO: u8 = 118;
pub const MSG_NOISE_CONTROLS: u8 = 120;
pub const MSG_FIND_START: u8 = 160;
pub const MSG_FIND_STOP: u8 = 161;
pub const MSG_DEBUG_GET_ALL_DATA: u8 = 38;

/// CRC-16/CCITT (XMODEM: poly 0x1021, init 0) over message-id + payload.
/// Bitwise form, identical to the table in Crc16.cs; validated against real captures.
pub fn crc16(data: &[u8]) -> u16 {
    let mut crc: u16 = 0;
    for &b in data {
        crc ^= (b as u16) << 8;
        for _ in 0..8 {
            crc = if crc & 0x8000 != 0 {
                (crc << 1) ^ 0x1021
            } else {
                crc << 1
            };
        }
    }
    crc
}

#[derive(Debug, PartialEq, Eq)]
pub enum DecodeError {
    TooShort,
    BadSom,
    BadEom,
    BadCrc,
    SizeMismatch,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frame {
    pub id: u8,
    pub is_response: bool,
    pub payload: Vec<u8>,
}

/// Encode a request/response into bytes on the wire.
pub fn encode(fr: Framing, id: u8, payload: &[u8], is_response: bool) -> Vec<u8> {
    let size = 1 + payload.len() + 2; // id + payload + crc
    let mut out = Vec::with_capacity(size + 4);
    out.push(fr.som());
    if fr.legacy() {
        out.push(if is_response { 1 } else { 0 });
        out.push(size as u8);
    } else {
        out.push((size & 0xff) as u8);
        let mut hi = ((size >> 8) & 0xff) as u8;
        if is_response {
            hi |= 0x10;
        }
        out.push(hi);
    }
    let mut crc_input = Vec::with_capacity(1 + payload.len());
    crc_input.push(id);
    crc_input.extend_from_slice(payload);
    let crc = crc16(&crc_input);
    out.push(id);
    out.extend_from_slice(payload);
    out.push((crc & 0xff) as u8);
    out.push((crc >> 8) as u8);
    out.push(fr.eom());
    out
}

/// Decode a single complete frame. Verifies size, CRC and EOM.
pub fn decode(fr: Framing, raw: &[u8]) -> Result<Frame, DecodeError> {
    if raw.len() < 6 {
        return Err(DecodeError::TooShort);
    }
    if raw[0] != fr.som() {
        return Err(DecodeError::BadSom);
    }
    let (size, is_response, hdr_len) = if fr.legacy() {
        (raw[2] as usize, raw[1] != 0, 3usize)
    } else {
        let header = (raw[1] as usize) | ((raw[2] as usize) << 8);
        let size = header & 0x3FF;
        // Encoder sets 0x10 on the high byte for a response; mirror that here.
        let is_response = (raw[2] & 0x10) != 0;
        (size, is_response, 3usize)
    };
    let total = hdr_len + size + 1; // + EOM
    if raw.len() < total || size < 3 {
        return Err(DecodeError::SizeMismatch);
    }
    let id = raw[hdr_len];
    let payload = &raw[hdr_len + 1..hdr_len + size - 2];
    let crc_lo = raw[hdr_len + size - 2];
    let crc_hi = raw[hdr_len + size - 1];
    let crc_got = (crc_lo as u16) | ((crc_hi as u16) << 8);
    let mut crc_input = Vec::with_capacity(1 + payload.len());
    crc_input.push(id);
    crc_input.extend_from_slice(payload);
    if crc16(&crc_input) != crc_got {
        return Err(DecodeError::BadCrc);
    }
    if raw[total - 1] != fr.eom() {
        return Err(DecodeError::BadEom);
    }
    Ok(Frame {
        id,
        is_response,
        payload: payload.to_vec(),
    })
}

/// Minimal battery/wear slice of EXTENDED_STATUS_UPDATED (id 97), model-independent fields.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct BasicStatus {
    pub revision: u8,
    pub battery_l: u8,
    pub battery_r: u8,
    pub coupled: bool,
    pub battery_case: u8,
}

impl BasicStatus {
    /// Fields at fixed offsets across all post-2019 models (payload[0,2,3,4,7]).
    pub fn parse_extended(p: &[u8]) -> Option<BasicStatus> {
        if p.len() < 8 {
            return None;
        }
        Some(BasicStatus {
            revision: p[0],
            battery_l: p[2],
            battery_r: p[3],
            coupled: p[4] != 0,
            battery_case: p[7],
        })
    }
}

/// MULTIPOINT_INFO (id 118) — who holds the audio. From MultipointInfoDecoder.cs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MultipointInfo {
    pub revision: u8,
    pub supports_multipoint: bool,
    pub have_multiple_devices: bool,
    /// true = this device currently has the audio (foreground).
    pub audio_foreground: bool,
    pub streaming_mask: u8,
}

impl MultipointInfo {
    pub fn parse(p: &[u8]) -> Option<MultipointInfo> {
        if p.len() < 5 {
            return None;
        }
        Some(MultipointInfo {
            revision: p[0],
            supports_multipoint: p[1] == 1,
            have_multiple_devices: p[2] == 1,
            audio_foreground: p[3] == 0, // 0 = foreground, 1 = background
            streaming_mask: p[4],
        })
    }
    pub fn a2dp_music(&self) -> bool {
        self.streaming_mask & 0x01 != 0
    }
    pub fn hfp_call(&self) -> bool {
        self.streaming_mask & 0x02 != 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_standard() {
        let payload = [0x01u8, 0x02, 0x03];
        let bytes = encode(Framing::Standard, MSG_NOISE_CONTROLS, &payload, false);
        assert_eq!(bytes[0], 0xFD);
        assert_eq!(*bytes.last().unwrap(), 0xDD);
        let fr = decode(Framing::Standard, &bytes).expect("decode");
        assert_eq!(fr.id, MSG_NOISE_CONTROLS);
        assert_eq!(fr.payload, payload);
        assert!(!fr.is_response);
    }

    #[test]
    fn response_flag_roundtrips() {
        let b = encode(Framing::Standard, 97, &[0, 1, 2], true);
        let fr = decode(Framing::Standard, &b).unwrap();
        assert!(fr.is_response);
    }

    #[test]
    fn bad_crc_is_rejected() {
        let mut b = encode(Framing::Standard, 120, &[9, 9], false);
        let n = b.len();
        b[n - 2] ^= 0xFF; // corrupt crc hi
        assert_eq!(decode(Framing::Standard, &b), Err(DecodeError::BadCrc));
    }

    // Real Buds2 Pro EXTENDED_STATUS_UPDATED capture (rev 13) from GalaxyBudsClient test data.
    #[test]
    fn decodes_real_buds2pro_packet() {
        let hex = "fd3100610d046464010033580001bf220001460146010000033500030010010101013203010101000cae0100030001000101b637dd";
        let raw: Vec<u8> = (0..hex.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
            .collect();
        let fr = decode(Framing::Standard, &raw).expect("valid frame + crc");
        assert_eq!(fr.id, MSG_EXTENDED_STATUS_UPDATED);
        let st = BasicStatus::parse_extended(&fr.payload).unwrap();
        assert_eq!(st.revision, 13);
        assert_eq!(st.battery_l, 100);
        assert_eq!(st.battery_r, 100);
        assert_eq!(st.battery_case, 88);
        assert!(st.coupled);
    }

    #[test]
    fn multipoint_roundtrip() {
        // rev 1, supports, multiple devices, foreground, A2DP music
        let payload = [1u8, 1, 1, 0, 0x01];
        let bytes = encode(Framing::Standard, MSG_MULTIPOINT_INFO, &payload, true);
        let fr = decode(Framing::Standard, &bytes).unwrap();
        let mp = MultipointInfo::parse(&fr.payload).unwrap();
        assert!(mp.supports_multipoint);
        assert!(mp.have_multiple_devices);
        assert!(mp.audio_foreground);
        assert!(mp.a2dp_music());
        assert!(!mp.hfp_call());
    }
}
