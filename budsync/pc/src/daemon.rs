//! The arbiter as a background service with observable state, so both the CLI and the GUI
//! drive the exact same loop. Spawns a thread; the UI reads [`Shared`] and calls the setters.

use crate::bt::{BdAddr, BluezAudioRouter, PhoneLink};
use crate::playback::{Backend, PcPlayback};
use budsync_core::engine::{Command, Config, Engine, Event, Kind, NodeId};
use budsync_core::proto::WireMsg;
use budsync_core::traits::{AudioRouter, PlaybackSensor};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub const PHONE: NodeId = 0;
pub const PC: NodeId = 1;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum LinkState {
    Waiting,
    Connected,
}

/// Everything the UI needs to render, updated by the daemon thread.
#[derive(Clone)]
pub struct Shared {
    pub buds: String,
    pub link: LinkState,
    pub phone_name: String,
    pub pc_playing: bool,
    pub phone_playing: bool,
    pub phone_call: bool,
    pub holder: Option<NodeId>,
    pub pending_prompt: Option<(NodeId, NodeId)>,
    pub playback_backend: String,
    pub log: VecDeque<String>,
}

impl Shared {
    fn new(buds: String, backend: Backend) -> Self {
        Shared {
            buds,
            link: LinkState::Waiting,
            phone_name: String::new(),
            pc_playing: false,
            phone_playing: false,
            phone_call: false,
            holder: None,
            pending_prompt: None,
            playback_backend: backend.label().to_string(),
            log: VecDeque::new(),
        }
    }
    fn log(&mut self, line: impl Into<String>) {
        self.log.push_front(line.into());
        while self.log.len() > 50 {
            self.log.pop_back();
        }
    }
}

pub fn node_name(n: NodeId) -> &'static str {
    match n {
        PHONE => "phone",
        PC => "this PC",
        _ => "node",
    }
}

/// A running arbiter. Drop or call [`Daemon::stop`] to end it.
pub struct Daemon {
    shared: Arc<Mutex<Shared>>,
    cfg: Arc<Mutex<Config>>,
    answers: Sender<bool>,
    stop: Arc<AtomicBool>,
}

impl Daemon {
    pub fn start(buds: BdAddr, sink: Option<String>, dry_run: bool, cfg: Config) -> Daemon {
        let backend = Backend::detect();
        let shared = Arc::new(Mutex::new(Shared::new(buds.to_string(), backend)));
        let cfg = Arc::new(Mutex::new(cfg));
        let stop = Arc::new(AtomicBool::new(false));
        let (tx, rx) = mpsc::channel();

        let th_shared = shared.clone();
        let th_cfg = cfg.clone();
        let th_stop = stop.clone();
        std::thread::spawn(move || {
            run_loop(buds, sink, dry_run, th_shared, th_cfg, th_stop, rx);
        });

        Daemon { shared, cfg, answers: tx, stop }
    }

    pub fn shared(&self) -> Arc<Mutex<Shared>> {
        self.shared.clone()
    }
    pub fn set_config(&self, cfg: Config) {
        *self.cfg.lock().unwrap() = cfg;
    }
    pub fn answer_prompt(&self, allow: bool) {
        let _ = self.answers.send(allow);
    }
    pub fn stop(&self) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

fn run_loop(
    buds: BdAddr,
    sink: Option<String>,
    dry_run: bool,
    shared: Arc<Mutex<Shared>>,
    cfg: Arc<Mutex<Config>>,
    stop: Arc<AtomicBool>,
    answers: Receiver<bool>,
) {
    let mut router = BluezAudioRouter::new(buds, sink, dry_run);
    let mut engine = Engine::new(*cfg.lock().unwrap());
    let mut sensor = PcPlayback::new(PC);

    while !stop.load(Ordering::SeqCst) {
        shared.lock().unwrap().link = LinkState::Waiting;
        shared.lock().unwrap().log("Waiting for the phone to connect…");

        let mut phone = match PhoneLink::accept() {
            Ok(p) => p,
            Err(_) => {
                std::thread::sleep(Duration::from_secs(2));
                continue;
            }
        };
        {
            let mut s = shared.lock().unwrap();
            s.link = LinkState::Connected;
            s.phone_name = phone.peer().to_string();
            s.log(format!("Phone connected ({})", phone.peer()));
        }
        engine.set_config(*cfg.lock().unwrap());
        let _ = engine.handle(Event::Connected(PHONE));
        let _ = engine.handle(Event::Connected(PC));

        let mut phone_playing = false;
        let mut msgs_this_session: u32 = 0;

        loop {
            if stop.load(Ordering::SeqCst) {
                return;
            }
            engine.set_config(*cfg.lock().unwrap());

            // Local PC playback.
            if let Some(ev) = sensor.poll() {
                step(&mut engine, ev, &mut router, &mut phone, &shared);
            }

            // Phone messages.
            match phone.recv_msg() {
                Ok(Some(WireMsg::Hello { node, name })) => {
                    msgs_this_session += 1;
                    shared.lock().unwrap().log(format!("Phone says hello: \"{name}\" (node {node})"));
                }
                Ok(Some(WireMsg::State { playing, call, .. })) => {
                    msgs_this_session += 1;
                    shared.lock().unwrap().phone_playing = playing;
                    shared.lock().unwrap().phone_call = call;
                    if playing != phone_playing {
                        let ev = if playing {
                            Event::PlayStarted {
                                node: PHONE,
                                kind: if call { Kind::Call } else { Kind::Media },
                            }
                        } else {
                            Event::PlayStopped(PHONE)
                        };
                        step(&mut engine, ev, &mut router, &mut phone, &shared);
                        phone_playing = playing;
                    }
                }
                Ok(Some(WireMsg::Decision { allow })) => {
                    msgs_this_session += 1;
                    step(&mut engine, Event::Decision(allow), &mut router, &mut phone, &shared)
                }
                Ok(Some(_)) => {
                    msgs_this_session += 1;
                }
                Ok(None) => {}
                Err(e) => {
                    let why = if msgs_this_session == 0 {
                        format!(
                            "Phone link dropped before sending anything ({}). \
                             Likely the phone tore down the socket — pair the phone & PC first, \
                             and grant the app's Bluetooth permission.",
                            e.kind()
                        )
                    } else {
                        format!("Phone link lost after {msgs_this_session} message(s) ({})", e.kind())
                    };
                    shared.lock().unwrap().log(why);
                    break;
                }
            }

            // UI-driven prompt answers.
            while let Ok(allow) = answers.try_recv() {
                step(&mut engine, Event::Decision(allow), &mut router, &mut phone, &shared);
            }

            {
                let mut s = shared.lock().unwrap();
                s.pc_playing = sensor.reported();
                s.holder = engine.holder();
            }

            std::thread::sleep(Duration::from_millis(150));
        }
    }
}

fn step(
    engine: &mut Engine,
    ev: Event,
    router: &mut BluezAudioRouter,
    phone: &mut PhoneLink,
    shared: &Arc<Mutex<Shared>>,
) {
    for cmd in engine.handle(ev) {
        match cmd {
            Command::Grab(PC) => {
                shared.lock().unwrap().log("Buds → this PC");
                router.grab();
            }
            Command::Yield(PC) => {
                shared.lock().unwrap().log("This PC released the buds");
                router.yield_now();
            }
            Command::Grab(n) if n == PHONE => {
                let _ = phone.send_msg(&WireMsg::Command { grab: true });
            }
            Command::Yield(n) if n == PHONE => {
                let _ = phone.send_msg(&WireMsg::Command { grab: false });
            }
            Command::Grab(_) | Command::Yield(_) => {}
            Command::Prompt { wanting, holder } => {
                shared.lock().unwrap().pending_prompt = Some((wanting, holder));
                shared
                    .lock()
                    .unwrap()
                    .log(format!("Prompt: move buds to {}?", node_name(wanting)));
                let _ = phone.send_msg(&WireMsg::Command { grab: false });
            }
        }
    }
    // A Decision resolves whatever prompt was outstanding.
    if matches!(ev, Event::Decision(_)) {
        shared.lock().unwrap().pending_prompt = None;
    }
}
