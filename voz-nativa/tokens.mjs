// tokens.mjs <canal> <cuántos>: entradas para la gente de prueba en el LiveKit de este mismo PC
import { AccessToken } from 'livekit-server-sdk';
for (let i = 1; i <= +process.argv[3]; i++) {
  const t = new AccessToken('devkey', 'secret', { identity: `prueba${i}` });
  t.addGrant({ roomJoin: true, room: process.argv[2] });
  console.log(await t.toJwt());
}
