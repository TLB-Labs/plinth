import assert from 'node:assert/strict'
import test from 'node:test'
import {request} from '../helpers/http.ts'
import {requestAddress} from '../../server/api/request-origin.ts'

test('only an explicitly trusted local proxy can supply a single visitor address',()=>{
  function address(peer:string,forwarded?:string|string[],trusted=true) {
    const req=request({remoteAddress:peer,headers:{'x-real-ip':forwarded,'x-forwarded-for':'192.0.2.100',forwarded:'for=192.0.2.100'}})
    if(trusted) req.plinthProxy='loopback'
    return requestAddress(req)
  }
  assert.equal(address('127.0.0.1','192.0.2.1',false),'127.0.0.1')
  assert.equal(address('192.0.2.2','192.0.2.1'),'192.0.2.2')
  assert.equal(address('127.0.0.1','192.0.2.1'),'192.0.2.1')
  assert.equal(address('::1','2001:0DB8:0:0:0:0:0:1'),'2001:db8::1')
  assert.equal(address('::ffff:127.0.0.1','::ffff:192.0.2.1'),'192.0.2.1')
  for(const invalid of [undefined,'','example.test','10.0.0.1:123','fe80::1%lo0','192.0.2.1, 192.0.2.2',['192.0.2.1','192.0.2.2']]) {
    assert.equal(address('127.0.0.1',invalid),'127.0.0.1')
  }
})
