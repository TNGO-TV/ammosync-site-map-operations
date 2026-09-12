// Read-only real engine candidate. Switching writers requires a reviewed final
// delta and a different, explicitly activated service configuration.
import { pathToFileURL } from 'node:url';
const release = process.env.TERVORY_RELEASE;
if (release !== '/srv/ammosync/workspaces/tervory-vps-runtime') throw new Error('Unexpected engine release');
const { openTervoryWorkerRuntime } = await import(pathToFileURL(release + '/adapters/linux/runtime.mjs'));
const { startTervoryApiServer } = await import(pathToFileURL(release + '/adapters/linux/http-server.mjs'));
const { TervoryHttpError } = await import(pathToFileURL(release + '/engine/error.ts'));
const runtime = await openTervoryWorkerRuntime();
const api = await startTervoryApiServer(runtime, {
  token: process.env.TERVORY_API_TOKEN, port: Number(process.env.TERVORY_API_PORT),
  authorizeMutation: async () => { throw new TervoryHttpError(503, 'VPS_WRITER_NOT_ACTIVATED', 'The VPS candidate is read-only pending the verified writer cutover.'); },
  runtimeHealth: async () => ({ status: 'STANDBY', database: 'READY', engine: 'TERVORY',
    writeAuthority: 'CLOUD', writerActive: false, finalCloudDeltaVerified: false }),
});
process.stdout.write(JSON.stringify({ type: 'STANDBY_API_LISTENING', origin: api.origin }) + '\n');
let stopping = false;
async function stop() { if (stopping) return; stopping = true; await api.close(); await runtime.close(); }
process.on('SIGTERM', stop); process.on('SIGINT', stop);
