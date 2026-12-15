//! Linux Bluetooth layer: real RFCOMM sockets (via libc) plus BlueZ/PipeWire tools.
//! These types implement the `budsync_core::traits` seams; the engine is unchanged.

pub mod audio;
pub mod buds;
pub mod link;
pub mod rfcomm;

pub use audio::{paired_devices, BluezAudioRouter};
pub use buds::BudsRfcomm;
pub use link::{PhoneLink, BUDSYNC_CHANNEL};
pub use rfcomm::BdAddr;
