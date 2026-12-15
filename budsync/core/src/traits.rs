//! Platform seams. The engine is pure; these traits are how a platform (PC daemon,
//! Android app) feeds it events and carries out its commands. Keeping them narrow is
//! what lets the exact same `Engine` run on every platform.

use crate::engine::{Command, Event};
use crate::spp::MultipointInfo;

/// Detects whether *this* node is producing audio, and turns that into engine events
/// (already debounced by the platform — a `PlayStarted` means "confirmed playing").
pub trait PlaybackSensor {
    /// Return the next locally-observed event, if any (non-blocking poll).
    fn poll(&mut self) -> Option<Event>;
}

/// Moves the buds' audio for this node. `grab` = start/activate our stream (and make the
/// buds the default output); `yield_now` = stop/pause so another node can take over.
pub trait AudioRouter {
    fn grab(&mut self);
    fn yield_now(&mut self);
}

/// The SPP control link to the buds — reads status the engine may use (e.g. who holds audio).
pub trait BudsLink {
    fn multipoint(&mut self) -> Option<MultipointInfo>;
}

/// The phone<->PC link. Carries `proto::WireMsg` frames (encoded elsewhere).
pub trait Transport {
    fn send(&mut self, frame: &[u8]);
    /// Next received frame, if any (non-blocking).
    fn recv(&mut self) -> Option<Vec<u8>>;
}

/// Routes a single engine [`Command`] to the right place: local commands act through the
/// [`AudioRouter`]; commands for a remote node go out over the [`Transport`]; a `Prompt`
/// is surfaced to the user. `local` identifies which node this process is.
pub fn is_local(cmd: &Command, local: crate::engine::NodeId) -> bool {
    match cmd {
        Command::Grab(n) | Command::Yield(n) => *n == local,
        Command::Prompt { .. } => true, // prompts are always shown by the arbiter
    }
}
