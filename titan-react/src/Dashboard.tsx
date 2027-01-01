import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Calculator,BookOpen,ArrowDownToLine,Bed,Calendar,Check,ChevronLeft,ChevronRight,Clock3,Dumbbell,Ellipsis,Flame,Folder,History,NotebookPen,Pencil,Pin,Play,Plus,Share2,Shuffle,X} from 'lucide-react'
import {Logo} from './App'
import {type Routine,type UserData,type Exercise,volume,mmss} from './model'
import {days,at,iso,monday,planLabel,schedule,dayOf} from './store'
import Technique from './Technique'
type Props={data:UserData;today:Date;open:(r:Routine)=>void;day:(day:number)=>void}
type Modify={data:UserData;update:(patch:Partial<UserData>)=>void}
type Close={close:()=>void}
const upperFirst=(text:string)=>text[0].toUpperCase()+text.slice(1)
const labels:Record<string,string>={chest:'Pectoraux',abdomen:'Abdominaux',shoulders:'Épaules',glutes:'Fessiers',biceps:'Biceps',triceps:'Triceps',calves:'Mollets',hamstrings:'Ischio-jambiers',quads:'Quadriceps',back:'Dos',cardio:'Cardio',traps:'Trapèzes',lats:'Dorsaux',upperBack:'Haut du dos',lowerBack:'Lombaires',forearms:'Avant-bras',adductors:'Adducteurs',abductors:'Abducteurs',fullBody:'Corps entier'}
const number=(n:number)=>n.toLocaleString('fr-FR',{maximumFractionDigits:1})
const title=(p:UserData,r:Routine)=>r.name||planLabel(p,r.plan)
const photo=(d:UserData)=>'./img/'+d.profile.toLowerCase()+'-card.jpg'
function weekly(d:UserData,now:Date){
 const from=iso(monday(now)),to=iso(at(monday(now),6))
 const current=d.history.filter(w=>dayOf(w.date)>=from&&dayOf(w.date)<=to)
 const times=new Set(current.map(w=>dayOf(w.date)))
 const all=new Set(d.history.map(w=>dayOf(w.date)))
 let streak=0
 for(let i=all.has(iso(now))?0:1;all.has(iso(at(now,-i)));i++)streak++
 return {times,streak,total:current.reduce((t,w)=>t+volume(w),0),sets:current.reduce((t,w)=>t+w.exercises.reduce((s,e)=>s+e.sets.filter(set=>!set.warmup&&set.kind!=="warmup").length,0),0),duration:current.reduce((n,w)=>n+w.duration,0)}
}
function RoutineTiles({routines,open}:{routines:Routine[],open:Props['open']}){
 return <div className="routine-tiles">{routines.map((r,i)=><button key={r.id} onClick={()=>open(r)} className={'routine-tile tone'+i%4}>
  <span><strong>{r.name}</strong><small>{r.exercises.length} exercices</small></span><i><ChevronRight size={17}/></i></button>)}</div>
}
export function Home({library,tools,data,today,start,open,day,switchProfile,history,progress,programs}:Props&{library:()=>void;tools:()=>void;start:(r?:Routine)=>void;switchProfile:()=>void;history:()=>void;progress:()=>void;programs:()=>void}){
 const {week,today:r,done,next,routines}=schedule(data,today)
 const stats=weekly(data,today)
 const [offset,setOffset]=useState(0)
 const drag=useRef(0)
 const first=at(monday(today),offset*7)
 const goal=data.weeklyGoal??4
 const complete=Math.min(1,stats.times.size/goal)
 const name=data.live?'Continuer la séance':done?'Refaire la séance':r?'Commencer la séance':'S’entraîner quand même'
 return <div className="home">
  <header className="home-head"><Logo/><button className="home-hist" onClick={history} aria-label="Historique"><History size={21}/></button><button className="avatar" aria-label="Changer de profil" onClick={switchProfile}><img alt="" src={photo(data)}/></button></header>
  <div className="greeting"><div><div className="date">{upperFirst(today.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'short'}))}</div><h1>Bonjour {data.profile}</h1></div>
    <button className="streak" aria-label={stats.streak+' jours consécutifs, voir mes progrès'} onClick={progress}><Flame size={13} fill="var(--lime)" color="var(--lime)"/>{stats.streak}</button></div>
  <section className="hero">
   <img fetchPriority="high" src={data.profile==='Laura'?'./img/laura.webp':'./img/force.webp'} alt=""/>
   <div className="hero-overlay"/>
   <button className="hero-tag" onClick={programs}>{done?<Check size={15}/>:<Pin size={14} fill="currentColor"/>}{done?'Séance terminée':r?'Programme du jour':'Programme hebdomadaire'}</button>
   <button className="hero-details" onClick={()=>r?open(r):programs()}>
    <strong>{r?.name||'Jour de repos'}</strong>
    <span>{r?r.exercises.length+' exercices':next?'Ensuite · '+next.name+' · '+days[next.day-1]:'Choisis ta prochaine séance'}</span>
   </button>
   <div className="hero-actions"><button className="primary" onClick={()=>start(r)}><Play size={13} fill="currentColor"/>{name}</button>
    {r&&!done&&<button className="round" aria-label="Voir la séance" onClick={()=>open(r)}><Ellipsis size={21}/></button>}</div>
  </section>
  <section className="week" aria-label="Calendrier de la semaine" onTouchStart={e=>drag.current=e.touches[0].clientX} onTouchEnd={e=>{const delta=drag.current-e.changedTouches[0].clientX;if(Math.abs(delta)>60)setOffset(o=>o+Math.sign(delta))}}>
   <button aria-label="Semaine précédente" onClick={()=>setOffset(o=>o-1)} className="week-prev"><ChevronLeft size={13}/></button>
   {week.map((planned,i)=>{
    const date=at(first,i),isNow=iso(date)===iso(today),finished=data.history.some(w=>dayOf(w.date)===iso(date))
    return <button aria-label={date.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})+(finished?', séance terminée':planned?', '+planned.name:', repos')} key={i} className={'dot-day'+(isNow?' now':'')+(iso(date)>iso(today)?' future':'')} onClick={()=>finished?history():planned?open(planned):day(i+1)}><b>{days[i][0]}</b><span>{finished?<Check size={17}/>:offset!==0?date.getDate():!planned?<Bed size={14} fill="currentColor"/>:null}</span></button>
   })}
   {offset!==0&&<button className="week-next" aria-label="Semaine suivante" onClick={()=>setOffset(o=>o+1)}><ChevronRight size={13}/></button>}
  </section>
  {offset!==0&&<button className="week-reset" onClick={()=>setOffset(0)}>Revenir à cette semaine</button>}
  <div className="home-links"><button onClick={library}><BookOpen size={18}/>Exercices<ChevronRight size={15}/></button><button onClick={tools}><Calculator size={18}/>Outils<ChevronRight size={15}/></button></div>
  <h2 className="section-title">Cette semaine</h2>
  <button className="stats" onClick={progress}><span><small>Volume</small><b>{number(stats.total/1000)} <em>t</em></b></span><span><small>Séries</small><b>{stats.sets}</b></span><span><small>Durée</small><b>{Math.round(stats.duration/60)} <em>min</em></b></span>
   <span className="goal"><i style={{background:'conic-gradient(var(--lime) '+complete*100+'%, #2d3035 0)'}}/><small>{stats.times.size}/{goal} jours</small></span></button>
  <div className="home-list-title"><h2 className="section-title">Mes séances</h2><button onClick={programs}>Programme <ChevronRight size={16}/></button></div>
  <RoutineTiles routines={routines} open={open}/>
 </div>
}
export function Sheet({title,close,children}:{title:string;children:ReactNode}&Close){
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const el=dialog.current!;el.showModal();return()=>el.close()},[])
 return <dialog className="sheet" ref={dialog} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===dialog.current&&e.clientY<dialog.current!.getBoundingClientRect().top)close()}}>
  <header><h2>{title}</h2><button onClick={close} className="round" aria-label="Fermer"><X size={20}/></button></header>
  <div className="sheet-body">{children}</div>
 </dialog>
}
function prescription(ex:Exercise){
 const sets=ex.sets
 const values=sets.map(s=>(s.sec?mmss(s.sec):String(s.reps??'—')+' rép.')+(ex.eachSide?' par côté':'')+(s.kg?' · '+number(s.kg)+' kg':''))
 return new Set(values).size===1?sets.length+' × '+values[0]:sets.length+' séries'
}
export function RoutineSheet({r,close,start,edit,live,remove,duplicate}:{duplicate:()=>void;remove?:()=>void;r:Routine;start:()=>void;edit:()=>void;live:boolean}&Close){
 const [index,setIndex]=useState(-1)
 const [deleting,setDeleting]=useState(false)
 return <Sheet title={r.name} close={close}>
   <div className="r-summary"><Dumbbell size={17}/>{r.exercises.length} exercices · {r.exercises.reduce((total,x)=>total+x.sets.length,0)} séries</div>
   <ol className="exercise-list">{r.exercises.map((x,i)=><li key={i}>
    <button aria-expanded={index===i} onClick={()=>setIndex(index===i?-1:i)}><i>{i+1}</i><span><b>{x.name}</b><small>{prescription(x)}</small></span><ChevronRight size={17}/></button>
    {index===i&&<div className="ex-details"><Technique art={x.art}/>{x.notes&&<p>{x.notes}</p>}<div><Clock3 size={15}/> {x.rest?'Repos · '+mmss(x.rest):'Sans repos'}</div>{x.sets.map((s,k)=><p key={k}>{s.warmup?'Échauffement':'Série'} {k+1} · {s.sec?mmss(s.sec):s.reps+' rép.'}{s.kg?' · '+number(s.kg)+' kg':''}</p>)}</div>}
   </li>)}</ol>
   <button className="row" onClick={duplicate}><Plus size={17}/>Dupliquer la séance</button>
   {remove&&<button className="row danger" onClick={()=>deleting?remove():setDeleting(true)}>{deleting?'Confirmer la suppression de cette séance':'Supprimer cette séance du programme'}</button>}
   <div className="sheet-bottom"><button className="round" aria-label="Modifier la séance" onClick={edit}><Pencil size={18}/></button><button className="primary" onClick={start}><Play size={14} fill="currentColor"/>{live?'Reprendre la séance en cours':'Commencer la séance'}</button></div>
 </Sheet>
}
export function StartSheet({data,start,open,close,create}:{data:UserData;start:(r:Routine)=>void;open:Props['open'];create:()=>void}&Close){
 const [plan,select]=useState(data.plan)
 return <Sheet title="Démarrer une séance" close={close}>
  <PlanTabs data={data} value={plan} select={select}/>
  {data.routines.filter(r=>r.plan===plan).map(r=><div key={r.id} className="split-row"><button className="row" onClick={()=>open(r)}><span>{r.name}<small>{r.exercises.length} exercices</small></span></button><button className="round lime" aria-label={'Démarrer '+r.name} onClick={()=>start(r)}><Play size={17} fill="currentColor"/></button></div>)}
  <button className="row add" onClick={create}><Plus size={19}/>Créer une séance</button>
 </Sheet>
}
function PlanTabs({data,value,select}:{data:UserData;value:number;select:(n:number)=>void}){
 return <div className="plan-tabs">{[...new Set(data.routines.map(r=>r.plan))].sort((a,b)=>a-b).map(n=><button key={n} aria-pressed={value===n} onClick={e=>{select(n);e.currentTarget.scrollIntoView({block:'nearest',inline:'nearest'})}}>{planLabel(data,n)}</button>)}</div>
}
export function DayPicker({data,update,day,open,close,create}:Modify&Close&{day:number;open:Props['open'];create:()=>void}){
 const list=data.routines.filter(r=>r.plan===data.plan)
 const current=list.find(r=>r.day===day)
 function assign(r?:Routine){
   update({routines:data.routines.map(x=>x===r?{...x,day}:x===current?{...x,day:r?.day??0}:x)})
   close()
 }
 return <Sheet title={['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'][day-1]} close={close}>
  {current&&<button className="row add" onClick={()=>open(current)}><Dumbbell size={20}/>Voir {current.name}<ChevronRight size={15}/></button>}
  <p>Choisis la séance de ce jour. Si elle est déjà programmée, les deux jours seront échangés.</p>
  {[...list,undefined].map(r=><button className="row" onClick={()=>assign(r)} key={r?.id||'off'}>{r?<Calendar size={18}/>:<Bed size={18}/>}<span>{r?.name||'Jour de repos'}{r&&<small>{days[r.day-1]||'Non planifiée'}</small>}</span>{r===current&&<Check size={19} color="var(--lime)"/>}</button>)}
  {!current&&<button className="row add" onClick={create}><Plus size={18}/>Créer une séance</button>}
 </Sheet>
}
export function EditPlan({plan,data,update,close}:Modify&Close&{plan:number}){
 const [label,setLabel]=useState(planLabel(data,plan))
 const [remove,setRemove]=useState(false)
 const list=data.routines.filter(r=>r.plan===plan)
 function move(r:Routine,amount:number){
  const routines=data.routines.slice()
  const a=routines.indexOf(r),b=routines.indexOf(list[list.indexOf(r)+amount])
  if(a<0||b<0)return
  ;[routines[a],routines[b]]=[routines[b],routines[a]]
  update({routines})
 }
 function duplicate(){
  const p=Math.max(3,...data.routines.map(r=>r.plan))+1
  update({plan:p,routines:[...data.routines,...list.map(r=>({...structuredClone(r),id:crypto.randomUUID(),plan:p}))],planNames:{...data.planNames,[p]:label+' · Copie'}})
  close()
 }
 return <Sheet title="Modifier le programme" close={close}>
   <label className="sheet-label">Nom du programme<input maxLength={70} value={label} onChange={e=>setLabel(e.target.value)}/></label>
   <button className="primary" disabled={!label.trim()} onClick={()=>{update({planNames:{...data.planNames,[plan]:label.trim()}});close()}}>Enregistrer</button>
   {list.length>1&&<><h3>Ordre de rotation</h3>{list.map((r,i)=><div className="order-routine" key={r.id}><span>{r.name}</span><button aria-label={'Monter '+r.name} disabled={!i} onClick={()=>move(r,-1)}>↑</button><button aria-label={'Descendre '+r.name} disabled={i===list.length-1} onClick={()=>move(r,1)}>↓</button></div>)}</>}
   <button className="row" onClick={duplicate}><Plus size={18}/>Dupliquer le programme</button>
   {plan>3&&list.length<data.routines.length&&<button className="row danger" onClick={()=>{if(!remove)return setRemove(true);const rest=data.routines.filter(r=>r.plan!==plan);update({plan:rest[0].plan,routines:rest});close()}}>{remove?'Confirmer la suppression':'Supprimer le programme'}</button>}
 </Sheet>
}

import MuscleMap from './MuscleMap'
function saveFile(filename:string,contents:string,type:string){
 const url=URL.createObjectURL(new Blob([contents],{type}))
 const a=document.createElement('a')
 a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(url),12000)
}
export function Programs({data,today,update,day,open,back,create,show,editPlan,createPlan}:Props&Modify&{createPlan:()=>void;back:()=>void;create:()=>void;show:(text:string)=>void;editPlan:(plan:number)=>void}){
 const {routines,week,today:next}=schedule(data,today)
 const [more,setMore]=useState(false)
 const [folded,setFolded]=useState<number[]>([])
 const counts:Record<string,number>={}
 for(const r of routines)for(const e of r.exercises){
   if(e.muscle) counts[e.muscle]=(counts[e.muscle]||0)+e.sets.filter(s=>!s.warmup).length
 }
 const groups=Object.entries(counts).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1])
 const plans=[...new Set(data.routines.map(r=>r.plan))].sort((a,b)=>a-b)
 const exportText=()=>[planLabel(data),...routines.map(r=>[r.name,...r.exercises.map(x=>x.name+' · '+prescription(x)+(x.rest?' · '+mmss(x.rest)+' repos':''))].join('\n'))].join('\n\n')
 const share=async()=>{
  try{if(navigator.share)await navigator.share({title:planLabel(data),text:exportText()})
  else if(navigator.clipboard){await navigator.clipboard.writeText(exportText());show('Programme copié.')}
  else saveFile('TITAN.txt',exportText(),'text/plain')}
  catch(e){if((e as Error).name!=='AbortError')saveFile('TITAN.txt',exportText(),'text/plain')}
 }
 return <div className="programs">
  <header className="program-head"><button className="round" onClick={back} aria-label="Retour"><ChevronLeft size={18}/></button><h1>Programmes</h1>
   <button className="round" onClick={()=>saveFile('TITAN-programme-'+data.plan+'.txt',exportText(),'text/plain;charset=utf-8')} aria-label="Télécharger le programme"><ArrowDownToLine size={17}/></button>
   <button className="round" aria-label="Partager le programme" onClick={share}><Share2 size={16}/></button></header>
   <div className="mode-row"><small>Programme hebdomadaire</small><div>{['Semaine fixe','Rotation'].map((m,i)=><button key={m} aria-pressed={!!data.rotation===!!i} onClick={()=>{update({rotation:!!i});if(i)show('La prochaine séance suit la dernière terminée, quel que soit le jour.')}}>{m}</button>)}</div></div>
   <PlanTabs data={data} value={data.plan} select={plan=>update({plan})}/>
   <div className="planning">{(data.rotation?routines:week).map((r,i)=>{
     const active=data.rotation?r===next:i===(today.getDay()||7)-1
     return <button key={i} className={active?'current-day':''} onClick={()=>data.rotation&&r?open(r):day(i+1)}><b>{data.rotation?i+1+'.':days[i]}</b><span className={r?'':'off'}>{r?title(data,r):'Jour de repos'}</span><ChevronRight size={15}/></button>
   })}</div>
   <button className="muscles" onClick={()=>setMore(true)}><span><small>Muscles travaillés dans la semaine</small><b>{groups.slice(0,2).map(([m])=>labels[m]||m).join(' et ')||'Répartition des séries'}</b><small>{groups.length>2?'et '+(groups.length-2)+' autres groupes':routines.length+' séances'}</small></span><MuscleMap counts={counts} profile={data.profile}/><ChevronRight size={18}/></button>
   <div className="list-label">Tes programmes</div>
   {plans.map(plan=><section className="folder" key={plan}><header><button aria-expanded={!folded.includes(plan)} onClick={()=>setFolded(f=>f.includes(plan)?f.filter(n=>n!==plan):[...f,plan])}><Folder size={15}/><b>{planLabel(data,plan)}</b><small>{data.routines.filter(r=>r.plan===plan).length}</small><ChevronRight size={14}/></button><button aria-label={'Modifier le programme '+plan} onClick={()=>editPlan(plan)}><Ellipsis size={19}/></button></header>
    {!folded.includes(plan)&&<RoutineTiles routines={data.routines.filter(r=>r.plan===plan)} open={open}/>}</section>)}
   <button className="primary" onClick={create}><Plus size={19}/>Créer une séance</button>
   <button className="secondary" onClick={createPlan}><Folder size={18}/>Nouveau programme</button>
   <button className="secondary" onClick={()=>editPlan(data.plan)}><NotebookPen size={18}/>Gérer le programme actif</button>
   {more&&<Sheet title="Muscles sollicités" close={()=>setMore(false)}><p>Nombre de séries prévues par muscle principal, hors échauffement.</p>
    {groups.map(([m,n])=><div className="muscle-count" key={m}><span>{labels[m]||m}</span><meter min={0} max={groups[0][1]} value={n}/><b>{n}</b></div>)}
    {!groups.length&&<p>Les exercices de ce programme n’ont pas de groupe musculaire renseigné.</p>}
    <button className="row add" onClick={()=>{setMore(false);editPlan(data.plan)}}><Shuffle size={17}/>Modifier le programme</button>
   </Sheet>}
 </div>
}
