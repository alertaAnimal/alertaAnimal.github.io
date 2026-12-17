import { z } from 'zod'
import { expect, it } from 'vitest'
import './zodConfig'

it('runs Zod without its new Function probe, which the CSP (no unsafe-eval) reports as a violation', () => {
  expect(z.config().jitless).toBe(true)
})
