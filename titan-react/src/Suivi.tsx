import { useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowDownToLine, ArrowUpRight, CalendarDays, Check, ChevronLeft, ChevronRight, CircleDashed, Clock3, Dumbbell, FileText, HeartPulse, History, Plus, Ruler, Scale, Settings2, Share, Trophy, UserRound, X } from 'lucide-react'
import type { Measurement, UserData, Workout } from './model'
import { volume } from './model'
import { decimal, durationLabel, localDay, parseBackup, periods, recordsOf, workshopDay, workSets } from './suiviData'
import { readHealthMeasurements, readWorkoutBackup } from './suiviImport'
import './suivi.css'

type Props = {
  page: 'progress' | 'profile' | 'history'
  data: UserData
  update: (patch: Partial<UserData>) => void
  changeProfile: () => void
  back: () => void
  history: () => void
  start?: () => void
  version?: string
}

type Panel = 'settings' | 'measurement' | 'about' | 'report'
const fullDate = new Intl.DateTimeFormat('fr-FR', {day:'numeric', month:'long', year:'numeric'})
const monthDate = new Intl.DateTimeFormat('fr-FR', {month:'long', year:'numeric'})
const shortDay = new Intl.DateTimeFormat('fr-FR', {weekday:'short'})
const shortTime = new Intl.DateTimeFormat('fr-FR', {hour:'2-digit', minute:'2-digit'})
const week = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const asDate = (date: string) => new Date(date.length === 10 ? date + 'T12:00:00' : date)
const newest = <T extends {date:string}>(values:T[]) => [...values].sort((a,b) => b.date.localeCompare(a.date))

function Card({title,children}: {title?:string;children:ReactNode}) {
  return <section className="suivi-card">{title && <h2>{title}</h2>}{children}</section>
}

function Sheet({title, close, children}: {title:string;close:()=>void;children:ReactNode}) {
  return <dialog className="suivi-dialog" aria-label={title} ref={(node) => {if (node && !node.open) node.showModal()}} onCancel={(event)=>{event.preventDefault();close()}}>
    <header><h2>{title}</h2><button aria-label="Fermer" onClick={close}><X size={21}/></button></header>
    {children}
  </dialog>
}

function Progress({data, history, start, open, onShare}: {
  data:UserData; history:()=>void;start?:()=>void;open:(panel:Panel)=>void;onShare:()=>void
}) {
  const [days, setDays] = useState(7)
  const [current, previous] = useMemo(()=>periods(data.history, days),[data.history,days])
  const [last30] = useMemo(()=>periods(data.history, 30),[data.history])
  const records = useMemo(()=>recordsOf(data.history),[data.history])
  const measured = newest(data.measurements).find((measurement)=>measurement.kg > 0)
  const measuredWaist = data.measurements.some((measurement)=>measurement.waist || measurement.hip)
  const now = new Date()
  const monday = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay()+6)%7))
  const thisWeek = data.history.filter((workout)=>workshopDay(workout.date) >= monday && workshopDay(workout.date) <= localDay(now))
  const activeWeekDays = new Set(thisWeek.map((workout)=>workshopDay(workout.date))).size
  const metrics = [
    {label:'Séances', calculate:(list:Workout[])=>list.length.toString()},
    {label:'Séries de travail', calculate:(list:Workout[])=>list.reduce((sum,workout)=>sum+workSets(workout),0).toString()},
    {label:'Volume', calculate:(list:Workout[])=>decimal(list.reduce((sum,workout)=>sum+volume(workout),0))+' kg'},
    {label:'Temps total', calculate:(list:Workout[])=>durationLabel(list.reduce((sum,workout)=>sum+workout.duration,0))},
  ]
  return <>
    <header className="suivi-head"><h1>Progression</h1><div className="suivi-actions">
      {data.history.length>0 && <button aria-label="Historique" onClick={history}><History size={17}/></button>}
      {data.history.length>0 && <button aria-label="Rapport" onClick={()=>open('report')}><FileText size={17}/></button>}
      <button aria-label="Partager" onClick={onShare}><Share size={15}/><span>Partager</span></button>
    </div></header>
    <div className="suivi-stack">
      {(!data.history.length || !measured || !measuredWaist) && <Card>
        <h2>Renseigne ces éléments et le reste de la page se remplira automatiquement</h2>
        <p>Chaque chiffre ici vient de ce que tu enregistres. Rien n’est estimé nulle part.</p>
        <div className="suivi-checks">
          {!data.history.length && <button onClick={start || history}><CircleDashed size={15}/>Enregistre ta première séance<ChevronRight size={16}/></button>}
          {!measured && <button onClick={()=>open('measurement')}><CircleDashed size={15}/>Note ton poids corporel<ChevronRight size={16}/></button>}
          {!measuredWaist && <button onClick={()=>open('measurement')}><CircleDashed size={15}/>Prends tes mensurations<ChevronRight size={16}/></button>}
        </div>
      </Card>}
      <div className="suivi-hero-pair">
        <section><span>VOLUME · 30 J</span><strong>{decimal(last30.reduce((sum,workout)=>sum+volume(workout),0)/1000)} <small>t</small></strong></section>
        <button onClick={()=>open('measurement')}><span>POIDS</span><strong>{measured ? decimal(measured.kg) : '—'} {measured && <small>kg</small>}</strong>{!measured && <small>Ajouter le tien</small>}</button>
      </div>
      <Card title="Comparer tes périodes">
        <div className="suivi-chips" aria-label="Période">
          {[7,30,90].map((value)=><button key={value} aria-pressed={days===value} onClick={()=>setDays(value)}>{days===value && <Check size={14}/>} {value} jours</button>)}
        </div>
        {current.length || previous.length ? <table className="suivi-table"><thead><tr><th></th><th>Actuelle</th><th>Précédente</th></tr></thead><tbody>
          {metrics.map((metric)=><tr key={metric.label}><th scope="row">{metric.label}</th><td>{metric.calculate(current)}</td><td>{metric.calculate(previous)}</td></tr>)}
        </tbody></table> : <p>Enregistre une séance pour commencer la comparaison.</p>}
      </Card>
      <Card title="Bilan de la semaine">
        <strong className="suivi-score">{activeWeekDays} / 4</strong>
        <p>Jours actifs sur ton objectif hebdomadaire</p>
        <p>{thisWeek.length ? thisWeek.length+' séances · '+metrics[1].calculate(thisWeek)+' séries · '+metrics[3].calculate(thisWeek) : 'Tes séances de cette semaine apparaîtront ici.'}</p>
      </Card>
      <Card title="Records personnels">
        {records.length ? <ul className="suivi-list">{records.map((item,index)=><li key={item.name+index}><Trophy size={18}/><span>{item.name}<small>{fullDate.format(asDate(item.date))}</small></span><strong>{item.label}</strong></li>)}</ul> : <p>Les meilleures séries de tes séances apparaîtront ici.</p>}
      </Card>
    </div>
  </>
}

function Profile({data,changeProfile,history,open}: {data:UserData;changeProfile:()=>void;history:()=>void;open:(panel:Panel)=>void}) {
  const avatar = './img/'+data.profile.toLowerCase()+'-card.jpg'
  return <>
    <header className="suivi-profile-cover" style={{backgroundImage:'linear-gradient(180deg, #0b0c0e0e, #0b0c0e 98%), url('+avatar+')'}}>
      <button type="button" className="suivi-round" aria-label="Réglages" onClick={()=>open('settings')}><Settings2 size={21}/></button>
      <div><img src={avatar} alt="" width="68" height="68"/><div><h1>{data.profile}</h1><p>@{data.profile.toLowerCase()}</p></div></div>
    </header>
    <div className="suivi-profile-pills">
      <button onClick={()=>open('measurement')}><Scale size={17}/> Mesures</button>
      <button onClick={history}><History size={17}/> Historique</button>
    </div>
    <button className="suivi-switch" onClick={changeProfile}><UserRound size={17}/> Changer de profil</button>
    <div className="suivi-stack">
      <Card title="Mesures">
        <MeasurementList measurements={data.measurements}/>
        <button className="suivi-outline" onClick={()=>open('measurement')}><Plus size={17}/> Ajouter une mesure</button>
      </Card>
      <Card title="Historique">
        <div className="suivi-summary">
          <div><strong>{data.history.length}</strong><span>Séances</span></div>
          <div><strong>{decimal(data.history.reduce((sum,workout)=>sum+volume(workout),0)/1000)}</strong><span>Volume (t)</span></div>
          <div><strong>{recordsOf(data.history).length}</strong><span>Records</span></div>
        </div>
        <button className="suivi-outline" onClick={history}>Voir l’historique <ChevronRight size={15}/></button>
      </Card>
      <button className="suivi-row" onClick={()=>open('about')}><img src="./img/titan.png" alt="" width="20"/>À propos de TITAN<ChevronRight size={18}/></button>
    </div>
  </>
}

function MeasurementList({measurements}: {measurements:Measurement[]}) {
  return measurements.length ? <ul className="suivi-list">
    {newest(measurements).slice(0,8).map((value,index)=><li key={value.date+index}><Scale size={17}/><span>{fullDate.format(asDate(value.date))}<small>{[value.waist && 'Taille '+value.waist+' cm', value.hip && 'Hanches '+value.hip+' cm', value.fat && value.fat+' %'].filter(Boolean).join(' · ')}</small></span><strong>{value.kg ? decimal(value.kg)+' kg' : '—'}</strong></li>)}
  </ul> : <p>Ajoute ton poids et tes mensurations pour suivre leur évolution.</p>
}

function MeasurementForm({data,update,close}: Pick<Props,'data'|'update'> & {close:()=>void}) {
  const [startDate,setStartDate] = useState(localDay(new Date()))
  const measurement = data.measurements.find((entry)=>workshopDay(entry.date)===startDate)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const field = (name:string)=>Number(fields.get(name)) || undefined
    const kg = field('kg') || 0
    const waist = field('waist'), hip = field('hip'), fat = field('fat')
    if (!kg && !waist && !hip && !fat) return
    const entry:Measurement = {date:startDate,kg,waist,hip,fat}
    update({measurements:[entry,...data.measurements.filter((entry)=>workshopDay(entry.date)!==startDate)]})
    close()
  }
  return <form className="suivi-form" onSubmit={submit}>
    <label>Date<input type="date" required value={startDate} max={localDay(new Date())} onChange={(e)=>setStartDate(e.target.value)}/></label>
    <div className="suivi-fields" key={startDate}>
      <label>Poids (kg)<input name="kg" type="number" step=".1" inputMode="decimal" min="1" max="500" defaultValue={measurement?.kg || undefined}/></label>
      <label>Tour de taille (cm)<input name="waist" type="number" step=".1" inputMode="decimal" min="1" max="400" defaultValue={measurement?.waist}/></label>
      <label>Tour de hanches (cm)<input name="hip" type="number" step=".1" inputMode="decimal" min="1" max="400" defaultValue={measurement?.hip}/></label>
      <label>Masse grasse (%)<input name="fat" type="number" step=".1" inputMode="decimal" min="1" max="100" defaultValue={measurement?.fat}/></label>
    </div>
    <button className="suivi-primary" type="submit">Enregistrer la mesure</button>
  </form>
}

function HistoryPage({data,update,back}: Pick<Props,'data'|'update'|'back'>) {
  const monthStart = new Date()
  const [month, setMonth] = useState(()=>new Date(monthStart.getFullYear(),monthStart.getMonth(),1))
  const [selected, setSelected] = useState<string|null>(null)
  const [editing, setEditing] = useState(false)
  const item = selected ? data.history.find((workout)=>workout.id===selected) : undefined
  const history = useMemo(()=>newest(data.history).filter((workout)=>workshopDay(workout.date).startsWith(localDay(month).slice(0,7))),[data.history,month])
  const days = new Set(history.map((workout)=>Number(workshopDay(workout.date).slice(-2))))
  const offset = (month.getDay()+6)%7
  const length = new Date(month.getFullYear(),month.getMonth()+1,0).getDate()
  const shift = (delta:number)=>setMonth(new Date(month.getFullYear(),month.getMonth()+delta,1))
  const isCurrent = month.getFullYear()===monthStart.getFullYear() && month.getMonth()===monthStart.getMonth()
  return <>
    <header className="suivi-head"><button className="suivi-round" onClick={back} aria-label="Retour"><ChevronLeft size={23}/></button><h1>Historique</h1></header>
    <div className="suivi-stack">
      <Card>
        <div className="suivi-month"><button className="suivi-round" aria-label="Mois précédent" onClick={()=>shift(-1)}><ChevronLeft size={20}/></button><h2>{monthDate.format(month)}</h2><button className="suivi-round" aria-label="Mois suivant" disabled={isCurrent} onClick={()=>shift(1)}><ChevronRight size={20}/></button></div>
        <div className="suivi-calendar">{week.map((label,index)=><span key={'week'+index}>{label}</span>)}
          {Array.from({length:offset},(_,index)=><span key={'empty'+index}/>)}
          {Array.from({length},(_,index)=><span key={index} data-trained={days.has(index+1) || undefined}>{index+1}</span>)}
        </div>
        <div className="suivi-summary">
          <div><strong>{history.length}</strong><span>Séances</span></div>
          <div><strong>{history.reduce((sum,workout)=>sum+workSets(workout),0)}</strong><span>Séries</span></div>
          <div><strong>{decimal(history.reduce((sum,workout)=>sum+volume(workout),0)/1000)}</strong><span>Volume (t)</span></div>
        </div>
      </Card>
      {history.length ? history.map((workout)=>{
        const date = asDate(workout.date)
        return <button key={workout.id} className="suivi-workout" onClick={()=>{setSelected(workout.id);setEditing(false)}}>
          <span className="suivi-date"><small>{shortDay.format(date)}</small><b>{date.getDate()}</b></span>
          <span className="suivi-workout-name"><strong>{workout.name}</strong><small>{workout.date.length>10 ? shortTime.format(date)+' · ' : ''}{durationLabel(workout.duration)} · {workSets(workout)} séries</small></span>
          <ChevronRight size={20}/>
          <ul>{workout.exercises.slice(0,4).map((exercise,index)=><li key={exercise.id+index}>{exercise.name}</li>)}</ul>
        </button>
      }) : <section className="suivi-card suivi-empty"><CalendarDays size={30}/><h2>Aucune séance ce mois-ci</h2><p>Les séances terminées apparaîtront ici.</p></section>}
    </div>
    {item && <Sheet title={item.name} close={()=>setSelected(null)}>
      {editing ? <WorkoutEdit key={item.id} workout={item} apply={(workout)=>{update({history:data.history.map((entry)=>entry.id===workout.id ? workout : entry)});setEditing(false)}}/> : <div className="suivi-stack suivi-detail">
        <p>{fullDate.format(asDate(item.date))} · {durationLabel(item.duration)}</p>
        {item.note && <p>{item.note}</p>}
        {item.exercises.map((exercise,index)=><Card key={exercise.id+index} title={exercise.name}><ol className="suivi-results">
          {exercise.sets.map((set,setIndex)=><li key={setIndex}>{set.warmup && <small>Échauffement · </small>}{set.sec ? set.sec+' s' : (set.reps ?? 0)+' rép.'}{!!set.kg && ' · '+decimal(set.kg)+' kg'}</li>)}
        </ol></Card>)}
        <button className="suivi-primary" onClick={()=>setEditing(true)}>Modifier les résultats</button>
      </div>}
    </Sheet>}
  </>
}

function WorkoutEdit({workout,apply}: {workout:Workout;apply:(workout:Workout)=>void}) {
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const entry = (key:string)=>form.get(key)==='' ? undefined : Number(form.get(key))
    apply({...workout,note:String(form.get('note') || ''),exercises:workout.exercises.map((exercise,i)=>({
      ...exercise,sets:exercise.sets.map((set,j)=>set.sec !== undefined ?
        {...set,sec:entry(i+'-'+j+'-seconds')} : {...set,reps:entry(i+'-'+j+'-reps'),kg:entry(i+'-'+j+'-kg')}),
    }))})
  }
  return <form className="suivi-form" onSubmit={submit}>
    <label>Note<textarea name="note" rows={3} maxLength={5000} defaultValue={workout.note}/></label>
    {workout.exercises.map((exercise,i)=><fieldset key={exercise.id+i}>
      <legend>{exercise.name}</legend>
      {exercise.sets.map((set,j)=><div className="suivi-fields suivi-edit-set" key={j}>
        <small>Série {j+1}{set.warmup ? ' · Échauffement' : ''}</small>
        {set.sec !== undefined ? <label>Secondes<input min="0" max="86400" name={i+'-'+j+'-seconds'} type="number" inputMode="numeric" defaultValue={set.sec}/></label> : <>
          <label>Répétitions<input min="0" max="10000" name={i+'-'+j+'-reps'} type="number" inputMode="numeric" defaultValue={set.reps}/></label>
          <label>Charge (kg)<input min="0" max="10000" step=".01" name={i+'-'+j+'-kg'} type="number" inputMode="decimal" defaultValue={set.kg}/></label>
        </>}
      </div>)}
    </fieldset>)}
    <button className="suivi-primary" type="submit">Enregistrer les modifications</button>
  </form>
}

function DeviceSettings({data,update}:Pick<Props,'data'|'update'>) {
  const backupInput = useRef<HTMLInputElement>(null)
  const healthInput = useRef<HTMLInputElement>(null)
  const [warning,setWarning] = useState('')
  const [working,setWorking] = useState(false)
  const [candidate,setCandidate] = useState<Partial<UserData>|null>(null)
  const exportBackup = () => {
    const {live:_live,...saved}=data
    const blob = new Blob([JSON.stringify({format:'titan-react',version:1,data:saved})],{type:'application/json'})
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href=url
    a.download='TITAN-'+data.profile+'-'+localDay(new Date())+'.json'
    a.click()
    window.setTimeout(()=>URL.revokeObjectURL(url),30_000)
  }
  async function importFile(file:File|undefined, health:boolean) {
    if (!file || working) return
    setWorking(true)
    setWarning('')
    setCandidate(null)
    try {
      if (health) {
        const readings = await readHealthMeasurements(file)
        if (!readings.length) throw new Error('Cet export ne contient aucun poids lisible.')
        const existing = new Map(data.measurements.map((entry)=>[workshopDay(entry.date),entry]))
        let added = 0
        for (const measure of readings) {
          const key = workshopDay(measure.date)
          const old = existing.get(key)
          if (old?.kg) continue
          existing.set(key,{...old,...measure})
          added++
        }
        if (added) update({measurements:Array.from(existing.values())})
        setWarning(added ? added+' mesures de poids importées.' : 'Ces mesures existent déjà dans ton profil.')
      } else {
        if (data.live) throw new Error('Termine la séance en cours avant de restaurer un profil.')
        const zip = file.name.toLowerCase().endsWith('.zip')
        if (!zip && file.size > 12 * 1024 * 1024) throw new Error('Choisis une sauvegarde JSON de moins de 12 Mo.')
        const patch = zip ? await readWorkoutBackup(file,data.profile) : parseBackup(await file.text(),data.profile)
        setCandidate(patch)
      }
    } catch (error) {
      setWarning(error instanceof Error ? error.message : 'Le fichier n’a pas pu être lu.')
    } finally {setWorking(false)}
  }
  return <div className="suivi-settings">
    <Card title="Séance">{([
      ['sound','Son des chronomètres'],['vibrate','Vibrations'],['awake','Maintenir l’écran allumé'],['autoRest','Lancer le repos automatiquement'],
    ] as const).map(([key,label])=><label className="suivi-toggle" key={key}>{label}<input type="checkbox" checked={data.settings[key]} onChange={(e)=>update({settings:{...data.settings,[key]:e.target.checked}})}/></label>)}
      <label className="suivi-toggle">Compte à rebours<select aria-label="Compte à rebours" value={data.settings.countdown} onChange={(e)=>update({settings:{...data.settings,countdown:Number(e.target.value)}})}>{[0,3,5,10].map((n)=><option key={n} value={n}>{n ? n+' s' : 'Désactivé'}</option>)}</select></label>
      <label className="suivi-toggle">Préparation et changement de côté<select aria-label="Temps de préparation" value={data.settings.preparation??5} onChange={(e)=>update({settings:{...data.settings,preparation:Number(e.target.value)}})}>{[0,3,5,10].map(n=><option key={n} value={n}>{n?n+' s':'Désactivé'}</option>)}</select></label>
    </Card>
    <Card title="Sauvegarde">
      <button className="suivi-row" onClick={exportBackup}><ArrowDownToLine size={17}/>Exporter ce profil</button>
      <button className="suivi-row" onClick={()=>backupInput.current?.click()} disabled={working || !!data.live}><FileText size={17}/>Importer une sauvegarde</button>
      <input ref={backupInput} hidden type="file" accept=".json,.zip" onChange={(e)=>{void importFile(e.target.files?.[0],false);e.target.value=''}}/>
      {candidate && <div className="suivi-restore"><p>Cette sauvegarde contient {candidate.history?.length ?? 0} séances et {candidate.measurements?.length ?? 0} mesures. La restauration remplace les données de ce profil. {!candidate.routines?.length&&'Les programmes actuels seront conservés.'}</p>
        <button className="suivi-outline" onClick={()=>setCandidate(null)}>Annuler</button>
        <button className="suivi-primary" disabled={!!data.live} onClick={()=>{update(candidate);setCandidate(null);setWarning('Sauvegarde restaurée.')}}>Restaurer</button>
      </div>}
    </Card>
    <Card title="Santé sur iPhone">
      <p>Exporte tes données dans l’app Santé, puis importe ici le fichier XML ou ZIP pour récupérer ton poids.</p>
      <button className="suivi-row" disabled={working} onClick={()=>healthInput.current?.click()}><HeartPulse size={17}/>Importer le poids depuis Santé</button>
      <input ref={healthInput} hidden type="file" accept=".xml,.zip" onChange={(e)=>{void importFile(e.target.files?.[0],true);e.target.value=''}}/>
    </Card>
    {(working || warning) && <p className="suivi-message" role="status">{working ? 'Lecture du fichier…' : warning}</p>}
  </div>
}

export default function Suivi({page,data,update,changeProfile,back,history,start,version='3.0.0'}:Props) {
  const [panel,setPanel] = useState<Panel|null>(null)
  const [notice,setNotice] = useState('')
  const close=()=>setPanel(null)
  const share=async()=>{
    const report = 'TITAN · '+data.profile+'\n'+data.history.length+' séances · '+decimal(data.history.reduce((sum,workout)=>sum+volume(workout),0))+' kg · '+recordsOf(data.history).length+' records'
    try {
      if (navigator.share) await navigator.share({title:'TITAN · Progression',text:report})
      else {
        await navigator.clipboard.writeText(report)
        setNotice('Bilan copié.')
      }
    } catch (error) {if (!(error instanceof DOMException && error.name==='AbortError')) setPanel('report')}
  }
  return <div className="suivi">
    {page==='progress' && <Progress data={data} history={history} start={start} open={setPanel} onShare={()=>void share()}/>}
    {page==='profile' && <Profile data={data} changeProfile={changeProfile} history={history} open={setPanel}/>}
    {page==='history' && <HistoryPage data={data} update={update} back={back}/>}
    {notice && <p className="suivi-message" role="status" onClick={()=>setNotice('')}>{notice}</p>}
    {panel==='measurement' && <Sheet title="Ajouter une mesure" close={close}><MeasurementForm data={data} update={update} close={close}/></Sheet>}
    {panel==='settings' && <Sheet title="Réglages" close={close}><DeviceSettings data={data} update={update}/></Sheet>}
    {panel==='about' && <Sheet title="À propos de TITAN" close={close}><div className="suivi-links">
      <p>Version {version} · Based on GymMane by InlitX</p>
      <a href="./licences/LICENSE">Licence GPL-3.0 <ArrowUpRight size={15}/></a>
      <a href="./licences/ADDITIONAL_TERMS.md">Mentions complémentaires <ArrowUpRight size={15}/></a>
      <a href="./licences/CREDITS.md">Crédits <ArrowUpRight size={15}/></a>
      <a href="https://github.com/ottoben1996/titan-saillant/tree/main/titan-react" target="_blank" rel="noreferrer">Code source <ArrowUpRight size={15}/></a>
    </div></Sheet>}
    {panel==='report' && <Sheet title="Rapport d’entraînement" close={close}><div className="suivi-report">
      <p><Dumbbell size={19}/>{data.history.length} séances</p>
      <p><Ruler size={19}/>{data.history.reduce((sum,workout)=>sum+workSets(workout),0)} séries de travail</p>
      <p><Clock3 size={19}/>{durationLabel(data.history.reduce((sum,workout)=>sum+workout.duration,0))}</p>
      <p><Trophy size={19}/>{recordsOf(data.history).length} records</p>
    </div></Sheet>}
  </div>
}
