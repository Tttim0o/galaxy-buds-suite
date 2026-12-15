//! Seamless-audio-switching state machine for a Galaxy Buds controller.
//!
//! The engine tracks the state of a set of connected nodes (phone, PC, tablet,
//! ...) and decides which one should "hold" the buds' audio at any moment. It is
//! a pure state machine: it consumes [`Event`]s and produces [`Command`]s that a
//! transport layer is responsible for executing. It has no side effects and no
//! external dependencies beyond `std`.

use std::collections::BTreeMap;

/// Identifier for a node (device) that can own the buds' audio.
pub type NodeId = u8;

/// What kind of audio a node is playing. Calls are treated with higher priority
/// than ordinary media playback.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Media,
    Call,
}

/// Inputs to the state machine.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    /// A node became reachable.
    Connected(NodeId),
    /// A node became unreachable.
    Disconnected(NodeId),
    /// A node started producing audio of the given kind.
    PlayStarted { node: NodeId, kind: Kind },
    /// A node stopped producing audio.
    PlayStopped(NodeId),
    /// The user's answer to the most recent [`Command::Prompt`].
    Decision(bool),
}

/// Outputs from the state machine. These are instructions for the transport
/// layer, not things the engine performs itself.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Command {
    /// Tell this node to take the buds (start/activate audio).
    Grab(NodeId),
    /// Tell this node to release the buds (pause/stop).
    Yield(NodeId),
    /// Ask the user before interrupting the current holder.
    Prompt { wanting: NodeId, holder: NodeId },
}

/// Engine behaviour knobs.
#[derive(Clone, Copy, Debug)]
pub struct Config {
    /// If set, interrupting an actively-playing media holder asks the user
    /// first instead of switching automatically.
    pub ask_before_interrupt: bool,
    /// If set, a node that is on a call can never be interrupted.
    pub never_switch_during_calls: bool,
}

/// Per-node bookkeeping.
#[derive(Clone, Copy, Debug)]
struct Node {
    connected: bool,
    playing: bool,
    kind: Kind,
}

impl Default for Node {
    fn default() -> Self {
        Node {
            connected: false,
            playing: false,
            kind: Kind::Media,
        }
    }
}

/// The seamless-audio-switching state machine.
pub struct Engine {
    cfg: Config,
    /// Node state keyed by id. `BTreeMap` gives deterministic ordering, which
    /// matters when we scan for "the single other playing node".
    nodes: BTreeMap<NodeId, Node>,
    /// Who currently holds the buds' audio, if anyone.
    holder: Option<NodeId>,
    /// A prompt awaiting the user's decision: `(wanting, holder)`.
    pending: Option<(NodeId, NodeId)>,
}

impl Engine {
    /// Create a fresh engine with no connected nodes and no holder.
    pub fn new(cfg: Config) -> Self {
        Engine {
            cfg,
            nodes: BTreeMap::new(),
            holder: None,
            pending: None,
        }
    }

    /// Who currently holds the buds' audio.
    pub fn holder(&self) -> Option<NodeId> {
        self.holder
    }

    /// Update the behavior options at runtime (e.g. from a GUI toggle) without losing state.
    pub fn set_config(&mut self, cfg: Config) {
        self.cfg = cfg;
    }

    /// Feed an event to the machine and get back the commands to execute.
    pub fn handle(&mut self, ev: Event) -> Vec<Command> {
        match ev {
            Event::Connected(n) => self.on_connected(n),
            Event::Disconnected(n) => self.on_disconnected(n),
            Event::PlayStarted { node, kind } => self.on_play_started(node, kind),
            Event::PlayStopped(x) => self.on_play_stopped(x),
            Event::Decision(allow) => self.on_decision(allow),
        }
    }

    // --- Event handlers -----------------------------------------------------

    fn on_connected(&mut self, n: NodeId) -> Vec<Command> {
        let node = self.nodes.entry(n).or_default();
        node.connected = true;
        // Connecting never moves audio.
        Vec::new()
    }

    fn on_disconnected(&mut self, n: NodeId) -> Vec<Command> {
        {
            let node = self.nodes.entry(n).or_default();
            node.connected = false;
            node.playing = false;
        }

        // Any pending prompt that mentions the departing node is now moot.
        if let Some((w, h)) = self.pending {
            if w == n || h == n {
                self.pending = None;
            }
        }

        if self.holder == Some(n) {
            // The holder vanished. Hand over if exactly one other connected node
            // is actively playing, otherwise just release.
            self.holder = None;
            let candidates: Vec<NodeId> = self
                .nodes
                .iter()
                .filter(|(&id, node)| id != n && node.connected && node.playing)
                .map(|(&id, _)| id)
                .collect();

            if candidates.len() == 1 {
                // Grant to the sole remaining player. Since holder is now None,
                // grant emits just `Grab(target)` -- no yield for the gone node.
                return self.grant(candidates[0]);
            }
            // Nobody (or more than one) to hand to: just tell the gone node to
            // release.
            return vec![Command::Yield(n)];
        }

        // A non-holder disconnected: nothing to move.
        Vec::new()
    }

    fn on_play_started(&mut self, x: NodeId, kind: Kind) -> Vec<Command> {
        {
            let node = self.nodes.entry(x).or_default();
            node.playing = true;
            node.kind = kind;
        }

        // Already holding: nothing to do.
        if self.holder == Some(x) {
            return Vec::new();
        }

        if !self.holder_actively_playing() {
            // Idle holder (or no holder): newest-to-play wins.
            return self.grant(x);
        }

        // The holder is actively playing -- decide whether to interrupt it.
        let holder = self.holder.expect("active holder implies Some");
        let holder_kind = self.nodes[&holder].kind;

        if self.cfg.never_switch_during_calls && holder_kind == Kind::Call {
            // The holder is protected mid-call: leave it alone.
            return Vec::new();
        }

        if kind == Kind::Call && holder_kind != Kind::Call {
            // A call takes priority over media -- switch immediately, no prompt.
            // But a call never interrupts another call; the ongoing one keeps the buds.
            return self.grant(x);
        }
        if kind == Kind::Call {
            // Holder is already on a call: don't interrupt it.
            return Vec::new();
        }

        if self.cfg.ask_before_interrupt {
            // Defer to the user before interrupting active media.
            self.pending = Some((x, holder));
            return vec![Command::Prompt {
                wanting: x,
                holder,
            }];
        }

        // Default: the newest does NOT win while the other is actively playing.
        Vec::new()
    }

    fn on_play_stopped(&mut self, x: NodeId) -> Vec<Command> {
        if let Some(node) = self.nodes.get_mut(&x) {
            node.playing = false;
        }
        // Stopping never moves the buds; they stay put until someone else starts.
        Vec::new()
    }

    fn on_decision(&mut self, allow: bool) -> Vec<Command> {
        match self.pending.take() {
            Some((w, _h)) => {
                if allow {
                    // `grant` also clears pending (already taken above).
                    self.grant(w)
                } else {
                    Vec::new()
                }
            }
            None => Vec::new(),
        }
    }

    // --- Helpers ------------------------------------------------------------

    /// True iff there is a holder that is connected and currently playing.
    fn holder_actively_playing(&self) -> bool {
        match self.holder {
            Some(h) => self
                .nodes
                .get(&h)
                .map(|n| n.connected && n.playing)
                .unwrap_or(false),
            None => false,
        }
    }

    /// Grant the buds to `x`: emit `Yield(prev)` + `Grab(x)` when there is a
    /// different previous holder, otherwise just `Grab(x)`. Sets `holder = x`
    /// and clears any pending prompt.
    fn grant(&mut self, x: NodeId) -> Vec<Command> {
        let mut cmds = Vec::new();
        if let Some(h) = self.holder {
            if h != x {
                cmds.push(Command::Yield(h));
            }
        }
        cmds.push(Command::Grab(x));
        self.holder = Some(x);
        self.pending = None;
        cmds
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Convenient config presets.
    fn cfg_auto() -> Config {
        Config {
            ask_before_interrupt: false,
            never_switch_during_calls: false,
        }
    }
    fn cfg_ask() -> Config {
        Config {
            ask_before_interrupt: true,
            never_switch_during_calls: false,
        }
    }
    fn cfg_no_call_switch() -> Config {
        Config {
            ask_before_interrupt: false,
            never_switch_during_calls: true,
        }
    }

    const PHONE: NodeId = 1;
    const PC: NodeId = 2;
    const TABLET: NodeId = 3;

    /// Drive the engine to a state where `holder` is connected and actively
    /// playing media. Returns the engine.
    fn with_media_holder(cfg: Config, holder: NodeId) -> Engine {
        let mut e = Engine::new(cfg);
        e.handle(Event::Connected(holder));
        let cmds = e.handle(Event::PlayStarted {
            node: holder,
            kind: Kind::Media,
        });
        assert_eq!(cmds, vec![Command::Grab(holder)]);
        assert_eq!(e.holder(), Some(holder));
        e
    }

    // 1. Idle holder yields to a newcomer that starts playing.
    #[test]
    fn idle_holder_yields_to_newcomer() {
        let mut e = Engine::new(cfg_auto());
        e.handle(Event::Connected(PHONE));
        e.handle(Event::Connected(PC));

        // Phone becomes the holder by playing, then stops (idle holder).
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PHONE,
                kind: Kind::Media
            }),
            vec![Command::Grab(PHONE)]
        );
        assert_eq!(e.handle(Event::PlayStopped(PHONE)), vec![]);
        assert_eq!(e.holder(), Some(PHONE)); // still holds, just idle

        // PC starts playing: it should win because the holder is idle.
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PC,
                kind: Kind::Media
            }),
            vec![Command::Yield(PHONE), Command::Grab(PC)]
        );
        assert_eq!(e.holder(), Some(PC));
    }

    // 2. No holder + PlayStarted -> just Grab.
    #[test]
    fn no_holder_grabs() {
        let mut e = Engine::new(cfg_auto());
        e.handle(Event::Connected(PC));
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PC,
                kind: Kind::Media
            }),
            vec![Command::Grab(PC)]
        );
        assert_eq!(e.holder(), Some(PC));
    }

    // 3. Active holder keeps it when ask_before_interrupt=false.
    #[test]
    fn active_holder_keeps_it_without_ask() {
        let mut e = with_media_holder(cfg_auto(), PC);
        e.handle(Event::Connected(PHONE));
        // PC is actively playing; phone starts media -> ignored.
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PHONE,
                kind: Kind::Media
            }),
            vec![]
        );
        assert_eq!(e.holder(), Some(PC));
    }

    // 4. ask_before_interrupt=true -> Prompt, then Decision drives the move.
    #[test]
    fn ask_before_interrupt_prompts_then_decides() {
        // Decision(true) grants to the wanting node.
        let mut e = with_media_holder(cfg_ask(), PC);
        e.handle(Event::Connected(PHONE));
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PHONE,
                kind: Kind::Media
            }),
            vec![Command::Prompt {
                wanting: PHONE,
                holder: PC
            }]
        );
        // No move yet.
        assert_eq!(e.holder(), Some(PC));
        assert_eq!(
            e.handle(Event::Decision(true)),
            vec![Command::Yield(PC), Command::Grab(PHONE)]
        );
        assert_eq!(e.holder(), Some(PHONE));

        // Decision(false) leaves the holder in place.
        let mut e2 = with_media_holder(cfg_ask(), PC);
        e2.handle(Event::Connected(PHONE));
        assert_eq!(
            e2.handle(Event::PlayStarted {
                node: PHONE,
                kind: Kind::Media
            }),
            vec![Command::Prompt {
                wanting: PHONE,
                holder: PC
            }]
        );
        assert_eq!(e2.handle(Event::Decision(false)), vec![]);
        assert_eq!(e2.holder(), Some(PC));
    }

    // Decision with no pending prompt does nothing.
    #[test]
    fn decision_without_pending_is_noop() {
        let mut e = with_media_holder(cfg_ask(), PC);
        assert_eq!(e.handle(Event::Decision(true)), vec![]);
        assert_eq!(e.holder(), Some(PC));
    }

    // 5. Call priority: a call interrupts an active media holder without a
    // prompt, even with ask_before_interrupt=true.
    #[test]
    fn call_takes_priority_without_prompt() {
        let mut e = with_media_holder(cfg_ask(), PC);
        e.handle(Event::Connected(PHONE));
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PHONE,
                kind: Kind::Call
            }),
            vec![Command::Yield(PC), Command::Grab(PHONE)]
        );
        assert_eq!(e.holder(), Some(PHONE));
    }

    // 6. never_switch_during_calls: a media newcomer cannot interrupt a call.
    #[test]
    fn never_switch_during_calls_protects_holder() {
        let mut e = Engine::new(cfg_no_call_switch());
        e.handle(Event::Connected(PHONE));
        e.handle(Event::Connected(PC));
        // Phone takes the buds on a call.
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PHONE,
                kind: Kind::Call
            }),
            vec![Command::Grab(PHONE)]
        );
        // PC starts media -> ignored because the holder is on a call.
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PC,
                kind: Kind::Media
            }),
            vec![]
        );
        assert_eq!(e.holder(), Some(PHONE));
    }

    // A call-vs-call collision: the holder keeps the buds (both calls -> ignore).
    #[test]
    fn call_does_not_interrupt_a_call() {
        let mut e = Engine::new(cfg_auto());
        e.handle(Event::Connected(PHONE));
        e.handle(Event::Connected(PC));
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PHONE,
                kind: Kind::Call
            }),
            vec![Command::Grab(PHONE)]
        );
        // PC rings too; holder is already on a call -> ignore.
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PC,
                kind: Kind::Call
            }),
            vec![]
        );
        assert_eq!(e.holder(), Some(PHONE));
    }

    // 7. PlayStopped on the holder does not move the buds.
    #[test]
    fn stop_on_holder_does_not_move() {
        let mut e = with_media_holder(cfg_auto(), PC);
        assert_eq!(e.handle(Event::PlayStopped(PC)), vec![]);
        assert_eq!(e.holder(), Some(PC)); // still holds, just idle now
    }

    // 8a. Disconnect of the holder hands over to the sole other player.
    #[test]
    fn disconnect_holder_hands_over_to_sole_player() {
        let mut e = with_media_holder(cfg_auto(), PC);
        e.handle(Event::Connected(PHONE));
        // Phone is playing but not the holder (PC is active, phone ignored).
        e.handle(Event::PlayStarted {
            node: PHONE,
            kind: Kind::Media,
        });
        assert_eq!(e.holder(), Some(PC));

        // PC disconnects: phone is the one remaining player -> it gets Grab.
        assert_eq!(
            e.handle(Event::Disconnected(PC)),
            vec![Command::Grab(PHONE)]
        );
        assert_eq!(e.holder(), Some(PHONE));
    }

    // 8b. Disconnect of the holder with nobody else playing -> Yield only.
    #[test]
    fn disconnect_holder_with_no_player_yields_only() {
        let mut e = with_media_holder(cfg_auto(), PC);
        e.handle(Event::Connected(PHONE)); // connected but not playing
        assert_eq!(
            e.handle(Event::Disconnected(PC)),
            vec![Command::Yield(PC)]
        );
        assert_eq!(e.holder(), None);
    }

    // Disconnect of the holder with MORE than one other player -> Yield only.
    #[test]
    fn disconnect_holder_with_multiple_players_yields_only() {
        let mut e = with_media_holder(cfg_auto(), PC);
        e.handle(Event::Connected(PHONE));
        e.handle(Event::Connected(TABLET));
        // Both start playing (ignored while PC holds).
        e.handle(Event::PlayStarted {
            node: PHONE,
            kind: Kind::Media,
        });
        e.handle(Event::PlayStarted {
            node: TABLET,
            kind: Kind::Media,
        });

        // Two candidates -> ambiguous -> just yield.
        assert_eq!(
            e.handle(Event::Disconnected(PC)),
            vec![Command::Yield(PC)]
        );
        assert_eq!(e.holder(), None);
    }

    // Disconnecting a non-holder does nothing.
    #[test]
    fn disconnect_non_holder_is_noop() {
        let mut e = with_media_holder(cfg_auto(), PC);
        e.handle(Event::Connected(PHONE));
        assert_eq!(e.handle(Event::Disconnected(PHONE)), vec![]);
        assert_eq!(e.holder(), Some(PC));
    }

    // Disconnecting a node clears a pending prompt that involves it.
    #[test]
    fn disconnect_clears_involved_pending_prompt() {
        let mut e = with_media_holder(cfg_ask(), PC);
        e.handle(Event::Connected(PHONE));
        // Phone wants in -> prompt pending (PHONE, PC).
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PHONE,
                kind: Kind::Media
            }),
            vec![Command::Prompt {
                wanting: PHONE,
                holder: PC
            }]
        );
        // The wanting node disconnects; prompt should be cleared.
        e.handle(Event::Disconnected(PHONE));
        // A later decision has nothing to act on.
        assert_eq!(e.handle(Event::Decision(true)), vec![]);
        assert_eq!(e.holder(), Some(PC));
    }

    // Connecting never moves audio.
    #[test]
    fn connect_is_noop() {
        let mut e = Engine::new(cfg_auto());
        assert_eq!(e.handle(Event::Connected(PHONE)), vec![]);
        assert_eq!(e.holder(), None);
    }

    // PlayStarted on the current holder is a no-op.
    #[test]
    fn play_started_on_holder_is_noop() {
        let mut e = with_media_holder(cfg_auto(), PC);
        assert_eq!(
            e.handle(Event::PlayStarted {
                node: PC,
                kind: Kind::Media
            }),
            vec![]
        );
        assert_eq!(e.holder(), Some(PC));
    }
}
