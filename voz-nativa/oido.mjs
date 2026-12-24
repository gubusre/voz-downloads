// oido.mjs <canal> <sala de leaders>: qué se oye en cada sitio de lo que dice jefe, en dB medios durante 4 s
import { Room, RoomEvent, AudioStream, dispose } from '@livekit/rtc-node';
import { AccessToken } from 'livekit-server-sdk';
const oye = async (sala, identity) => {
  const at = new AccessToken('devkey', 'secret', { identity }); at.addGrant({ room: sala, roomJoin: true });
  const m = { s: 0, n: 0 }; const r = new Room();
  r.on(RoomEvent.TrackSubscribed, async (t, _p, p) => {
    if (p.identity !== 'jefe') return;
    for await (const f of new AudioStream(t, { sampleRate: 16000, numChannels: 1, frameSizeMs: 20 })) if (m.on) { for (const v of f.data) m.s += (v / 32768) ** 2; m.n += f.data.length; }
  });
  await r.connect('ws://127.0.0.1:7880', await at.toJwt(), { autoSubscribe: true });
  m.r = r; return m;
};
const a = await oye(process.argv[2], 'prueba5'), b = await oye(process.argv[3], 'prueba2');
await new Promise((ok) => setTimeout(ok, 1500));
a.on = b.on = true;
await new Promise((ok) => setTimeout(ok, 4000));
const db = (m) => Math.round(10 * Math.log10(m.s / Math.max(1, m.n) + 1e-10));
console.log(JSON.stringify({ canal: db(a), leaders: db(b) }));
await Promise.all([a.r.disconnect(), b.r.disconnect()]); // si no, tarda en irse y suena el pitido de salida en otra medida
process.exit(0);
