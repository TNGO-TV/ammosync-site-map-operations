"""Complete private R2 inventory/download, including objects absent from D1 ledgers."""
import hashlib
import json
from pathlib import Path
from delta_capture import canonical, file_hash, private_open, references, write_json


def inventory(guard):
    objects, cursors, cursor = {}, set(), None
    for _ in range(10000):
        page = guard.get(action='bucket-list', **({'cursor': cursor} if cursor else {}))
        if type(page.get('truncated')) is not bool or not isinstance(page.get('objects'), list):
            raise ValueError('Malformed R2 inventory page')
        for item in page['objects']:
            key = item.get('key')
            if not isinstance(key, str) or not key or key in objects or type(item.get('size')) is not int or item['size'] < 0 or not item.get('version'):
                raise ValueError('Invalid or duplicate R2 inventory object')
            objects[key] = item
            if len(objects) > 100000:
                raise ValueError('R2 inventory exceeds bound')
        if not page['truncated']:
            return [objects[k] for k in sorted(objects)]
        cursor = page.get('cursor')
        if not isinstance(cursor, str) or not cursor or cursor in cursors:
            raise ValueError('R2 inventory cursor did not advance')
        cursors.add(cursor)
    raise ValueError('R2 inventory page limit reached')


def capture_bucket(guard, destination, manifest):
    refs = references(manifest)
    before = inventory(guard)
    write_json(destination / 'bucket-inventory-before.json', before)
    if not set(refs) <= {item['key'] for item in before}:
        raise ValueError('Referenced objects missing from bucket inventory')
    captured = []
    for item in before:
        guard.local()
        key = item['key']
        metadata = guard.get(action='bucket-object', key=key, metadata='1')
        if any(metadata.get(k) != item.get(k) for k in ['key','size','etag','version','uploaded','httpMetadata','customMetadata','storageClass','ssecKeyMd5']):
            raise ValueError('Listed object metadata changed')
        name = hashlib.sha256(key.encode()).hexdigest()
        digest, size = hashlib.sha256(), 0
        guard.count()
        with guard.transport.request({'action':'bucket-object','key':key,'version':item['version']}) as response, private_open(destination/'objects'/(name+'.bin')) as out:
            while block := response.read(1024*1024):
                guard.local()
                size += len(block)
                if size > item['size']:
                    raise ValueError('Object exceeds listed byte size')
                digest.update(block)
                out.write(block)
        sha = digest.hexdigest()
        if size != item['size']:
            raise ValueError('Object size mismatch')
        if key in refs and (sha != refs[key]['sha256'] or size != refs[key]['size']):
            raise ValueError('Object does not match D1 ledger')
        for algorithm, expected in metadata.get('checksums', {}).items():
            with (destination/'objects'/(name+'.bin')).open('rb') as src:
                if hashlib.file_digest(src, algorithm).hexdigest() != expected:
                    raise ValueError('Provider object checksum mismatch')
        if metadata != guard.get(action='bucket-object', key=key, metadata='1'):
            raise ValueError('Object changed during download')
        write_json(destination/'objects'/(name+'.json'), metadata)
        captured.append({'key':key,'size':size,'sha256':sha,'metadata_sha256':file_hash(destination/'objects'/(name+'.json')),'referenced':key in refs})
    after = inventory(guard)
    if before != after:
        raise ValueError('Full bucket inventories differ')
    write_json(destination/'bucket-inventory-after.json', after)
    write_json(destination/'bucket-captured.json', captured)
    config = guard.get(action='owner-runtime')
    write_json(destination/'owner-runtime-private.json', config)
    guard.remote()
    return {'objects_reused':0,'objects_fetched':len(captured),'unreferenced_objects':sum(not o['referenced'] for o in captured),'object_bytes':sum(o['size'] for o in captured)}


def verify_bucket(source):
    source=Path(source)
    before=json.loads((source/'bucket-inventory-before.json').read_text())
    after=json.loads((source/'bucket-inventory-after.json').read_text())
    captured=json.loads((source/'bucket-captured.json').read_text())
    if before!=after or len({o['key'] for o in before})!=len(before) or len({o['key'] for o in captured})!=len(captured) or {o['key'] for o in before}!={o['key'] for o in captured}:
        raise ValueError('Full bucket coverage mismatch')
    refs=references(json.loads((source/'objects.json').read_text()))
    if not set(refs)<={o['key'] for o in captured}:
        raise ValueError('Missing referenced object')
    listed={o['key']:o for o in before}
    for o in captured:
        name=hashlib.sha256(o['key'].encode()).hexdigest()
        body,meta=source/'objects'/(name+'.bin'),source/'objects'/(name+'.json')
        if file_hash(body)!=o['sha256'] or body.stat().st_size!=o['size'] or file_hash(meta)!=o['metadata_sha256'] or o['size']!=listed[o['key']]['size']:
            raise ValueError('Full bucket file integrity mismatch')
        metadata=json.loads(meta.read_text())
        if any(metadata.get(k)!=listed[o['key']].get(k) for k in ['key','size','etag','version','uploaded','httpMetadata','customMetadata','storageClass','ssecKeyMd5']):
            raise ValueError('Full bucket metadata mismatch')
        if o['key'] in refs and any(o[k]!=refs[o['key']][k] for k in ['sha256','size']):
            raise ValueError('Referenced hash mismatch')
    return {'status':'FULL_BUCKET_VERIFIED','objects':len(captured),'bytes':sum(o['size'] for o in captured),'unreferenced_objects':sum(o['key'] not in refs for o in captured)}
