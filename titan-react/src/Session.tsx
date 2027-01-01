import { useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import {
  ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight, Info, List, LockKeyhole,
  Maximize, Minus, MoreVertical, Pause, Pin, Play, Plus, RotateCcw, SlidersHorizontal,
  Smartphone, Timer, X,
} from 'lucide-react'
import { mmss, volume, type Exercise, type SetEntry, type Settings, type Workout } from './model'
import { exercisesFor, fold, muscleName } from './exerciseLibrary'
import Technique from './Technique'
import {
  addSet, adjustClock, advanceClock, changeSet, clearSet, currentSetIndex, deferExercise, elapsedSeconds,
  estimatedSeconds, expressPlan, goToExercise, insertExercise, newClock, rateSet, readinessPlan, secondsLeft, stopwatchSeconds,
  startSetClock, toggleClockPause, toggleSessionPause, toggleStopwatch, toWorkout, undoSet, validateSet,
  type Clock, type Live, type SetTarget,
} from './sessionState'
import './session.css'

type Props = {
  minimized?: boolean
  live: Live
  onChange: (live: Live) => void
  onMinimize: () => void
  onEnd: (completed: Workout | null) => void
  settings: Settings
  customExercises?: Exercise[]
}

type Editable = 'reps' | 'kg' | 'sec' | 'rest' | 'km' | 'watts'
type SheetMode = 'detail' | 'express' | 'defer' | 'readiness' | 'machine' | 'session' | 'note' | 'series' | 'edit' | 'rest' | 'summary' | 'discard' | 'overview' | 'exercise' | 'catalog'

const fieldLabels: Record<Editable, string> = {
  reps: 'Répétitions', kg: 'Poids (kg)', sec: 'Durée (secondes)', rest: 'Repos (secondes)',
  km: 'Distance (km)', watts: 'Puissance (W)',
}


function useWholeSeconds(read: () => number, active: boolean) {
  const readRef = useRef(read)
  readRef.current = read
  const [, setStamp] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let previous = readRef.current()
    function schedule() {
      if (timer !== undefined) clearTimeout(timer)
      const current = readRef.current()
      if (current !== previous) {
        previous = current
        setStamp(Date.now())
      }
      if (document.visibilityState !== 'hidden') timer = setTimeout(schedule, 145)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [active])
  return read()
}

const clockTime = (seconds: number) => mmss(Math.max(0, seconds))
const timeValue = (seconds: number) => clockTime(seconds).replace(/^0(?=\d:)/, '')
const formatNumber = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

function Elapsed({ live }: { live: Live }) {
  const seconds = useWholeSeconds(() => elapsedSeconds(live), live.pausedAt == null)
  return <span className="session-elapsed" aria-label="Temps de la séance">{clockTime(seconds)}</span>
}

function ClockDigits({ clock, pausedAt, seconds, className = '' }: {
  clock?: Clock | null
  pausedAt?: number | null
  seconds?: number
  className?: string
}) {
  const left = useWholeSeconds(
    () => clock ? secondsLeft(clock, pausedAt ?? Date.now()) : seconds ?? 0,
    !!clock && pausedAt == null && clock.remainingMs == null,
  )
  return <span className={`session-digits ${className}`}>{clockTime(left)}</span>
}

function StopwatchDigits({ live }: { live: Live }) {
  const seconds = useWholeSeconds(() => stopwatchSeconds(live), live.stopwatch.from != null)
  return <span className="session-digits">{clockTime(seconds)}</span>
}

function Progress({ clock, pausedAt }: { clock: Clock; pausedAt?: number | null }) {
  const progress = useWholeSeconds(
    () => secondsLeft(clock, pausedAt ?? Date.now()),
    pausedAt == null && clock.remainingMs == null,
  )
  const fraction = Math.max(0, Math.min(1, progress * 1000 / Math.max(1, clock.totalMs)))
  return <span className="session-progress" aria-hidden="true"><span style={{ transform: `scaleX(${fraction})` }} /></span>
}

function Intro({ clock, name, onSkip }: { clock: Clock; name: string; onSkip: () => void }) {
  const left = useWholeSeconds(() => secondsLeft(clock), true)
  return (
    <div className="session-cover">
      <button className="session-count" aria-label="Commencer tout de suite" onClick={onSkip}>
        <span className="session-kicker">Prépare-toi</span>
        <strong className="session-count-number">{Math.max(1, left)}</strong>
        <strong>{name}</strong>
        <small>Touche pour commencer tout de suite</small>
      </button>
    </div>
  )
}

function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const before = document.activeElement
    ref.current?.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])
  return (
    <div className="session-sheet-layer">
      <button className="session-backdrop" onClick={onClose} aria-label="Fermer" tabIndex={-1} />
      <section ref={ref} className="session-sheet" tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </section>
    </div>
  )
}

function Adjust({ label, value, onMinus, onPlus, onEdit, disabled }: {
  label: string
  value: string
  onMinus: () => void
  onPlus: () => void
  onEdit: () => void
  disabled?: boolean
}) {
  return (
    <div className="session-input">
      <span>{label}</span>
      <button className="session-value" onClick={onEdit} aria-label={`Modifier ${label}, ${value}`} disabled={disabled}>{value}</button>
      <button className="session-adjust" aria-label={`Diminuer ${label}`} onClick={onMinus} disabled={disabled}><Minus size={19} /></button>
      <button className="session-adjust" aria-label={`Augmenter ${label}`} onClick={onPlus} disabled={disabled}><Plus size={19} /></button>
    </div>
  )
}

function useWakeLock(awake: boolean) {
  useEffect(() => {
    if (!awake || !navigator.wakeLock) return
    let lock: WakeLockSentinel | undefined
    let done = false
    async function acquire() {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (done) await next.release()
        else lock = next
      } catch {
        // Safari or the operating system can deny the lock at any time.
      }
    }
    void acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release().catch(() => undefined)
    }
  }, [awake])
}

export default function Session({ live, minimized=false, onChange, onMinimize, onEnd, settings, customExercises }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [menu, setMenu] = useState(false)
  const [sheet, setSheet] = useState<SheetMode | null>(null)
  const [minutes, setMinutes] = useState(30)
  const [tired, setTired] = useState(false)
  const [sore, setSore] = useState(false)
  const [edit, setEdit] = useState<Editable>('reps')
  const [editTarget, setEditTarget] = useState<SetTarget | null>(null)
  const [sheetExercise, setSheetExercise] = useState<number | null>(null)
  const [replaceExercise, setReplaceExercise] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [catalogLimit, setCatalogLimit] = useState(30)
  const catalogQuery = useDeferredValue(query)
  const [draft, setDraft] = useState('')
  const [holdingUnlock, setHoldingUnlock] = useState(false)
  const unlockTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const bodyRef = useRef<HTMLElement>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const soundUnlocked = useRef(false)
  const current = useRef({ live, settings, onChange })
  current.current = { live, settings, onChange }
  const exercise = live.routine.exercises[live.i]
  const j = live.clock?.setIndex ?? currentSetIndex(live)
  const entry = exercise?.sets[j]
  const clock = live.clock
  const rest = clock?.kind === 'rest'
  const holding = clock != null && clock.kind !== 'rest' && clock.kind !== 'intro'
  const paused = live.pausedAt != null
  const timed = (entry?.sec ?? 0) > 0
  const listView = live.view === 'list'
  const cardsView = live.view === 'cards'
  const focusedExercise = live.routine.exercises[sheetExercise ?? live.i]
  const completedSets = useMemo(() => live.done.reduce((total, sets) => total + sets.filter(Boolean).length, 0), [live.done])
  const plannedSets = useMemo(() => live.routine.exercises.reduce((total, item) => total + item.sets.length, 0), [live.routine])
  const totalVolume = useMemo(() => volume(toWorkout(live)), [live.done, live.routine])
  const matches = useMemo(() => {
    if (sheet !== 'catalog') return []
    const search = fold(catalogQuery)
    return exercisesFor(customExercises).filter(item => fold([item.name, muscleName(item.muscle), item.equipment].join(' ')).includes(search))
  }, [sheet, catalogQuery, customExercises])
  const allDone = useMemo(() => !live.done.some(sets => sets.some(set => !set)), [live.done])
  const estimate = useMemo(() => estimatedSeconds(live), [live.routine, live.done])
  const proposal = useMemo(() => sheet === 'express' ? expressPlan(live, minutes) : null, [live, minutes, sheet])
  const lighter = useMemo(() => sheet === 'readiness' ? readinessPlan(live, tired, sore) : null, [live, tired, sore, sheet])
  const summary = useMemo(() => sheet === 'summary' ? toWorkout(live) : null, [live, sheet])
  const phaseLabel = clock?.kind === 'prepare' ? 'Prépare-toi' : clock?.kind === 'switch'
    ? 'Change de côté' : holding && exercise?.eachSide ? `Côté ${clock.side ?? 1} sur 2` : 'Temps restant'
  const titleTime = exercise?.eachSide ? 'Temps / côté' : 'Durée'

  useWakeLock(settings.awake && !paused)
  useEffect(()=>{
    if(allDone&&!minimized&&!live.lock){
      setExpanded(false)
      setSheet('summary')
    }
  },[allDone,minimized,live.lock])

  function alertClock(config: Settings) {
    if (config.sound && audio.current) {
      audio.current.muted = false
      audio.current.currentTime = 0
      void audio.current.play().catch(() => undefined)
    }
    if (config.vibrate && navigator.vibrate) navigator.vibrate(140)
  }

  useEffect(() => {
    if (!clock || paused || clock.remainingMs != null) return
    let timer: ReturnType<typeof setTimeout>
    function tick() {
      clearTimeout(timer)
      const state = current.current
      const active = state.live.clock
      if (!active || state.live.pausedAt != null || active.remainingMs != null) return
      const now = Date.now()
      const corrected = advanceClock(state.live, state.settings, now)
      if (corrected !== state.live) {
        if (active.kind !== 'intro') alertClock(state.settings)
        if (active.kind === 'rest' || (active.kind === 'work' && corrected.i !== state.live.i)) setExpanded(false)
        state.onChange(corrected)
      } else {
        timer = setTimeout(tick, Math.min(2_147_483_647, Math.max(16, active.deadline - now + 3)))
      }
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', tick)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', tick)
    }
  }, [clock, paused])

  useEffect(() => {
    if (!listView && bodyRef.current) bodyRef.current.scrollTop = 0
  }, [live.i, live.view, listView])

  useEffect(() => {
    if (listView && !minimized) bodyRef.current?.querySelector('[data-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [listView, minimized])

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (minimized || event.key !== 'Escape') return
      if (sheet) setSheet(null)
      else if (menu) setMenu(false)
      else if (expanded) setExpanded(false)
      else if (!live.lock) onMinimize()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [expanded, live.lock, menu, onMinimize, sheet, minimized])

  useEffect(() => () => clearTimeout(unlockTimer.current), [])

  function unlockAudio() {
    if (!settings.sound || !audio.current || soundUnlocked.current) return
    const element = audio.current
    soundUnlocked.current = true
    element.muted = true
    void element.play().then(() => {
      element.pause()
      element.currentTime = 0
      element.muted = false
    }).catch(() => { soundUnlocked.current = false; element.muted = false })
  }

  function closeSheet() { setSheet(null); setSheetExercise(null) }
  function openSheet(mode: SheetMode, index: number | null = null) {
    setMenu(false)
    setSheetExercise(index)
    if (mode === 'note') setDraft(live.note ?? '')
    if (mode === 'machine') setDraft(live.machine?.[live.routine.exercises[index ?? live.i]?.id ?? ''] ?? '')
    if (mode === 'readiness') { setTired(false); setSore(false) }
    setSheet(mode)
  }
  function openEditor(field: Editable, target: SetTarget = { exerciseIndex: live.i, setIndex: j }) {
    const targetExercise = live.routine.exercises[target.exerciseIndex]
    setEdit(field)
    setEditTarget(target)
    setDraft(String(field === 'rest' ? targetExercise?.rest ?? 0 : targetExercise?.sets[target.setIndex]?.[field] ?? 0))
    openSheet('edit')
  }
  function startHold(target: SetTarget = { exerciseIndex: live.i, setIndex: j }) {
    unlockAudio()
    onChange(startSetClock(live, settings, target))
  }
  function validate(target?: SetTarget) {
    unlockAudio()
    const next = validateSet(live, settings, Date.now(), target)
    if (next === live) return
    const done = !next.done.some(sets => sets.some(set => !set))
    onChange(next)
    if (done) openSheet('summary')
    setExpanded(false)
  }
  function go(index: number) {
    onChange(goToExercise(live, index))
    setSheet(null)
    setExpanded(false)
  }
  function stopRest() {
    onChange({ ...live, clock: null })
    setExpanded(false)
  }
  function toggleHoldPause() {
    if (clock) onChange({ ...live, clock: toggleClockPause(clock) })
  }
  function changeValue(field: Exclude<Editable, 'rest'>, step: number) {
    const currentValue = entry?.[field] ?? 0
    const next = Math.max(field === 'kg' ? 0 : 1, Math.round((currentValue + step) * 100) / 100)
    onChange(changeSet(live, j, { [field]: next }))
  }
  function saveValue() {
    if (!draft.trim() || !editTarget) return
    const input = Number(draft.replace(',', '.'))
    if (!Number.isFinite(input)) return
    const { exerciseIndex, setIndex } = editTarget
    const clamped = Math.max(edit === 'reps' || edit === 'sec' ? 1 : 0, Math.min(edit === 'sec' || edit === 'rest' ? 18000 : 1000, input))
    const value = edit === 'kg' || edit === 'km' ? clamped : Math.round(clamped)
    if (edit === 'rest') {
      const routine = {
        ...live.routine,
        exercises: live.routine.exercises.map((item, index) => index === exerciseIndex ? { ...item, rest: value } : item),
      }
      const activeRest = clock?.kind === 'rest' && exerciseIndex === live.i
      onChange({ ...live, routine, clock: activeRest ? value ? newClock('rest', value, live.pausedAt ?? Date.now()) : null : live.clock })
    } else {
      onChange(changeSet(live, setIndex, { [edit]: value }, exerciseIndex))
    }
    closeSheet()
  }
  function changeView(view: Live['view']) {
    onChange({ ...live, view })
    setMenu(false)
  }
  function unlock() {
    setHoldingUnlock(false)
    onChange({ ...current.current.live, lock: undefined })
  }
  function cancelUnlock() {
    setHoldingUnlock(false)
    clearTimeout(unlockTimer.current)
  }
  function setLock(lock: Live['lock']) {
    setMenu(false)
    onChange({ ...live, lock })
  }
  function stopHold() {
    if (clock?.remainingMs != null) validate({ exerciseIndex: live.i, setIndex: j })
    else {
      onChange({ ...live, clock: null })
      setExpanded(false)
    }
  }
  function toggleMainPause() {
    onChange(toggleSessionPause(live))
  }
  function openCatalog(replace: number | null = null) {
    setReplaceExercise(replace)
    setQuery('')
    setCatalogLimit(30)
    openSheet('catalog')
  }
  function selectExercise(item: Exercise) {
    const updated = insertExercise(live, item, replaceExercise)
    if (updated === live) return
    onChange(updated)
    closeSheet()
  }

  function exerciseRows(item: Exercise, exerciseIndex: number) {
    const results = live.done[exerciseIndex] ?? []
    const previous = live.previous?.[item.id]
    const timedOnly = item.sets.every(set => set.sec != null)
    const showLoad = item.sets.some(set => !set.sec || set.kg != null)
    const columns = ['3.3rem']
    if (listView) columns.push('minmax(0, 1fr)')
    columns.push('minmax(0, 1fr)')
    if (showLoad) columns.push('minmax(0, 1fr)')
    columns.push('2.75rem')
    return (
      <div className="session-set-table" style={{ gridTemplateColumns: columns.join(' ') }}>
        <div className="session-set-head">
          <span>Série</span>
          {listView && <span>Précédent</span>}
          <span>{timedOnly ? item.eachSide ? 'Temps / côté' : 'Temps' : item.eachSide ? 'Rép. / côté' : 'Rép.'}</span>
          {showLoad && <span>kg</span>}
          <span className="session-sr-only">Validation</span>
        </div>
        {item.sets.map((set, setIndex) => {
          const target = { exerciseIndex, setIndex }
          const result = results[setIndex]
          const value = result ?? set
          const before = previous?.[setIndex]
          const label = `série ${setIndex + 1}, ${item.name}`
          const active = exerciseIndex === live.i && setIndex === j
          const startsTimer = !result && !!set.sec
          const warmup = set.warmup || set.kind === 'warmup'
          return (
            <div className="session-set-row" data-current={active} data-done={!!result} key={setIndex}>
              <span className="session-set-index" title={warmup ? 'Échauffement' : undefined}>{warmup && <sup>É</sup>}{setIndex + 1}</span>
              {listView && <span className="session-set-previous" title={before ? describeSet(before) : undefined}>{before ? briefSet(before) : '—'}</span>}
              <button className="session-set-cell" aria-label={`Modifier ${set.sec != null ? 'la durée' : 'les répétitions'}, ${label}`} disabled={holding || paused} onClick={() => openEditor(set.sec != null ? 'sec' : 'reps', target)}>
                {value.sec != null ? timeValue(value.sec) : formatNumber.format(value.reps ?? 0)}
              </button>
              {showLoad && (set.sec && set.kg == null ? <span>—</span> : <button className="session-set-cell" aria-label={`Modifier la charge, ${label}`} disabled={holding || paused} onClick={() => openEditor('kg', target)}>
                {formatNumber.format(value.kg ?? 0)}
              </button>)}
              <button className="session-set-check" aria-label={`${result ? 'Dévalider la' : startsTimer ? 'Chronométrer la' : 'Valider la'} ${label}`} disabled={holding || paused} onClick={() => {
                if (result) onChange(clearSet(live, target))
                else if (startsTimer) startHold(target)
                else validate(target)
              }}>
                <span>{result ? <Check size={16} /> : startsTimer ? <Play size={13} fill="currentColor" /> : null}</span>
              </button>
              {(value.km != null || value.watts != null) && <div className="session-set-metrics">
                {value.km != null && <button className="session-text" disabled={holding || paused} onClick={() => openEditor('km', target)}>{formatNumber.format(value.km)} km</button>}
                {value.watts != null && <button className="session-text" disabled={holding || paused} onClick={() => openEditor('watts', target)}>{formatNumber.format(value.watts)} W</button>}
              </div>}
            </div>
          )
        })}
      </div>
    )
  }

  function exercisePanel(item: Exercise, exerciseIndex: number) {
    const complete = live.done[exerciseIndex]?.every(Boolean)
    return (
      <section className="session-exercise-panel" data-current={exerciseIndex === live.i} data-done={complete} key={`${item.id}:${exerciseIndex}`}>
        {listView && <header className="session-exercise-heading">
          <button className="session-exercise-label" onClick={() => openSheet('detail', exerciseIndex)}>
            <strong>{item.name}</strong>
            {(item.muscle || item.rest > 0) && <small>{[muscleName(item.muscle), item.rest > 0 ? `Repos · ${timeValue(item.rest)}` : ''].filter(Boolean).join(' · ')}</small>}
          </button>
          <button className="session-icon" aria-label={`Options de l’exercice ${item.name}`} onClick={() => openSheet('exercise', exerciseIndex)}><MoreVertical size={18} /></button>
        </header>}
        {listView && (item.notes || live.machine?.[item.id]) && <div className="session-note"><Pin size={14} fill="currentColor" />{[item.notes, live.machine?.[item.id]].filter(Boolean).join(' · ')}</div>}
        {exerciseRows(item, exerciseIndex)}
        <button className="session-add-set" disabled={holding || paused} onClick={() => onChange(addSet(live, exerciseIndex))}><Plus size={16} /> Ajouter une série</button>
      </section>
    )
  }
  const preventBackdropClick = (event: MouseEvent) => event.stopPropagation()

  if (!exercise) return (
    <div className="session-root">
      <div className="session-cover"><button className="session-primary" onClick={onMinimize}>Retour à l’accueil</button></div>
    </div>
  )

  const clockKind = rest ? 'rest' : holding ? 'hold' : timed ? 'target' : 'stopwatch'
  const titleClock = rest ? 'Repos' : holding ? phaseLabel : timed ? exercise.name : 'Chronomètre'
  const restingControls = (full: boolean) => (
    <div className="session-controls">
      <button className="session-pill" disabled={paused} onClick={() => onChange(adjustClock(live, -15))}>−15 s</button>
      <button className="session-pill" disabled={paused} onClick={() => onChange(adjustClock(live, 15))}>+15 s</button>
      {full ? <button className="session-primary" onClick={stopRest}>Passer le repos</button> : (
        <button className="session-icon" aria-label="Régler la durée du repos" onClick={() => openEditor('rest')}>
          <SlidersHorizontal size={22} />
        </button>
      )}
    </div>
  )
  const stopwatchControls = (full: boolean) => (
    <div className="session-controls">
      <button className="session-icon" aria-label="Remettre le chrono à zéro" disabled={paused || (!live.stopwatch.elapsedMs && live.stopwatch.from == null)} onClick={() => onChange({
        ...live, stopwatch: { from: null, elapsedMs: 0 },
      })}><RotateCcw size={21} /></button>
      <button className={full ? 'session-primary' : 'session-pill'} disabled={paused} onClick={() => onChange(toggleStopwatch(live))}>
        {live.stopwatch.from == null ? <Play size={19} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
        {live.stopwatch.from != null ? 'Pause' : live.stopwatch.elapsedMs > 0 ? 'Reprendre' : 'Démarrer'}
      </button>
    </div>
  )
  const clockDigits = () => clockKind === 'stopwatch' ? <StopwatchDigits live={live} /> : (
    <ClockDigits clock={rest || holding ? clock : null} pausedAt={live.pausedAt} seconds={entry?.sec} />
  )
  const action = allDone ? () => openSheet('summary') : paused ? toggleMainPause
    : holding ? stopHold : rest ? stopRest : j < 0 ? () => {
      const next = live.done.findIndex((sets, index) => index > live.i && sets.some(set => !set))
      go(next < 0 ? live.done.findIndex(sets => sets.some(set => !set)) : next)
    } : timed ? () => startHold() : () => validate()
  const actionLabel = allDone ? 'Terminer la séance' : paused ? 'Reprendre la séance'
    : holding ? clock.remainingMs != null ? 'Terminer maintenant' : 'Arrêter'
    : rest ? 'Passer le repos' : j < 0 ? 'Exercice suivant'
    : timed ? `Démarrer · ${timeValue(entry?.sec ?? 0)}${exercise.eachSide ? ' × 2' : ''}`
    : 'Valider la série'
  const sessionDock = (rest || holding) && (
    <div className="session-table-clock">
      <button className="session-table-clock-time" aria-label="Ouvrir le chronomètre en plein écran" onClick={() => setExpanded(true)}>
        <span>{rest ? 'Repos' : phaseLabel}</span>
        {clockDigits()}
      </button>
      <div className="session-controls">
        {rest ? (
          <>
            <button className="session-pill" disabled={paused} onClick={() => onChange(adjustClock(live, -15))}>−15 s</button>
            <button className="session-pill" disabled={paused} onClick={() => onChange(adjustClock(live, 15))}>+15 s</button>
            <button className="session-icon" aria-label="Passer le repos" onClick={stopRest}><X size={21} /></button>
          </>
        ) : (
          <>
            <button className="session-pill" disabled={paused} onClick={toggleHoldPause}>{clock.remainingMs != null ? 'Reprendre' : 'Pause'}</button>
            <button className="session-icon" aria-label={actionLabel} disabled={paused} onClick={stopHold}>{clock.remainingMs != null ? <Check size={21} /> : <X size={21} />}</button>
          </>
        )}
      </div>
      <Progress clock={clock} pausedAt={live.pausedAt} />
    </div>
  )

  return (
    <div className="session-root" onPointerDownCapture={unlockAudio}>
      <audio ref={audio} src="./audio/rest_over.wav" preload="auto" />
      <header className="session-top" inert={!!live.lock || clock?.kind === 'intro' || expanded}>
        <button className="session-circle" aria-label="Réduire la séance" onClick={onMinimize}><ChevronDown size={20} /></button>
        <span className="session-kicker">{paused ? 'En pause' : live.view === 'cards' ? 'Cartes' : live.view === 'list' ? 'Liste' : 'Focus'}</span>
        <Elapsed live={live} />
        <button className="session-circle" aria-label={paused ? 'Reprendre la séance' : 'Mettre la séance en pause'} onClick={toggleMainPause}>
          {paused ? <Play size={17} fill="currentColor" /> : <Pause size={17} fill="currentColor" />}
        </button>
        <button className="session-icon" aria-label="Options de la séance" aria-expanded={menu} onClick={() => setMenu(value => !value)}><MoreVertical size={18} /></button>
      </header>
      <main className={`session-body${listView || cardsView ? ' session-table-body' : ''}`} ref={bodyRef} inert={!!live.lock || clock?.kind === 'intro' || expanded}>
        {listView ? (
          <>
            <section className="session-live-stats" aria-label="Progression de la séance">
              <span><small>Séries</small><strong>{completedSets}/{plannedSets}</strong></span>
              <span><small>Volume</small><strong>{formatNumber.format(totalVolume)} kg</strong></span>
              <span><small>Exercices</small><strong>{live.done.filter(sets => sets.every(Boolean)).length}/{live.routine.exercises.length}</strong></span>
            </section>
            {live.routine.exercises.map(exercisePanel)}
            <button className="session-add-set" disabled={paused || holding} onClick={() => openCatalog()}><Plus size={16} /> Ajouter un exercice</button>
            <button className="session-primary session-list-finish" disabled={!completedSets || holding} onClick={() => openSheet('summary')}>Terminer la séance</button>
          </>
        ) : cardsView ? (
          <>
            <button className="session-overview" disabled={paused || holding} onClick={() => openSheet('overview')}>
              <span>Exercice {live.i + 1} sur {live.routine.exercises.length} · {completedSets}/{plannedSets} séries</span>
              <span>Tous <List size={17} /></span>
            </button>
            <div className="session-steps" aria-hidden="true">
              {live.routine.exercises.map((item, index) => <i key={`${item.id}:${index}`} data-current={index === live.i} data-done={live.done[index]?.every(Boolean)} />)}
            </div>
            <div className="session-card-heading">
              <div>
                <h1>{exercise.name}</h1>
                <p>{[muscleName(exercise.muscle), exercise.rest > 0 ? `Repos · ${timeValue(exercise.rest)}` : ''].filter(Boolean).join(' · ')}</p>
              </div>
              <button className="session-icon" aria-label="Informations sur l’exercice" onClick={() => openSheet('detail')}><Info size={20} /></button>
              <button className="session-icon" aria-label="Options de l’exercice" onClick={() => openSheet('exercise')}><MoreVertical size={18} /></button>
            </div>
            {(exercise.notes || live.machine?.[exercise.id]) && <div className="session-note"><Pin size={14} fill="currentColor" />{[exercise.notes, live.machine?.[exercise.id]].filter(Boolean).join(' · ')}</div>}
            {!minimized && exercise.art && <div className="session-card-media"><Technique art={exercise.art} /></div>}
            {sessionDock}
            {!rest && !holding && !timed && <div className="session-card-stopwatch">
              <button className="session-table-clock-time" aria-label="Ouvrir le chronomètre en plein écran" onClick={() => setExpanded(true)}><Timer size={18} /><StopwatchDigits live={live} /></button>
              {stopwatchControls(false)}
            </div>}
            {exercisePanel(exercise, live.i)}
            <button className="session-add-set" disabled={paused || holding} onClick={() => openCatalog()}><Plus size={16} /> Ajouter un exercice</button>
          </>
        ) : (
        <>
        <div className="session-meta">
          <span>Exercice {live.i + 1} sur {live.routine.exercises.length}</span>
          <span>{j < 0 ? 'Séries terminées' : `Série ${j + 1} sur ${exercise.sets.length}`}</span>
        </div>
        <div className="session-steps" aria-hidden="true">
          {live.routine.exercises.map((item, i) => <i key={`${item.id}:${i}`} data-current={i === live.i} data-done={live.done[i]?.every(Boolean)} />)}
        </div>
        <div className="session-titleline">
          <h1>{exercise.name}</h1>
          <button className="session-icon" aria-label="Informations sur l’exercice" onClick={() => openSheet('detail')}><Info size={20} /></button>
        </div>
        {(exercise.notes || live.machine?.[exercise.id]) && (
          <div className="session-note"><Pin size={14} fill="currentColor" />{[exercise.notes.trim().replace(/\s*\n\s*/g, ' · '), live.machine?.[exercise.id]].filter(Boolean).join(' · ')}</div>
        )}
        {entry && (
          <div className={`session-watch ${rest || holding ? 'session-clock-card' : ''} session-${clockKind}`}>
            <p className="session-kicker session-clock-label">{rest ? 'Repos' : holding ? phaseLabel : timed ? titleTime : 'Chronomètre'}</p>
            <button className="session-icon session-expand" aria-label="Plein écran" onClick={() => setExpanded(true)}><Maximize size={16} /></button>
            <button className="session-tap-clock" aria-label="Ouvrir le chronomètre en plein écran" onClick={() => setExpanded(true)}>{clockDigits()}</button>
            {(rest || holding) && <Progress clock={clock as Clock} pausedAt={live.pausedAt} />}
            {rest && restingControls(false)}
            {holding && (
              <div className="session-controls">
                <button className="session-text" disabled={paused} onClick={toggleHoldPause}>{clock.remainingMs != null ? 'Reprendre' : 'Pause'}</button>
              </div>
            )}
            {clockKind === 'stopwatch' && stopwatchControls(false)}
          </div>
        )}
        {rest && entry && (
          <p className="session-following"><b>À suivre</b>{exercise.name} · {timed ? timeValue(entry.sec ?? 0) : `${entry.reps ?? 0} répétitions`}</p>
        )}
        {entry && (
          <div className="session-inputs">
            {!timed && <Adjust label={exercise.eachSide ? 'Répétitions / côté' : 'Répétitions'} value={formatNumber.format(entry.reps ?? 0)} onMinus={() => changeValue('reps', -1)} onPlus={() => changeValue('reps', 1)} onEdit={() => openEditor('reps')} disabled={paused || holding} />}
            {timed && <Adjust label={titleTime} value={timeValue(entry.sec ?? 0)} onMinus={() => changeValue('sec', -5)} onPlus={() => changeValue('sec', 5)} onEdit={() => openEditor('sec')} disabled={paused || holding} />}
            {(!timed || entry.kg != null) && <Adjust label="Poids (kg)" value={formatNumber.format(entry.kg ?? 0)} onMinus={() => changeValue('kg', -.5)} onPlus={() => changeValue('kg', .5)} onEdit={() => openEditor('kg')} disabled={paused || holding} />}
          </div>
        )}
        {entry && !holding && !paused && (
          <div className="session-links">
            <button className="session-text" onClick={() => openSheet('express')}><Timer size={15} /> Environ {Math.max(1, Math.ceil(estimate / 60))} min restantes · Express</button>
            <button className="session-text" onClick={() => openSheet('series')}>Voir toutes les séries</button>
          </div>
        )}
        </>
        )}
      </main>
      <footer className="session-footer" inert={!!live.lock || clock?.kind === 'intro' || expanded}>
        {live.undo && (!paused || allDone) && !holding && (
          <div className="session-feedback">
            <button className="session-undo" onClick={() => onChange(undoSet(allDone&&paused?toggleSessionPause(live):live))}>Annuler</button>
            {!live.done[live.undo.i]?.[live.undo.j]?.warmup && [
              ['Facile', 5], ['Modéré', 7], ['Difficile', 9],
            ].map(([label, value]) => (
              <button key={value} aria-pressed={live.effort === value} onClick={() => onChange(rateSet(live, Number(value)))} style={live.effort === value ? { color: 'var(--lime)' } : undefined}>{label}</button>
            ))}
          </div>
        )}
        {listView ? sessionDock : <div className="session-footer-actions">
          <button className="session-circle" disabled={live.i === 0 || paused || holding} aria-label="Exercice précédent" onClick={() => go(live.i - 1)}><ChevronLeft size={20} /></button>
          <button className="session-primary" onClick={action}>{timed && !holding && !paused && !rest && <Play size={14} fill="currentColor" />}{actionLabel}</button>
          <button className="session-circle" disabled={live.i + 1 >= live.routine.exercises.length || paused || holding} aria-label="Exercice suivant" onClick={() => go(live.i + 1)}><ChevronRight size={20} /></button>
        </div>}
      </footer>
      {clock?.kind === 'intro' && (
        <Intro clock={clock} name={exercise.name} onSkip={() => {
          unlockAudio()
          onChange({ ...live, startedAt: Date.now(), clock: null })
        }} />
      )}
      {expanded && !live.lock && (
        <div className="session-cover" role="dialog" aria-modal="true" aria-label={titleClock}>
          <button className="session-icon session-close" aria-label="Fermer le plein écran" onClick={() => setExpanded(false)}><X size={25} /></button>
          <div className="session-full-body">
            <p className="session-full-label">{titleClock}</p>
            {clockDigits()}
            <div>
              {(rest || holding) && <Progress clock={clock as Clock} pausedAt={live.pausedAt} />}
              {rest ? restingControls(true) : holding ? (
                <div className="session-controls">
                  <button className="session-primary" disabled={paused} onClick={toggleHoldPause}>{clock.remainingMs != null ? 'Reprendre' : 'Pause'}</button>
                  <button className="session-pill" disabled={paused} onClick={stopHold}>{clock.remainingMs != null ? 'Terminer' : 'Arrêter'}</button>
                </div>
              ) : timed ? <button className="session-primary" disabled={paused} onClick={() => startHold()}>Démarrer</button> : stopwatchControls(true)}
            </div>
          </div>
        </div>
      )}
      {live.lock && (
        <div className="session-cover">
          <div className="session-lock">
            {live.lock === 'pocket' ? <Smartphone size={40} /> : <LockKeyhole size={40} />}
            <h2>{live.lock === 'pocket' ? 'Mode poche' : 'Écran verrouillé'}</h2>
            {(rest || holding) && clockDigits()}
            <p>Maintiens le bouton pour déverrouiller</p>
            <button className="session-primary" onPointerDown={event => {
              event.currentTarget.setPointerCapture(event.pointerId)
              setHoldingUnlock(true)
              unlockTimer.current = setTimeout(unlock, 850)
            }} onPointerUp={cancelUnlock} onPointerCancel={cancelUnlock} onLostPointerCapture={cancelUnlock}
            onContextMenu={event => event.preventDefault()} onClick={event => { if (event.detail === 0) unlock() }}>
              {holdingUnlock ? 'Maintiens le bouton…' : 'Déverrouiller'}
            </button>
          </div>
        </div>
      )}
      {menu && (
        <div className="session-menu-layer">
          <button className="session-backdrop" aria-label="Fermer les options" tabIndex={-1} onClick={() => setMenu(false)} />
          <div className="session-menu" onClick={preventBackdropClick}>
            <button disabled={paused || holding || allDone} onClick={() => openSheet('express')}>Séance express</button>
            <button disabled={paused || holding || live.i + 1 >= live.routine.exercises.length} onClick={() => openSheet('defer')}>Machine occupée</button>
            <button onClick={() => openSheet('readiness')}>Forme du jour</button>
            <button onClick={() => openSheet('machine')}>Réglages de la machine</button>
            <button onClick={() => setLock('pocket')}>Mode poche</button>
            <button onClick={() => openSheet('session')}>Cette séance</button>
            <button disabled={paused || holding} onClick={() => { onChange(addSet(live)); setMenu(false) }}>+ ajouter une série</button>
            <button disabled={paused || holding} onClick={() => openCatalog()}>Ajouter un exercice</button>
            <button onClick={() => openSheet('note')}>{live.note ? 'Modifier la note' : 'Ajouter une note'}</button>
            <button onClick={() => setLock('screen')}>Verrouiller l’écran</button>
            <hr />
            {live.view && live.view !== 'focus' && <button onClick={() => changeView('focus')}>Focus</button>}
            {live.view !== 'cards' && <button onClick={() => changeView('cards')}>Cartes</button>}
            {live.view !== 'list' && <button onClick={() => changeView('list')}>Liste</button>}
          </div>
        </div>
      )}
      {sheet === 'express' && proposal && (
        <Sheet title="Séance express" onClose={closeSheet}>
          <p>Temps disponible à partir de maintenant</p>
          <div className="session-options">{[30, 45, 60].map(option => <button key={option} className="session-option" aria-pressed={minutes === option} onClick={() => setMinutes(option)}>{option} min</button>)}</div>
          <div className="session-plan">
            <strong>Environ {Math.max(1, Math.ceil(proposal.seconds / 60))} min restantes</strong>
            {proposal.removed.length > 0 ? (
              <p>Séries retirées pour cette séance ({proposal.removed.length})<br />{[...new Set(proposal.removed)].slice(0, 5).map(name => <span key={name}>• {name}<br /></span>)}</p>
            ) : <p>Aucune série à retirer.</p>}
          </div>
          <button className="session-primary" disabled={!proposal.removed.length} onClick={() => { onChange(proposal.live); closeSheet() }}>Adapter la séance</button>
          <button className="session-text session-cancel" onClick={closeSheet}>Garder la séance originale</button>
        </Sheet>
      )}
      {sheet === 'defer' && (
        <Sheet title="Machine occupée" onClose={closeSheet}>
          <p>{exercise.name} sera déplacé à la fin de la séance. Les séries validées restent enregistrées.</p>
          <button className="session-primary" onClick={() => { onChange(deferExercise(live)); closeSheet() }}>Faire cet exercice plus tard</button>
          <button className="session-text session-cancel" onClick={closeSheet}>Annuler</button>
        </Sheet>
      )}
      {sheet === 'readiness' && lighter && (
        <Sheet title="Forme du jour" onClose={closeSheet}>
          <p>Allège les charges des séries à venir pour cette séance.</p>
          <div className="session-options">
            <button className="session-option" aria-pressed={tired} disabled={!!live.readiness} onClick={() => setTired(value => !value)}>Fatigue</button>
            <button className="session-option" aria-pressed={sore} disabled={!!live.readiness} onClick={() => setSore(value => !value)}>Courbatures</button>
          </div>
          {live.readiness ? <p>Les charges ont déjà été adaptées pour cette séance.</p> : (tired || sore) && !lighter.changes.length && <p>Aucune charge à ajuster.</p>}
          {lighter.changes.length > 0 && (
            <div className="session-plan">
              <strong>{lighter.changes.length} séries à ajuster</strong>
              <p>{lighter.changes.slice(0, 5).map((change, index) => <span key={index}>{change.name} · {formatNumber.format(change.before)} → {formatNumber.format(change.after)} kg<br /></span>)}</p>
              <button className="session-primary" onClick={() => { onChange(lighter.live); closeSheet() }}>Appliquer à cette séance</button>
            </div>
          )}
          <button className="session-text session-cancel" onClick={closeSheet}>Conserver les charges prévues</button>
        </Sheet>
      )}
      {(sheet === 'note' || sheet === 'machine') && (
        <Sheet title={sheet === 'machine' ? 'Réglages de la machine' : 'Note de séance'} onClose={closeSheet}>
          <textarea aria-label={sheet === 'machine' ? 'Réglages de la machine' : 'Note de séance'} placeholder={sheet === 'machine' ? 'Ex. siège à 4' : 'Écris ta note…'} rows={3} value={draft} onChange={event => setDraft(event.target.value)} />
          <button className="session-primary" onClick={() => {
            onChange(sheet === 'note' ? { ...live, note: draft.trim() } : { ...live, machine: { ...live.machine, [focusedExercise.id]: draft.trim() } })
            closeSheet()
          }}>Enregistrer</button>
        </Sheet>
      )}
      {sheet === 'edit' && (
        <Sheet title={fieldLabels[edit]} onClose={closeSheet}>
          <form onSubmit={event => { event.preventDefault(); saveValue() }}>
            <input aria-label="Valeur" inputMode={edit === 'kg' || edit === 'km' ? 'decimal' : 'numeric'} value={draft} onFocus={event => event.currentTarget.select()} onChange={event => setDraft(event.target.value)} />
            <button className="session-primary" type="submit">Appliquer</button>
          </form>
        </Sheet>
      )}
      {sheet === 'detail' && (
        <Sheet title={focusedExercise.name} onClose={closeSheet}>
          <Technique art={focusedExercise.art} />
          <p>{[muscleName(focusedExercise.muscle), focusedExercise.equipment].filter(Boolean).join(' · ')}</p>
          {focusedExercise.notes && <p style={{ whiteSpace: 'pre-line' }}>{focusedExercise.notes}</p>}
          {!!live.previous?.[focusedExercise.id]?.length && <p>Dernière séance · {live.previous[focusedExercise.id].map(describeSet).join(' / ')}</p>}
          <button className="session-primary" onClick={closeSheet}>Fermer</button>
        </Sheet>
      )}
      {sheet === 'overview' && (
        <Sheet title="Exercices de la séance" onClose={closeSheet}>
          <ul className="session-list session-drilldown">
            {live.routine.exercises.map((item, index) => <li key={`${item.id}:${index}`}>
              <button data-current={index === live.i} onClick={() => go(index)}>
                <span>{index + 1}. {item.name}</span><small>{live.done[index]?.filter(Boolean).length}/{item.sets.length}</small>
              </button>
            </li>)}
          </ul>
        </Sheet>
      )}
      {sheet === 'exercise' && (
        <Sheet title={focusedExercise.name} onClose={closeSheet}>
          <div className="session-exercise-menu">
            <button type="button" onClick={() => openSheet('detail', sheetExercise)}>Informations sur l’exercice</button>
            <button type="button" onClick={() => openSheet('machine', sheetExercise)}>Réglages de la machine</button>
            <button type="button" disabled={holding || paused} onClick={() => openEditor('rest', { exerciseIndex: sheetExercise ?? live.i, setIndex: 0 })}>Durée du repos</button>
            <button type="button" disabled={holding || paused || live.done[sheetExercise ?? live.i]?.some(Boolean)} onClick={() => openCatalog(sheetExercise ?? live.i)}>Remplacer cet exercice</button>
          </div>
          {live.done[sheetExercise ?? live.i]?.some(Boolean) && <p>Une série a déjà été validée pour cet exercice.</p>}
          <button className="session-text session-cancel" onClick={closeSheet}>Fermer</button>
        </Sheet>
      )}
      {sheet === 'catalog' && (
        <Sheet title={replaceExercise == null ? 'Ajouter un exercice' : 'Remplacer un exercice'} onClose={closeSheet}>
          <input type="search" aria-label="Rechercher un exercice" placeholder="Nom, muscle ou matériel" value={query} onChange={event => { setQuery(event.target.value); setCatalogLimit(30) }} />
          <ul className="session-list session-catalog">
            {matches.slice(0, catalogLimit).map(item => <li key={item.id}>
              <button onClick={() => selectExercise(item)}>
                <span>{item.name}<small>{[muscleName(item.muscle), item.equipment].filter(Boolean).join(' · ')}</small></span><Plus size={18} />
              </button>
            </li>)}
          </ul>
          {!matches.length && <p>Aucun exercice correspondant.</p>}
          {matches.length > catalogLimit && <button className="session-text" onClick={() => setCatalogLimit(limit => limit + 30)}>Afficher plus d’exercices</button>}
        </Sheet>
      )}
      {sheet === 'series' && (
        <Sheet title="Toutes les séries" onClose={closeSheet}>
          <ul className="session-list">{exercise.sets.map((set, index) => (
            <li key={index}><button disabled>{live.done[live.i]?.[index] ? '✓ ' : ''}Série {index + 1} · {describeSet(live.done[live.i]?.[index] ?? set)}</button></li>
          ))}</ul>
          <button className="session-primary" onClick={() => { onChange(addSet(live)); closeSheet() }} disabled={paused || holding}>Ajouter une série</button>
          <button className="session-text session-cancel" onClick={closeSheet}>Fermer</button>
        </Sheet>
      )}
      {sheet === 'session' && (
        <Sheet title="Cette séance" onClose={closeSheet}>
          <p>{live.routine.name} · {completedSets} {completedSets === 1 ? 'série validée' : 'séries validées'}</p>
          <button className="session-primary" disabled={!completedSets} onClick={() => openSheet('summary')}>Terminer la séance</button>
          <button className="session-text session-cancel" onClick={() => openSheet('discard')}>Abandonner la séance</button>
        </Sheet>
      )}
      {sheet === 'discard' && (
        <Sheet title="Abandonner la séance ?" onClose={closeSheet}>
          <p>Les séries de cette séance ne seront pas ajoutées à ton historique.</p>
          <button className="session-primary" onClick={() => onEnd(null)}>Abandonner la séance</button>
          <button className="session-text session-cancel" onClick={closeSheet}>Continuer</button>
        </Sheet>
      )}
      {sheet === 'summary' && summary && (
        <Sheet title="Séance terminée" onClose={closeSheet}>
          <p>{summary.name}</p>
          <div className="session-options">
            <span className="session-option">{completedSets} séries</span>
            <span className="session-option">{clockTime(summary.duration)}</span>
            {volume(summary) > 0 && <span className="session-option">{formatNumber.format(volume(summary))} kg</span>}
          </div>
          <ul className="session-list">{summary.exercises.map((result, index) => (
            <li key={`${result.id}:${index}`}>{result.name} · {result.sets.length} {result.sets.length === 1 ? 'série' : 'séries'}</li>
          ))}</ul>
          <button className="session-primary" onClick={() => onEnd(toWorkout(live))}>Enregistrer la séance <ArrowUpRight size={16} /></button>
          <button className="session-text session-cancel" onClick={closeSheet}>Retour</button>
        </Sheet>
      )}
    </div>
  )
}

function describeSet(set: SetEntry) {
  return [
    set.sec != null ? timeValue(set.sec) : `${set.reps ?? 0} répétitions`,
    set.kg != null && set.kg > 0 ? `${formatNumber.format(set.kg)} kg` : '',
  ].filter(Boolean).join(' · ')
}

function briefSet(set: SetEntry) {
  const reps = set.sec != null ? timeValue(set.sec) : set.reps
  return set.kg ? `${formatNumber.format(set.kg)} × ${reps ?? '—'}` : reps ?? '—'
}
