import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { SPECIES_LABEL, STATUS_LABEL } from '../sightings/labels'
import type { LatLng, Sighting, Species, Status } from '../sightings/source'
import type { ResolvedTheme } from '../theme/theme'
import { LocationSection, type ReportLocation } from './LocationSection'
import { PhotoPicker } from './PhotoPicker'
import { runPublish, startPublish, type PublishState } from './publish'
import type { ReportServices } from './services'
import { findSimilarOwn, type SimilarSighting } from './similar'
import { SimilarReports } from './SimilarReports'
import { usePhotoDrafts } from './usePhotoDrafts'
import { DESCRIPTION_MAX, validateReport, type ReportData, type ReportErrors } from './validation'

type Props = {
  services: ReportServices
  theme: ResolvedTheme
  fallbackCenter: LatLng
  /** The user leaves without publishing. */
  onClose: () => void
  /** The map must know this sighting: it was just created (called once), or it is an existing one the user chose to open. */
  onCreated: (sighting: Sighting) => void
  /** The flow is over: published (with or without every photo), or the user chose to open an existing report instead. */
  onDone: (sighting: Sighting) => void
}

type Phase = 'form' | 'publishing' | 'retry' | 'similar'

const FOCUSABLE = 'input:not(:disabled), textarea:not(:disabled), button:not(:disabled)'
const CREATE_FAILED = 'No pudimos publicar el reporte. Revisá tu conexión e intentá de nuevo. Tu descripción y tus fotos siguen acá.'
const PHOTOS_BUSY = 'Esperá un momento: todavía estamos preparando las fotos.'

const SPECIES = Object.keys(SPECIES_LABEL) as Species[]
const STATUSES = Object.keys(STATUS_LABEL) as Status[]

type ChoiceProps<T extends string> = {
  legend: string
  name: string
  options: T[]
  labels: Record<T, string>
  value: T | null
  error?: string
  onChange: (value: T) => void
}

function Choice<T extends string>({ legend, name, options, labels, value, error, onChange }: ChoiceProps<T>) {
  const errorId = `${name}-error`
  return (
    <fieldset className="report-section choice" aria-describedby={error ? errorId : undefined}>
      <legend className="report-label">{legend}</legend>
      <div className="segmented">
        {options.map((option) => (
          <label key={option} className="segment">
            <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} />
            <span>{labels[option]}</span>
          </label>
        ))}
      </div>
      {error && (
        <p id={errorId} className="auth-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  )
}

/** The "Nuevo avistamiento" form (design brief 02): location, photos, species, status, description, publish. */
export function ReportDialog({ services, theme, fallbackCenter, onClose, onCreated, onDone }: Props) {
  const [location, setLocation] = useState<ReportLocation | null>(null)
  const [species, setSpecies] = useState<Species | null>(null)
  const [status, setStatus] = useState<Status | null>('lost')
  const [description, setDescription] = useState('')
  const [errors, setErrors] = useState<ReportErrors>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('form')
  const [failedPhotos, setFailedPhotos] = useState(0)
  const [hasSighting, setHasSighting] = useState(false)
  const [similar, setSimilar] = useState<{ items: SimilarSighting[]; at: number }>({ items: [], at: 0 })
  // Ids of the similar reports the user said are another animal.
  const [otherAnimal, setOtherAnimal] = useState<string[]>([])
  const [discarding, setDiscarding] = useState(false)
  const photos = usePhotoDrafts(services.encodePhoto)

  const draft = useRef<PublishState | null>(null)
  const created = useRef(false)
  // What the form held when the similar-reports question came up, and whether the user already answered it.
  const asked = useRef<ReportData | null>(null)
  const similarAnswered = useRef(false)
  const keepEditing = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const publishing = phase === 'publishing'
  // Once the sighting exists only its photos are left to send: that panel stays up while retrying.
  const showRetry = phase === 'retry' || (publishing && hasSighting)

  // Move the focus in on open and give it back to whatever opened the dialog on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => opener?.focus()
  }, [])

  // Typed text or photos would be lost by leaving.
  const hasWork = description.trim() !== '' || photos.items.length > 0

  // The question replaces the form: start on its safe answer.
  useEffect(() => {
    if (discarding) keepEditing.current?.focus()
  }, [discarding])

  // Back to the form from a panel that replaced it; the panel's button unmounts, so the focus goes to the dialog.
  const backToForm = () => {
    setDiscarding(false)
    setPhase('form')
    dialogRef.current?.focus()
  }

  const leave = () => {
    if (publishing) return
    if (discarding || phase === 'similar') return backToForm()
    if (phase === 'retry' && draft.current?.sighting) onDone(draft.current.sighting)
    else if (hasWork) setDiscarding(true)
    else onClose()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return leave()
    if (event.key !== 'Tab') return
    // Keep Tab inside the dialog.
    const items = [...(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((item) => !item.closest('[hidden]'))
    const first = items[0]
    const last = items[items.length - 1]
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  const publishNow = async (state: PublishState) => {
    setPhase('publishing')
    setProblem(null)
    const outcome = await runPublish({ actions: services.actions, reverse: services.reverse }, state)
    draft.current = outcome.state
    const { sighting } = outcome.state
    if (sighting && !created.current) {
      created.current = true
      setHasSighting(true)
      onCreated(sighting)
    }
    if (outcome.kind === 'create_failed') {
      setProblem(CREATE_FAILED)
      setPhase('form')
    } else if (outcome.kind === 'photos_failed') {
      setFailedPhotos(outcome.failed)
      setPhase('retry')
    } else if (sighting) {
      onDone(sighting)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (publishing) return
    // Once the sighting exists only its photos are left: continue that draft. Before that (a failed create)
    // the form may have changed, so what is published is always what the form holds now.
    if (draft.current?.sighting) return void publishNow(draft.current)

    const result = validateReport({ species, status, description, location })
    setErrors(result.ok ? {} : result.errors)
    if (!result.ok) return setProblem(null)
    if (photos.busy) return setProblem(PHOTOS_BUSY)
    void checkThenPublish(result.data)
  }

  // Before publishing: does one of the user's own open reports look like this one? It only asks; it never blocks
  // (a failed or slow lookup counts as "none", see findSimilarOwn).
  const checkThenPublish = async (data: ReportData) => {
    if (!similarAnswered.current) {
      setPhase('publishing')
      setProblem(null)
      const at = Date.now()
      const found = await findSimilarOwn(services.similar, data, at)
      if (found.length > 0) {
        asked.current = data
        setSimilar({ items: found, at })
        setOtherAnimal([])
        return setPhase('similar')
      }
    }
    void publishNow(startPublish(data, photos.ready, draft.current ?? undefined))
  }

  const confirmOtherAnimal = (id: string) => {
    const answered = [...otherAnimal, id]
    setOtherAnimal(answered)
    if (asked.current && similar.items.every(({ sighting }) => answered.includes(sighting.id))) {
      similarAnswered.current = true
      void publishNow(startPublish(asked.current, photos.ready, draft.current ?? undefined))
    }
  }

  // The same animal: nothing is published and the draft is discarded; the app opens the existing report.
  const openExisting = (sighting: Sighting) => {
    onCreated(sighting)
    onDone(sighting)
  }

  return (
    <div className="report-backdrop">
      <div ref={dialogRef} className="report-page" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onKeyDown={onKeyDown}>
        <header className="report-header">
          <button type="button" className="icon-button" aria-label="Volver" onClick={leave} disabled={publishing}>
            <span aria-hidden="true">←</span>
          </button>
          <h2 id={titleId} className="report-title">
            Nuevo avistamiento
          </h2>
        </header>

        {phase === 'similar' && (
          <div className="report-body">
            <SimilarReports
              items={similar.items}
              answered={otherAnimal}
              now={similar.at}
              listPhotos={services.actions.listPhotos}
              onOther={confirmOtherAnimal}
              onSame={openExisting}
              onBack={backToForm}
            />
          </div>
        )}

        {discarding && (
          <div className="report-body">
            <section className="report-retry" role="alertdialog" aria-labelledby="report-discard-title" aria-describedby="report-discard-text">
              <h3 id="report-discard-title" className="report-label">
                ¿Descartar el reporte?
              </h3>
              <p id="report-discard-text">Si salís ahora se pierden lo que escribiste y las fotos que agregaste.</p>
              <div className="report-retry-actions">
                <button ref={keepEditing} type="button" className="btn btn-primary" onClick={backToForm}>
                  Seguir editando
                </button>
                <button type="button" className="btn btn-outline" onClick={onClose}>
                  Descartar
                </button>
              </div>
            </section>
          </div>
        )}

        {showRetry && (
          <div className="report-body">
            <section className="report-retry" aria-labelledby="report-retry-title">
              <h3 id="report-retry-title" className="report-label">
                Tu reporte ya está en el mapa
              </h3>
              <p role="alert" className="auth-error">
                {failedPhotos === 1 ? 'No pudimos subir 1 foto.' : `No pudimos subir ${failedPhotos} fotos.`} Probá de nuevo cuando tengas mejor conexión.
              </p>
              <div className="report-retry-actions">
                <button type="button" className="btn btn-primary" disabled={publishing} onClick={() => draft.current && void publishNow(draft.current)}>
                  {publishing ? 'Subiendo…' : 'Reintentar subida'}
                </button>
                <button type="button" className="btn btn-quiet" disabled={publishing} onClick={leave}>
                  Seguir sin esas fotos
                </button>
              </div>
            </section>
          </div>
        )}

        {/* Kept mounted while the retry panel shows, so a retry does not restart the GPS and the map. */}
        <form className="report-form" onSubmit={submit} noValidate hidden={showRetry || discarding || phase === 'similar'}>
          <div className="report-body">
            <LocationSection search={services.addressSearch} theme={theme} fallbackCenter={fallbackCenter} location={location} onLocation={setLocation} />
            {errors.location && (
              <p className="auth-error" role="alert">
                {errors.location}
              </p>
            )}

            <PhotoPicker items={photos.items} messages={photos.messages} onAdd={(files) => void photos.add(files)} onRemove={photos.remove} />

            <Choice legend="Especie" name="species" options={SPECIES} labels={SPECIES_LABEL} value={species} error={errors.species} onChange={setSpecies} />
            <Choice legend="Estado" name="status" options={STATUSES} labels={STATUS_LABEL} value={status} error={errors.status} onChange={setStatus} />

            <section className="report-section">
              <label htmlFor="report-description" className="report-label">
                Descripción
              </label>
              <textarea
                id="report-description"
                className="auth-input report-textarea"
                rows={4}
                placeholder="Perro mediano, marrón, collar rojo. Va hacia la estación…"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                aria-invalid={Boolean(errors.description)}
                aria-describedby={errors.description ? 'description-error' : undefined}
              />
              <p className="report-count">
                {description.length}/{DESCRIPTION_MAX}
              </p>
              {errors.description && (
                <p id="description-error" className="auth-error" role="alert">
                  {errors.description}
                </p>
              )}
            </section>
          </div>

          <footer className="report-footer">
            {problem && (
              <p className="auth-error" role="alert">
                {problem}
              </p>
            )}
            <button type="submit" className="btn btn-primary report-submit" disabled={publishing}>
              {publishing ? 'Publicando…' : 'Publicar en el mapa'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}
