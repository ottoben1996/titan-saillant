import {prepareRoutine} from './training'
import {lazy,Suspense,useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {ArrowRight,Calendar,ChartNoAxesCombined,CircleUserRound,House,Play,X,ChevronLeft} from 'lucide-react'
import type {UserData,Profile,Routine,Workout,Live} from './model'
import {createLive, elapsedSeconds,secondsLeft} from './sessionState'
import {active,keyFor,idKey,read,save} from './store'
import {readUnfinished} from './legacy'
import {mmss} from './model'
import {Home,Programs,Sheet,RoutineSheet,StartSheet,DayPicker,EditPlan} from './Dashboard'
import Session from './Session'
import Suivi from './Suivi'
const Library=lazy(()=>import('./Library'))
const Tools=lazy(()=>import('./Tools'))
const RoutineEditor=lazy(()=>import('./RoutineEditor'))

type Page='home'|'program'|'progress'|'profile'|'history'|'session'|'choose'
type Panel={type:'library'|'tools'}|{type:'start'}|{type:'routine',r:Routine}|{type:'day',day:number}|{type:'edit',r:Routine}|{type:'plan',plan:number}
const storageError='Enregistrement impossible. Vérifie l’espace disponible et exporte ta sauvegarde avant de fermer TITAN.'
export function Logo(){return <div className="brand"><img width="36" height="36" alt="" src="./img/titan.png"/><span>TITAN</span></div>}
function Chooser({onSelect,back}:{onSelect:(p:Profile)=>void;back?:()=>void}){
  return <main className="chooser">{back&&<button className="back-choose round" onClick={back} aria-label="Retour"><ChevronLeft/></button>}
    <div className="choices"><Logo/><h1>Qui s’entraîne ?</h1>
    <p>Chaque profil garde ses séances et ses records sur cet appareil.</p>
    {(['Ottman','Laura'] as const).map((name,i)=><button type="button" className={'choice c'+i} key={name} onClick={()=>onSelect(name)}>
      <img alt="" src={'./img/'+name.toLowerCase()+'-card.jpg'} width="212" height="162"/>
      <span><ArrowRight size={24} strokeWidth={2.25}/><strong>{name}</strong></span></button>)}
    <small>Based on GymMane by InlitX</small></div></main>
}
function initial():UserData|null{try{const p=active();return p?read(p):null}catch{return null}}
export default function App(){
  const [data,setData]=useState(initial)
  const ref=useRef(data)
  const [page,setPage]=useState<Page>(data?.live?'session':data?'home':'choose')
  const [previous,setPrevious]=useState<Page>('home')
  const [panel,setPanel]=useState<Panel|null>(null)
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const [conflict,setConflict]=useState(false)
  const [today,setToday]=useState(()=>new Date())
  const show=useCallback((text:string)=>setNotice(text),[])
  const go=useCallback((p:Page)=>{setPanel(null);setPage(p)},[])
  useLayoutEffect(()=>{window.scrollTo(0,0)},[page])
  useEffect(()=>{
    const updateDate=()=>{if(!document.hidden)setToday(new Date())}
    const timer=setInterval(updateDate,60000)
    const notify=(e:Event)=>show((e as CustomEvent<string>).detail)
    const sync=(e:StorageEvent)=>{
      if(!ref.current||e.key!==keyFor(ref.current.profile))return
      if(e.newValue!==JSON.stringify(ref.current))setConflict(true)
    }
    window.addEventListener('storage',sync)
    document.addEventListener('visibilitychange',updateDate)
    document.addEventListener('titan-notice',notify)
    return()=>{clearInterval(timer);window.removeEventListener('storage',sync);document.removeEventListener('visibilitychange',updateDate);document.removeEventListener('titan-notice',notify)}
  },[show])
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),3200);return()=>clearTimeout(t)},[notice])
  const update=useCallback((patch:Partial<UserData>)=>{
    const d=ref.current
    if(!d||conflict)return
    const next={...d,...patch,profile:d.profile}
    if(!next.routines.length){
      next.routines=d.routines
      next.plan=d.plan
      next.planNames=d.planNames
      next.rotation=d.rotation
    }
    if(!next.routines.some(r=>r.plan===next.plan))next.plan=next.routines[0]?.plan??1
    ref.current=next;setData(next)
    try{save(next);setError('')}catch{setError(storageError)}
  },[conflict])
  const choose=(profile:Profile)=>{
    let next:UserData
    try{
      const first=!localStorage.getItem(keyFor(profile))
      next=read(profile)
      if(first&&next.legacy)show('Tes données TITAN ont été reprises sur cet appareil.')
      save(next)
      localStorage.setItem(idKey,profile)
    }catch{setError('Impossible d’ouvrir ce profil. Vérifie le stockage de cet appareil. Tes données n’ont pas été remplacées.');return}
    setError('');ref.current=next;setData(next)
    go(next.live?'session':'home')
  }
  const goHistory=()=>{setPrevious(page);go('history')}
  const switchProfile=()=>{if(data?.live){show('Termine ou abandonne ta séance avant de changer de profil.');return}if(error){show('Exporte ta sauvegarde avant de continuer.');return}setPrevious(page);go('choose')}
  const resume=()=>go('session')
  const start=(r?:Routine)=>{
    if(!data)return
    if(data.live)return resume()
    if(!r)return setPanel({type:'start'})
    if(!r.exercises.length)return setPanel({type:'edit',r})
    update({live:createLive(prepareRoutine(r,data.settings,data.history),data.settings,data.history)})
    go('session')
  }
  const onChange=useCallback((live:Live)=>update({live}),[update])
  const finish=useCallback((workout:Workout|null)=>{
    const history=ref.current?.history??[]
    update({live:null,...(workout?{history:[workout,...history.filter(w=>w.id!==workout.id)]}:{})})
    go('home')
    if(workout)show('Séance enregistrée.')
  },[go,show,update])
  const open=(r:Routine)=>setPanel({type:'routine',r})
  const close=()=>setPanel(null)
  const dock=data&&page!=='session'&&page!=='choose'
  const edit=(r:Routine)=>setPanel({type:'edit',r})
  const newRoutine=(day=0,plan=data!.plan)=>edit({id:'routine-'+crypto.randomUUID(),day,name:'Nouvelle séance',plan,exercises:[]})
  const navItems=[['home','Accueil',House],['program','Programme',Calendar],['session',data?.live?'Reprendre':'Démarrer',Play],['progress','Progrès',ChartNoAxesCombined],['profile','Profil',CircleUserRound]] as const
  return <>
    {page==='choose'&&<Chooser onSelect={choose} back={data?()=>go(previous):undefined}/>}
    {data&&page!=='choose'&&data.live&&<div className="live-layer" hidden={page!=='session'}><Session customExercises={data.customExercises} minimized={page!=='session'} key={data.live.id} live={data.live} settings={data.settings} onChange={onChange} onMinimize={()=>go('home')} onEnd={finish}/></div>}
    {dock&&<>
    <main className={'screen'+(data.live?' parked':'')} key={page}>
      {page==='home'&&<Home library={()=>setPanel({type:"library"})} tools={()=>setPanel({type:"tools"})} {...{data,today,start,open,switchProfile}} history={goHistory} progress={()=>go('progress')} programs={()=>go('program')} day={day=>setPanel({type:'day',day})}/>}
      {page==='program'&&<Programs {...{data,today,update,open,show}} back={()=>go('home')} day={day=>setPanel({type:'day',day})} create={()=>newRoutine()} createPlan={()=>newRoutine(1,Math.max(3,...data.routines.map(r=>r.plan))+1)} editPlan={plan=>setPanel({type:'plan',plan})}/>}
      {(page==='progress'||page==='profile'||page==='history')&&<Suspense fallback={<div className="wait">Chargement…</div>}><Suivi version="3.1.0" page={page} data={data} update={update} changeProfile={switchProfile} back={()=>go(page==='history'?previous:'home')} history={goHistory} start={()=>start()}/></Suspense>}
    </main>
    <div className="dock-wrap">
      {data.live&&<button className="mini" onClick={resume}><span><small>{data.live.pausedAt?'En pause':'En cours'}</small><b>{data.live.routine.exercises[data.live.i]?.name||data.live.routine.name}</b></span><MiniTime live={data.live}/><i><Play size={16} fill="currentColor"/></i></button>}
      <nav className="dock" aria-label="Navigation principale">{navItems.map(([id,text,Icon])=><button key={id} aria-current={page===id?'page':undefined} onClick={()=>id==='session'?start():go(id)}><i><Icon size={id==='session'?18:21} strokeWidth={1.85} fill={id==='session'||(id==='home'&&page===id)?'currentColor':'none'}/></i><span>{text}</span></button>)}</nav>
    </div>
    {panel?.type==='library'&&<Suspense fallback={<div className="wait">Ouverture…</div>}><Library data={data} save={update} close={close}/></Suspense>}
    {panel?.type==='tools'&&<Suspense fallback={<div className="wait">Ouverture…</div>}><Tools data={data} close={close}/></Suspense>}
    {panel?.type==='routine'&&<RoutineSheet r={panel.r} duplicate={()=>edit({...structuredClone(panel.r),id:crypto.randomUUID(),day:0,name:panel.r.name+' · Copie'})} close={close} start={()=>start(panel.r)} live={!!data.live} remove={data.routines.filter(x=>x.plan===panel.r.plan).length>1&&panel.r.id!==data.live?.routine.id?()=>{update({routines:data.routines.filter(x=>x.id!==panel.r.id)});close()}:undefined} edit={()=>edit(panel.r)}/>}
    {panel?.type==='start'&&<StartSheet {...{data,start,open,close}} create={()=>newRoutine()}/>}
    {panel?.type==='day'&&<DayPicker {...{data,update,close,open}} day={panel.day} create={()=>newRoutine(panel.day)}/>}
    {panel?.type==='plan'&&<EditPlan {...{data,update,close}} plan={panel.plan}/>}
    {panel?.type==='edit'&&<Suspense fallback={<div className="wait">Ouverture…</div>}><RoutineEditor customExercises={data.customExercises} favorites={data.favorites} routine={panel.r} onSave={r=>{
      const list=data.routines.some(x=>x.id===r.id)?data.routines.map(x=>x.id===r.id?r:x):[...data.routines,r]
      update({routines:list,...(data.routines.some(x=>x.plan===r.plan)?{}:{plan:r.plan})});open(r)
    }} onClose={close}/></Suspense>}
    </>}
    {data&&page==='home'&&readUnfinished(data.profile)&&!sessionStorage.getItem('old.hidden.'+data.profile)&&<OldLive name={data.profile}/>}
    {notice&&page!=='session'&&<button className="flash" role="status" onClick={()=>setNotice('')}>{notice}</button>}
    {error&&<button role="alert" className="flash error" onClick={()=>setError('')}>{error}</button>}
    {conflict&&<Sheet title="Profil modifié" close={()=>location.reload()}><p>Une autre fenêtre a modifié ce profil. Rouvre TITAN pour retrouver la dernière sauvegarde.</p><button className="primary" onClick={()=>location.reload()}>Rouvrir TITAN</button></Sheet>}
  </>
}
function MiniTime({live}:{live:Live}){
 const [,tick]=useState(0)
 useEffect(()=>{
  if(live.pausedAt)return
  const timer=setInterval(()=>tick(x=>x+1),1000)
  return ()=>clearInterval(timer)
 },[live.pausedAt])
 return <time>{live.clock?.kind==='rest'?'Repos '+mmss(secondsLeft(live.clock,live.pausedAt??Date.now())):mmss(elapsedSeconds(live))}</time>
}
function OldLive({name}:{name:string}){
 const [hide,setHide]=useState(false)
 if(hide)return null
 return <aside className="old-live"><a href="../">Séance en cours dans l’ancienne version · Reprendre</a><button aria-label="Masquer" onClick={()=>{sessionStorage.setItem('old.hidden.'+name,'1');setHide(true)}}><X size={18}/></button></aside>
}
