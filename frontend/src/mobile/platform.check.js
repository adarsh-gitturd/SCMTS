import assert from 'node:assert/strict'
import {
  defaultApiBaseForPlatform,
  normalizeBaseUrl,
  resolveApiUrl,
  resolveWsTarget,
} from './platform.js'

assert.equal(normalizeBaseUrl(''), '')
assert.equal(normalizeBaseUrl('   '), '')
assert.equal(normalizeBaseUrl('http://192.168.1.42:8080/'), 'http://192.168.1.42:8080')
assert.equal(normalizeBaseUrl('https://scmts.vit.ac.in/api/v1?x=1'), 'https://scmts.vit.ac.in')
assert.equal(normalizeBaseUrl('ftp://bad.host'), '')
assert.equal(normalizeBaseUrl('not-a-url'), '')

assert.equal(resolveApiUrl('', '/auth/login'), '/auth/login')
assert.equal(resolveApiUrl('http://10.0.2.2:8080/', '/api/stops'), 'http://10.0.2.2:8080/api/stops')
assert.equal(resolveApiUrl('https://scmts.vit.ac.in', 'api/routes'), 'https://scmts.vit.ac.in/api/routes')

assert.deepEqual(resolveWsTarget('', 'http:', 'localhost:5173'), {
  protocol: 'http:',
  host: 'localhost:5173',
})
assert.deepEqual(resolveWsTarget('http://10.0.2.2:8080', 'http:', 'localhost'), {
  protocol: 'http:',
  host: '10.0.2.2:8080',
})
assert.deepEqual(resolveWsTarget('https://scmts.vit.ac.in', 'http:', 'localhost'), {
  protocol: 'https:',
  host: 'scmts.vit.ac.in',
})

assert.equal(defaultApiBaseForPlatform('web', ''), '')
assert.equal(defaultApiBaseForPlatform('android', ''), 'http://10.0.2.2:8080')
assert.equal(defaultApiBaseForPlatform('ios', ''), 'http://localhost:8080')
assert.equal(defaultApiBaseForPlatform('android', 'https://scmts.vit.ac.in/'), 'https://scmts.vit.ac.in')

console.log('platform: all checks passed')
