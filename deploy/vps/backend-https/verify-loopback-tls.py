#!/usr/bin/env python3
"""Bounded HTTPS acceptance against the real read-only Tervory candidate."""
from datetime import datetime, timezone
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import socket
import ssl
import subprocess
import tempfile
import time

ROOT = Path('/srv/ammosync/runtime/migration-20260908/backend-https')
PREP = Path('/tmp/tervory-backend-https-prep')

def main():
    os.umask(0o077)
    env_values = {}
    for line in (ROOT.parent / 'candidate.env').read_text().splitlines():
        if line and not line.startswith('#'):
            key, value = line.split('=', 1)
            env_values[key] = value.strip('"\'')
    token = env_values['TERVORY_API_TOKEN']
    if not re.fullmatch(r'[A-Za-z0-9_-]{43,128}', token):
        raise RuntimeError('Private API token format invalid')
    if env_values['TERVORY_API_PORT'] != '8808':
        raise RuntimeError('Expected candidate upstream port')
    with tempfile.TemporaryDirectory(prefix='tervory-loopback-tls-') as temporary:
        directory = Path(temporary)
        cert = directory / 'cert.pem'
        key = directory / 'key.pem'
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
            '-keyout', str(key), '-out', str(cert), '-days', '1', '-subj', '/CN=127.0.0.1',
            '-addext', 'subjectAltName=IP:127.0.0.1'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        production = (PREP / 'Caddyfile').read_text()
        config_text = production.replace('unix//srv/ammosync/runtime/migration-20260908/backend-https/state/admin.sock',
            'unix/' + str(directory / 'admin.sock'))
        config_text = config_text.replace('acme_ca https://acme-v02.api.letsencrypt.org/directory', 'auto_https off')
        config_text = config_text.replace('https://tervory-api.ammosync.co.za {',
            'https://127.0.0.1:18443 {\n\tbind 127.0.0.1\n\ttls ' + str(cert) + ' ' + str(key))
        config = directory / 'Caddyfile'
        config.write_text(config_text)
        environment = {**os.environ, 'XDG_DATA_HOME': str(directory / 'data'), 'XDG_CONFIG_HOME': str(directory / 'config')}
        caddy = str(ROOT / 'bin/caddy')
        subprocess.run([caddy, 'validate', '--config', str(config), '--adapter', 'caddyfile'], env=environment,
            check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        # Adapt production without provisioning or issuing any public certificate.
        adapted = json.loads(subprocess.check_output([caddy, 'adapt', '--config', str(PREP / 'Caddyfile'),
            '--adapter', 'caddyfile'], env=environment, stderr=subprocess.PIPE))
        if adapted['admin']['listen'] != 'unix//srv/ammosync/runtime/migration-20260908/backend-https/state/admin.sock':
            raise RuntimeError('Unexpected admin endpoint')
        if adapted['apps']['http']['servers']['srv0']['listen'] != [':443']:
            raise RuntimeError('Unexpected production HTTPS listener')
        log = directory / 'caddy.log'
        statuses = {}
        context = ssl.create_default_context(cafile=str(cert))
        def request(name, method='GET', path='/v1/health', authenticated=False, origin=False):
            headers = {'Authorization': 'Bearer ' + token} if authenticated else {}
            if origin:
                headers['Origin'] = 'https://example.invalid'
            connection = http.client.HTTPSConnection('127.0.0.1', 18443, timeout=5, context=context)
            try:
                connection.request(method, path, body=b'{}' if method == 'POST' else None, headers=headers)
                response = connection.getresponse()
                payload = response.read(65536)
                statuses[name] = response.status
                return response.status, payload
            finally:
                connection.close()
        with log.open('wb') as output:
            process = subprocess.Popen([caddy, 'run', '--config', str(config), '--adapter', 'caddyfile'],
                env=environment, stdout=output, stderr=output)
            try:
                for attempt in range(50):
                    if process.poll() is not None:
                        raise RuntimeError('Loopback Caddy exited unexpectedly')
                    try:
                        with socket.create_connection(('127.0.0.1', 18443), timeout=0.1):
                            break
                    except OSError:
                        time.sleep(0.1)
                else:
                    raise RuntimeError('Loopback Caddy did not become ready')
                assert request('unauthenticated')[0] == 401
                code, payload = request('authenticatedHealth', authenticated=True)
                health = json.loads(payload)
                assert code == 200 and health['status'] == 'STANDBY' and health['writerActive'] is False
                assert request('authenticatedWrite', method='POST', path='/v1/source-files', authenticated=True)[0] == 503
                assert request('browserOrigin', authenticated=True, origin=True)[0] == 403
                assert request('unmappedRoute', path='/')[0] == 404
                subprocess.run([caddy, 'reload', '--config', str(config), '--adapter', 'caddyfile',
                    '--address', 'unix/' + str(directory / 'admin.sock'), '--force'], env=environment,
                    check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                assert request('healthAfterReload', authenticated=True)[0] == 200
            finally:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)
        if token.encode() in log.read_bytes():
            raise RuntimeError('API token appeared in proxy logs')
        try:
            connection = socket.create_connection(('127.0.0.1', 18443), timeout=0.2)
        except OSError:
            stopped = True
        else:
            connection.close()
            raise RuntimeError('Loopback listener remained active')
        receipt = {'schema': 'tervory-loopback-https-acceptance-v1', 'completedAt': datetime.now(timezone.utc).isoformat(),
            'hostname': socket.gethostname(), 'tlsCertificateVerified': True, 'certificateKind': 'temporary self-signed loopback-only test certificate',
            'statuses': statuses, 'health': health, 'configurationAdapted': True, 'loopbackConfigurationValidated': True,
            'reloadPassed': True, 'listenerStopped': stopped, 'tokenLogged': False,
            'productionConfigSha256': hashlib.sha256(production.encode()).hexdigest(),
            'publicListenerStarted': False, 'publicCertificateIssued': False, 'dnsChanged': False,
            'writerActivated': False, 'productionCertificateRenewal': 'Caddy automatic ACME renewal, pending real public commissioning'}
        (ROOT / 'receipts/loopback-tls.json').write_text(json.dumps(receipt, indent=2) + '\n')
        (PREP / 'loopback-tls.json').write_text(json.dumps(receipt, indent=2) + '\n')
        print(json.dumps(receipt))

if __name__ == '__main__':
    main()
