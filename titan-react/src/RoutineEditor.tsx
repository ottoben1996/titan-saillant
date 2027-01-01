import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Copy, Dumbbell, Plus, Search, Star, Trash2 } from 'lucide-react'
import type { Exercise, Routine, SetEntry } from './model'
import { addExercise, createCustomExercise, exercisesFor, fold, muscleName } from './exerciseLibrary'
import './editor.css'

type Props = {
  routine: Routine
  customExercises?: Exercise[]
  favorites?: string[]
  onSave: (routine: Routine) => void
  onClose: () => void
}

const setKinds = [
  ['normal', 'Standard'],
  ['warmup', 'Échauffement'],
  ['drop', 'Dégressive'],
  ['failure', 'À l’échec'],
  ['restPause', 'Rest-pause'],
  ['cluster', 'Cluster'],
] as const

function NumberField({ label, value, max, integer = true, onChange }: {
  label: string
  value?: number
  max: number
  integer?: boolean
  onChange: (value: number | undefined) => void
}) {
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(false)
  return (
    <label className="editor-number">
      {label}
      <input
        inputMode={integer ? 'numeric' : 'decimal'}
        value={editing ? text : value === undefined ? '' : String(value).replace('.', ',')}
        placeholder="—"
        onFocus={(event) => {
          setText(event.currentTarget.value)
          setEditing(true)
          event.currentTarget.select()
        }}
        onBlur={() => setEditing(false)}
        onChange={(event) => {
          const next = event.target.value
          const normalized = next.trim().replace(',', '.')
          if (!/^\d{0,6}(?:\.\d{0,3})?$/.test(normalized)) return
          setText(next)
          const parsed = Number(normalized)
          onChange(!normalized || !Number.isFinite(parsed) ? undefined : Math.min(max, integer ? Math.trunc(parsed) : parsed))
        }}
      />
    </label>
  )
}

function timed(exercise: Exercise) {
  return exercise.sets.some((set) => set.sec !== undefined && set.reps === undefined)
}

export default function RoutineEditor({ routine, customExercises, favorites, onSave, onClose }: Props) {
  const [draft, setDraft] = useState(() => structuredClone(routine))
  const [open, setOpen] = useState<string>()
  const [picking, setPicking] = useState(false)
  const [query, setQuery] = useState('')
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [limit, setLimit] = useState(30)
  const [confirm, setConfirm] = useState<string>()
  const [discard, setDiscard] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const previousScroll = useRef(0)
  const focusSearch = useRef<HTMLInputElement>(null)
  const focused = useRef<HTMLElement | null>(null)
  const changed = useRef(false)
  const deferredQuery = useDeferredValue(query)
  const catalog = useMemo(() => exercisesFor(customExercises).map((item) => ({
    ...item, search: fold(`${item.name} ${item.equipment ?? ''} ${muscleName(item.muscle)}`),
  })), [customExercises])
  const favoriteIds = useMemo(() => new Set(favorites), [favorites])

  const results = useMemo(() => {
    const words = fold(deferredQuery).split(/\s+/).filter(Boolean)
    return catalog.filter((item) => (!onlyFavorites || favoriteIds.has(item.id)) && words.every((word) => item.search.includes(word)))
  }, [catalog, deferredQuery, onlyFavorites, favoriteIds])

  useEffect(() => {
    const previous = document.activeElement
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (!picking && focused.current?.isConnected) focused.current.focus({ preventScroll: true })
    if (scroll.current) scroll.current.scrollTop = picking ? 0 : previousScroll.current
    if (picking && matchMedia('(pointer: fine)').matches) focusSearch.current?.focus({ preventScroll: true })
  }, [picking])

  function update(transform: (old: Routine) => Routine) {
    changed.current = true
    setDraft(transform)
  }

  function alter(id: string, transform: (old: Exercise) => Exercise) {
    update((old) => ({ ...old, exercises: old.exercises.map((exercise) => exercise.id === id ? transform(exercise) : exercise) }))
  }

  function setValue(exercise: Exercise, index: number, patch: Partial<SetEntry>) {
    alter(exercise.id, (old) => ({ ...old, sets: old.sets.map((set, at) => at === index ? { ...set, ...patch } : set) }))
  }

  function move(index: number, direction: -1 | 1) {
    if (index + direction < 0 || index + direction >= draft.exercises.length) return
    update((old) => {
      const exercises = [...old.exercises]
      const other = index + direction
      const current = exercises[index]
      exercises[index] = exercises[other]
      exercises[other] = current
      return { ...old, exercises }
    })
  }

  function startPicker(button: HTMLElement) {
    previousScroll.current = scroll.current?.scrollTop ?? 0
    focused.current = button
    setQuery('')
    setOnlyFavorites(false)
    setLimit(30)
    setPicking(true)
  }

  function add(item: Exercise | string) {
    const exercise = addExercise(draft, typeof item === 'string' ? createCustomExercise(item) : item)
    if (!exercise.name) return
    const { id } = exercise
    update((old) => ({ ...old, exercises: [...old.exercises, exercise] }))
    setOpen(id)
    setPicking(false)
    requestAnimationFrame(() => document.getElementById(`editor-${id}`)?.scrollIntoView({ block: 'nearest' }))
  }

  function close() {
    if (picking) setPicking(false)
    else if (changed.current) setDiscard(true)
    else onClose()
  }

  function submit() {
    const name = draft.name.trim()
    if (!name) return
    onSave({
      ...draft, name,
      exercises: draft.exercises.map((exercise) => ({ ...exercise, name: exercise.name.trim() || 'Exercice' })),
    })
  }

  return (
    <div className="editor" role="dialog" aria-modal="true" aria-labelledby="editor-heading" onKeyDown={(event) => {
      if (event.key !== 'Escape') return
      if (discard) setDiscard(false)
      else if (confirm) setConfirm(undefined)
      else close()
      event.stopPropagation()
    }}>
      <header className="editor-bar">
        <button type="button" className="editor-circle" onClick={close} aria-label={picking ? 'Retour aux exercices' : 'Fermer'}>
          <ChevronLeft size={20} />
        </button>
        <h1 id="editor-heading">{picking ? 'Ajouter un exercice' : 'Modifier la séance'}</h1>
      </header>
      <div className="editor-scroll" ref={scroll}>
        {picking ? (
          <div className="editor-picker">
            <label className="editor-search">
              <Search size={20} aria-hidden />
              <input ref={focusSearch} type="search" value={query} aria-label="Rechercher un exercice"
                placeholder="Rechercher un exercice" onChange={(event) => { setQuery(event.target.value); setLimit(30) }} />
            </label>
            <button type="button" className="editor-outline editor-favorites" aria-pressed={onlyFavorites} onClick={() => {
              setOnlyFavorites((old) => !old)
              setLimit(30)
            }}><Star size={16}/> Favoris</button>
            <ul className="editor-results" aria-label="Catalogue">
              {results.slice(0, limit).map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => add(item)}>
                    <span><strong>{item.name}</strong><small>{item.custom ? 'Personnalisé' : item.equipment}</small></span><Plus size={19} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            {!results.length && <p className="editor-muted">Aucun exercice correspondant.</p>}
            {results.length > limit && <button className="editor-outline" type="button" onClick={() => setLimit((old) => old + 30)}>Afficher plus</button>}
            <button type="button" className="editor-outline" disabled={!query.trim()} onClick={() => add(query)}>
              <Plus size={18} /> {query.trim() ? `Créer « ${query.trim()} »` : 'Saisis un nom pour créer un exercice'}
            </button>
          </div>
        ) : (
          <div className="editor-content">
            <label className="editor-text-field">
              Nom de la séance
              <input value={draft.name} maxLength={120} onChange={(event) => {
                const name = event.target.value
                update((old) => ({ ...old, name }))
              }} />
            </label>
            <div className="editor-section-label"><ClipboardList size={17} /> Exercices <span>{draft.exercises.length}</span></div>
            <div className="editor-list">
              {draft.exercises.map((exercise, index) => {
                const expanded = open === exercise.id
                const time = timed(exercise)
                return (
                  <section className="editor-card" id={`editor-${exercise.id}`} key={exercise.id}>
                    <button className="editor-card-title" type="button" aria-expanded={expanded} onClick={() => {
                      setOpen(expanded ? undefined : exercise.id)
                      setConfirm(undefined)
                    }}>
                      <Dumbbell size={19} aria-hidden />
                      <span>
                        <strong>{exercise.name}</strong>
                        <small>{exercise.sets.length} {exercise.sets.length === 1 ? 'série' : 'séries'} · {exercise.rest} s de repos</small>
                      </span>
                      {expanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    </button>
                    {expanded && <div className="editor-details">
                      <div className="editor-edit-actions">
                        <button className="editor-circle" type="button" aria-label="Monter l’exercice" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={19} /></button>
                        <button className="editor-circle" type="button" aria-label="Descendre l’exercice" disabled={index === draft.exercises.length - 1} onClick={() => move(index, 1)}><ArrowDown size={19} /></button>
                        <button className="editor-circle editor-delete" type="button" aria-label="Supprimer l’exercice" onClick={() => setConfirm(exercise.id)}><Trash2 size={18} /></button>
                      </div>
                      {confirm === exercise.id && <div className="editor-confirm">
                        <p>Supprimer cet exercice ?</p>
                        <button className="editor-outline" type="button" onClick={() => setConfirm(undefined)}>Annuler</button>
                        <button className="editor-outline editor-delete" type="button" onClick={() => {
                          update((old) => ({ ...old, exercises: old.exercises.filter((item) => item.id !== exercise.id) }))
                          setConfirm(undefined)
                          setOpen(undefined)
                        }}>Supprimer</button>
                      </div>}
                      <label className="editor-text-field">
                        Nom de l’exercice
                        <input value={exercise.name} maxLength={120} onChange={(event) => {
                          const name = event.target.value
                          alter(exercise.id, (old) => ({ ...old, name }))
                        }} onBlur={() => {
                          if (!exercise.name.trim()) alter(exercise.id, (old) => ({ ...old, name: 'Exercice' }))
                        }} />
                      </label>
                      <div className="editor-options">
                        <div className="editor-toggle" aria-label="Type de série">
                          <button type="button" aria-pressed={!time} onClick={() => alter(exercise.id, (old) => ({
                            ...old, sets: old.sets.map((set) => ({ ...set, sec: undefined, reps: set.reps ?? 10 })),
                          }))}>Répétitions</button>
                          <button type="button" aria-pressed={time} onClick={() => alter(exercise.id, (old) => ({
                            ...old, sets: old.sets.map((set) => ({ ...set, reps: undefined, repsMax: undefined, sec: set.sec ?? 30 })),
                          }))}>Temps</button>
                        </div>
                        <NumberField label="Repos (s)" value={exercise.rest} max={600} onChange={(rest) => {
                          alter(exercise.id, (old) => ({ ...old, rest: rest ?? 0 }))
                        }} />
                        <label className="editor-checkbox"><input type="checkbox" checked={exercise.eachSide ?? false}
                          onChange={(event) => {
                            const eachSide = event.target.checked
                            alter(exercise.id, (old) => ({ ...old, eachSide }))
                          }} /> Chaque côté</label>
                      </div>
                      <div className="editor-sets">
                        {exercise.sets.map((set, at) => (
                          <div className="editor-set-group" key={at}>
                            <div className="editor-set">
                              <span className="editor-set-index">{at + 1}</span>
                              <NumberField label={time ? 'Temps (s)' : 'Rép.'} value={time ? set.sec : set.reps} max={time ? 7200 : 1000}
                                onChange={(value) => setValue(exercise, at, time ? { sec: value ?? 0 } : { reps: value })} />
                              <NumberField label="Poids (kg)" value={set.kg} max={5000} integer={false} onChange={(kg) => setValue(exercise, at, { kg })} />
                              <button type="button" className="editor-circle" aria-label={`Dupliquer la série ${at + 1}`}
                                onClick={() => alter(exercise.id, (old) => ({
                                  ...old, sets: [...old.sets.slice(0, at + 1), { ...old.sets[at] }, ...old.sets.slice(at + 1)],
                                }))}><Copy size={16}/></button>
                              <button type="button" className="editor-circle editor-delete" disabled={exercise.sets.length === 1}
                                aria-label={`Supprimer la série ${at + 1}`} onClick={() => alter(exercise.id, (old) => ({
                                  ...old, sets: old.sets.filter((_, position) => position !== at),
                                }))}><Trash2 size={16}/></button>
                            </div>
                            <label className="editor-set-kind">
                              Type
                              <select aria-label={`Type de la série ${at + 1}`} value={set.warmup ? 'warmup' : set.kind ?? 'normal'}
                                onChange={(event) => {
                                  const kind = event.target.value
                                  setValue(exercise, at, { kind, warmup: kind === 'warmup' })
                                }}>
                                {setKinds.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                              </select>
                            </label>
                          </div>
                        ))}
                      </div>
                      <button type="button" className="editor-outline" onClick={() => alter(exercise.id, (old) => ({
                        ...old, sets: [...old.sets, { ...old.sets.at(-1), note: undefined }],
                      }))}><Plus size={16} /> Ajouter une série</button>
                      <label className="editor-text-field">
                        Consignes
                        <textarea rows={2} placeholder="Placement, tempo, matériel…" value={exercise.notes} onChange={(event) => {
                          const notes = event.target.value
                          alter(exercise.id, (old) => ({ ...old, notes }))
                        }} />
                      </label>
                    </div>}
                  </section>
                )
              })}
            </div>
            <button type="button" className="editor-outline" onClick={(event) => startPicker(event.currentTarget)}><Plus size={18} /> Ajouter un exercice</button>
          </div>
        )}
      </div>
      {!picking && <footer className="editor-footer">
        {discard ? <div className="editor-confirm">
          <p>Quitter sans enregistrer ?</p>
          <button type="button" className="editor-outline" onClick={() => setDiscard(false)}>Continuer</button>
          <button type="button" className="editor-outline editor-delete" onClick={onClose}>Quitter</button>
        </div> : <button className="editor-save" type="button" disabled={!draft.name.trim()} onClick={submit}>Enregistrer la séance</button>}
      </footer>}
    </div>
  )
}
