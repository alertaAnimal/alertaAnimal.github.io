import { z } from 'zod'

// Zod v4 probes `new Function` to speed up validation. The production CSP has no
// 'unsafe-eval', so the browser reports that probe as a violation even though Zod
// falls back gracefully. jitless skips the probe; validation results are the same.
z.config({ jitless: true })
