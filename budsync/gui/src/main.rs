//! BudSync desktop GUI — the dashboard from the mockups, driving the same arbiter daemon as
//! the CLI. Native egui/eframe window; the engine + Bluetooth live in `budsync_pc`.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use budsync_core::engine::Config;
use budsync_pc::bt::{paired_devices, BdAddr};
use budsync_pc::daemon::{node_name, Daemon, LinkState, Shared, PC, PHONE};
use eframe::egui::{self, Color32, CornerRadius, Margin, RichText, Stroke, Theme};
use std::sync::{Arc, Mutex};

fn main() -> eframe::Result<()> {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_inner_size([440.0, 620.0])
            .with_min_inner_size([380.0, 520.0])
            .with_title("BudSync"),
        ..Default::default()
    };
    eframe::run_native("BudSync", options, Box::new(|cc| Ok(Box::new(App::new(cc)))))
}

const BG: Color32 = Color32::from_rgb(0x09, 0x0A, 0x0C);
const SURFACE: Color32 = Color32::from_rgb(0x15, 0x17, 0x1C);
const ACCENT: Color32 = Color32::from_rgb(0x6B, 0x84, 0xFF);
const MUTED: Color32 = Color32::from_rgb(0x87, 0x8B, 0x95);
const FG: Color32 = Color32::from_rgb(0xEC, 0xEE, 0xF1);

struct App {
    mac: String,
    ask_before: bool,
    never_call: bool,
    dry_run: bool,
    daemon: Option<Daemon>,
    shared: Option<Arc<Mutex<Shared>>>,
    devices: Vec<(String, String)>,
    error: String,
}

impl App {
    fn new(cc: &eframe::CreationContext<'_>) -> Self {
        cc.egui_ctx.set_theme(Theme::Dark);
        let mut v = egui::Visuals::dark();
        v.panel_fill = BG;
        v.window_fill = BG;
        v.override_text_color = Some(FG);
        cc.egui_ctx.set_visuals(v);
        App {
            mac: String::new(),
            ask_before: true,
            never_call: true,
            dry_run: false,
            daemon: None,
            shared: None,
            devices: paired_devices(),
            error: String::new(),
        }
    }

    fn config(&self) -> Config {
        Config {
            ask_before_interrupt: self.ask_before,
            never_switch_during_calls: self.never_call,
        }
    }

    fn start(&mut self) {
        match BdAddr::parse(self.mac.trim()) {
            Some(buds) => {
                self.error.clear();
                let d = Daemon::start(buds, None, self.dry_run, self.config());
                self.shared = Some(d.shared());
                self.daemon = Some(d);
            }
            None => self.error = "Enter a valid buds MAC (AA:BB:CC:DD:EE:FF).".into(),
        }
    }

    fn stop(&mut self) {
        if let Some(d) = &self.daemon {
            d.stop();
        }
        self.daemon = None;
        self.shared = None;
    }
}

fn card(ui: &mut egui::Ui, active: bool, add: impl FnOnce(&mut egui::Ui)) {
    let stroke = if active {
        Stroke::new(1.0, ACCENT)
    } else {
        Stroke::new(1.0, Color32::from_rgb(0x21, 0x23, 0x29))
    };
    egui::Frame::NONE
        .fill(SURFACE)
        .stroke(stroke)
        .corner_radius(CornerRadius::same(13))
        .inner_margin(Margin::same(14))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            add(ui);
        });
}

fn device_row(ui: &mut egui::Ui, name: &str, sub: &str, holder: bool, playing: bool) {
    card(ui, holder, |ui| {
        ui.horizontal(|ui| {
            ui.vertical(|ui| {
                ui.label(RichText::new(name).color(FG).strong().size(14.0));
                ui.label(RichText::new(sub).color(MUTED).size(12.0));
            });
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if holder {
                    ui.label(RichText::new("Active").color(ACCENT).strong().size(12.0));
                } else if playing {
                    ui.label(RichText::new("●").color(ACCENT));
                }
            });
        });
    });
}

impl eframe::App for App {
    fn clear_color(&self, _v: &egui::Visuals) -> [f32; 4] { [0.035, 0.039, 0.047, 1.0] }

    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        // Snapshot shared state for this frame.
        let snap: Option<Shared> = self.shared.as_ref().map(|s| s.lock().unwrap().clone());

        {
            ui.add_space(6.0);
            ui.horizontal(|ui| {
                ui.label(RichText::new("BudSync").color(FG).strong().size(22.0));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    let (txt, col) = match &snap {
                        Some(s) if s.link == LinkState::Connected => ("Connected", ACCENT),
                        Some(_) => ("Waiting for phone…", MUTED),
                        None => ("Idle", MUTED),
                    };
                    ui.label(RichText::new(txt).color(col).size(12.0));
                });
            });
            if let Some(s) = &snap {
                ui.label(RichText::new(format!("Buds {}  ·  {}", s.buds, s.playback_backend)).color(MUTED).size(11.0));
            }
            ui.add_space(14.0);

            // Device cards.
            let holder = snap.as_ref().and_then(|s| s.holder);
            let pc_playing = snap.as_ref().map(|s| s.pc_playing).unwrap_or(false);
            let phone_playing = snap.as_ref().map(|s| s.phone_playing).unwrap_or(false);
            device_row(ui, "This PC", if pc_playing { "Playing" } else { "Idle" }, holder == Some(PC), pc_playing);
            ui.add_space(8.0);
            let phone_sub = match &snap {
                Some(s) if s.link == LinkState::Connected => if phone_playing { "Playing" } else { "Connected" },
                _ => "Not connected",
            };
            device_row(ui, "Phone", phone_sub, holder == Some(PHONE), phone_playing);

            ui.add_space(16.0);
            // Rule + options.
            card(ui, false, |ui| {
                ui.label(RichText::new("Newest to play wins").color(FG).strong().size(13.5));
                ui.label(RichText::new("Unless the other is actively playing. Calls take priority.").color(MUTED).size(12.0));
            });
            ui.add_space(8.0);
            let mut changed = false;
            changed |= ui.checkbox(&mut self.ask_before, "Ask before interrupting").changed();
            changed |= ui.checkbox(&mut self.never_call, "Never switch during calls").changed();
            if changed {
                if let Some(d) = &self.daemon {
                    d.set_config(self.config());
                }
            }

            ui.add_space(16.0);
            // Connection controls.
            if self.daemon.is_none() {
                ui.label(RichText::new("Buds Bluetooth MAC").color(MUTED).size(12.0));
                ui.text_edit_singleline(&mut self.mac);
                if !self.devices.is_empty() {
                    egui::ComboBox::from_id_salt("paired")
                        .selected_text("Pick a paired device…")
                        .show_ui(ui, |ui| {
                            for (mac, name) in &self.devices {
                                if ui.selectable_label(false, format!("{name}  ({mac})")).clicked() {
                                    self.mac = mac.clone();
                                }
                            }
                        });
                }
                ui.checkbox(&mut self.dry_run, "Dry run (don't actually move audio)");
                ui.add_space(6.0);
                if ui.add(egui::Button::new(RichText::new("Start").color(BG).strong()).fill(ACCENT)).clicked() {
                    self.start();
                }
                if !self.error.is_empty() {
                    ui.label(RichText::new(&self.error).color(Color32::from_rgb(0xFF, 0x6B, 0x6B)).size(12.0));
                }
            } else if ui.button("Stop").clicked() {
                self.stop();
            }

            // Interrupt prompt.
            if let Some(s) = &snap {
                if let Some((wanting, holder)) = s.pending_prompt {
                    ui.add_space(12.0);
                    card(ui, true, |ui| {
                        ui.label(RichText::new(format!("Move buds to {}?", node_name(wanting))).color(FG).strong().size(14.0));
                        ui.label(RichText::new(format!("This interrupts {}.", node_name(holder))).color(MUTED).size(12.0));
                        ui.add_space(8.0);
                        ui.horizontal(|ui| {
                            if ui.add(egui::Button::new(RichText::new("Move").color(BG).strong()).fill(ACCENT)).clicked() {
                                if let Some(d) = &self.daemon { d.answer_prompt(true); }
                            }
                            if ui.button("Keep here").clicked() {
                                if let Some(d) = &self.daemon { d.answer_prompt(false); }
                            }
                        });
                    });
                }
            }

            // Activity log.
            if let Some(s) = &snap {
                ui.add_space(16.0);
                ui.label(RichText::new("ACTIVITY").color(MUTED).size(10.5));
                egui::ScrollArea::vertical().max_height(120.0).show(ui, |ui| {
                    for line in &s.log {
                        ui.label(RichText::new(line).color(MUTED).size(12.0));
                    }
                });
            }
        }

        // Keep the live state fresh.
        if self.shared.is_some() {
            ctx.request_repaint_after(std::time::Duration::from_millis(200));
        }
    }
}
