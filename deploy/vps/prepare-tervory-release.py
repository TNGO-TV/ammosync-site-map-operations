"""Add host-controlled write/readiness hooks only to the NEW runtime checkout."""
from pathlib import Path
import sys

release = Path(sys.argv[1]).resolve(strict=True)
if release != Path('/srv/ammosync/workspaces/tervory-vps-runtime'):
    raise SystemExit('Only the separate runtime checkout may be patched')
path = release / 'adapters/linux/http-server.mjs'
source = path.read_text()
replacements = [
    ('maxActiveRequests = 4 } = {})', 'maxActiveRequests = 4, authorizeMutation, runtimeHealth } = {})'),
    ('authorize: apiAuthorization(token, runtime.actor),', '''authorize: async request => {
      const actor = await apiAuthorization(token, runtime.actor)(request);
      if (request.method !== "GET" && authorizeMutation) await authorizeMutation(request);
      return actor;
    },'''),
    ('const response = await handler(request);', '''let response = await handler(request);
      if (response.ok && request.method === "GET" && new URL(request.url).pathname === "/v1/health" && runtimeHealth) {
        response = Response.json(await runtimeHealth(), { headers: response.headers });
      }'''),
]
for before, after in replacements:
    if source.count(before) != 1:
        raise SystemExit('Unexpected engine source; refusing to patch')
    source = source.replace(before, after)
path.write_text(source)
print('Patched only the separate Tervory runtime HTTP host')
