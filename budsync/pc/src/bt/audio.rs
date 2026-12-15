//! Moving the buds' audio on Linux, via the tools already on the system.
//!
//! "grab" connects the buds (which brings up A2DP) and makes them the default sink;
//! "yield" disconnects them so the phone's multipoint stream takes over. This is the
//! robust path that works without `bluer`; on multipoint buds a gentler yield is to stop
//! the stream instead of disconnecting — left as a future refinement.

use super::rfcomm::BdAddr;
use budsync_core::traits::AudioRouter;
use std::process::Command;

pub struct BluezAudioRouter {
    buds: BdAddr,
    /// PipeWire/PulseAudio sink name, if known, to set as default on grab.
    sink: Option<String>,
    dry_run: bool,
}

impl BluezAudioRouter {
    pub fn new(buds: BdAddr, sink: Option<String>, dry_run: bool) -> Self {
        BluezAudioRouter { buds, sink, dry_run }
    }

    fn run(&self, prog: &str, args: &[&str]) {
        if self.dry_run {
            println!("[dry-run] {} {}", prog, args.join(" "));
            return;
        }
        match Command::new(prog).args(args).output() {
            Ok(out) if !out.status.success() => {
                eprintln!(
                    "{} {} failed: {}",
                    prog,
                    args.join(" "),
                    String::from_utf8_lossy(&out.stderr).trim()
                );
            }
            Err(e) => eprintln!("{} not available: {}", prog, e),
            _ => {}
        }
    }
}

impl AudioRouter for BluezAudioRouter {
    fn grab(&mut self) {
        let mac = self.buds.to_string();
        self.run("bluetoothctl", &["connect", &mac]);
        if let Some(sink) = &self.sink {
            // wpctl (PipeWire) — set default sink. Harmless if the id/name is stale.
            self.run("wpctl", &["set-default", sink]);
        }
    }

    fn yield_now(&mut self) {
        let mac = self.buds.to_string();
        self.run("bluetoothctl", &["disconnect", &mac]);
    }
}

/// List paired devices via `bluetoothctl`, so the user can find their buds' MAC.
/// Returns (mac, name) pairs. Best-effort; empty on any failure.
pub fn paired_devices() -> Vec<(String, String)> {
    let out = match Command::new("bluetoothctl").arg("devices").arg("Paired").output() {
        Ok(o) => o,
        Err(_) => return Vec::new(),
    };
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .filter_map(|l| {
            // "Device AA:BB:CC:DD:EE:FF Galaxy Buds2 Pro"
            let rest = l.strip_prefix("Device ")?;
            let (mac, name) = rest.split_once(' ')?;
            Some((mac.to_string(), name.to_string()))
        })
        .collect()
}
