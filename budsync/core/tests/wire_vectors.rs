//! Cross-language wire vectors. These exact bytes are mirrored by the Android Proto.kt tests,
//! so both ends are guaranteed to agree on the protocol.
use budsync_core::proto::{encode, WireMsg};
fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{:02x}", x)).collect::<Vec<_>>().join(" ") }

#[test]
fn wire_vectors_are_stable() {
    assert_eq!(hex(&encode(&WireMsg::Hello{node:0,name:"Pixel".into()})), "01 00 05 50 69 78 65 6c");
    assert_eq!(hex(&encode(&WireMsg::State{node:0,playing:true,call:false,holder:true,battery:88})), "02 00 01 00 01 58");
    assert_eq!(hex(&encode(&WireMsg::Command{grab:false})), "03 00");
    assert_eq!(hex(&encode(&WireMsg::Decision{allow:true})), "04 01");
    assert_eq!(hex(&encode(&WireMsg::Ping)), "05");
    assert_eq!(hex(&encode(&WireMsg::Hello{node:0,name:"가나다".into()})), "01 00 09 ea b0 80 eb 82 98 eb 8b a4");
}
