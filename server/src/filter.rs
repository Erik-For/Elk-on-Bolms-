//! Origin validation and player name / chat kindness filtering (constitution rule 8).

use unicode_general_category::{get_general_category, GeneralCategory};
use unicode_normalization::UnicodeNormalization;

pub const MAX_NAME_LEN: usize = 16;
pub const MAX_CHAT_LEN: usize = 140;

const BLOCKED: &[&str] = &[
    "fitta", "fittor", "fittig", "kuk", "hora", "horung", "jävl", "javl", "neger", "bög",
    "mongo", "idiot", "dumhuvud", "skitstöv", "pucko", "arsel", "hitler", "nazi", "cp",
    "fuck", "shit", "cunt", "bitch", "whore", "nigg", "fag", "retard", "slut", "rape",
    "våldt", "sieg",
];

/// Checks whether a WebSocket `Origin` header is allowed to connect.
pub fn origin_ok(origin: Option<&str>, allowed: &[String]) -> bool {
    let origin = match origin {
        Some(o) if !o.is_empty() => o,
        _ => return false,
    };
    if allowed.iter().any(|a| a == "*" || a == origin) {
        return true;
    }
    if origin == "null" {
        return true;
    }
    is_local_origin(origin)
}

fn is_local_origin(origin: &str) -> bool {
    let rest = origin
        .strip_prefix("http://")
        .or_else(|| origin.strip_prefix("https://"));
    let Some(host_port) = rest else {
        return false;
    };
    let port_part = host_port
        .strip_prefix("localhost")
        .or_else(|| host_port.strip_prefix("127.0.0.1"));
    match port_part {
        Some("") => true,
        Some(p) => {
            if let Some(digits) = p.strip_prefix(':') {
                !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit())
            } else {
                false
            }
        }
        None => false,
    }
}

/// Matches JavaScript `[\p{C}\p{Zl}\p{Zp}]`: every control, format (including tag & bidi chars),
/// surrogate, private-use, unassigned, line-separator, and paragraph-separator code point.
fn is_disallowed_char(c: char) -> bool {
    matches!(
        get_general_category(c),
        GeneralCategory::Control
            | GeneralCategory::Format
            | GeneralCategory::Surrogate
            | GeneralCategory::PrivateUse
            | GeneralCategory::Unassigned
            | GeneralCategory::LineSeparator
            | GeneralCategory::ParagraphSeparator
    )
}

fn normalize_text(raw: &str, max_chars: usize) -> String {
    let mut out = String::with_capacity(raw.len().min(max_chars * 4));
    let mut prev_space = true; // trims leading whitespace
    for c in raw.nfc() {
        if is_disallowed_char(c) {
            continue;
        }
        if c.is_whitespace() {
            if !prev_space {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(c);
            prev_space = false;
        }
    }
    let trimmed = out.trim();
    let sliced: String = trimmed.chars().take(max_chars).collect();
    sliced.trim().to_owned()
}

fn squeeze_repeats(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev: Option<char> = None;
    for c in s.chars() {
        if prev != Some(c) {
            out.push(c);
            prev = Some(c);
        }
    }
    out
}

fn is_evasion_sep(c: char) -> bool {
    matches!(c, '.' | '-' | '_' | '*')
}

pub fn is_blocked_word(word: &str) -> bool {
    let low = word.to_lowercase();
    if BLOCKED.iter().any(|b| low.starts_with(b)) {
        return true;
    }
    let sq = squeeze_repeats(&low);
    BLOCKED.iter().any(|b| {
        let b_sq = squeeze_repeats(b);
        b_sq.chars().count() >= 3 && sq.starts_with(&b_sq)
    })
}

/// Sanitizes a player name: NFC, stripped, <= 16 chars, kind-filtered (falls back to `"Älg"`).
pub fn clean_name(raw: Option<&str>) -> String {
    let Some(raw) = raw else {
        return "Älg".to_owned();
    };
    let s = normalize_text(raw, MAX_NAME_LEN);
    if s.is_empty() {
        return "Älg".to_owned();
    }
    let compact: String = s.chars().filter(|c| !is_evasion_sep(*c)).collect();
    if !compact.is_empty() && is_blocked_word(&compact) {
        return "Älg".to_owned();
    }
    for word in s.split(|c: char| !c.is_alphanumeric()) {
        if !word.is_empty() && is_blocked_word(word) {
            return "Älg".to_owned();
        }
    }
    s
}

/// Sanitizes a chat message: NFC, stripped, <= 140 chars, replaces blocked words & symbol evasions with `***`.
pub fn clean_chat(raw: Option<&str>) -> String {
    let Some(raw) = raw else {
        return String::new();
    };
    let s = normalize_text(raw, MAX_CHAT_LEN);
    if s.is_empty() {
        return String::new();
    }

    // Pass 1: catch simple symbol-separated single-letter evasions like `f.u.c.k` or `f.u.c.k.s1`.
    let pass1 = censor_symbol_evasions(&s);

    // Pass 2: replace blocked alphanumeric words with `***`.
    let mut out = String::with_capacity(pass1.len());
    let mut word_start: Option<usize> = None;
    for (idx, c) in pass1.char_indices() {
        if c.is_alphanumeric() {
            if word_start.is_none() {
                word_start = Some(idx);
            }
        } else {
            if let Some(start) = word_start.take() {
                let w = &pass1[start..idx];
                if is_blocked_word(w) {
                    out.push_str("***");
                } else {
                    out.push_str(w);
                }
            }
            out.push(c);
        }
    }
    if let Some(start) = word_start {
        let w = &pass1[start..];
        if is_blocked_word(w) {
            out.push_str("***");
        } else {
            out.push_str(w);
        }
    }
    out
}

/// Matches tokens of the form `L([.\-_*]+L){2,}` bounded by non-alphanumerics,
/// backing off to shorter prefixes (at least 3 letters) just like JS regex backtracking.
fn censor_symbol_evasions(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    let n = chars.len();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;

    while i < n {
        let c = chars[i];
        let prev_alnum = i > 0 && chars[i - 1].is_alphanumeric();
        if !prev_alnum && c.is_alphabetic() {
            // Collect all candidate `(end_index, joined_letters)` ends of `L (sep+ L){k}`.
            let mut candidates: Vec<(usize, String)> = Vec::new();
            let mut j = i + 1;
            let mut letters = String::new();
            letters.push(c);

            loop {
                let sep_start = j;
                while j < n && is_evasion_sep(chars[j]) {
                    j += 1;
                }
                if j > sep_start && j < n && chars[j].is_alphabetic() {
                    letters.push(chars[j]);
                    j += 1;
                    if letters.chars().count() >= 3 {
                        candidates.push((j, letters.clone()));
                    }
                } else {
                    break;
                }
            }

            // Back off from longest match to shortest where the following char is non-alphanumeric.
            let mut matched_end = None;
            for (end_idx, cand) in candidates.into_iter().rev() {
                let next_alnum = end_idx < n && chars[end_idx].is_alphanumeric();
                if !next_alnum && is_blocked_word(&cand) {
                    matched_end = Some(end_idx);
                    break;
                }
            }
            if let Some(end_idx) = matched_end {
                out.push_str("***");
                i = end_idx;
                continue;
            }
        }
        out.push(c);
        i += 1;
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_origin_ok() {
        let allowed = vec!["https://ghosthugger.github.io".to_owned()];
        assert!(origin_ok(Some("https://ghosthugger.github.io"), &allowed));
        assert!(origin_ok(Some("http://localhost:8080"), &allowed));
        assert!(origin_ok(Some("https://127.0.0.1:3000"), &allowed));
        assert!(origin_ok(Some("http://localhost"), &allowed));
        assert!(origin_ok(Some("null"), &allowed));
        assert!(!origin_ok(None, &allowed));
        assert!(!origin_ok(Some(""), &allowed));
        assert!(!origin_ok(Some("https://evil.example"), &allowed));
        assert!(!origin_ok(Some("http://localhost.evil.com"), &allowed));
        assert!(!origin_ok(Some("http://localhost:abc"), &allowed));
    }

    #[test]
    fn test_clean_name() {
        assert_eq!(clean_name(Some("  Gösta  ")), "Gösta");
        assert_eq!(clean_name(Some("Thora")), "Thora");
        assert_eq!(clean_name(Some("fuckface")), "Älg");
        assert_eq!(clean_name(Some("f.u.c.k")), "Älg");
        assert_eq!(clean_name(Some("idi\u{E0061}ot")), "Älg");
        assert_eq!(clean_name(Some("fu\u{E0063}ck")), "Älg");
        assert_eq!(clean_name(Some("")), "Älg");
        assert_eq!(clean_name(None), "Älg");
        assert_eq!(clean_name(Some("a\u{0000}b\u{202e}c")), "abc");
        assert_eq!(clean_name(Some(&"x".repeat(40))).chars().count(), 16);
    }

    #[test]
    fn test_clean_chat() {
        assert_eq!(clean_chat(Some("  Hej på Bolmsö!  ")), "Hej på Bolmsö!");
        assert_eq!(clean_chat(Some("Hej idiot där")), "Hej *** där");
        assert_eq!(
            clean_chat(Some("Hej fuuuuck och f.u.c.k och skitstövel")),
            "Hej *** och *** och ***"
        );
        // Unicode tag / format characters (U+E0061, U+E0063, etc.) must be stripped before matching.
        assert_eq!(clean_chat(Some("Hej idi\u{E0061}ot och fu\u{E0063}ck")), "Hej *** och ***");
        // Dotted evasion backoff matching JS regex behavior.
        assert_eq!(clean_chat(Some("f.u.c.k.s1")), "***.s1");
        assert_eq!(
            clean_chat(Some("Fika på Bolmsö med traktor och fitness")),
            "Fika på Bolmsö med traktor och fitness"
        );
        assert_eq!(clean_chat(Some("   ")), "");
        assert_eq!(clean_chat(None), "");
        assert_eq!(clean_chat(Some("a\u{0000}b\u{202e}c")), "abc");
        assert_eq!(clean_chat(Some(&"x".repeat(200))).chars().count(), 140);

        // Emojis must never be split at 140 Unicode scalar values.
        let emoji = format!("{}🦌x", "a".repeat(139));
        assert_eq!(clean_chat(Some(&emoji)), format!("{}🦌", "a".repeat(139)));
    }
}
