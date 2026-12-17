import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { FakeMap } from './test/fakeMaplibre'

// jsdom has no WebGL: every test gets a fake maplibre-gl.
vi.mock('maplibre-gl', async () => {
  const { FakeMap } = await import('./test/fakeMaplibre')
  return { Map: FakeMap, setWorkerUrl: vi.fn() }
})

afterEach(() => {
  cleanup()
  FakeMap.instances = []
  vi.unstubAllGlobals()
})
