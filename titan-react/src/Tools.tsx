import {useState} from 'react'
import {Calculator,ChevronRight,ChevronLeft} from 'lucide-react'
import {Sheet} from './Dashboard'
import type {UserData} from './model'
import {share,points,plates,rounded} from './calculators'
import './extras.css'

const names=['Maximum sur une répétition','Disques par côté','Échauffement','Effort perçu · RPE','DOTS','Wilks','Indice de masse corporelle','Masse grasse estimée','Indice de masse maigre']
const label=(v:number)=>v.toLocaleString('fr-FR',{maximumFractionDigits:1})
export default function Tools({data,close}:{data:UserData;close:()=>void}){
 const [id,pick]=useState(-1)
 const [male,sex]=useState(data.profile!=='Laura')
 const [values,set]=useState<Record<string,string>>({})
 const last=[...data.measurements].filter(m=>m.kg>0).sort((a,b)=>b.date.localeCompare(a.date))[0]
 const fields:React.ReactNode[]=[]
 let valid=true
 function field(name:string,start:number,min=0,max=2000,step=0){
  const key=name,raw=values[key]??String(start),n=Number(raw.replace(',','.'))
  const ok=raw.trim()!==''&&Number.isFinite(n)&&n>=min&&n<=max&&(!step||Number.isInteger(n/step))
  if(!ok)valid=false
  fields.push(<label key={name}>{name}<input aria-invalid={!ok} inputMode={step===1?'numeric':'decimal'} value={raw} onFocus={e=>e.target.select()} onChange={e=>set({...values,[key]:e.target.value})}/>{!ok&&<small>De {min} à {max}{step?' par pas de '+label(step):''}</small>}</label>)
  return ok?n:start
 }
 const body=()=>field('Poids du corps (kg)',last?.kg||75,1,400)
 const height=()=>field('Taille (cm)',175,100,250)
 const weight=()=>field('Charge (kg)',80,0)
 const rows:[string,string][]=[]
 const kg=(n:number)=>label(n)+' kg'
 let main=''
 if(id===0){
  const rm=weight()*(1+field('Répétitions',5,1,20,1)/30)
  main=kg(rm)
  for(const p of [95,90,85,80,75,70,65,60])rows.push([p+' %',kg(rounded(rm*p/100))])
 }else if(id===1){
  const goal=weight(),bar=field('Barre (kg)',20)
  const {actual,result}=plates(goal,bar)
  main=kg(actual)
  if(goal!==actual)rows.push(['Écart avec la cible',kg(actual-goal)])
  for(const [size,n] of result)rows.push([kg(size),n+' par côté'])
  if(!result.length)rows.push(['Barre seule',kg(bar)])
 }else if(id===2){
  const target=weight()
  main=kg(target)
  for(const [p,reps] of [[40,10],[60,5],[80,3]])rows.push([p+' %',reps+' × '+kg(rounded(target*p/100))])
 }else if(id===3){
  const rm=weight()/share(field('Répétitions',5,1,12,1),field('RPE',8,6,10,.5))
  main=kg(rounded(rm*share(field('Répétitions visées',8,1,12,1),field('RPE visé',8,6,10,.5))))
  rows.push(['Maximum estimé',kg(rm)])
 }else if(id===4||id===5){
  const bw=body(),total=field('Squat (kg)',140)+field('Développé couché (kg)',100)+field('Soulevé de terre (kg)',180)
  main=label(points(id===5,male,bw,total))+' pts'
  rows.push(['Total',kg(total)])
 }else if(id===6)main=label(body()/(height()/100)**2)+' kg/m²'
 else if(id===7){
  const h=height(),neck=field('Cou (cm)',38,10,100),g=field('Tour de taille (cm)',last?.waist||82,20,250)+(male?0:field('Hanches (cm)',last?.hip||95,20,250))-neck
  const fat=495/(male?1.0324-.19077*Math.log10(g)+.15456*Math.log10(h):1.29579-.35004*Math.log10(g)+.221*Math.log10(h))-450
  valid=valid&&g>0&&Number.isFinite(fat)
  main=label(Math.max(3,Math.min(50,fat)))+' %'
 }else if(id===8){
  const lean=body()*(1-field('Masse grasse (%)',last?.fat||15,1,80)/100),h=height()/100
  main=label(lean/h**2+6.1*(1.8-h))
  rows.push(['Masse maigre',kg(lean)])
 }
 return <Sheet title={id<0?'Outils':names[id]} close={close}><div className="extras">
 {id<0?names.map((n,i)=><div key={n}>{(i===0||i===6)&&<h3>{i?'Corps':'Force'}</h3>}<button onClick={()=>pick(i)}><Calculator size={19}/>{n}<ChevronRight size={17}/></button></div>):<>
 <button onClick={()=>pick(-1)}><ChevronLeft size={18}/>Tous les outils</button>
 {(id===4||id===5||id===7)&&<div className="extras-row">{['Homme','Femme'].map((s,i)=><button key={s} onClick={()=>sex(!i)} aria-pressed={male===!i}>{s}</button>)}</div>}
 {fields}<output>{valid?main:'Vérifie les valeurs'}</output>
 {valid&&rows.map(([k,v])=><p key={k}>{k}<strong>{v}</strong></p>)}
 {id>=6&&<small>Estimation indicative, sans interprétation médicale.</small>}
 </>}</div></Sheet>
}
