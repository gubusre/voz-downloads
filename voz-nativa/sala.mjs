// sala.mjs <mic|gente|poke> <canal>: mira el canal desde el LiveKit de este mismo PC, o manda un poke como lo haría el servidor
import { RoomServiceClient, DataPacket_Kind } from 'livekit-server-sdk';
const [, , orden, canal] = process.argv;
const rooms = new RoomServiceClient('http://127.0.0.1:7880', 'devkey', 'secret');
const gente = await rooms.listParticipants(canal).catch(() => []);
if (orden === 'gente') console.log(gente.map((p) => p.identity).join(' '));
if (orden === 'mic') { const t = gente.find((p) => p.identity === 'jefe')?.tracks[0]; console.log(!t ? 'sin micro' : t.muted ? 'silenciado' : 'abierto'); }
if (orden === 'poke') await rooms.sendData(canal, new TextEncoder().encode(JSON.stringify({ type: 'poke', from: 'prueba1', message: 'hola' })), DataPacket_Kind.RELIABLE, { topic: 'voz' });
if (orden === 'echar') await rooms.removeParticipant(canal, 'jefe');
