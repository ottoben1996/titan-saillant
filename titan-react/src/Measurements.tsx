import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import type { BodyReading, UserData } from './model'
import { measureKinds, readingFor, seriesFor, updateReading } from './measurementData'
import type { MeasureKind } from './measurementData'
import { decimal, localDay } from './suiviData'

type Props = {data:UserData; update:(patch:Partial<UserData>)=>void; initialKind?:string}
const fullDate = new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',year:'numeric'})
const compactDate = new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short'})
const clockTime = new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit'})
const asDate = (date:string) => new Date(date.length===10 ? date+'T12:00:00' : date)
const pressures = [{key:'value',label:'Systolique',color:'var(--lime)'},{key:'low',label:'Diastolique',color:'#9dcffd'}] as const
const sides = [{key:'left',label:'Gauche',color:'var(--lime)'},{key:'right',label:'Droite',color:'#9dcffd'}] as const
const PAGE_SIZE = 8
type Point = ReturnType<typeof seriesFor>[number]

function readingLabel(kind:MeasureKind, reading:BodyReading) {
  const suffix = kind.unit ? ' '+kind.unit : ''
  if (kind.id==='bp') {
    const ratio = reading.low ? decimal(reading.value)+' / '+decimal(reading.low) : decimal(reading.value)
    return ratio+suffix+(reading.pulse ? ' · '+decimal(reading.pulse)+' bpm' : '')
  }
  if (reading.left!=null && reading.right!=null) {
    return 'G '+decimal(reading.left)+' · D '+decimal(reading.right)+suffix
  }
  return decimal(reading.value)+suffix
}

function MeasureChart({kind,points}: {kind:MeasureKind;points:Point[]}) {
  const rich = kind.id==='bp' || (kind.sided && points.every(point=>point.reading.left!=null && point.reading.right!=null))
  const series = rich ? (kind.id==='bp' ? pressures : sides) : [{key:'value',label:kind.name,color:'var(--lime)'}] as const
  const values = points.flatMap(({reading})=>series.flatMap(({key})=>reading[key]==null ? [] : [reading[key]]))
  const min = Math.min(...values)
  const max = Math.max(...values)
  const yPad = Math.max(.1,(max-min)*.1)
  const t = (value:string)=>asDate(value).getTime()
  const begin = t(points[0].date)
  const end = t(points.at(-1)!.date)
  const x = (date:string)=>8+(end===begin ? 156 : 312*(t(date)-begin)/(end-begin))
  const y = (value:number)=>90-80*(value-min+yPad)/(max-min+2*yPad)
  return <figure className="measure-chart">
    <svg viewBox="0 0 328 100" role="img" aria-label={'Évolution · '+kind.name}>
      {[10,36,64,90].map(mark=><line key={mark} x1={8} x2={320} y1={mark} y2={mark} stroke="#34363d"/>)}
      {series.map(({key,color})=>{
        const available = points.filter(point=>point.reading[key]!=null)
        const coords = available.map(point=>[x(point.date),y(point.reading[key]!)])
        return <g key={key} stroke={color}>
          <polyline fill="none" strokeWidth="2" strokeLinejoin="round" points={coords.map(coord=>coord.join(',')).join(' ')}/>
          {(coords.length<=36 ? coords : [coords[0],coords.at(-1)!]).filter(Boolean).map(([cx,cy],i)=><circle key={i} cx={cx} cy={cy} r="2" fill={color}/>)}
        </g>
      })}
    </svg>
    <figcaption>{compactDate.format(asDate(points[0].date))}<span>{compactDate.format(asDate(points.at(-1)!.date))}</span></figcaption>
    {rich && <ul aria-label="Légende">{series.map(track=><li key={track.key}><i style={{background:track.color}}/>{track.label}</li>)}</ul>}
  </figure>
}

function localMinute(date:Date) {
  const time = String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0')
  return localDay(date)+'T'+time
}

function NumberInput({name,label,value,max=400,step='.01'}:{name:string;label:string;value?:number;max?:number;step?:string}) {
  return <label>{label}<input required name={name} type="number" step={step} inputMode={step==='1'?'numeric':'decimal'}
    min={step==='1'?1:.01} max={max} defaultValue={value}/></label>
}

function MeasureForm({kind,data,update,existing,close}:Props & {kind:MeasureKind;existing?:Point;close:()=>void}) {
  const pressure = kind.id==='bp'
  const today = pressure ? localMinute(new Date()) : localDay(new Date())
  const initialDate = existing ? (pressure ? localMinute(asDate(existing.date)) : existing.date) : today
  const [day,setDay] = useState(initialDate)
  const [remove,setRemove] = useState(false)
  const storedDate = day===initialDate && existing ? existing.date : day
  const reading = readingFor(data.measurements.find(row=>row.date===storedDate),kind.id)
  const [sided,setSided] = useState(kind.sided && reading?.left!=null && reading?.right!=null)
  const bounds = kind.max ?? (kind.unit==='cm' ? 400 : 1000000)
  const save = (event:FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const note = String(fields.get('note') ?? '').trim()
    const left = Number(fields.get('left')) || undefined
    const right = Number(fields.get('right')) || undefined
    const low = Number(fields.get('low')) || undefined
    const pulse = Number(fields.get('pulse')) || undefined
    const value = left!==undefined && right!==undefined ? (left+right)/2 : Number(fields.get('value'))
    const next:BodyReading = {value,...(note ? {note} : {}),...(left && right ? {left,right} : {}),...(low ? {low} : {}),...(pulse ? {pulse} : {})}
    const rows = existing && existing.date!==storedDate ? updateReading(data.measurements,existing.date,kind.id) : data.measurements
    update({measurements:updateReading(rows,storedDate,kind.id,next)})
    close()
  }
  return <form className="suivi-form measure-form" onSubmit={save}>
    <label>{pressure ? 'Date et heure' : 'Date'}
      <input type={pressure?'datetime-local':'date'} required value={day} max={today} onChange={(event)=>{
        const date = event.target.value
        const next = readingFor(data.measurements.find(row=>row.date===date),kind.id)
        setSided(kind.sided && next?.left!=null && next?.right!=null)
        setRemove(false)
        setDay(date)
      }}/>
    </label>
    {kind.sided && <label className="measure-select-sides"><input type="checkbox" checked={sided ?? false}
      onChange={event=>setSided(event.target.checked)}/> Mesurer chaque côté séparément</label>}
    <div className={sided||pressure ? 'suivi-fields' : undefined} key={storedDate}>
      {sided ? <>
        <NumberInput name="left" label="Gauche (cm)" value={reading?.left ?? reading?.value}/>
        <NumberInput name="right" label="Droite (cm)" value={reading?.right ?? reading?.value}/>
      </> : <NumberInput name="value" label={(pressure?'Systolique':kind.name)+(kind.unit?' ('+kind.unit+')':'')}
        value={reading?.value} max={bounds} step={pressure?'1':'.01'}/>}
      {pressure && <>
        <NumberInput name="low" label="Diastolique (mmHg)" value={reading?.low} max={300} step="1"/>
        <label>Pouls (bpm)<input type="number" name="pulse" min={1} max={300} step="1" inputMode="numeric" defaultValue={reading?.pulse}/></label>
      </>}
    </div>
    <label>Note<textarea name="note" key={storedDate} rows={2} maxLength={200} defaultValue={reading?.note}/></label>
    <div className="measure-actions">
      <button type="button" className="suivi-outline" onClick={close}>Annuler</button>
      <button className="suivi-primary" type="submit">Enregistrer la mesure</button>
    </div>
    {existing && (remove ? <div className="measure-actions">
      <button className="suivi-outline" type="button" onClick={()=>setRemove(false)}>Conserver</button>
      <button className="measure-delete" type="button" onClick={()=>{
        update({measurements:updateReading(data.measurements,existing.date,kind.id)})
        close()
      }}>Confirmer la suppression</button>
    </div> : <button className="measure-delete" type="button" onClick={()=>setRemove(true)}>Supprimer cette mesure</button>)}
  </form>
}

export default function Measurements({data, update, initialKind='kg'}:Props) {
  const [metric,setMetric] = useState(initialKind)
  const [days,setDays] = useState(0)
  const [page,setPage] = useState(0)
  const [form,setForm] = useState<'measure'|'goal'|'custom'|null>(null)
  const [existing,setExisting] = useState<Point>()
  const kinds = [...measureKinds,...(data.customMeasures ?? [])]
  const kind = kinds.find(item=>item.id===metric) ?? kinds[0]
  const series = useMemo(()=>seriesFor(data.measurements,kind.id),[data.measurements,kind.id])
  const latest = series.at(-1)
  const day = new Date()
  day.setDate(day.getDate()-days)
  const filtered = days ? series.filter(point=>asDate(point.date)>=asDate(localDay(day))) : series
  const lastPage = Math.max(0,Math.ceil(filtered.length/PAGE_SIZE)-1)
  const activePage = Math.min(lastPage,page)
  const items = filtered.slice().reverse().slice(activePage*PAGE_SIZE,(activePage+1)*PAGE_SIZE)
  const closeForm = () => {setForm(null);setExisting(undefined)}
  const addReading = () => {setExisting(undefined);setForm('measure')}
  const change = (filtered.at(-1)?.reading.value ?? 0)-(filtered[0]?.reading.value ?? 0)

  if (form==='measure') return <MeasureForm kind={kind} data={data} update={update} existing={existing} close={closeForm}/>
  if (form==='custom') return <form className="suivi-form measure-form" onSubmit={event=>{
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const name = String(fields.get('name') ?? '').trim()
    if (!name) return
    const unit = String(fields.get('unit') ?? '').trim()
    const id = 'c'+crypto.randomUUID()
    update({customMeasures:[...(data.customMeasures ?? []),{id,name,unit}]})
    setMetric(id)
    setPage(0)
    closeForm()
  }}>
    <h3>Nouvelle mesure personnalisée</h3>
    <label>Nom<input name="name" required maxLength={40}/></label>
    <label>Unité<input name="unit" placeholder="cm" defaultValue="cm" maxLength={8}/></label>
    <div className="measure-actions"><button type="button" className="suivi-outline" onClick={closeForm}>Annuler</button><button className="suivi-primary">Créer la mesure</button></div>
  </form>
  if (form==='goal') return <form className="suivi-form measure-form" onSubmit={event=>{
    event.preventDefault()
    const goal = Number(new FormData(event.currentTarget).get('weightGoal'))
    update({weightGoal:goal})
    closeForm()
  }}>
    <h3>Objectif de poids</h3>
    <label>Poids cible (kg)<input name="weightGoal" type="number" min={1} max={500} step=".01" inputMode="decimal" defaultValue={data.weightGoal || undefined}/></label>
    <p>Laisse le champ vide pour retirer l’objectif.</p>
    <div className="measure-actions"><button type="button" className="suivi-outline" onClick={closeForm}>Annuler</button><button className="suivi-primary">Enregistrer l’objectif</button></div>
  </form>
  return <div className="measure-hub">
    <label className="suivi-toggle">Type de mesure
      <select value={kind.id} onChange={event=>{setMetric(event.target.value);setPage(0)}}>
        {kinds.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    <div className="measure-current">
      <div><small>Dernière mesure</small><strong>{latest ? readingLabel(kind,latest.reading) : '—'}</strong></div>
      <button className="suivi-primary" onClick={addReading}><Plus size={16}/> Ajouter une mesure</button>
    </div>
    {kind.id==='kg' && <div className="measure-goal">
      <div><small>Objectif de poids</small><strong>{data.weightGoal ? decimal(data.weightGoal)+' kg' : '—'}</strong>
        {!!data.weightGoal && latest && <p>Écart actuel {decimal(Math.abs(latest.reading.value-data.weightGoal))} kg</p>}</div>
      <button className="suivi-outline" onClick={()=>setForm('goal')}>{data.weightGoal ? 'Modifier l’objectif' : 'Définir l’objectif'}</button>
    </div>}
    {series.length>0 && <div className="suivi-chips" aria-label="Période des mesures">
      {[30,90,365,0].map(value=><button key={value} aria-pressed={days===value} onClick={()=>{setDays(value);setPage(0)}}>
        {value===365 ? '1 an' : value ? value+' j' : 'Tout'}
      </button>)}
    </div>}
    {filtered.length>1 && <>
      {kind.id!=='bp' && <p>Évolution sur la période <b>{change>0?'+':''}{decimal(change)} {kind.unit}</b></p>}
      <MeasureChart kind={kind} points={filtered}/>
    </>}
    <h3>Historique des mesures</h3>
    {items.length ? <ul className="measure-history">
      {items.map(point=><li key={point.date}><button onClick={()=>{setExisting(point);setForm('measure')}}>
        <span><strong>{readingLabel(kind,point.reading)}</strong>
          <small>{fullDate.format(asDate(point.date))}{kind.id==='bp' && ' · '+clockTime.format(asDate(point.date))}</small>
          {point.reading.note && <small>{point.reading.note}</small>}</span><ChevronRight size={16}/>
      </button></li>)}
    </ul> : <p>Aucune mesure sur cette période.</p>}
    {lastPage>0 && <div className="measure-pages">
      <button aria-label="Page précédente" disabled={activePage===0} onClick={()=>setPage(activePage-1)}><ChevronLeft size={18}/></button>
      <small>Page {activePage+1} / {lastPage+1}</small>
      <button aria-label="Page suivante" disabled={activePage===lastPage} onClick={()=>setPage(activePage+1)}><ChevronRight size={18}/></button>
    </div>}
    <button className="suivi-outline" onClick={()=>setForm('custom')} disabled={kinds.length-measureKinds.length>=200}><Plus size={16}/> Créer une mesure personnalisée</button>
  </div>
}
