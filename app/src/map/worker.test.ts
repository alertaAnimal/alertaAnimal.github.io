import { setWorkerUrl } from 'maplibre-gl'
import { expect, it, vi } from 'vitest'

it('points maplibre at the bundled worker file so tiles load in dev and production', async () => {
  await import('./MapView')
  expect(vi.mocked(setWorkerUrl)).toHaveBeenCalledWith(expect.stringContaining('maplibre-gl-worker.mjs'))
})
