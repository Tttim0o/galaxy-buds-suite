//! Does this PC have audio actively playing? Multi-backend detection (PipeWire, PulseAudio,
//! or raw ALSA) with debounce, so the engine sees clean PlayStarted/PlayStopped edges rather
//! than flicker between tracks.

use budsync_core::engine::{Event, Kind, NodeId};
use budsync_core::traits::PlaybackSensor;
use std::process::Command;
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Backend {
    /// PipeWire via `pw-dump` (preferred).
    PwDump,
    /// PulseAudio (or pipewire-pulse) via `pactl`.
    Pactl,
    /// Raw ALSA playback state under /proc/asound (last resort; misses PipeWire sinks).
    ProcAsound,
    /// Nothing usable found — reports "not playing".
    None,
}

impl Backend {
    /// Pick the best backend available on this system.
    pub fn detect() -> Backend {
        if which("pw-dump") {
            Backend::PwDump
        } else if which("pactl") {
            Backend::Pactl
        } else if std::path::Path::new("/proc/asound").exists() {
            Backend::ProcAsound
        } else {
            Backend::None
        }
    }

    /// Instantaneous (un-debounced) reading: is any local audio output stream running?
    pub fn raw_playing(self) -> bool {
        match self {
            Backend::PwDump => pwdump_playing(),
            Backend::Pactl => pactl_playing(),
            Backend::ProcAsound => proc_asound_playing(),
            Backend::None => false,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Backend::PwDump => "pw-dump (PipeWire)",
            Backend::Pactl => "pactl (PulseAudio)",
            Backend::ProcAsound => "/proc/asound (ALSA)",
            Backend::None => "none",
        }
    }
}

fn which(bin: &str) -> bool {
    Command::new("sh")
        .arg("-c")
        .arg(format!("command -v {bin}"))
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

/// A running Stream/Output/Audio node in `pw-dump` means something is actively playing.
fn pwdump_playing() -> bool {
    let out = match Command::new("pw-dump").output() {
        Ok(o) if o.status.success() => o.stdout,
        _ => return false,
    };
    let text = String::from_utf8_lossy(&out);
    // Each top-level node object begins at 2-space `"id":`. Scope state to its own object.
    for chunk in text.split("\n  \"id\":") {
        if chunk.contains("Stream/Output/Audio") && chunk.contains("\"state\": \"running\"") {
            return true;
        }
    }
    false
}

/// `pactl list sink-inputs` shows "State: RUNNING" for uncorked, active streams.
fn pactl_playing() -> bool {
    match Command::new("pactl").arg("list").arg("sink-inputs").output() {
        Ok(o) if o.status.success() => {
            String::from_utf8_lossy(&o.stdout).contains("State: RUNNING")
        }
        _ => false,
    }
}

/// Any ALSA playback substream in the RUNNING state.
fn proc_asound_playing() -> bool {
    let pattern = "/proc/asound/card*/pcm*p/sub*/status";
    let out = Command::new("sh")
        .arg("-c")
        .arg(format!("cat {pattern} 2>/dev/null"))
        .output();
    match out {
        Ok(o) => String::from_utf8_lossy(&o.stdout)
            .lines()
            .any(|l| l.trim() == "state: RUNNING"),
        Err(_) => false,
    }
}

/// Debounced playback sensor for the local (PC) node. Emits a `PlayStarted` only after
/// sound has been continuous for `play_debounce`, and a `PlayStopped` only after it has
/// been quiet for `silence_hold` — so a gap between tracks does not drop the buds.
pub struct PcPlayback {
    node: NodeId,
    backend: Backend,
    reported: bool,
    high_since: Option<Instant>,
    low_since: Option<Instant>,
    play_debounce: Duration,
    silence_hold: Duration,
}

impl PcPlayback {
    pub fn new(node: NodeId) -> Self {
        PcPlayback {
            node,
            backend: Backend::detect(),
            reported: false,
            high_since: None,
            low_since: None,
            play_debounce: Duration::from_millis(400),
            silence_hold: Duration::from_secs(3),
        }
    }

    pub fn backend(&self) -> Backend {
        self.backend
    }

    /// The current debounced playing state (what the engine was last told).
    pub fn reported(&self) -> bool {
        self.reported
    }

    /// Evaluate at `now` (injectable for tests). Returns an edge event, or None.
    pub fn step(&mut self, raw: bool, now: Instant) -> Option<Event> {
        if raw {
            self.low_since = None;
            let since = *self.high_since.get_or_insert(now);
            if !self.reported && now.duration_since(since) >= self.play_debounce {
                self.reported = true;
                return Some(Event::PlayStarted {
                    node: self.node,
                    kind: Kind::Media,
                });
            }
        } else {
            self.high_since = None;
            let since = *self.low_since.get_or_insert(now);
            if self.reported && now.duration_since(since) >= self.silence_hold {
                self.reported = false;
                return Some(Event::PlayStopped(self.node));
            }
        }
        None
    }
}

impl PlaybackSensor for PcPlayback {
    fn poll(&mut self) -> Option<Event> {
        let raw = self.backend.raw_playing();
        self.step(raw, Instant::now())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sensor() -> PcPlayback {
        let mut s = PcPlayback::new(1);
        s.backend = Backend::None; // tests drive `step` directly
        s
    }

    #[test]
    fn debounces_play_start() {
        let mut s = sensor();
        let t0 = Instant::now();
        // brief blip under the debounce window → nothing yet
        assert_eq!(s.step(true, t0), None);
        assert_eq!(s.step(true, t0 + Duration::from_millis(200)), None);
        // past the window → PlayStarted
        assert_eq!(
            s.step(true, t0 + Duration::from_millis(450)),
            Some(Event::PlayStarted { node: 1, kind: Kind::Media })
        );
        // already reported → no repeat
        assert_eq!(s.step(true, t0 + Duration::from_millis(900)), None);
    }

    #[test]
    fn short_gap_does_not_stop() {
        let mut s = sensor();
        let t0 = Instant::now();
        s.step(true, t0);
        s.step(true, t0 + Duration::from_millis(500)); // now playing
        assert!(s.reported);
        // a 1s gap between tracks must NOT emit a stop (silence_hold = 3s)
        assert_eq!(s.step(false, t0 + Duration::from_millis(600)), None);
        assert_eq!(s.step(false, t0 + Duration::from_millis(1600)), None);
        // sound returns before the hold expires → still playing, no events
        assert_eq!(s.step(true, t0 + Duration::from_millis(1800)), None);
        assert!(s.reported);
    }

    #[test]
    fn sustained_silence_stops() {
        let mut s = sensor();
        let t0 = Instant::now();
        s.step(true, t0);
        s.step(true, t0 + Duration::from_millis(500));
        assert!(s.reported);
        let t1 = t0 + Duration::from_secs(2);
        assert_eq!(s.step(false, t1), None);
        assert_eq!(
            s.step(false, t1 + Duration::from_secs(3)),
            Some(Event::PlayStopped(1))
        );
        assert!(!s.reported);
    }
}
