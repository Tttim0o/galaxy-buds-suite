//! BudSync PC daemon.
//!
//! Modes:
//!   budsync --sim            run the switching engine on scripted scenarios (no hardware)
//!   budsync --devices        list paired Bluetooth devices (find your buds' MAC)
//!   budsync --run --buds <MAC> [--buds-channel N] [--sink NAME] [--dry-run] [--ask]
//!                            the real arbiter: PC listens for the phone, drives the buds
//!
//! The engine (budsync_core) is pure and tested; everything below is the Linux platform
//! layer behind the `budsync_core::traits` seams.


use budsync_core::engine::{Command, Config, Engine, Event, Kind, NodeId};
use budsync_core::proto::WireMsg;
use budsync_core::spp::Framing;
use budsync_core::traits::{AudioRouter, BudsLink, PlaybackSensor};
use budsync_pc::bt::{self, BdAddr, BudsRfcomm, BluezAudioRouter, PhoneLink};
use budsync_pc::playback::{self, PcPlayback};
use std::time::Duration;

const PHONE: NodeId = 0;
const PC: NodeId = 1;

fn name(n: NodeId) -> &'static str {
    match n {
        PHONE => "phone",
        PC => "this PC",
        _ => "node",
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mode = args.first().map(String::as_str).unwrap_or("--sim");
    match mode {
        "--sim" => demo(),
        "--devices" => list_devices(),
        "--playback" => playback_check(),
        "--run" => {
            if let Err(e) = run(&args) {
                eprintln!("budsync: {e}");
                std::process::exit(1);
            }
        }
        "-h" | "--help" => usage(),
        other => {
            eprintln!("budsync: unknown mode '{other}'");
            usage();
            std::process::exit(1);
        }
    }
}

fn usage() {
    eprintln!(
        "budsync modes:\n  --sim                     engine demo, no hardware\n  --devices                 list paired Bluetooth devices\n  --playback                show playback detection backend + current state\n  --run --buds <MAC> [--buds-channel N] [--sink NAME] [--ask] [--dry-run]"
    );
}

fn playback_check() {
    let backend = playback::Backend::detect();
    println!("Playback backend: {}", backend.label());
    println!(
        "Audio playing right now: {}",
        if backend.raw_playing() { "YES" } else { "no" }
    );
}

fn list_devices() {
    let devs = bt::paired_devices();
    if devs.is_empty() {
        println!("No paired devices found (is bluetoothctl available and a device paired?).");
        return;
    }
    println!("Paired devices:");
    for (mac, nm) in devs {
        println!("  {mac}  {nm}");
    }
}

fn flag<'a>(args: &'a [String], key: &str) -> Option<&'a str> {
    args.iter().position(|a| a == key).and_then(|i| args.get(i + 1)).map(String::as_str)
}
fn has(args: &[String], key: &str) -> bool {
    args.iter().any(|a| a == key)
}

// ---- the real arbiter loop ----
fn run(args: &[String]) -> Result<(), String> {
    let mac = flag(args, "--buds").ok_or("missing --buds <MAC> (see: budsync --devices)")?;
    let buds = BdAddr::parse(mac).ok_or("invalid --buds MAC address")?;
    let sink = flag(args, "--sink").map(|s| s.to_string());
    let dry = has(args, "--dry-run");
    let cfg = Config {
        ask_before_interrupt: has(args, "--ask"),
        never_switch_during_calls: true,
    };

    let mut router = BluezAudioRouter::new(buds, sink, dry);
    let mut engine = Engine::new(cfg);

    // Optional: open the SPP control link to the buds to read who currently holds the audio.
    let mut buds_link: Option<BudsRfcomm> = flag(args, "--buds-channel")
        .and_then(|c| c.parse::<u8>().ok())
        .and_then(|ch| match BudsRfcomm::connect(buds, ch, Framing::Standard) {
            Ok(mut l) => {
                println!("Buds SPP link open on channel {ch}.");
                // Ask the buds to report all data so MULTIPOINT_INFO starts flowing.
                let _ = l.send(budsync_core::spp::MSG_DEBUG_GET_ALL_DATA, &[]);
                Some(l)
            }
            Err(e) => {
                eprintln!("buds SPP link failed ({e}); continuing without multipoint readout.");
                None
            }
        });

    println!("BudSync arbiter. Buds {buds}. Waiting for the phone to connect (channel {})…", bt::BUDSYNC_CHANNEL);
    use std::io::Write;
    let _ = std::io::stdout().flush();
    let mut phone = PhoneLink::accept().map_err(|e| format!("phone link: {e}"))?;
    println!("Phone connected from {}.", phone.peer());
    let _ = engine.handle(Event::Connected(PHONE));
    let _ = engine.handle(Event::Connected(PC));

    // Local PC playback, debounced into clean Started/Stopped edges.
    let mut pc_sensor = PcPlayback::new(PC);
    println!("PC playback detection: {}", pc_sensor.backend().label());
    let mut phone_was_playing = false;

    loop {
        // 1) Local PC playback → engine events for PC.
        if let Some(ev) = pc_sensor.poll() {
            dispatch(&mut engine, ev, &mut router, &mut phone);
        }

        // 2) Phone messages → engine events for PHONE.
        while let Some(msg) = phone.recv_msg().map_err(|e| format!("phone recv: {e}"))? {
            match msg {
                WireMsg::State { playing, call, .. } => {
                    if playing != phone_was_playing {
                        let ev = if playing {
                            Event::PlayStarted {
                                node: PHONE,
                                kind: if call { Kind::Call } else { Kind::Media },
                            }
                        } else {
                            Event::PlayStopped(PHONE)
                        };
                        dispatch(&mut engine, ev, &mut router, &mut phone);
                        phone_was_playing = playing;
                    }
                }
                WireMsg::Decision { allow } => {
                    dispatch(&mut engine, Event::Decision(allow), &mut router, &mut phone)
                }
                WireMsg::Hello { .. } | WireMsg::Command { .. } | WireMsg::Ping => {}
            }
        }

        // 3) Optional: log who the buds think holds the audio (sanity cross-check).
        if let Some(link) = buds_link.as_mut() {
            if let Some(mp) = link.multipoint() {
                if mp.hfp_call() || mp.a2dp_music() {
                    // informational only; the engine drives switching from play events
                    let _ = mp;
                }
            }
        }

        std::thread::sleep(Duration::from_millis(200));
    }
}

/// Feed one event to the engine and carry out every resulting command.
fn dispatch(engine: &mut Engine, ev: Event, router: &mut BluezAudioRouter, phone: &mut PhoneLink) {
    for cmd in engine.handle(ev) {
        match cmd {
            Command::Grab(PC) => {
                println!("buds → this PC");
                router.grab();
            }
            Command::Yield(PC) => {
                println!("this PC releases the buds");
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
                println!("PROMPT: move buds to {} (interrupts {})?", name(wanting), name(holder));
                // Ask on the desktop; the phone app shows its own sheet. notify-send is best-effort.
                let _ = std::process::Command::new("notify-send")
                    .arg("BudSync")
                    .arg(format!("Move audio to {}?", name(wanting)))
                    .output();
                let _ = phone.send_msg(&WireMsg::Command { grab: false });
            }
        }
    }
}


// ---- simulation (no hardware) ----
fn demo() {
    let ask = Config { ask_before_interrupt: true, never_switch_during_calls: true };
    let silent = Config { ask_before_interrupt: false, never_switch_during_calls: true };

    run_scenario("Idle phone yields to the PC (your core rule)", silent, &[
        Event::Connected(PHONE), Event::Connected(PC),
        Event::PlayStarted { node: PHONE, kind: Kind::Media },
        Event::PlayStopped(PHONE),
        Event::PlayStarted { node: PC, kind: Kind::Media },
    ]);
    run_scenario("Phone still playing → PC does NOT steal it (prompt off)", silent, &[
        Event::Connected(PHONE), Event::Connected(PC),
        Event::PlayStarted { node: PHONE, kind: Kind::Media },
        Event::PlayStarted { node: PC, kind: Kind::Media },
    ]);
    run_scenario("Phone playing, PC wants it, prompt on → ask, user Moves", ask, &[
        Event::Connected(PHONE), Event::Connected(PC),
        Event::PlayStarted { node: PHONE, kind: Kind::Media },
        Event::PlayStarted { node: PC, kind: Kind::Media },
        Event::Decision(true),
    ]);
    run_scenario("Incoming call takes priority over media", ask, &[
        Event::Connected(PHONE), Event::Connected(PC),
        Event::PlayStarted { node: PC, kind: Kind::Media },
        Event::PlayStarted { node: PHONE, kind: Kind::Call },
    ]);
    println!();
}

fn describe(cmd: &Command) -> String {
    match cmd {
        Command::Grab(n) => format!("→ GRAB   buds move to {}", name(*n)),
        Command::Yield(n) => format!("→ YIELD  {} releases the buds", name(*n)),
        Command::Prompt { wanting, holder } => {
            format!("→ PROMPT ask: move buds to {} (interrupts {})?", name(*wanting), name(*holder))
        }
    }
}
fn label(ev: &Event) -> String {
    match ev {
        Event::Connected(n) => format!("{} connects", name(*n)),
        Event::Disconnected(n) => format!("{} disconnects", name(*n)),
        Event::PlayStarted { node, kind } => format!("{} starts {:?}", name(*node), kind).to_lowercase(),
        Event::PlayStopped(n) => format!("{} stops", name(*n)),
        Event::Decision(a) => format!("user: {}", if *a { "Move" } else { "Keep" }),
    }
}
fn run_scenario(title: &str, cfg: Config, script: &[Event]) {
    println!("\n=== {title} ===");
    println!("    (ask_before_interrupt={}, never_switch_during_calls={})", cfg.ask_before_interrupt, cfg.never_switch_during_calls);
    let mut eng = Engine::new(cfg);
    for ev in script {
        let cmds = eng.handle(*ev);
        let holder = eng.holder().map(name).unwrap_or("—");
        print!("  {:<26}", label(ev));
        if cmds.is_empty() {
            print!("(no change)");
        } else {
            print!("{}", cmds.iter().map(describe).collect::<Vec<_>>().join("  "));
        }
        println!("   [buds on: {holder}]");
    }
}
