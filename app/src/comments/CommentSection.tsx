import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { initialsOf } from '../auth/name'
import { formatAge } from '../sightings/geo'
import { commentCountLabel } from './labels'
import { BODY_MAX, validateBody, type Comment } from './schema'
import type { CommentsSource } from './source'
import { buildThread, countComments, displayBody } from './thread'
import { useComments } from './useComments'

type Props = {
  source: CommentsSource
  sightingId: string
  /** The signed-in user, or null: visitors read the thread and are invited to sign in. */
  currentUserId: string | null
  /** Opens the app's sign-in sheet. */
  onSignIn: () => void
  now: number
}

type Deleting = { id: string; state: 'confirm' | 'busy' | 'failed' }

const SEND_FAILED = 'No pudimos enviar tu comentario. Probá de nuevo.'

/**
 * The comment thread of a sighting (design brief 03): comments oldest first with one level of replies, live
 * updates, and a composer pinned to the bottom of the scrolling detail. Mount one per sighting (key it).
 */
export function CommentSection({ source, sightingId, currentUserId, onSignIn, now }: Props) {
  const { comments, load, retry, add, remove } = useComments(source, sightingId)
  const thread = useMemo(() => buildThread(comments), [comments])
  const [replyToId, setReplyToId] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [deleting, setDeleting] = useState<Deleting | null>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const scrollToId = useRef<string | null>(null)

  const replyTo = replyToId ? thread.find((node) => node.comment.id === replyToId)?.comment : undefined
  const signedIn = currentUserId !== null

  // After I post, bring my comment into view (the thread scrolls inside the detail).
  useEffect(() => {
    const id = scrollToId.current
    if (!id) return
    scrollToId.current = null
    listRef.current?.querySelector(`[data-comment-id="${id}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [comments])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    return send()
  }

  const send = async () => {
    if (sending) return
    const parsed = validateBody(text)
    if (!parsed.ok) return setProblem(parsed.message)
    setProblem(null)
    setSending(true)
    try {
      const created = await add({ sightingId, parentId: replyTo?.id ?? null, body: parsed.body })
      scrollToId.current = created.id
      setText('')
      setReplyToId(null)
    } catch {
      setProblem(SEND_FAILED)
    } finally {
      setSending(false)
    }
  }

  // Ctrl+Enter (Cmd+Enter on Mac) sends, through the same path as the button; plain Enter stays a newline.
  const sendWithShortcut = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.code !== 'Enter' && event.code !== 'NumpadEnter') return
    if (!(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return
    event.preventDefault()
    void send()
  }

  const confirmDelete = async (comment: Comment) => {
    setDeleting({ id: comment.id, state: 'busy' })
    try {
      await remove(comment)
      setDeleting(null)
    } catch {
      setDeleting({ id: comment.id, state: 'failed' })
    }
  }

  const reply = (comment: Comment) => {
    setReplyToId(comment.id)
    textRef.current?.focus()
  }

  const item = (comment: Comment, topLevel: boolean) => {
    const deleted = comment.deleted_at !== null
    const mine = signedIn && !deleted && comment.author_id === currentUserId
    const confirming = deleting?.id === comment.id ? deleting.state : null
    return (
      <article className={`comment${deleted ? ' comment-deleted' : ''}`} data-comment-id={comment.id}>
        <span className="avatar comment-avatar" aria-hidden="true">
          {initialsOf(comment.author_name)}
        </span>
        <div className="comment-card">
          <p className="comment-head">
            <strong className="comment-author">{comment.author_name}</strong>
            <span className="comment-time">{formatAge(comment.created_at, now)}</span>
          </p>
          <p className="comment-body">{displayBody(comment)}</p>
          {!deleted && signedIn && !confirming && (
            <div className="comment-actions">
              {topLevel && (
                <button type="button" className="comment-action" aria-label={`Responder a ${comment.author_name}`} onClick={() => reply(comment)}>
                  Responder
                </button>
              )}
              {mine && (
                <button type="button" className="comment-action" aria-label="Eliminar comentario" onClick={() => setDeleting({ id: comment.id, state: 'confirm' })}>
                  Eliminar
                </button>
              )}
            </div>
          )}
          {confirming && (
            <div className="comment-confirm">
              <p>¿Eliminar este comentario?</p>
              {confirming === 'failed' && (
                <p className="auth-error" role="alert">
                  No pudimos eliminar el comentario. Probá de nuevo.
                </p>
              )}
              <div className="comment-confirm-actions">
                <button type="button" className="btn btn-primary btn-compact" disabled={confirming === 'busy'} onClick={() => void confirmDelete(comment)}>
                  {confirming === 'busy' ? 'Eliminando…' : 'Sí, eliminar'}
                </button>
                <button type="button" className="btn btn-quiet btn-compact" disabled={confirming === 'busy'} onClick={() => setDeleting(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </article>
    )
  }

  const showCount = load === 'ready' || comments.length > 0

  return (
    <>
      <section className="comments" aria-labelledby={`comments-title-${sightingId}`}>
        <div className="comments-head">
          <h3 id={`comments-title-${sightingId}`} className="comments-title">
            Comentarios
          </h3>
          {showCount && <span className="comments-count">{commentCountLabel(countComments(comments))}</span>}
        </div>
        {load === 'loading' && comments.length === 0 && <p className="detail-meta">Cargando comentarios…</p>}
        {load === 'error' && (
          <div className="comments-error">
            <p className="auth-error">No pudimos cargar los comentarios.</p>
            <button type="button" className="btn btn-quiet btn-compact" onClick={retry}>
              Reintentar
            </button>
          </div>
        )}
        {load === 'ready' && comments.length === 0 && <p className="detail-meta">Todavía no hay comentarios. ¡Escribí el primero!</p>}
        <div ref={listRef}>
          {thread.length > 0 && (
            <ol className="comment-list" aria-label="Comentarios">
              {thread.map(({ comment, replies }) => (
                <li key={comment.id}>
                  {item(comment, true)}
                  {replies.length > 0 && (
                    <ol className="comment-replies" aria-label={`Respuestas a ${comment.author_name}`}>
                      {replies.map((replyComment) => (
                        <li key={replyComment.id}>{item(replyComment, false)}</li>
                      ))}
                    </ol>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      {signedIn ? (
        <form className="composer" onSubmit={(event) => void submit(event)} noValidate>
          {replyTo && (
            <button type="button" className="reply-chip" aria-label={`Cancelar respuesta a ${replyTo.author_name}`} onClick={() => setReplyToId(null)}>
              Respondiendo a {replyTo.author_name} <span aria-hidden="true">×</span>
            </button>
          )}
          <div className="composer-row">
            <textarea
              ref={textRef}
              className="auth-input composer-input"
              aria-label="Escribí un comentario"
              placeholder="Escribí un comentario…"
              rows={1}
              value={text}
              aria-invalid={problem !== null}
              onChange={(event) => {
                setText(event.target.value)
                setProblem(null)
              }}
              onKeyDown={sendWithShortcut}
            />
            <button type="submit" className="icon-button composer-send" aria-label="Enviar comentario" disabled={sending}>
              <span aria-hidden="true">→</span>
            </button>
          </div>
          <div className="composer-foot">
            {problem && (
              <p className="auth-error" role="alert">
                {problem}
              </p>
            )}
            <span className="comment-time composer-count">
              {text.length}/{BODY_MAX}
            </span>
          </div>
        </form>
      ) : (
        <div className="composer composer-invite">
          <p>Ingresá para comentar y responder.</p>
          <button type="button" className="btn btn-primary btn-compact" onClick={onSignIn}>
            Ingresar para comentar
          </button>
        </div>
      )}
    </>
  )
}
