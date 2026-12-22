import { expect, it } from 'vitest'
import { edgeSpeed } from './drag'

it('scrolls only near an edge, and faster the nearer it is', () => {
  expect(edgeSpeed(500, 0, 1000)).toBe(0)
  expect(edgeSpeed(10, 0, 1000)).toBeLessThan(edgeSpeed(40, 0, 1000))
  expect(edgeSpeed(40, 0, 1000)).toBeLessThan(0)
  expect(edgeSpeed(990, 0, 1000)).toBeGreaterThan(edgeSpeed(960, 0, 1000))
  expect(edgeSpeed(5000, 0, 1000)).toBe(14)
  expect(edgeSpeed(0, 0, 0)).toBe(0)
})
