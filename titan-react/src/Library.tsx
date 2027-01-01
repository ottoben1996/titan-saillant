import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Dumbbell, Plus, Search, Star } from 'lucide-react'
import { mmss, type Exercise, type SetEntry, type UserData } from './model'
import {
  addExercise, baseExerciseId, createCustomExercise, equipmentOptions, exercisesFor, fold, muscleName, muscleOptions,
  type LibraryExercise,
} from './exerciseLibrary'
import { planLabel } from './store'
import Technique from './Technique'
import rawDetails from './library.catalog.json'
import './library.css'

type Props = {
  data: UserData
  save: (patch: Partial<UserData>) => void
  close: () => void
}
type Details = [steps: string[], aliases: string[], level: string, secondary: string[]]
const details = rawDetails as unknown as Record<string, Details | undefined>
const pageSize = 32
const formatDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' })
const formatNumber = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

export default function Library({ data, save, close }: Props) {
  const [query, setQuery] = useState('')
  const [muscle, setMuscle] = useState('')
  const [equipment, setEquipment] = useState('')
  const [filter, setFilter] = useState<'all' | 'favorite' | 'custom'>('all')
  const [limit, setLimit] = useState(pageSize)
  const [selectedId, setSelectedId] = useState<string>()
  const [edit, setEdit] = useState<'new' | 'existing'>()
  const [destination, setDestination] = useState('')
  const [chooseRoutine, setChooseRoutine] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [notice, setNotice] = useState('')
  const modal = useRef<HTMLDialogElement>(null)
  const scrolling = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const listTop = useRef(0)
  const previousRow = useRef<HTMLButtonElement>(null)
  const deferredQuery = useDeferredValue(query)

  const favorites = useMemo(() => new Set(data.favorites), [data.favorites])
  const catalog = useMemo(() => exercisesFor(data.customExercises).map((entry) => ({
    ...entry,
    search: fold([entry.name, muscleName(entry.muscle), entry.equipment, ...(details[entry.id]?.[1] ?? [])].join(' ')),
  })), [data.customExercises])
  const results = useMemo(() => {
    const words = fold(deferredQuery).split(/\s+/).filter(Boolean)
    return catalog.filter((entry) => {
      if (filter === 'favorite' && !favorites.has(entry.id)) return false
      if (filter === 'custom' && !entry.custom) return false
      if (muscle && entry.muscle !== muscle) return false
      if (equipment && entry.equipment !== equipment) return false
      return words.every((word) => entry.search.includes(word))
    })
  }, [catalog, deferredQuery, equipment, favorites, filter, muscle])

  const selected = catalog.find((entry) => entry.id === selectedId)
  const selectedDetails = selected && details[selected.id]
  const history = useMemo(() => selectedId ? data.history.flatMap((workout) => {
    const sets = workout.exercises
      .filter((entry) => baseExerciseId(entry.id) === selectedId)
      .flatMap((entry) => entry.sets)
    return sets.length ? [{ id: workout.id, date: workout.date, sets }] : []
  }).sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 5) : [], [data.history, selectedId])
  const routines = useMemo(() => [...data.routines].sort((a, b) =>
    Number(b.plan === data.plan) - Number(a.plan === data.plan) || a.plan - b.plan || a.day - b.day,
  ), [data.routines, data.plan])

  useEffect(() => {
    const element = modal.current
    if (!element) return
    element.showModal()
    return () => element.close()
  }, [])

  useEffect(() => {
    if (!scrolling.current) return
    scrolling.current.scrollTop = selectedId || edit ? 0 : listTop.current
    if (selectedId || edit) heading.current?.focus({ preventScroll: true })
    else previousRow.current?.focus({ preventScroll: true })
  }, [selectedId, edit])

  function open(entry: LibraryExercise, button: HTMLButtonElement) {
    listTop.current = scrolling.current?.scrollTop ?? 0
    previousRow.current = button
    setNotice('')
    setSelectedId(entry.id)
  }

  function backward() {
    if (edit) setEdit(undefined)
    else if (selected) {
      setSelectedId(undefined)
      setChooseRoutine(false)
      setConfirmDelete(false)
    } else close()
  }

  function toggleFavorite(id: string) {
    const next = new Set(favorites)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    save({ favorites: [...next] })
  }

  function keepCustom(exercise: Exercise) {
    const existing = data.customExercises ?? []
    save({
      customExercises: existing.some(({ id }) => id === exercise.id)
        ? existing.map((entry) => entry.id === exercise.id ? exercise : entry)
        : [...existing, exercise],
    })
    setSelectedId(exercise.id)
    setEdit(undefined)
    setNotice('Exercice enregistré.')
  }

  function removeCustom(entry: Exercise) {
    save({
      customExercises: data.customExercises?.filter(({ id }) => id !== entry.id),
      favorites: [...favorites].filter((id) => id !== entry.id),
    })
    setConfirmDelete(false)
    setChooseRoutine(false)
    setSelectedId(undefined)
    setNotice('Exercice retiré de ta bibliothèque.')
  }

  function addToRoutine(entry: Exercise) {
    const routine = routines.find(({ id }) => id === destination)
    if (!routine) return
    const exercise = addExercise(routine, entry)
    save({
      routines: data.routines.map((item) => item.id === destination ? {
        ...item, exercises: [...item.exercises, exercise],
      } : item),
    })
    setChooseRoutine(false)
    setNotice(`Ajouté à « ${routine.name} ».`)
  }

  const favoriteButton = (entry: Exercise) => <button
    type="button" className="library-icon library-star" aria-pressed={favorites.has(entry.id)}
    aria-label={`Favori · ${entry.name}`} onClick={() => toggleFavorite(entry.id)}
  ><Star size={20} fill={favorites.has(entry.id) ? 'currentColor' : 'none'} /></button>

  return <dialog className="library" ref={modal} aria-labelledby="library-title" onCancel={(event) => {
    event.preventDefault()
    backward()
  }}>
    <header className="library-header">
      <button type="button" className="library-icon" aria-label={selected || edit ? 'Retour' : 'Fermer les exercices'} onClick={backward}>
        <ChevronLeft size={22}/>
      </button>
      <h1 id="library-title" tabIndex={-1} ref={heading}>{edit ? (edit === 'new' ? 'Nouvel exercice' : 'Modifier l’exercice') : (selected ? 'Fiche exercice' : 'Exercices')}</h1>
      {selected && !edit && favoriteButton(selected)}
      {!selected && !edit && <button type="button" className="library-icon library-new" aria-label="Créer un exercice" onClick={() => {
        listTop.current = scrolling.current?.scrollTop ?? 0
        setNotice('')
        setEdit('new')
      }}><Plus size={22}/></button>}
    </header>
    <div className="library-scroll" ref={scrolling}>
      {notice && <p className="library-notice" role="status">{notice}</p>}
      {edit ? <CustomExerciseForm initial={edit === 'existing' ? selected : undefined} onSubmit={keepCustom}/> : selected ? (
        <div className="library-detail">
          <div className="library-title">
            <h2>{selected.name}</h2>
            <p>{[muscleName(selected.muscle), selected.equipment, selectedDetails?.[2]].filter(Boolean).join(' · ') || 'Exercice personnalisé'}</p>
          </div>
          <Technique key={selected.id} art={selected.art}/>
          {!chooseRoutine && <button type="button" className="primary" onClick={() => {
            setNotice('')
            setDestination(routines[0]?.id ?? '')
            setChooseRoutine(true)
          }}><Plus size={19}/> Ajouter à une séance</button>}
          {chooseRoutine && <form className="library-form" onSubmit={(event) => { event.preventDefault(); addToRoutine(selected) }}>
            <label>Séance
              <select value={destination} onChange={(event) => setDestination(event.target.value)} required>
                <option value="" disabled>Choisir une séance</option>
                {routines.map((routine) => <option key={routine.id} value={routine.id}>{routine.name} · {planLabel(data, routine.plan)}</option>)}
              </select>
            </label>
            <div className="library-actions">
              <button type="button" className="secondary" onClick={() => setChooseRoutine(false)}>Annuler</button>
              <button className="primary" disabled={!destination}>Ajouter</button>
            </div>
          </form>}
          {(selected.notes || !!selectedDetails?.[0].length) && <section className="library-section">
            <h3>Consignes</h3>
            {selected.notes && <p>{selected.notes}</p>}
            {!!selectedDetails?.[0].length && <ol lang="en">{selectedDetails[0].map((step, index) => <li key={index}>{step}</li>)}</ol>}
          </section>}
          {!!selectedDetails?.[3].length && <section className="library-section">
            <h3>Muscles secondaires</h3>
            <p>{selectedDetails[3].map(muscleName).join(' · ')}</p>
          </section>}
          <section className="library-section">
            <h3>Dernières séances</h3>
            {history.length ? <ul>
              {history.map(({ id, date, sets }) => <li key={id}><strong>{formatDate.format(Date.parse(date))}</strong><p>{sets.map(describeSet).join(' · ')}</p></li>)}
            </ul> : <p>Aucune série enregistrée pour cet exercice.</p>}
          </section>
          {selected.custom && (!confirmDelete ? <div className="library-actions">
            <button type="button" className="secondary" onClick={() => { setEdit('existing'); setNotice('') }}>Modifier</button>
            <button type="button" className="secondary library-danger" onClick={() => setConfirmDelete(true)}>Supprimer</button>
          </div> : <section className="library-section">
            <h3>Retirer cet exercice de la bibliothèque ?</h3>
            <p>Les séries et les séances déjà créées sont conservées.</p>
            <div className="library-actions">
              <button type="button" className="secondary" onClick={() => setConfirmDelete(false)}>Annuler</button>
              <button type="button" className="secondary library-danger" onClick={() => removeCustom(selected)}>Retirer</button>
            </div>
          </section>)}
        </div>
      ) : (
        <>
          <label className="library-search">
            <Search size={20} aria-hidden/>
            <input type="search" value={query} aria-label="Rechercher un exercice" placeholder="Rechercher un exercice"
              onChange={(event) => { setQuery(event.target.value); setLimit(pageSize) }}/>
          </label>
          <div className="library-tabs" aria-label="Périmètre du catalogue">
            {([['all', 'Tout'], ['favorite', 'Favoris'], ['custom', 'Perso']] as const).map(([id, label]) => (
              <button type="button" key={id} aria-pressed={filter === id}
                onClick={() => { setFilter(id); setLimit(pageSize) }}>{label}</button>
            ))}
          </div>
          <div className="library-filters">
            <select aria-label="Muscle" value={muscle} onChange={(event) => { setMuscle(event.target.value); setLimit(pageSize) }}>
              <option value="">Tous les muscles</option>
              {muscleOptions.map((id) => <option key={id} value={id}>{muscleName(id)}</option>)}
            </select>
            <select aria-label="Matériel" value={equipment} onChange={(event) => { setEquipment(event.target.value); setLimit(pageSize) }}>
              <option value="">Tout le matériel</option>
              {equipmentOptions.map((name) => <option key={name}>{name}</option>)}
            </select>
          </div>
          <p className="library-count" aria-live="polite">{results.length} {results.length === 1 ? 'exercice' : 'exercices'}</p>
          {results.length === 0 && <p className="library-empty">{filter === 'favorite' && !favorites.size
            ? 'Ajoute une étoile à tes exercices préférés pour les retrouver ici.'
            : filter === 'custom' && !data.customExercises?.length
              ? 'Appuie sur + pour créer ton premier exercice.'
              : 'Aucun résultat avec ces filtres.'}</p>}
          <ul className="library-results">
            {results.slice(0, limit).map((entry) => <li key={entry.id}>
              <button type="button" className="library-result" onClick={(event) => open(entry, event.currentTarget)}>
                <span className="library-glyph"><Dumbbell size={19}/></span>
                <span className="library-result-text"><strong>{entry.name}</strong>
                  <small>{[entry.equipment, muscleName(entry.muscle)].filter(Boolean).join(' · ') || 'Personnalisé'}</small>
                </span>
                <ChevronRight size={16} aria-hidden/>
              </button>
              {favoriteButton(entry)}
            </li>)}
          </ul>
          {results.length > limit && <button type="button" className="secondary library-more" onClick={() => setLimit((value) => value + pageSize)}>Afficher plus</button>}
        </>
      )}
    </div>
  </dialog>
}

function describeSet(set: SetEntry) {
  const result = set.sec != null ? mmss(set.sec) : `${set.reps ?? 0} rép.`
  return set.kg ? `${result} × ${formatNumber.format(set.kg)} kg` : result
}

function CustomExerciseForm({ initial, onSubmit }: { initial?: Exercise; onSubmit: (exercise: Exercise) => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [muscle, setMuscle] = useState(initial?.muscle ?? '')
  const [equipment, setEquipment] = useState(initial?.equipment ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [time, setTime] = useState(initial?.sets[0]?.sec !== undefined)
  const [eachSide, setEachSide] = useState(initial?.eachSide ?? false)
  const [rest, setRest] = useState(String(initial?.rest ?? 90))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) return
    const base = initial ?? createCustomExercise(name)
    const sameMode = time === (initial?.sets[0]?.sec !== undefined)
    onSubmit({
      ...base, name: name.trim(), muscle: muscle || undefined, equipment: equipment || undefined,
      notes: notes.trim(), eachSide, rest: Math.min(600, Math.max(0, Math.round(Number(rest) || 0))),
      sets: initial && sameMode ? base.sets : [time ? { sec: 30 } : { reps: 10 }],
    })
  }

  return <form className="library-form" onSubmit={submit}>
    <label>Nom de l’exercice
      <input value={name} onChange={(event) => setName(event.target.value)} required maxLength={120}/>
    </label>
    <div className="library-filters">
      <label>Muscle principal
        <select value={muscle} onChange={(event) => setMuscle(event.target.value)}>
          <option value="">Non renseigné</option>
          {muscleOptions.map((id) => <option key={id} value={id}>{muscleName(id)}</option>)}
        </select>
      </label>
      <label>Matériel
        <select value={equipment} onChange={(event) => setEquipment(event.target.value)}>
          <option value="">Non renseigné</option>
          {equipmentOptions.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
    </div>
    <div className="library-filters">
      <label>Type
        <select value={time ? 'temps' : 'répétitions'} onChange={(event) => setTime(event.target.value === 'temps')}>
          <option value="répétitions">Répétitions</option><option value="temps">Chronométré</option>
        </select>
      </label>
      <label>Repos (s)
        <input type="number" inputMode="numeric" min={0} max={600} value={rest} onChange={(event) => setRest(event.target.value)}/>
      </label>
    </div>
    <label className="library-check"><input type="checkbox" checked={eachSide} onChange={(event) => setEachSide(event.target.checked)}/> Chaque côté</label>
    <label>Consignes
      <textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000}/>
    </label>
    <button className="primary" disabled={!name.trim()}>Enregistrer l’exercice</button>
  </form>
}
