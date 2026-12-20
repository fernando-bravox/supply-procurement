"""Integration tests for a disposable local installation. Creates fictional records."""
import json, http.cookiejar, urllib.parse, re, uuid
from urllib.request import build_opener, HTTPCookieProcessor
opener=build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
base='http://127.0.0.1:8181/'
page=opener.open(base+'account.php?mode=register').read().decode()
csrf=re.search(r'name="csrf" value="([a-f0-9]+)"',page).group(1)
registration={'action':'register','csrf':csrf,'name':'Test user','email':uuid.uuid4().hex+'@example.test','password':'local-testing-password'}
opener.open(base+'account.php?mode=register',urllib.parse.urlencode(registration).encode()).close()

from urllib.request import Request, urlopen
from urllib.error import HTTPError

def api(app, status=200, **payload):
    url = 'http://127.0.0.1:8181/api.php?app=' + app
    req = Request(url, data=json.dumps(payload).encode() if payload else None,
                  headers={'Content-Type': 'application/json'})
    try:
        response = opener.open(req, timeout=12)
    except HTTPError as error:
        response = error
    with response:
        result = json.load(response)
        assert response.status == status, (response.status, result)
        return result

for title, area, qty, cents, decision in [
    ('Bearing kit','Workshop',6,11900,'Approved'),
    ('Copper cable','Facilities',4,23500,'Declined'),
    ('Ratchet straps','Logistics',24,1825,None),
    ('Filter cartridges','Facilities',12,4250,'Approved'),
    ('Hydraulic seals','Workshop',8,2650,None)
]:
    row = api('supply',action='create',title=title,area=area,qty=qty,cents=cents)[0]
    if decision:
        record = api('supply',action=decision,id=row['id'])[0]
        assert record['status'] == decision
        if decision == 'Approved':
            assert record['amount'] == qty*cents and record['po']
        else:
            assert record['po'] is None
        api('supply',409,action='Approved',id=row['id'])
api('supply',422,action='create',title='Kit',area='Workshop',qty=0,cents=1500)
print('Procurement passed')
