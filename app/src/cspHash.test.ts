// @vitest-environment node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('allows the inline theme script of index.html by its hash in the production CSP', () => {
  const html = readFileSync('index.html', 'utf8')
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1]
  const hash = createHash('sha256').update(script).digest('base64')
  expect(readFileSync('public/_headers', 'utf8')).toContain(`'sha256-${hash}'`)
})
