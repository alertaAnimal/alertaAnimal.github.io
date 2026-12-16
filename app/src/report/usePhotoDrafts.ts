import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_PHOTOS, acceptFiles, type PhotoExt, type PhotoMime, type PhotoResult } from './photos'
import type { ReadyPhoto } from './publish'

export type PhotoDraft = {
  /** A random UUID; it becomes the file name in the bucket. */
  id: string
  status: 'processing' | 'ready'
  blob?: Blob
  contentType?: PhotoMime
  ext?: PhotoExt
  /** Preview of the re-encoded photo (what will be uploaded). */
  url?: string
}

const PROBLEM: Record<'not_an_image' | 'too_large' | 'encode_failed', (name: string) => string> = {
  not_an_image: (name) => `No pudimos leer "${name}". Probá con otra foto.`,
  encode_failed: (name) => `No pudimos leer "${name}". Probá con otra foto.`,
  too_large: (name) => `"${name}" pesa más de 5 MB incluso reducida.`,
}

/** The photos of the report being written: each is re-encoded as soon as it is chosen. */
export function usePhotoDrafts(encode: (file: Blob) => Promise<PhotoResult>) {
  const [items, setItems] = useState<PhotoDraft[]>([])
  const [messages, setMessages] = useState<string[]>([])
  const itemsRef = useRef(items)
  const unmounted = useRef(false)

  useEffect(() => {
    itemsRef.current = items
  })
  useEffect(() => {
    unmounted.current = false
    return () => {
      unmounted.current = true
      for (const item of itemsRef.current) if (item.url) URL.revokeObjectURL(item.url)
    }
  }, [])

  const add = useCallback(
    async (files: File[]) => {
      const { accepted, dropped } = acceptFiles(itemsRef.current.length, files, MAX_PHOTOS)
      const problems = dropped > 0 ? [`Podés subir hasta ${MAX_PHOTOS} fotos por reporte.`] : []
      setMessages(problems)

      const drafts = accepted.map((file) => ({ file, id: crypto.randomUUID() }))
      itemsRef.current = [...itemsRef.current, ...drafts.map(({ id }): PhotoDraft => ({ id, status: 'processing' }))]
      setItems(itemsRef.current)

      // One at a time: decoding several big photos together can exhaust a phone's memory.
      for (const { file, id } of drafts) {
        const result = await encode(file).catch((): PhotoResult => ({ ok: false, reason: 'encode_failed' }))
        if (unmounted.current) return
        if (result.ok) {
          const ready: PhotoDraft = { id, status: 'ready', blob: result.blob, contentType: result.mime, ext: result.ext, url: URL.createObjectURL(result.blob) }
          itemsRef.current = itemsRef.current.map((item) => (item.id === id ? ready : item))
        } else {
          problems.push(PROBLEM[result.reason](file.name))
          itemsRef.current = itemsRef.current.filter((item) => item.id !== id)
        }
        setItems(itemsRef.current)
        setMessages([...problems])
      }
    },
    [encode],
  )

  const remove = useCallback((id: string) => {
    const gone = itemsRef.current.find((item) => item.id === id)
    if (gone?.url) URL.revokeObjectURL(gone.url)
    itemsRef.current = itemsRef.current.filter((item) => item.id !== id)
    setItems(itemsRef.current)
  }, [])

  const ready: ReadyPhoto[] = items.flatMap((item) =>
    item.status === 'ready' && item.blob && item.contentType && item.ext ? [{ id: item.id, blob: item.blob, contentType: item.contentType, ext: item.ext }] : [],
  )

  return { items, messages, busy: items.some((item) => item.status === 'processing'), ready, add, remove }
}
