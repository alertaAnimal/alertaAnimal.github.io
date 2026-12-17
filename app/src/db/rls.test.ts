// @vitest-environment node
// (jsdom's Blob is not accepted by Node's fetch, so storage uploads would hang.)
/// <reference types="node" />
// Database rules (RLS, RPC, storage) checked through the public Supabase API, as the app uses it.
//
// These tests need a SEPARATE Supabase project used only for tests, with
// supabase/migrations applied and "Anonymous sign-ins" enabled. They run only when
// TEST_SUPABASE_URL and TEST_SUPABASE_ANON_KEY are set in the shell; otherwise they are skipped.
// They leave rows behind (clients cannot delete sightings), so never point them at real data.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'

const url = process.env.TEST_SUPABASE_URL
const anonKey = process.env.TEST_SUPABASE_ANON_KEY
const enabled = Boolean(url && anonKey)

const SIGHTING_COLUMNS = 'id,author_id,species,status,description,address,lat,lng,created_at,updated_at,closed_at'
const SNAP = 0.0005 // public coordinates are rounded to this grid (~50 m)

// The client is untyped (no generated database types), so rows are plain records.
type Row = Record<string, any> // oxlint-disable-line no-explicit-any
type Result = { data: unknown; error: { message: string } | null }
type User = { client: SupabaseClient; id: string }

function newClient(): SupabaseClient {
  return createClient(url!, anonKey!, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
}

/** Setup helper: the rows (or the single row), or a thrown error that says what failed. */
function must(result: Result, what: string): Row & Row[] {
  if (result.error || result.data === null || result.data === undefined) throw new Error(`${what}: ${result.error?.message ?? 'no data'}`)
  return result.data as Row & Row[]
}

async function signIn(name?: string): Promise<User> {
  const client = newClient()
  const { data, error } = await client.auth.signInAnonymously(name === undefined ? undefined : { options: { data: { display_name: name } } })
  if (error || !data.user) throw new Error(`anonymous sign-in failed: ${error?.message}`)
  return { client, id: data.user.id }
}

const round6 = (n: number) => Number(n.toFixed(6))

/** A spot on the rounding grid in a remote area (Patagonia), random so runs do not collide. */
function randomSpot() {
  const lat = round6(-50 - Math.floor(Math.random() * 2000) * SNAP)
  const lng = round6(-70 - Math.floor(Math.random() * 2000) * SNAP)
  return { lat, lng }
}

/** Exact coordinates 0.0002 degrees off the grid spot: they still round back to the grid spot. */
const exactNear = (spot: { lat: number; lng: number }) => ({ lat: round6(spot.lat + 0.0002), lng: round6(spot.lng + 0.0002) })

async function reportSighting(user: User, over: Record<string, unknown> = {}) {
  const spot = randomSpot()
  const exact = exactNear(spot)
  const args = { species: 'dog', status: 'lost', description: 'Perro marrón (test)', address: 'Calle Test 123', ...exact, ...over }
  const created = must(await user.client.rpc('create_sighting', args), 'create_sighting')
  return { row: created as Row, spot, exact: { lat: args.lat as number, lng: args.lng as number } }
}

describe.skipIf(!enabled)('database rules', () => {
  let visitor: SupabaseClient
  let ana: User
  let beto: User

  beforeAll(async () => {
    visitor = newClient()
    ana = await signIn('Ana Test')
    beto = await signIn('Beto Test')
  }, 30_000)

  describe('profiles', () => {
    it('takes the display name from the sign-in metadata', async () => {
      const profile = must(await visitor.from('profiles').select('display_name').eq('id', ana.id).single(), 'profile')
      expect(profile.display_name).toBe('Ana Test')
    })

    it('trims the name, cuts it to 40 characters and falls back to "Rescatista"', async () => {
      const spaced = await signIn('  Con Espacios  ')
      const long = await signIn('x'.repeat(60))
      const unnamed = await signIn()
      const names = must(await visitor.from('profiles').select('id,display_name').in('id', [spaced.id, long.id, unnamed.id]), 'profiles')
      const byId = Object.fromEntries(names.map((p) => [p.id, p.display_name]))

      expect(byId[spaced.id]).toBe('Con Espacios')
      expect(byId[long.id]).toBe('x'.repeat(40))
      expect(byId[unnamed.id]).toBe('Rescatista')
    })

    it('lets a user rename themselves within 2 to 40 characters, and nobody else', async () => {
      const renamer = await signIn('Nombre Viejo')
      const renamed = must(await renamer.client.from('profiles').update({ display_name: 'Nombre Nuevo' }).eq('id', renamer.id).select('display_name'), 'rename')
      expect(renamed).toEqual([{ display_name: 'Nombre Nuevo' }])

      expect((await renamer.client.from('profiles').update({ display_name: 'a' }).eq('id', renamer.id)).error).not.toBeNull()
      expect((await renamer.client.from('profiles').update({ display_name: 'y'.repeat(41) }).eq('id', renamer.id)).error).not.toBeNull()

      const hijack = must(await beto.client.from('profiles').update({ display_name: 'Hackeado' }).eq('id', renamer.id).select(), 'hijack')
      expect(hijack).toEqual([])
      const still = must(await visitor.from('profiles').select('display_name').eq('id', renamer.id).single(), 'profile')
      expect(still.display_name).toBe('Nombre Nuevo')
    })
  })

  describe('sightings', () => {
    it('are readable by signed-out visitors, with the contract columns', async () => {
      const { row } = await reportSighting(ana)
      const seen = must(await visitor.from('sightings').select(SIGHTING_COLUMNS).eq('id', row.id).single(), 'read sighting')

      expect(seen).toMatchObject({
        id: row.id,
        author_id: ana.id,
        species: 'dog',
        status: 'lost',
        description: 'Perro marrón (test)',
        address: 'Calle Test 123',
        closed_at: null,
      })
      expect(typeof seen.created_at).toBe('string')
      expect(typeof seen.updated_at).toBe('string')
    })

    it('are created with rounded public coordinates; the exact ones only the author can read', async () => {
      const { row, spot, exact } = await reportSighting(ana)
      expect(exact).not.toEqual(spot)

      const publicRow = must(await visitor.from('sightings').select('lat,lng').eq('id', row.id).single(), 'public row')
      expect(publicRow.lat).toBeCloseTo(spot.lat, 6)
      expect(publicRow.lng).toBeCloseTo(spot.lng, 6)

      const own = must(await ana.client.from('sighting_locations').select('lat,lng').eq('sighting_id', row.id).single(), 'own location')
      expect(own.lat).toBeCloseTo(exact.lat, 6)
      expect(own.lng).toBeCloseTo(exact.lng, 6)
    })

    it('hide exact locations from visitors and from other users', async () => {
      const { row } = await reportSighting(ana)

      const asVisitor = await visitor.from('sighting_locations').select('*').eq('sighting_id', row.id)
      expect(asVisitor.data ?? []).toEqual([])

      const asOther = must(await beto.client.from('sighting_locations').select('*').eq('sighting_id', row.id), 'other user read')
      expect(asOther).toEqual([])
    })

    it('cannot be created by a signed-out visitor or with invalid input', async () => {
      const spot = randomSpot()
      const valid = { species: 'dog', status: 'lost', description: 'ok', address: null, ...spot }

      expect((await visitor.rpc('create_sighting', valid)).error).not.toBeNull()
      expect((await ana.client.rpc('create_sighting', { ...valid, species: 'bird' })).error).not.toBeNull()
      expect((await ana.client.rpc('create_sighting', { ...valid, status: 'seen' })).error).not.toBeNull()
      expect((await ana.client.rpc('create_sighting', { ...valid, description: '   ' })).error).not.toBeNull()
      expect((await ana.client.rpc('create_sighting', { ...valid, description: 'x'.repeat(1001) })).error).not.toBeNull()
      expect((await ana.client.rpc('create_sighting', { ...valid, address: 'x'.repeat(201) })).error).not.toBeNull()
      expect((await ana.client.rpc('create_sighting', { ...valid, lat: 91 })).error).not.toBeNull()
      expect((await ana.client.rpc('create_sighting', { ...valid, lng: -181 })).error).not.toBeNull()
    })

    it('cannot be inserted directly, not even by a signed-in user', async () => {
      const spot = randomSpot()
      const direct = await ana.client.from('sightings').insert({ author_id: ana.id, species: 'dog', status: 'lost', description: 'directo', ...spot })
      expect(direct.error).not.toBeNull()
    })

    it('can be edited and closed by the author, but not moved or reassigned', async () => {
      const { row } = await reportSighting(ana)

      const edited = must(
        await ana.client.from('sightings').update({ description: 'Editado', status: 'injured' }).eq('id', row.id).select('description,status,updated_at,created_at'),
        'edit',
      )
      expect(edited[0]).toMatchObject({ description: 'Editado', status: 'injured' })
      expect(Date.parse(edited[0].updated_at)).toBeGreaterThan(Date.parse(edited[0].created_at))

      expect((await ana.client.from('sightings').update({ lat: 0 }).eq('id', row.id)).error).not.toBeNull()
      expect((await ana.client.from('sightings').update({ author_id: beto.id }).eq('id', row.id)).error).not.toBeNull()
      expect((await ana.client.from('sightings').update({ description: '' }).eq('id', row.id)).error).not.toBeNull()

      const closed = must(await ana.client.from('sightings').update({ closed_at: new Date().toISOString() }).eq('id', row.id).select('closed_at'), 'close')
      expect(closed[0].closed_at).not.toBeNull()
    })

    it('cannot be edited, closed or deleted by another user', async () => {
      const { row } = await reportSighting(ana)

      const edit = await beto.client.from('sightings').update({ description: 'Hackeado' }).eq('id', row.id).select()
      const close = await beto.client.from('sightings').update({ closed_at: new Date().toISOString() }).eq('id', row.id).select()
      const remove = await beto.client.from('sightings').delete().eq('id', row.id).select()
      expect(edit.data ?? []).toEqual([])
      expect(close.data ?? []).toEqual([])
      expect(remove.data ?? []).toEqual([])

      const intact = must(await visitor.from('sightings').select('description,closed_at').eq('id', row.id).single(), 'reread')
      expect(intact).toEqual({ description: 'Perro marrón (test)', closed_at: null })
    })

    it('are not deletable by their author either: closing is how they leave the map', async () => {
      const { row } = await reportSighting(ana)
      const remove = await ana.client.from('sightings').delete().eq('id', row.id).select()
      expect(remove.data ?? []).toEqual([])
      must(await visitor.from('sightings').select('id').eq('id', row.id).single(), 'still there')
    })
  })

  describe('sightings_in_bbox', () => {
    it('returns only open sightings inside the box, newest first, with the contract columns', async () => {
      const anchor = randomSpot()
      const near = (dLat: number, dLng: number) => ({ lat: round6(anchor.lat + dLat), lng: round6(anchor.lng + dLng) })

      const older = await reportSighting(ana, near(0.001, 0.001))
      const newer = await reportSighting(beto, near(-0.001, -0.001))
      const closed = await reportSighting(ana, near(0.002, 0))
      const outside = await reportSighting(ana, near(0.05, 0.05))
      must(await ana.client.from('sightings').update({ closed_at: new Date().toISOString() }).eq('id', closed.row.id).select(), 'close')

      const box = { min_lng: anchor.lng - 0.01, min_lat: anchor.lat - 0.01, max_lng: anchor.lng + 0.01, max_lat: anchor.lat + 0.01 }
      const rows = must(await visitor.rpc('sightings_in_bbox', box), 'sightings_in_bbox') as Record<string, unknown>[]
      const ids = rows.map((r) => r.id)

      expect(ids).toContain(older.row.id)
      expect(ids).toContain(newer.row.id)
      expect(ids).not.toContain(closed.row.id)
      expect(ids).not.toContain(outside.row.id)
      expect(ids.indexOf(newer.row.id)).toBeLessThan(ids.indexOf(older.row.id))

      for (const row of rows) {
        expect(row.closed_at).toBeNull()
        expect(row.lat as number).toBeGreaterThanOrEqual(box.min_lat)
        expect(row.lat as number).toBeLessThanOrEqual(box.max_lat)
        expect(row.lng as number).toBeGreaterThanOrEqual(box.min_lng)
        expect(row.lng as number).toBeLessThanOrEqual(box.max_lng)
        for (const column of SIGHTING_COLUMNS.split(',')) expect(row).toHaveProperty(column)
      }
      const times = rows.map((r) => Date.parse(r.created_at as string))
      expect(times).toEqual([...times].sort((a, b) => b - a))
    })

    it('caps the result at max_rows', async () => {
      const anchor = randomSpot()
      await reportSighting(ana, anchor)
      await reportSighting(ana, anchor)
      const box = { min_lng: anchor.lng - 0.01, min_lat: anchor.lat - 0.01, max_lng: anchor.lng + 0.01, max_lat: anchor.lat + 0.01 }

      const rows = must(await visitor.rpc('sightings_in_bbox', { ...box, max_rows: 1 }), 'max_rows') as unknown[]
      expect(rows).toHaveLength(1)
    })
  })

  describe('sighting photos', () => {
    const photoPath = (user: User) => `${user.id}/${crypto.randomUUID()}.jpg`

    it('are added by the sighting author inside their own folder, and readable by everyone', async () => {
      const { row } = await reportSighting(ana)
      const storage_path = photoPath(ana)

      must(await ana.client.from('sighting_photos').insert({ sighting_id: row.id, storage_path, position: 0 }).select(), 'add photo')

      const seen = must(await visitor.from('sighting_photos').select('storage_path,position').eq('sighting_id', row.id), 'read photos')
      expect(seen).toEqual([{ storage_path, position: 0 }])
    })

    it('cannot point outside the author folder', async () => {
      const { row } = await reportSighting(ana)
      const outside = [`${beto.id}/${crypto.randomUUID()}.jpg`, `${crypto.randomUUID()}.jpg`, `${ana.id}/`, `${ana.id}/../${beto.id}/x.jpg`]

      for (const storage_path of outside) {
        const attempt = await ana.client.from('sighting_photos').insert({ sighting_id: row.id, storage_path, position: 0 })
        expect(attempt.error, storage_path).not.toBeNull()
      }
    })

    it('cannot be added to, or removed from, another user\'s sighting', async () => {
      const { row } = await reportSighting(ana)
      const storage_path = photoPath(ana)
      must(await ana.client.from('sighting_photos').insert({ sighting_id: row.id, storage_path, position: 0 }).select(), 'add photo')

      const add = await beto.client.from('sighting_photos').insert({ sighting_id: row.id, storage_path: photoPath(beto), position: 1 })
      expect(add.error).not.toBeNull()

      const remove = await beto.client.from('sighting_photos').delete().eq('storage_path', storage_path).select()
      expect(remove.data ?? []).toEqual([])
      expect(must(await visitor.from('sighting_photos').select('id').eq('sighting_id', row.id), 'still there')).toHaveLength(1)

      const own = must(await ana.client.from('sighting_photos').delete().eq('storage_path', storage_path).select(), 'author removes')
      expect(own).toHaveLength(1)
    })

    it('cannot be edited, not even by the author', async () => {
      const { row } = await reportSighting(ana)
      const storage_path = photoPath(ana)
      must(await ana.client.from('sighting_photos').insert({ sighting_id: row.id, storage_path, position: 0 }).select(), 'add photo')

      const edit = await ana.client.from('sighting_photos').update({ position: 5 }).eq('storage_path', storage_path)
      expect(edit.error).not.toBeNull()
    })
  })

  describe('photo storage', () => {
    const bucket = 'sighting-photos'
    const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })

    it('accepts a JPEG in the user\'s own folder, which is then publicly readable', async () => {
      const path = `${ana.id}/${crypto.randomUUID()}.jpg`
      const upload = await ana.client.storage.from(bucket).upload(path, jpeg(), { contentType: 'image/jpeg' })
      expect(upload.error).toBeNull()

      const { data } = visitor.storage.from(bucket).getPublicUrl(path)
      expect((await fetch(data.publicUrl)).status).toBe(200)
    })

    it('refuses other folders, signed-out visitors and other file types', async () => {
      const own = `${ana.id}/${crypto.randomUUID()}`
      const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })

      expect((await ana.client.storage.from(bucket).upload(`${beto.id}/${crypto.randomUUID()}.jpg`, jpeg(), { contentType: 'image/jpeg' })).error).not.toBeNull()
      expect((await ana.client.storage.from(bucket).upload(`${crypto.randomUUID()}.jpg`, jpeg(), { contentType: 'image/jpeg' })).error).not.toBeNull()
      expect((await visitor.storage.from(bucket).upload(`${ana.id}/${crypto.randomUUID()}.jpg`, jpeg(), { contentType: 'image/jpeg' })).error).not.toBeNull()
      expect((await ana.client.storage.from(bucket).upload(`${own}.png`, png, { contentType: 'image/png' })).error).not.toBeNull()
    })

    it('does not let another user delete the file', async () => {
      const path = `${ana.id}/${crypto.randomUUID()}.jpg`
      must(await ana.client.storage.from(bucket).upload(path, jpeg(), { contentType: 'image/jpeg' }), 'upload')

      await beto.client.storage.from(bucket).remove([path])

      const { data } = visitor.storage.from(bucket).getPublicUrl(path)
      expect((await fetch(data.publicUrl)).status).toBe(200)
    })
  })

  describe('comments', () => {
    it('are readable by everyone and written by signed-in users as themselves', async () => {
      const { row } = await reportSighting(ana)
      const top = must(await ana.client.from('comments').insert({ sighting_id: row.id, body: 'Lo vi hace un rato' }).select('id,author_id'), 'comment')
      expect(top[0].author_id).toBe(ana.id)

      const seen = must(await visitor.from('comments').select('body').eq('sighting_id', row.id), 'read comments')
      expect(seen).toEqual([{ body: 'Lo vi hace un rato' }])

      expect((await visitor.from('comments').insert({ sighting_id: row.id, body: 'anónimo' })).error).not.toBeNull()
      expect((await beto.client.from('comments').insert({ sighting_id: row.id, author_id: ana.id, body: 'suplantación' })).error).not.toBeNull()
      expect((await beto.client.from('comments').insert({ sighting_id: row.id, body: '   ' })).error).not.toBeNull()
      expect((await beto.client.from('comments').insert({ sighting_id: row.id, body: 'x'.repeat(1001) })).error).not.toBeNull()
    })

    it('accept replies to a comment of the same sighting, one level only', async () => {
      const { row } = await reportSighting(ana)
      const other = await reportSighting(ana)
      const top = must(await ana.client.from('comments').insert({ sighting_id: row.id, body: 'Raíz' }).select('id'), 'root')[0].id
      const foreign = must(await ana.client.from('comments').insert({ sighting_id: other.row.id, body: 'De otro avistamiento' }).select('id'), 'foreign')[0].id

      const reply = must(await beto.client.from('comments').insert({ sighting_id: row.id, parent_id: top, body: 'Respuesta' }).select('id'), 'reply')[0].id

      const deeper = await beto.client.from('comments').insert({ sighting_id: row.id, parent_id: reply, body: 'Nieto' })
      expect(deeper.error).not.toBeNull()

      const crossed = await beto.client.from('comments').insert({ sighting_id: row.id, parent_id: foreign, body: 'Cruzado' })
      expect(crossed.error).not.toBeNull()

      const missing = await beto.client.from('comments').insert({ sighting_id: row.id, parent_id: crypto.randomUUID(), body: 'Huérfano' })
      expect(missing.error).not.toBeNull()
    })

    it('can be edited only by their author, and never moved', async () => {
      const { row } = await reportSighting(ana)
      const other = await reportSighting(ana)
      const id = must(await ana.client.from('comments').insert({ sighting_id: row.id, body: 'Original' }).select('id'), 'comment')[0].id

      const stolen = must(await beto.client.from('comments').update({ body: 'Hackeado' }).eq('id', id).select(), 'other user edit')
      expect(stolen).toEqual([])

      const edited = must(await ana.client.from('comments').update({ body: 'Corregido' }).eq('id', id).select('body'), 'edit')
      expect(edited).toEqual([{ body: 'Corregido' }])

      expect((await ana.client.from('comments').update({ sighting_id: other.row.id }).eq('id', id)).error).not.toBeNull()
      expect((await ana.client.from('comments').update({ author_id: beto.id }).eq('id', id)).error).not.toBeNull()
    })

    it('are hidden, not removed, when deleted, and there is no hard delete', async () => {
      const { row } = await reportSighting(ana)
      const id = must(await ana.client.from('comments').insert({ sighting_id: row.id, body: 'Texto privado' }).select('id'), 'comment')[0].id

      const hard = await ana.client.from('comments').delete().eq('id', id).select()
      expect(hard.data ?? []).toEqual([])

      must(await ana.client.from('comments').update({ deleted_at: new Date().toISOString() }).eq('id', id).select(), 'soft delete')

      const seen = must(await visitor.from('comments').select('body,deleted_at').eq('id', id).single(), 'reread')
      expect(seen.deleted_at).not.toBeNull()
      expect(seen.body).not.toContain('Texto privado')

      expect((await ana.client.from('comments').update({ body: 'Revivido', deleted_at: null }).eq('id', id)).error).not.toBeNull()
    })

    it('writes the exact placeholder on soft delete, and others cannot soft delete', async () => {
      const { row } = await reportSighting(ana)
      const id = must(await ana.client.from('comments').insert({ sighting_id: row.id, body: 'Visto acá' }).select('id'), 'comment')[0].id
      expect(must(await beto.client.from('comments').update({ deleted_at: new Date().toISOString() }).eq('id', id).select(), 'beto')).toEqual([])
      must(await ana.client.from('comments').update({ deleted_at: new Date().toISOString() }).eq('id', id).select(), 'delete')
      expect(must(await visitor.from('comments').select('body').eq('id', id).single(), 'read').body).toBe('[comentario eliminado]')
    })
  })

  describe('plan hardening', () => {
    it('returns the rounded location from create_sighting', async () => {
      const { row, spot } = await reportSighting(ana)
      expect(row.lat).toBeCloseTo(spot.lat, 6)
      expect(row.lng).toBeCloseTo(spot.lng, 6)
    })

    it('blocks author updates of other columns and of the exact location', async () => {
      const { row } = await reportSighting(ana)
      for (const patch of [{ species: 'cat' }, { address: 'Otra 1' }, { created_at: new Date().toISOString() }]) {
        expect((await ana.client.from('sightings').update(patch).eq('id', row.id)).error).not.toBeNull()
      }
      expect((await ana.client.from('sighting_locations').update({ lat: 0 }).eq('sighting_id', row.id)).error).not.toBeNull()
    })

    it('lets the author remove their own file and refuses files over 5 MB', async () => {
      const path = `${ana.id}/${crypto.randomUUID()}.jpg`
      const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })
      must(await ana.client.storage.from('sighting-photos').upload(path, jpeg, { contentType: 'image/jpeg' }), 'upload')
      const removed = await ana.client.storage.from('sighting-photos').remove([path])
      expect(removed.error).toBeNull()
      expect(removed.data).toHaveLength(1)

      const big = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/jpeg' })
      const tooBig = await ana.client.storage.from('sighting-photos').upload(`${ana.id}/${crypto.randomUUID()}.jpg`, big, { contentType: 'image/jpeg' })
      expect(tooBig.error).not.toBeNull()
    }, 30_000)
  })
})
