import assert from 'node:assert/strict'
import { buildWalkGraph, findWalkPath } from './walkGraph.js'

const sampleGeoJSON = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [79.155, 12.968],
          [79.156, 12.968],
          [79.156, 12.969],
        ],
      },
    },
    {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [79.155, 12.968],
          [79.155, 12.971],
          [79.156, 12.969],
        ],
      },
    },
  ],
}

const graph = buildWalkGraph(sampleGeoJSON)
assert.equal(graph.nodes.size, 4)

const res = findWalkPath(graph, { lat: 12.968, lng: 79.155 }, { lat: 12.969, lng: 79.156 })
assert.ok(res)
assert.equal(res.path.length, 3)
assert.ok(res.distanceM > 150 && res.distanceM < 300)
assert.ok(res.walkMinutes >= 2)

console.log('walkGraph: all checks passed')
