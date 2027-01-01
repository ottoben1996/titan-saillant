import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import {
  ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Info, LockKeyhole,
  Maximize, Minus, MoreVertical, Pause, Pin, Play, Plus, RotateCcw, SlidersHorizontal,
  Smartphone, Timer, X,
} from 'lucide-react'
import { mmss, volume, type SetEntry, type Settings, type Workout } from './model'
import Technique from './Technique'
import {
  addSet, adjustClock, advanceClock, changeSet, currentSetIndex, deferExercise, elapsedSeconds,
  estimatedSeconds, expressPlan, goToExercise, newClock, rateSet, readinessPlan, secondsLeft, stopwatchSeconds,
  toggleClockPause, toggleSessionPause, toggleStopwatch, toWorkout, undoSet, validateSet,
  type Clock, type Live,
} from './sessionState'
import './session.css'

type Props = {
  minimized?: boolean
  live: Live
  onChange: (live: Live) => void
  onMinimize: () => void
  onEnd: (completed: Workout | null) => void
  settings: Settings
}

type Editable = 'reps' | 'kg' | 'sec' | 'rest'
type SheetMode = 'detail' | 'express' | 'defer' | 'readiness' | 'machine' | 'session' | 'note' | 'series' | 'edit' | 'rest' | 'summary' | 'discard'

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

export default function Session({ live, minimized=false, onChange, onMinimize, onEnd, settings }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [menu, setMenu] = useState(false)
  const [sheet, setSheet] = useState<SheetMode | null>(null)
  const [minutes, setMinutes] = useState(30)
  const [tired, setTired] = useState(false)
  const [sore, setSore] = useState(false)
  const [edit, setEdit] = useState<Editable>('reps')
  const [draft, setDraft] = useState('')
  const [holdingUnlock, setHoldingUnlock] = useState(false)
  const unlockTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const bodyRef = useRef<HTMLElement>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const soundUnlocked = useRef(false)
  const current = useRef({ live, settings, onChange })
  current.current = { live, settings, onChange }
  const exercise = live.routine.exercises[live.i]
  const j = currentSetIndex(live)
  const entry = exercise?.sets[j]
  const clock = live.clock
  const rest = clock?.kind === 'rest'
  const holding = clock != null && clock.kind !== 'rest' && clock.kind !== 'intro'
  const paused = live.pausedAt != null
  const timed = (entry?.sec ?? 0) > 0
  const completedSets = useMemo(() => live.done.reduce((total, sets) => total + sets.filter(Boolean).length, 0), [live.done])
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
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [live.i, live.view])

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

  function closeSheet() { setSheet(null) }
  function openSheet(mode: SheetMode) {
    setMenu(false)
    if (mode === 'note') setDraft(live.note ?? '')
    if (mode === 'machine') setDraft(live.machine?.[exercise?.id ?? ''] ?? '')
    if (mode === 'readiness') { setTired(false); setSore(false) }
    setSheet(mode)
  }
  function openEditor(field: Editable) {
    setEdit(field)
    setDraft(String(field === 'rest' ? exercise?.rest ?? 0 : entry?.[field] ?? 0))
    openSheet('edit')
  }
  function startHold() {
    if (!entry?.sec || paused) return
    unlockAudio()
    onChange({
      ...live,
      clock: (settings.preparation??5) > 0 ? newClock('prepare', settings.preparation??5) : newClock('work', entry.sec, Date.now(), 1),
      stopwatch: { from: null, elapsedMs: 0 },
    })
  }
  function validate() {
    unlockAudio()
    const next = validateSet(live, settings)
    if (next === live) return
    const done = !next.done.some(sets => sets.some(set => !set))
    onChange(done ? { ...next, pausedAt: Date.now() } : next)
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
    if (!draft.trim()) return
    const input = Number(draft.replace(',', '.'))
    if (!Number.isFinite(input)) return
    const clamped = Math.max(edit === 'rest' || edit === 'kg' ? 0 : 1, Math.min(edit === 'sec' || edit === 'rest' ? 18000 : 1000, input))
    const value = edit === 'kg' ? clamped : Math.round(clamped)
    if (edit === 'rest') {
      const routine = {
        ...live.routine,
        exercises: live.routine.exercises.map((item, index) => index === live.i ? { ...item, rest: value } : item),
      }
      onChange({ ...live, routine, clock: clock?.kind === 'rest' ? value ? newClock('rest', value,live.pausedAt??Date.now()) : null : live.clock })
    } else {
      onChange(changeSet(live, j, { [edit]: value }))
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
    if (clock?.remainingMs != null) validate()
    else {
      onChange({ ...live, clock: null })
      setExpanded(false)
    }
  }
  function toggleMainPause() {
    onChange(toggleSessionPause(live))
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
    } : timed ? startHold : validate
  const actionLabel = allDone ? 'Terminer la séance' : paused ? 'Reprendre la séance'
    : holding ? clock.remainingMs != null ? 'Terminer maintenant' : 'Arrêter'
    : rest ? 'Passer le repos' : j < 0 ? 'Exercice suivant'
    : timed ? `Démarrer · ${timeValue(entry?.sec ?? 0)}${exercise.eachSide ? ' × 2' : ''}`
    : 'Valider la série'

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
      <main className="session-body" ref={bodyRef} inert={!!live.lock || clock?.kind === 'intro' || expanded}>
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
        {live.view !== 'focus' && live.view != null && (
          <details className="session-progress-panel" open>
            <summary>Exercices de la séance</summary>
            <ul className="session-list">
              {live.routine.exercises.map((item, i) => <li key={`${item.id}:${i}`}><button disabled={holding || paused} data-current={i === live.i} data-done={live.done[i]?.every(Boolean)} onClick={() => go(i)}>{i + 1}. {item.name} · {live.done[i]?.filter(Boolean).length}/{item.sets.length}</button></li>)}
            </ul>
          </details>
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
        <div className="session-footer-actions">
          <button className="session-circle" disabled={live.i === 0 || paused || holding} aria-label="Exercice précédent" onClick={() => go(live.i - 1)}><ChevronLeft size={20} /></button>
          <button className="session-primary" onClick={action}>{timed && !holding && !paused && !rest && <Play size={14} fill="currentColor" />}{actionLabel}</button>
          <button className="session-circle" disabled={live.i + 1 >= live.routine.exercises.length || paused || holding} aria-label="Exercice suivant" onClick={() => go(live.i + 1)}><ChevronRight size={20} /></button>
        </div>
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
              ) : timed ? <button className="session-primary" disabled={paused} onClick={startHold}>Démarrer</button> : stopwatchControls(true)}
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
            onChange(sheet === 'note' ? { ...live, note: draft.trim() } : { ...live, machine: { ...live.machine, [exercise.id]: draft.trim() } })
            closeSheet()
          }}>Enregistrer</button>
        </Sheet>
      )}
      {sheet === 'edit' && (
        <Sheet title={edit === 'kg' ? 'Poids (kg)' : edit === 'reps' ? 'Répétitions' : edit === 'rest' ? 'Repos (secondes)' : 'Durée (secondes)'} onClose={closeSheet}>
          <form onSubmit={event => { event.preventDefault(); saveValue() }}>
            <input aria-label="Valeur" inputMode={edit === 'kg' ? 'decimal' : 'numeric'} value={draft} onFocus={event => event.currentTarget.select()} onChange={event => setDraft(event.target.value)} />
            <button className="session-primary" type="submit">Appliquer</button>
          </form>
        </Sheet>
      )}
      {sheet === 'detail' && (
        <Sheet title={exercise.name} onClose={closeSheet}>
          <Technique art={exercise.art} />
          <p>{[exercise.muscle, exercise.equipment].filter(Boolean).join(' · ')}</p>
          {exercise.notes && <p style={{ whiteSpace: 'pre-line' }}>{exercise.notes}</p>}
          {!!live.previous?.[exercise.id]?.length && <p>Dernière séance · {live.previous[exercise.id].map(describeSet).join(' / ')}</p>}
          <button className="session-primary" onClick={closeSheet}>Fermer</button>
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
