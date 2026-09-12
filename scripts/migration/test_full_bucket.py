import hashlib,io,json,tempfile,unittest
from pathlib import Path
from full_bucket import inventory,capture_bucket,verify_bucket
from delta_capture import write_json

class Fake:
    def __init__(self):
        self.transport=self;self.calls=0;self.corrupt=False;self.loop=False;self.change=False
        self.bytes=b'file absent from ledgers'
        self.item={'key':'orphan/key','size':len(self.bytes),'etag':'e','version':'v','uploaded':'2026-09-11','httpMetadata':{},'customMetadata':{},'checksums':{}}
    def local(self):pass
    def count(self):pass
    def remote(self):pass
    def get(self,**params):
        if params['action']=='bucket-list':
            if not params.get('cursor'):
                self.calls+=1
                return {'objects':[],'truncated':True,'cursor':'next'}
            item=dict(self.item)
            if self.change and self.calls>1:item['version']='changed'
            return {'objects':[item],'truncated':self.loop,'cursor':'next' if self.loop else None}
        if params['action']=='bucket-object':return dict(self.item)
        if params['action']=='owner-runtime':return {'entries':[]}
        raise AssertionError(params)
    def request(self,params):
        return io.BytesIO(self.bytes[:-1] if self.corrupt else self.bytes)

class Tests(unittest.TestCase):
    def run_capture(self,fake):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        p=Path(tmp.name);(p/'objects').mkdir();write_json(p/'objects.json',{'references':[]})
        capture_bucket(fake,p,{'references':[]});return p
    def test_short_empty_page_follows_cursor_and_captures_unreferenced(self):
        p=self.run_capture(Fake());self.assertEqual(verify_bucket(p)['unreferenced_objects'],1)
        body=next((p/'objects').glob('*.bin'));body.write_bytes(b'tamper')
        with self.assertRaises(ValueError):verify_bucket(p)
    def test_repeated_cursor_fails(self):
        f=Fake();f.loop=True
        with self.assertRaises(ValueError):inventory(f)
    def test_inventory_mutation_fails(self):
        f=Fake();f.change=True
        with self.assertRaises(ValueError):self.run_capture(f)
    def test_truncated_body_fails(self):
        f=Fake();f.corrupt=True
        with self.assertRaises(ValueError):self.run_capture(f)
    def test_missing_referenced_key_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(ValueError):capture_bucket(Fake(),Path(tmp),{'references':[{'key':'missing','size':1,'sha256':'a'*64}]})

if __name__=='__main__':unittest.main()
