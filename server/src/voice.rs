//! Binary IMA-ADPCM proximity voice frame validation and relay framing.

use bytes::{BufMut, Bytes, BytesMut};

pub const VOICE_MAGIC: u8 = 0x56; // 'V'
pub const VOICE_RANGE: f64 = 95.0; // server-enforced proximity forwarding radius (m)
pub const VOICE_RANGE_SQ: f64 = VOICE_RANGE * VOICE_RANGE;
pub const MAX_VOICE_BYTES: usize = 640;
pub const MAX_VOICE_FANOUT: usize = 16;
pub const F_AWAY: u8 = 16;

/// Validates a client->server binary voice frame:
/// `[0x56, seq(u8), pred(i16LE), step(u8 <= 88), count(u16LE 1..=1200), ...ceil(count/2) adpcm bytes]`
pub fn is_valid_voice_frame(buf: &[u8]) -> bool {
    if buf.len() < 8 || buf.len() > MAX_VOICE_BYTES {
        return false;
    }
    if buf[0] != VOICE_MAGIC {
        return false;
    }
    if buf[4] > 88 {
        return false;
    }
    let sample_count = u16::from_le_bytes([buf[5], buf[6]]) as usize;
    if !(1..=1200).contains(&sample_count) {
        return false;
    }
    buf.len() == 7 + sample_count.div_ceil(2)
}

/// Builds the server->client binary frame by prepending the trusted `u32` LE sender ID.
/// The returned `Bytes` is reference-counted and shared zero-copy across nearby recipients.
pub fn build_relay_frame(sender_id: u32, c2s_frame: &[u8]) -> Bytes {
    let mut out = BytesMut::with_capacity(c2s_frame.len() + 4);
    out.put_u8(VOICE_MAGIC);
    out.put_u32_le(sender_id);
    out.put_slice(&c2s_frame[1..]);
    out.freeze()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_frame(seq: u8, sample_count: u16) -> Vec<u8> {
        let mut b = vec![0u8; 7 + (sample_count as usize).div_ceil(2)];
        b[0] = VOICE_MAGIC;
        b[1] = seq;
        b[2..4].copy_from_slice(&1234i16.to_le_bytes());
        b[4] = 12;
        b[5..7].copy_from_slice(&sample_count.to_le_bytes());
        if b.len() > 7 {
            b[7] = 0xab;
        }
        b
    }

    #[test]
    fn test_voice_frame_validation() {
        assert!(is_valid_voice_frame(&make_frame(1, 600)));
        assert!(!is_valid_voice_frame(&[0x00, 1, 0, 0, 0, 2, 0, 0]));
        let mut bad_step = make_frame(1, 10);
        bad_step[4] = 89;
        assert!(!is_valid_voice_frame(&bad_step));
        assert!(!is_valid_voice_frame(&make_frame(1, 10)[..9]));
        assert!(!is_valid_voice_frame(&vec![VOICE_MAGIC; 700]));
        assert!(!is_valid_voice_frame(&make_frame(1, 0)));
    }

    #[test]
    fn test_build_relay_frame() {
        let c2s = make_frame(7, 20);
        let s2c = build_relay_frame(42, &c2s);
        assert_eq!(s2c[0], VOICE_MAGIC);
        assert_eq!(u32::from_le_bytes([s2c[1], s2c[2], s2c[3], s2c[4]]), 42);
        assert_eq!(s2c[5], 7);
        assert_eq!(i16::from_le_bytes([s2c[6], s2c[7]]), 1234);
        assert_eq!(s2c[8], 12);
        assert_eq!(u16::from_le_bytes([s2c[9], s2c[10]]), 20);
        assert_eq!(s2c[11], 0xab);
    }
}
