// Bytes on the wire. Positions, voice, notes and faces are binary; everything rare is JSON.
export const T = { STATE: 1, AUDIO: 2, NOTE: 3, FACE: 4 };
export const SLEN = 18,
  BEAR_ID = 65535;
const i8 = v => Math.max(-127, Math.min(127, Math.round(v))),
  u8 = v => Math.max(0, Math.min(255, Math.round(v))),
  i16 = v => Math.max(-32767, Math.min(32767, Math.round(v)));

/** s: {t, x, z, yaw, sp, mode, roast, mallow, torch, live, cam, seat, hold, pitch, look, toast} */
export function putState(d, o, s) {
  d.setUint32(o, s.t >>> 0, true);
  d.setInt16(o + 4, i16(s.x * 500), true);
  d.setInt16(o + 6, i16(s.z * 500), true);
  d.setInt16(o + 8, i16(s.yaw * 5000), true);
  d.setUint8(o + 10, u8(s.sp * 40));
  d.setUint8(o + 11, (s.mode & 7) | (s.roast ? 8 : 0) | (s.mallow ? 16 : 0) | (s.live ? 32 : 0) | (s.cam ? 64 : 0));
  d.setUint8(o + 12, (s.seat ?? -1) + 1);
  d.setUint8(o + 13, s.hold | 0);
  d.setInt8(o + 14, i8((s.pitch || 0) * 80));
  d.setInt8(o + 15, i8((s.look || 0) * 40));
  d.setUint8(o + 16, u8((s.toast || 0) * 190));
  d.setUint8(o + 17, 0);
}
export function getState(d, o) {
  const f = d.getUint8(o + 11);
  return {
    t: d.getUint32(o, true),
    x: d.getInt16(o + 4, true) / 500,
    z: d.getInt16(o + 6, true) / 500,
    yaw: d.getInt16(o + 8, true) / 5000,
    sp: d.getUint8(o + 10) / 40,
    mode: f & 7,
    roast: !!(f & 8),
    mallow: !!(f & 16),
    live: !!(f & 32),
    cam: !!(f & 64),
    seat: d.getUint8(o + 12) - 1,
    hold: d.getUint8(o + 13),
    pitch: d.getInt8(o + 14) / 80,
    look: d.getInt8(o + 15) / 40,
    toast: d.getUint8(o + 16) / 190,
  };
}
// voice frame from a client:  [2][seq u16][codec u8][level u8] payload      from the server: [2][id u16][seq u16][codec u8][level u8] payload
export const AUDIO_HEAD = 5,
  CODEC = { opus: 0, adpcm: 1, MUSIC: 128 };
