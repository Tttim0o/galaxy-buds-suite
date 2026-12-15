// Galaxy Buds RFCOMM/SPP protocol — ported from GalaxyBudsClient (timschneeb/GalaxyBudsClient, GPL-3.0)
// Message/SppMessage.cs, Utils/Crc16.cs, Message/SppMessageEnums.cs, Model/Specifications/*

export const UUID = {
  SppLegacy: '00001102-0000-1000-8000-00805f9b34fd', // Buds (2019)
  SppStandard: '00001101-0000-1000-8000-00805f9b34fb', // Buds+, Live, Pro
  SppNew: '2e73a4ad-332d-41fc-90e2-16bef06523f2', // Buds2 and newer
  SmepSpp: 'f8620674-a1ed-41ab-a8b9-de9ad655729d', // alternative channel, used to rename
};

export const MsgId = {
  STATUS_UPDATED: 96,
  EXTENDED_STATUS_UPDATED: 97,
  VERSION_INFO: 99,
  UNIVERSAL_MSG_ID_ACKNOWLEDGEMENT: 66,
  DEBUG_GET_ALL_DATA: 38,
  DEBUG_SERIAL_NUMBER: 41,
  PAUSE_MEDIA_WHEN_ONE_BUD_REMOVED: 108,
  NOISE_CONTROLS_UPDATE: 119,
  NOISE_CONTROLS: 120,
  SET_DETECT_CONVERSATIONS: 122,
  SET_AMBIENT_MODE: 128,
  AMBIENT_MODE_UPDATED: 129,
  NOISE_REDUCTION_LEVEL: 131,
  AMBIENT_VOLUME: 132,
  EQUALIZER: 134,
  MANAGER_INFO: 136,
  LOCK_TOUCHPAD: 144,
  TOUCH_UPDATED: 145,
  SET_TOUCHPAD_OPTION: 146,
  SET_NOISE_REDUCTION: 152,
  NOISE_REDUCTION_MODE_UPDATE: 155,
  FIND_MY_EARBUDS_START: 160,
  FIND_MY_EARBUDS_STOP: 161,
  MUTE_EARBUD: 162,
  MUTE_EARBUD_STATUS_UPDATED: 163,
  SET_SEAMLESS_CONNECTION: 175,
  SET_SPATIAL_AUDIO: 124,
  SET_TOUCHPAD_OTHER_OPTION: 147,
  SPATIAL_AUDIO_DATA: 194,
  SPATIAL_AUDIO_CONTROL: 195,
  SET_ANC_WITH_ONE_EARBUD: 111,
  CUSTOMIZE_AMBIENT_SOUND: 130,
  ADJUST_SOUND_SYNC: 133,
  CUSTOM_EQUALIZE_SEND: 137,
  OUTSIDE_DOUBLE_TAP: 149,
  CHECK_THE_FIT_OF_EARBUDS: 157,
  CHECK_THE_FIT_OF_EARBUDS_RESULT: 158,
  EXTRA_HIGH_AMBIENT: 150,
  SET_SIDETONE: 139,
  SET_HEARING_ENHANCEMENTS: 143, // stereo balance
  SET_DETECT_CONVERSATIONS_DURATION: 123,
  SET_TOUCH_AND_HOLD_NOISE_CONTROLS: 121,
  ADAPTIVE_EQ_VOLUME_CONTROL: 217, // adaptive volume
  ADAPTIVE_EQ_CONTROL: 218,
  UASC_SIREN_DETECT: 222,
  SELF_TEST: 171,
  SOC_BATTERY_CYCLE: 206,
  UNK_SPP_ALT: 1, // wrapper for the alternative (SMEP) channel
  MULTIPOINT_INFO: 118,
  SET_FMM_CONFIG: 172,
  GET_FMM_CONFIG: 173,
};
// Inner ids of the alternative channel
export const AltId = { WRITE_PROPERTY: 67, READ_PROPERTY: 68, NOTIFY_PROPERTY: 69 };
export const AltProp = { SUPPORTED_FEATURES: 256, FEATURE_CHANGE_DEVICE_NAME: 281, ALL_CURRENT_STATES: 512, STATE_CURRENT_NAME: 550,
  CMD_PERSONALIZED_NAME_TIMESTAMP: 775, CMD_PERSONALIZED_NAME_VALUE: 776 };
export const MsgName = Object.fromEntries(Object.entries(MsgId).map(([k, v]) => [v, k]));

// Per-model spec subset. noise: 'modes' (NOISE_CONTROLS 0..3), 'ambient' (SET_AMBIENT_MODE bool), 'anc' (SET_NOISE_REDUCTION bool)
// touch: touchpad-option byte map. lock: 'simple' | 'advanced' | 'advancedCalls' | null
const STD_TOUCH = { 'Voice assistant': 1, 'Noise controls': 2, 'Volume': 3, 'Spotify': 4, 'Custom (left)': 5, 'Custom (right)': 6 };
export const MODELS = {
  Buds:     { name: 'Galaxy Buds (2019)', uuid: UUID.SppLegacy,  legacy: true, noise: 'ambient', ambientMax: 4, adaptive: false, touch: { 'Voice assistant': 1, 'Ambient sound': 2, 'Volume': 3, 'Spotify': 4 }, lock: 'simple' },
  BudsPlus: { name: 'Galaxy Buds+',       uuid: UUID.SppStandard, noise: 'ambient', ambientMax: 2, adaptive: false, touch: { 'Voice assistant': 0, 'Quick ambient': 1, 'Volume': 2, 'Ambient sound': 3, 'Spotify': 4 }, lock: 'simple' },
  BudsLive: { name: 'Galaxy Buds Live',   uuid: UUID.SppStandard, noise: 'anc',     ambientMax: 0, adaptive: false, touch: { 'Voice assistant': 1, 'ANC': 2, 'Volume': 3, 'Spotify': 4 }, lock: 'simple' },
  BudsPro:  { name: 'Galaxy Buds Pro',    uuid: UUID.SppStandard, noise: 'modes',   ambientMax: 3, adaptive: false, touch: STD_TOUCH, lock: 'simple' },
  Buds2:    { name: 'Galaxy Buds2',       uuid: UUID.SppNew, noise: 'modes', ambientMax: 2, adaptive: false, touch: STD_TOUCH, lock: 'advanced' },
  Buds2Pro: { name: 'Galaxy Buds2 Pro',   uuid: UUID.SppNew, noise: 'modes', ambientMax: 2, adaptive: false, touch: STD_TOUCH, lock: 'advancedCalls' },
  BudsFe:   { name: 'Galaxy Buds FE',     uuid: UUID.SppNew, noise: 'modes', ambientMax: 2, adaptive: false, touch: STD_TOUCH, lock: 'advancedCalls' },
  BudsCore: { name: 'Galaxy Buds Core',   uuid: UUID.SppNew, noise: 'modes', ambientMax: 2, adaptive: false, touch: STD_TOUCH, lock: 'advancedCalls' },
  Buds3:    { name: 'Galaxy Buds3',       uuid: UUID.SppNew, noise: 'modes', ambientMax: 2, adaptive: true,  touch: STD_TOUCH, lock: 'advancedCalls' },
  Buds3Pro: { name: 'Galaxy Buds3 Pro',   uuid: UUID.SppNew, noise: 'modes', ambientMax: 2, adaptive: true,  touch: STD_TOUCH, lock: 'advancedCalls' },
  Buds3Fe:  { name: 'Galaxy Buds3 FE',    uuid: UUID.SppNew, noise: 'modes', ambientMax: 2, adaptive: true,  touch: STD_TOUCH, lock: 'advancedCalls' },
  Buds4:    { name: 'Galaxy Buds4',       uuid: UUID.SppNew, noise: 'modes', ambientMax: 4, adaptive: true,  touch: STD_TOUCH, lock: null },
  Buds4Pro: { name: 'Galaxy Buds4 Pro',   uuid: UUID.SppNew, noise: 'modes', ambientMax: 4, adaptive: true,  touch: STD_TOUCH, lock: null },
};

// Optional features per model, from GalaxyBudsClient's Model/Specifications/*DeviceSpec.cs (feature rules that need a
// minimum firmware revision are not enforced; the earbuds ignore what they do not support).
const has = (...ms) => new Set(ms);
const POST_BUDS2 = ['Buds2', 'Buds2Pro', 'BudsFe', 'BudsCore', 'Buds3', 'Buds3Pro', 'Buds3Fe', 'Buds4', 'Buds4Pro'];
export const FEATURE = {
  doubleTapVolume: has('BudsPlus', 'BudsPro', 'Buds2', 'Buds2Pro', 'BudsFe', 'BudsCore', 'Buds3', 'Buds3Pro', 'Buds3Fe', 'Buds4'),
  gameMode: has('BudsPlus', 'BudsLive', 'Buds2', 'Buds2Pro', 'Buds3', 'Buds3Pro', 'Buds3Fe', 'Buds4', 'Buds4Pro'), // AdjustSoundSync
  ancLevel: has('BudsPro', 'BudsFe', 'BudsCore', 'Buds3Fe'), // AncNoiseReductionLevels
  ncOneEarbud: has('BudsPro', ...POST_BUDS2),
  ambientCustom: has('BudsPro', ...POST_BUDS2),
  fitTest: has(...POST_BUDS2), // GearFitTest
  customEq: has('Buds3', 'Buds3Pro', 'Buds3Fe', 'Buds4', 'Buds4Pro'),
  extraLoud: has('BudsPlus', 'Buds2Pro', 'Buds3Pro'), // AmbientExtraLoud
  sidetone: has('BudsPlus', 'BudsPro', ...POST_BUDS2), // AmbientSidetone
  stereoBalance: has('BudsLive', 'BudsPro', ...POST_BUDS2), // StereoPan
  detectConversations: has('BudsPro', 'Buds2Pro', 'Buds3Pro', 'Buds4Pro'),
  noiseCycle: has('BudsPro', ...POST_BUDS2), // NoiseControlModeDualSide: touch and hold cycles noise modes per side
  adaptiveVolume: has('Buds4', 'Buds4Pro'),
  adaptiveEq: has('Buds4', 'Buds4Pro'),
  sirenDetect: has('Buds4', 'Buds4Pro'),
  voltage: has('Buds', 'BudsPlus', 'BudsLive', 'BudsPro'), // the newer models report no usable voltage
  current: has('Buds'),
  rename: has(...POST_BUDS2),
  smartThingsFind: has('BudsPlus', 'BudsLive', 'BudsPro', ...POST_BUDS2),
};
// Touch and hold noise control cycles: [label, bitmask Ambient=1, Adaptive=2, Off=4, ANC=8]
export const NOISE_CYCLES = [['ANC ↔ Off', 12], ['Ambient ↔ Off', 5], ['ANC ↔ Ambient', 9]];
// Self test result bits (SelfTestDecoder): a set bit means the check failed
export const SELF_TEST_CHECKS = ['Hardware version', 'Software version', 'Touch firmware', 'Serial number (left)',
  'Serial number (right)', 'Bluetooth address (left)', 'Bluetooth address (right)', 'Accelerometer X (left)',
  'Accelerometer Y (left)', 'Accelerometer Z (left)', 'Accelerometer X (right)', 'Accelerometer Y (right)',
  'Accelerometer Z (right)', 'Proximity sensor (left)', 'Proximity sensor (right)', 'Thermistor (left)',
  'Thermistor (right)', 'Fuel gauge (left)', 'Battery voltage (left)', 'Battery current (left)', 'Fuel gauge (right)',
  'Battery voltage (right)', 'Battery current (right)', 'Hall sensor (left)', 'Hall sensor (right)'];
export const AMBIENT_CUSTOM_MAX = (m) => (m === 'BudsPro' ? 4 : 2); // per-side level; tone is always 0..4
export const EQ_BANDS = ['63', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
export const EQ_CUSTOM = 7; // EQUALIZER value that selects the custom band table

const SOM = 0xfd, EOM = 0xdd, LEGACY_SOM = 0xfe, LEGACY_EOM = 0xee, ALT_SOM = 0xfc, ALT_EOM = 0xcc;

// CRC-16/CCITT (XMODEM: poly 0x1021, init 0), same table as Utils/Crc16.cs
const CRC_TAB = (() => {
  const t = new Uint16Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i << 8;
    for (let j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
    t[i] = c;
  }
  return t;
})();
export function crc16(bytes) {
  let crc = 0;
  for (const b of bytes) crc = (CRC_TAB[((crc >> 8) ^ b) & 0xff] ^ (crc << 8)) & 0xffff;
  return crc;
}

// alt: frame for the alternative (SMEP) channel, which always uses the standard header
export function encode(modelKey, id, payload = [], isResponse = false, alt = false) {
  const legacy = !alt && MODELS[modelKey]?.legacy;
  const size = 1 + payload.length + 2; // id + payload + crc
  const out = [alt ? ALT_SOM : legacy ? LEGACY_SOM : SOM];
  if (legacy) out.push(isResponse ? 1 : 0, size & 0xff);
  else out.push(size & 0xff, ((size >> 8) & 0xff) | (isResponse ? 0x10 : 0));
  const crc = crc16([id, ...payload]);
  out.push(id, ...payload, crc & 0xff, crc >> 8, alt ? ALT_EOM : legacy ? LEGACY_EOM : EOM);
  return Uint8Array.from(out);
}

// Streaming decoder: feed() raw bytes, returns array of {id, type, payload}
export class Decoder {
  constructor(modelKey, alt = false) { this.alt = alt; this.legacy = !alt && !!MODELS[modelKey]?.legacy; this.buf = []; }
  feed(chunk) {
    for (const b of chunk) this.buf.push(b);
    const som = this.alt ? ALT_SOM : this.legacy ? LEGACY_SOM : SOM, eom = this.alt ? ALT_EOM : this.legacy ? LEGACY_EOM : EOM;
    const msgs = [];
    while (this.buf.length) {
      const start = this.buf.indexOf(som);
      if (start < 0) { this.buf.length = 0; break; }
      if (start > 0) this.buf.splice(0, start);
      if (this.buf.length < 4) break;
      let size, type, fragment = false;
      if (this.legacy) { type = this.buf[1]; size = this.buf[2]; }
      else {
        const h = this.buf[1] | (this.buf[2] << 8);
        fragment = (h & 0x2000) !== 0; type = (h & 0x1000) ? 1 : 0; size = h & 0x3ff;
      }
      const total = 3 + size + 1;
      if (size < 3 || size > 1000) { this.buf.shift(); continue; }
      if (this.buf.length < total) break;
      const frame = this.buf.slice(0, total);
      const body = frame.slice(3, 3 + size); // id + payload + crc(lo,hi)
      const id = body[0];
      const payload = body.slice(1, -2);
      const crcGot = body[size - 2] | (body[size - 1] << 8);
      if (frame[total - 1] !== eom || crc16([id, ...payload]) !== crcGot) { this.buf.shift(); continue; }
      this.buf.splice(0, total);
      msgs.push({ id, type, fragment, payload: Uint8Array.from(payload) });
    }
    return msgs;
  }
}

export const PLACEMENT = { 0: 'Disconnected', 1: 'Wearing', 2: 'Not wearing', 3: 'In case', 4: 'Case closed' };
export const NOISE_MODE = { 0: 'Off', 1: 'ANC', 2: 'Ambient', 3: 'Adaptive' };
export const EQ_PRESETS = ['Normal', 'Bass boost', 'Soft', 'Dynamic', 'Clear', 'Treble boost'];

// Device color ids from the extended status, named like the renders in img/buds (DeviceIds in GalaxyBudsClient).
// Unreleased colors (BudsPlusOlympic, Buds2Yellow) and the unknown ids have no render and are left out.
export const DEVICE_COLORS = {
  258: 'BudsPlusBlue', 259: 'BudsPlusPink', 260: 'BudsPlusBlack', 261: 'BudsPlusWhite', 262: 'BudsPlusThomBrown',
  263: 'BudsPlusRed', 264: 'BudsPlusDeepBlue', 266: 'BudsPlusPurple',
  278: 'BudsLiveBlack', 279: 'BudsLiveWhite', 280: 'BudsLiveBronze', 281: 'BudsLiveRed', 282: 'BudsLiveBlue',
  283: 'BudsLiveThomBrown', 284: 'BudsLiveGrey',
  298: 'BudsProBlack', 299: 'BudsProSilver', 300: 'BudsProViolet', 301: 'BudsProWhite',
  313: 'Buds2White', 314: 'Buds2Black', 316: 'Buds2Green', 317: 'Buds2Violet', 318: 'Buds2ThomBrown',
  319: 'Buds2MaisonKitsune', 320: 'Buds2AbsoluteBlack', 321: 'Buds2Grey',
  322: 'BudsCoreOnyx', 323: 'BudsCoreWhite',
  325: 'Buds2ProGrey' /* id without a name; the official app shows it as grey */, 326: 'Buds2ProGrey', 327: 'Buds2ProWhite', 328: 'Buds2ProViolet',
  330: 'BudsFeGraphite', 331: 'BudsFeWhite',
  333: 'Buds3Silver', 334: 'Buds3White', 340: 'Buds3ProSilver', 341: 'Buds3ProWhite',
  347: 'Buds3FeSilver', 348: 'Buds3FeWhite',
  355: 'Buds4Black', 356: 'Buds4White', 359: 'Buds4ProBlack', 360: 'Buds4ProWhite', 361: 'Buds4ProApricot',
};

// Models whose STATUS_UPDATED carries charging flags (Features.ChargingState: Buds2 and newer).
const CHARGING_STATE = new Set(['Buds2', 'Buds2Pro', 'BudsFe', 'BudsCore', 'Buds3', 'Buds3Pro', 'Buds3Fe', 'Buds4', 'Buds4Pro']);

// Firmware build prefixes (ModelMetadata.BuildPrefix in GalaxyBudsClient)
const BUILD_PREFIX = { Buds: 'R170', BudsPlus: 'R175', BudsLive: 'R180', BudsPro: 'R190', Buds2: 'R177', Buds2Pro: 'R510',
  BudsFe: 'R400N', BudsCore: 'R410', Buds3: 'R530', Buds3Pro: 'R630', Buds3Fe: 'R420', Buds4: 'R540', Buds4Pro: 'R640' };
const SW_MONTH = 'ABCDEFGHIJKL', SW_YEAR = 'OPQRSTUVWXYZ', SW_REL = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const PACKED_VERSION = new Set(['BudsPlus', 'BudsLive', 'BudsPro', 'Buds2', 'Buds2Pro', 'BudsFe', 'BudsCore']);
const hexByte = (b) => b.toString(16).toUpperCase();

// Hardware, firmware and touch firmware versions from DEBUG_GET_ALL_DATA (DebugGetAllDataDecoder in GalaxyBudsClient).
// Buds3 and newer send the firmware as a 20-byte ASCII string; older models pack it into 3 bytes.
export function parseAllData(modelKey, p) {
  const legacy = modelKey === 'Buds', hwAt = legacy ? 0 : 1, swAt = hwAt + 1;
  const hw = `rev${hexByte(p[hwAt] >> 4)}.${hexByte(p[hwAt] & 15)}`;
  let sw, swLen = 3;
  if (legacy || PACKED_VERSION.has(modelKey)) {
    const v = p[swAt], ym = p[swAt + 1], rel = p[swAt + 2];
    const variant = legacy ? (['E', 'U'][v] ?? '?') : (v & 1 ? 'U' : 'E');
    const relStr = legacy ? (rel <= 15 ? hexByte(rel) : SW_REL[rel - 16]) : SW_REL[rel];
    sw = `${BUILD_PREFIX[modelKey]}XX${variant}0A${SW_YEAR[ym >> 4] ?? '?'}${SW_MONTH[ym & 15] ?? '?'}${relStr ?? '?'}`;
  } else {
    swLen = 20;
    sw = String.fromCharCode(...p.slice(swAt, swAt + 20).filter((b) => b >= 32 && b < 127));
  }
  const touch = p[swAt + swLen];
  const out = { hwVersion: hw, fwVersion: sw, ...(touch != null && { touchVersion: `0x${hexByte(touch)}` }) };
  // Battery sensors. Buds (2019): little-endian doubles; newer: int16 with a scale, after the version block.
  const dv = new DataView(Uint8Array.from(p).buffer);
  try {
    if (legacy) {
      Object.assign(out, { tempL: dv.getFloat64(33, true), tempR: dv.getFloat64(41, true), voltL: dv.getFloat64(57, true),
        voltR: dv.getFloat64(81, true), currentL: dv.getFloat64(65, true), currentR: dv.getFloat64(89, true) });
    } else {
      const o = swLen;
      Object.assign(out, { tempL: dv.getInt16(o + 35, true) * 0.1, tempR: dv.getInt16(o + 37, true) * 0.1,
        voltL: dv.getInt16(o + 41, true) * 0.01, voltR: dv.getInt16(o + 47, true) * 0.01,
        currentL: dv.getInt16(o + 43, true) * -0.1, currentR: dv.getInt16(o + 49, true) * -0.1 });
    }
  } catch { /* short payload: versions only */ }
  return out;
}

// Fields after the colour block of the extended status (Buds Pro and newer, not Buds Live). Offsets as in
// ExtendedStatusUpdateDecoder.cs; the Buds Pro and Buds2 gained them in later protocol revisions.
function parseExtendedTail(m, p) {
  const t = {}, rev = p[0];
  if (m === 'Buds' || m === 'BudsPlus' || m === 'BudsLive') return t;
  if (p.length > 24) t.ancHigh = p[24] === 1;
  // touch and hold noise cycle of the right earbud (p[21]); older models: Off=1, Ambient=2, ANC=4
  if (p.length > 21) {
    const b = p[21];
    t.noiseCycle = MODELS[m].adaptive ? b & 15 : (b & 1 ? 4 : 0) | (b & 2 ? 1 : 0) | (b & 4 ? 8 : 0);
  }
  const at = (o, f) => { if (p.length > o) f(p[o]); };
  const amb = (o) => { t.ambientCustom = { on: p[o] === 1, l: p[o + 1] >> 4, r: p[o + 1] & 15, tone: p[o + 2] }; };
  if (m === 'BudsPro') {
    at(26, (v) => (t.detectConversations = v === 1));
    at(27, (v) => (t.detectDuration = v > 2 ? 1 : v));
    if (rev < 3) at(22, (v) => (t.extraLoud = v === 1));
    if (rev >= 5) at(29, (v) => (t.stereoBalance = v));
    if (rev >= 7 && p.length > 31) t.doubleTapVolume = p[31] === 1;
    if (rev >= 8 && p.length > 35) { t.ncOneEarbud = p[32] === 1; amb(33); }
    if (rev >= 9) at(36, (v) => (t.sidetone = v === 1));
  } else if (m === 'Buds2') {
    at(25, (v) => (t.stereoBalance = v));
    if (rev >= 3 && p.length > 28) t.ncOneEarbud = p[28] === 1;
    if (rev >= 5 && p.length > 32) { amb(29); t.doubleTapVolume = p[32] === 1; }
    if (rev >= 6) at(33, (v) => (t.sidetone = v === 1));
  } else if (p.length > 33) {
    t.stereoBalance = p[25];
    t.detectConversations = p[26] === 1; t.detectDuration = p[27] > 2 ? 1 : p[27];
    t.ncOneEarbud = p[28] === 1; amb(29); t.doubleTapVolume = p[32] === 1; t.sidetone = p[33] === 1;
    if (m === 'Buds2Pro' && rev >= 13) at(45, (v) => (t.extraLoud = v === 1));
    if (m === 'Buds3Pro') at(44, (v) => (t.extraLoud = v === 1));
    if (m === 'Buds4' || m === 'Buds4Pro') {
      at(49, (v) => (t.adaptiveEq = v === 1)); at(50, (v) => (t.adaptiveVolume = v === 1)); at(52, (v) => (t.sirenDetect = v === 1));
    }
  }
  return t;
}

// Decode the subset of fields we show. Mirrors StatusUpdateDecoder / ExtendedStatusUpdateDecoder.
export function parseStatus(modelKey, id, p) {
  const s = {};
  const legacyWear = (w) => ({ 0: ['Not wearing', 'Not wearing'], 1: ['Wearing', 'Not wearing'], 16: ['Not wearing', 'Wearing'], 17: ['Wearing', 'Wearing'] }[w] ?? ['?', '?']);
  if (id === MsgId.STATUS_UPDATED) {
    if (modelKey === 'Buds') {
      Object.assign(s, { batteryL: p[1], batteryR: p[2], coupled: !!p[3] });
      [s.placementL, s.placementR] = legacyWear(p[5]);
    } else {
      Object.assign(s, { revision: p[0], batteryL: p[1], batteryR: p[2], coupled: !!p[3],
        placementL: PLACEMENT[p[5] >> 4], placementR: PLACEMENT[p[5] & 15], batteryCase: p[6] });
      if (CHARGING_STATE.has(modelKey) && p.length > 7) { s.chargingL = !!(p[7] & 16); s.chargingR = !!(p[7] & 4); s.chargingCase = !!(p[7] & 1); }
    }
  } else if (id === MsgId.EXTENDED_STATUS_UPDATED) {
    Object.assign(s, { revision: p[0], batteryL: p[2], batteryR: p[3], coupled: !!p[4] });
    if (modelKey === 'Buds') {
      [s.placementL, s.placementR] = legacyWear(p[6]);
      s.ambient = !!p[7]; s.ambientVolume = p[9];
      s.eq = p[10] ? Math.max(0, p[11] - 5 + 1) : 0;
      s.touchLock = !!p[12];
    } else {
      s.placementL = PLACEMENT[p[6] >> 4]; s.placementR = PLACEMENT[p[6] & 15]; s.batteryCase = p[7];
      if (modelKey === 'BudsPlus') {
        s.ambient = !!p[8]; s.ambientVolume = p[9]; s.eq = p[11]; s.touchLock = !!p[12];
        s.gameMode = p[10] === 1; s.doubleTapVolume = p[14] === 1;
        if (s.revision >= 8 && p.length > 19) s.sidetone = p[19] === 1;
        if (s.revision >= 9 && p.length > 20) s.extraLoud = p[20] === 1;
      } else {
        s.eq = p[9];
        if (MODELS[modelKey].lock === 'simple') s.touchLock = p[10] === 1;
        else if (MODELS[modelKey].lock) s.touchLock = !(p[10] & 0x80); // bit7 = touch enabled
        if (modelKey === 'BudsLive') s.noiseMode = p[12] === 1 ? 1 : 0;
        else s.noiseMode = p[12];
        s.gameMode = p[8] === 1;
        const lk = MODELS[modelKey].lock;
        if (lk === 'advanced' || lk === 'advancedCalls') {
          const b = p[10];
          s.gestures = { tap: !!(b & 8), dbl: !!(b & 4), triple: !!(b & 2), hold: !!(b & 1) };
          if (lk === 'advancedCalls') Object.assign(s.gestures, { dblCall: !!(b & 16), holdCall: !!(b & 32) });
        }
        if (modelKey === 'BudsLive' && s.revision >= 7 && p.length > 22) s.stereoBalance = p[22];
        Object.assign(s, parseExtendedTail(modelKey, p));
      }
      // Color of each bud: int16 LE at 15/17 (Buds+) or 14/16 (Buds Live and newer). Like GalaxyBudsClient, use the
      // right bud's when both are connected (falling back to the left), else the bud the phone is connected through.
      const at = modelKey === 'BudsPlus' ? 15 : 14;
      if (p.length >= at + 4) {
        const colorL = p[at] | (p[at + 1] << 8), colorR = p[at + 2] | (p[at + 3] << 8);
        const id = s.coupled ? (colorR || colorL) : p[5] === 0 ? colorR : colorL; // p[5]: main connection, 1 = left, 0 = right
        if (DEVICE_COLORS[id]) s.deviceColor = DEVICE_COLORS[id];
      }
    }
  } else if (id === MsgId.DEBUG_GET_ALL_DATA) {
    Object.assign(s, parseAllData(modelKey, p));
  } else if (id === MsgId.DEBUG_SERIAL_NUMBER && p.length >= 22) {
    const ascii = (a) => String.fromCharCode(...a.filter((b) => b >= 32 && b < 127)).trim();
    s.serialL = ascii(p.slice(0, 11)); s.serialR = ascii(p.slice(11, 22));
  } else if (id === MsgId.CHECK_THE_FIT_OF_EARBUDS_RESULT && p.length >= 2) {
    s.fitL = p[0]; s.fitR = p[1]; // 0 bad, 1 good, 2 test failed
  } else if (id === MsgId.SELF_TEST && p.length >= 4) {
    const bits = (p[0] | (p[1] << 8) | (p[2] << 16) | (p[3] << 24)) >>> 0;
    s.selfTest = SELF_TEST_CHECKS.map((name, i) => [name, !(bits & (2 ** i))]);
  } else if (id === MsgId.SOC_BATTERY_CYCLE && p.length >= 16) {
    // two big-endian int64 values (left, right) in 1/10000 cycles
    const be = (o) => p.slice(o, o + 8).reduce((a, b) => a * 256 + b, 0);
    s.cyclesL = Math.floor(be(0) / 10000); s.cyclesR = Math.floor(be(8) / 10000);
  } else if (id === MsgId.GET_FMM_CONFIG && p.length >= 2) {
    s.fmm = parseFmmConfig(p);
  } else if (id === MsgId.SET_FMM_CONFIG) {
    s.fmmWriteResult = p.length ? p[0] : 0xff; // 0 = written
  } else if (id === MsgId.MULTIPOINT_INFO && p.length >= 5) {
    // MultipointInfoDecoder: revision, supported, state (1 = one device), audio focus (1 = background), streaming mask
    s.multipoint = { supported: p[1] === 1, devices: p[2] === 1 ? 1 : 2, background: p[3] === 1, streaming: p[4] };
  } else if (id === MsgId.NOISE_CONTROLS_UPDATE) {
    s.noiseMode = p[0];
  } else if (id === MsgId.AMBIENT_MODE_UPDATED) {
    s.ambient = p[0] === 1;
  } else if (id === MsgId.NOISE_REDUCTION_MODE_UPDATE) {
    s.noiseMode = p[0] === 1 ? 1 : 0;
  }
  return s;
}

// High-level command builders → [id, payload]
export const Cmd = {
  managerInfo: () => [MsgId.MANAGER_INFO, [1, 1 /* Samsung */, 34 /* Android SDK */]],
  requestAll: () => [MsgId.DEBUG_GET_ALL_DATA, []],
  requestSerial: () => [MsgId.DEBUG_SERIAL_NUMBER, []],
  noiseMode: (m, mode) => {
    const k = MODELS[m].noise;
    if (k === 'modes') return [MsgId.NOISE_CONTROLS, [mode]];
    if (k === 'ambient') return [MsgId.SET_AMBIENT_MODE, [mode === 2 ? 1 : 0]];
    return [MsgId.SET_NOISE_REDUCTION, [mode === 1 ? 1 : 0]];
  },
  ambientVolume: (v) => [MsgId.AMBIENT_VOLUME, [v]],
  ancLevelHigh: (on) => [MsgId.NOISE_REDUCTION_LEVEL, [on ? 1 : 0]],
  equalizer: (m, preset /* 0 = Normal, 1..5 */) =>
    m === 'Buds' ? [MsgId.EQUALIZER, [preset ? 1 : 0, preset ? preset - 1 + 5 : 5]] : [MsgId.EQUALIZER, [preset]],
  // g: which gestures stay on when touch is enabled (advanced lock models); all on by default
  touchLock: (m, locked, g = {}) => {
    const k = MODELS[m].lock;
    if (k === 'simple') return [MsgId.LOCK_TOUCHPAD, [locked ? 1 : 0]];
    const on = (x) => (g[x] === false ? 0 : 1);
    // [touch enabled, tap, double tap, triple tap, hold, (double tap in call, hold in call)]
    const p = [locked ? 0 : 1, on('tap'), on('dbl'), on('triple'), on('hold')];
    if (k === 'advancedCalls') p.push(on('dblCall'), on('holdCall'));
    return [MsgId.LOCK_TOUCHPAD, p];
  },
  touchHold: (l, r) => [MsgId.SET_TOUCHPAD_OPTION, [l, r]],
  findStart: () => [MsgId.FIND_MY_EARBUDS_START, []],
  findStop: () => [MsgId.FIND_MY_EARBUDS_STOP, []],
  mute: (l, r) => [MsgId.MUTE_EARBUD, [l ? 1 : 0, r ? 1 : 0]],
  detectConversations: (on) => [MsgId.SET_DETECT_CONVERSATIONS, [on ? 1 : 0]],
  autoPause: (on) => [MsgId.PAUSE_MEDIA_WHEN_ONE_BUD_REMOVED, [on ? 1 : 0]],
  doubleTapVolume: (on) => [MsgId.OUTSIDE_DOUBLE_TAP, [on ? 1 : 0]],
  gameMode: (on) => [MsgId.ADJUST_SOUND_SYNC, [on ? 1 : 0]],
  ncOneEarbud: (on) => [MsgId.SET_ANC_WITH_ONE_EARBUD, [on ? 1 : 0]],
  ambientCustom: ({ on, l, r, tone }) => [MsgId.CUSTOMIZE_AMBIENT_SOUND, [on ? 1 : 0, l, r, tone]],
  fitTest: (on) => [MsgId.CHECK_THE_FIT_OF_EARBUDS, [on ? 1 : 0]],
  // [band count, gains -10..+10 as signed bytes]; only heard while EQUALIZER is set to EQ_CUSTOM
  customEqBands: (bands) => [MsgId.CUSTOM_EQUALIZE_SEND, [bands.length, ...bands.map((g) => g & 0xff)]],
  extraLoud: (on) => [MsgId.EXTRA_HIGH_AMBIENT, [on ? 1 : 0]],
  sidetone: (on) => [MsgId.SET_SIDETONE, [on ? 1 : 0]],
  stereoBalance: (v /* 0 left .. 16 centre .. 32 right */) => [MsgId.SET_HEARING_ENHANCEMENTS, [v]],
  detectDuration: (i /* 0: 5 s, 1: 10 s, 2: 15 s */) => [MsgId.SET_DETECT_CONVERSATIONS_DURATION, [i]],
  // same cycle on both sides. Buds3 and newer take one bitmask byte per side, older ones [ANC, Ambient, Off] per side.
  noiseCycle: (m, mask) => {
    if (MODELS[m].adaptive) return [MsgId.SET_TOUCH_AND_HOLD_NOISE_CONTROLS, [mask, mask]];
    const side = [mask & 8 ? 1 : 0, mask & 1 ? 1 : 0, mask & 4 ? 1 : 0];
    return [MsgId.SET_TOUCH_AND_HOLD_NOISE_CONTROLS, [...side, ...side]];
  },
  adaptiveVolume: (on) => [MsgId.ADAPTIVE_EQ_VOLUME_CONTROL, [on ? 1 : 0]],
  adaptiveEq: (on) => [MsgId.ADAPTIVE_EQ_CONTROL, [on ? 1 : 0]],
  sirenDetect: (on) => [MsgId.UASC_SIREN_DETECT, [on ? 1 : 0]],
  selfTest: () => [MsgId.SELF_TEST, []],
  batteryCycles: () => [MsgId.SOC_BATTERY_CYCLE, []],
  getFmmConfig: () => [MsgId.GET_FMM_CONFIG, []],
  // sides: {left, right}, each a parsed side from parseFmmConfig or null to clear it
  setFmmConfig: (revision, sides) => [MsgId.SET_FMM_CONFIG, encodeFmmConfig(revision, sides)],
  seamless: (on) => [MsgId.SET_SEAMLESS_CONNECTION, [on ? 0 : 1]], // inverted on the wire
};

// ---------- Head tracking (Message/SpatialSensorManager.cs, Decoder/SpatialAudioDataDecoder.cs) ----------
// Models with a spatial sensor. Buds2 / Buds Live only with newer firmware.
export const HEAD_TRACKING = new Set(['BudsLive', 'BudsPro', 'Buds2', 'Buds2Pro', 'Buds3', 'Buds3Pro', 'Buds4', 'Buds4Pro']);
export const SpatialCtl = { Attach: 0, Detach: 1, AttachSuccess: 2, DetachSuccess: 3, KeepAlive: 4, QuerySensorSupported: 6,
  SpatialBufOn: 7, SpatialBufOff: 8, ManualGyrocalStart: 10, ManualGyrocalCancel: 11 };
export const SpatialEvt = { 32: 'GRV', 33: 'WearOn', 34: 'WearOff', 35: 'GyroCal', 36: 'SensorStuck', 37: 'SensorSupported',
  38: 'GyroBiasExistence', 39: 'ManualGyrocalReady', 40: 'ManualGyrocalNotReady', 41: 'GyroCalFail' };

const isBuds4 = (m) => m === 'Buds4' || m === 'Buds4Pro';
export const Spatial = {
  // Buds4 expects [360 audio, head tracking]; older models a single byte
  enable: (m, on) => [MsgId.SET_SPATIAL_AUDIO, isBuds4(m) ? [1, on ? 1 : 0] : [on ? 1 : 0]],
  control: (code) => [MsgId.SPATIAL_AUDIO_CONTROL, [code]],
};

const i16 = (p, o) => { const v = p[o] | (p[o + 1] << 8); return v & 0x8000 ? v - 0x10000 : v; };
// Returns {event, quat:[x,y,z,w]} for GRV, {event, bias:[..]} for gyro cal, etc.
export function parseSpatial(p) {
  const event = SpatialEvt[p[0]] ?? `Unknown(${p[0]})`;
  const d = p.subarray(1);
  if (p[0] === 32 && d.length >= 9)
    return { event, quat: [0, 2, 4, 6].map((o) => i16(d, o) / 10000), flag: d[8] === 0 };
  if (p[0] === 35 && d.length >= 6) return { event, bias: [i16(d, 0), i16(d, 2), i16(d, 4)] };
  return { event, raw: d };
}

export const hex = (a) => Array.from(a, (b) => b.toString(16).padStart(2, '0')).join(' ');

// ---------- Alternative (SMEP) channel: device name (SppAlternativeMessage.cs, RenamePageViewModel.cs) ----------
const altProp = (type, data) => [type & 0xff, type >> 8, data.length, ...data];
export const Alt = {
  // MDE_VERSION with asVer = 2, version only (MultipointPatcher.cs): TLV tag 04, type 03 (blob), length 4,
  // reserved 00 00, opcode 0B, asVer 02. The firmware drops a second audio host unless its asVer is 2 or 3.
  mdeVersion: () => [AltId.WRITE_PROPERTY, 0x04, 0x03, 0x04, 0x00, 0x00, 0x0b, 0x02],
  // frame payloads for MsgId.UNK_SPP_ALT
  readProperty: (prop) => [AltId.READ_PROPERTY, prop & 0xff, prop >> 8],
  writeName: (name) => {
    const bytes = [...new TextEncoder().encode(name)];
    const ts = Math.floor(Date.now() / 1000), t = [];
    for (let i = 0; i < 8; i++) t.push(Number((BigInt(ts) >> BigInt(8 * i)) & 0xffn));
    return [AltId.WRITE_PROPERTY, ...altProp(AltProp.CMD_PERSONALIZED_NAME_TIMESTAMP, [0, 0, ...t]),
      ...altProp(AltProp.CMD_PERSONALIZED_NAME_VALUE, [0, 0, ...bytes])];
  },
};
// Decode a READ_PROPERTY answer: payload after the inner id → {type, props: [{type, data}]}
export function parseAltRead(p) {
  const type = p[0] | (p[1] << 8), props = [];
  for (let i = 2; i + 3 <= p.length;) {
    const len = Math.min(p[i + 2], p.length - i - 3);
    props.push({ type: p[i] | (p[i + 1] << 8), data: p.slice(i + 3, i + 3 + len) });
    i += 3 + len;
  }
  return { type, props };
}

// asVer from a NOTIFY_PROPERTY state frame (payload after the inner id starts with 02 05 4C 0B), else null
export function parseAsVer(p) {
  return p.length >= 10 && p[0] === 0x02 && p[1] === 0x05 && p[2] === 0x4c && p[3] === 0x0b ? p[6] : null;
}

// ---------- SmartThings Find (GetFmmConfigDecoder.cs / SetFmmConfigEncoder.cs) ----------
// Per earbud: finding support, end-to-end flag, 16-byte secret key, maxN (int32), region, token, IV, serial number and,
// from revision 4, lost mode. From revision 3 the key and IV are stored XORed with 0xFD. Raw bytes are kept as arrays
// so that a backup writes back exactly what was read.
const xorFd = (a) => a.map((b) => b ^ 0xfd);
const isBlank = (a) => !a || a.every((b) => b === 0xff) || a.every((b) => b === 0);
function parseFmmSide(p, o, rev) {
  const take = (n) => { const a = Array.from(p.slice(o, o + n)); if (a.length < n) throw new RangeError('short'); o += n; return a; };
  const side = {};
  side.findingSupport = take(1)[0];
  side.e2e = take(1)[0];
  side.secretKey = rev < 3 ? take(16) : xorFd(take(16));
  const m = take(4); side.maxN = (m[0] | (m[1] << 8) | (m[2] << 16) | (m[3] << 24)) >>> 0;
  side.region = take(1)[0];
  side.tokenLen = take(1)[0];
  side.token = take(rev < 2 ? 26 : 31);
  if (rev >= 2) side.iv = rev < 3 ? take(16) : xorFd(take(16));
  side.sn = String.fromCharCode(...take(11).filter((b) => b >= 32 && b < 127)).trim();
  if (rev > 3) {
    side.lostMode = take(1)[0];
    side.lostPrefixLen = take(1)[0]; side.lostPrefix = take(42);
    side.lostLinkLen = take(1)[0]; side.lostLink = take(120);
  }
  side.linked = !isBlank(side.secretKey) || !isBlank(side.token.slice(0, Math.min(side.tokenLen, side.token.length))) || (side.iv && !isBlank(side.iv));
  return [side, o];
}
export function parseFmmConfig(p) {
  const rev = p[0], conn = p[1], out = { revision: rev, left: null, right: null };
  let o = 2;
  try {
    if (conn >> 4 === 1) [out.left, o] = parseFmmSide(p, o, rev);
    if ((conn & 15) === 1) [out.right, o] = parseFmmSide(p, o, rev);
  } catch { /* a short answer: keep what was read */ }
  return out;
}
function encodeFmmSide(rev, d) {
  const ff = (n) => Array(n).fill(0xff);
  const fit = (a, n) => [...(a ?? []).slice(0, n), ...ff(Math.max(0, n - (a?.length ?? 0)))];
  const out = [d ? d.findingSupport : 0xff, d ? d.e2e : 0xff];
  const key = d ? fit(d.secretKey, 16) : ff(16);
  out.push(...(rev < 3 ? key : xorFd(key)));
  const n = d ? d.maxN : 0; out.push(n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff);
  out.push(d ? d.region : 0xff);
  if (rev < 2) { out.push(d ? d.tokenLen : 26, ...fit(d?.token, 26)); return out; }
  out.push(d ? d.tokenLen : 0xff, ...fit(d?.token, 31));
  const iv = d?.iv ? fit(d.iv, 16) : ff(16);
  if (rev < 3) { out.push(...iv); return out; }
  out.push(...xorFd(iv));
  if (rev > 3) {
    out.push(d?.lostMode ?? 0xff, d?.lostPrefixLen ?? 0xff, ...fit(d?.lostPrefix, 42), d?.lostLinkLen ?? 0xff, ...fit(d?.lostLink, 120));
  }
  return out;
}
// Like GalaxyBudsClient, no serial number is written: [revision, update flags (left << 4 | right), left, right]
export function encodeFmmConfig(rev, { left, right, updateLeft = true, updateRight = true }) {
  const out = [rev, ((updateLeft ? 1 : 0) << 4) | (updateRight ? 1 : 0)];
  if (updateLeft) out.push(...encodeFmmSide(rev, left));
  if (updateRight) out.push(...encodeFmmSide(rev, right));
  return out;
}
