import assert from 'node:assert/strict'
import { clampSnap, nextCycleSnap, resolveDragSnap } from './bottomSheetLogic.js'

assert.equal(clampSnap('peek'), 'peek')
assert.equal(clampSnap('unknown'), 'half')

assert.equal(nextCycleSnap('peek'), 'half')
assert.equal(nextCycleSnap('half'), 'full')
assert.equal(nextCycleSnap('full'), 'peek')

// Small jitter stays on current snap
assert.equal(resolveDragSnap('half', -15, 0), 'half')
assert.equal(resolveDragSnap('half', 20, 0), 'half')

// Upward drag expands
assert.equal(resolveDragSnap('peek', -60, -0.1), 'half')
assert.equal(resolveDragSnap('half', -60, -0.1), 'full')
assert.equal(resolveDragSnap('peek', -240, -0.2), 'full')

// Downward drag collapses
assert.equal(resolveDragSnap('full', 65, 0.1), 'half')
assert.equal(resolveDragSnap('half', 65, 0.1), 'peek')
assert.equal(resolveDragSnap('full', 240, 0.2), 'peek')

// Fast flicks
assert.equal(resolveDragSnap('peek', -12, -0.8), 'half')
assert.equal(resolveDragSnap('full', 12, 0.8), 'half')

console.log('bottomSheetLogic: all checks passed')
