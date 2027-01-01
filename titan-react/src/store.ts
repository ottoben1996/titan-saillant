import {defaults, type UserData, type Profile} from './model'
import {readLegacy} from './legacy'
import {getPrograms} from './programs'
export const idKey='titan.react.profile'
export const keyFor=(p: Profile)=>'titan.react.1.'+p
export function active():Profile|undefined{
  try{const id=localStorage.getItem(idKey);if(id==='Laura'||id==='Ottman')return id}catch{}
}
export function read(profile:Profile):UserData{
  const fresh:UserData={profile,routines:getPrograms(profile),plan:1,history:[],measurements:[],settings:{...defaults},live:null}
  const raw=localStorage.getItem(keyFor(profile))
  if(raw){
    const data=JSON.parse(raw)
    if(data?.profile!==profile||!Array.isArray(data.routines)||!Array.isArray(data.history)||!Array.isArray(data.measurements)||!data.settings)throw Error('Profil illisible')
    return {...fresh,...data,...(!data.routines.length?{routines:fresh.routines,plan:fresh.plan}:{})}
  }
  const old=readLegacy(profile)
  if(!old)return fresh
  const routines=old.routines?.length?old.routines:fresh.routines
  const plan=routines.some(r=>r.plan===old.plan)?old.plan!:routines[0].plan
  return {...fresh,...old,routines,plan,profile,legacy:true,live:null}
}
export function save(data:UserData){
  localStorage.setItem(keyFor(data.profile),JSON.stringify(data))
}
export const iso=(date:Date)=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
export const at=(d:Date,days:number)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+days,12)
export const monday=(d:Date)=>at(d,1-(d.getDay()||7))
export const dayOf=(text:string)=>text.length===10?text:iso(new Date(text))
export const planLabel=(d:UserData,n=d.plan)=>d.planNames?.[n]||'Programme '+n+(n===1||n===3?' · Semaine 1':'')
export const days=['Lun.','Mar.','Mer.','Jeu.','Ven.','Sam.','Dim.']
export function schedule(data:UserData,now:Date){
  const routines=data.routines.filter(r=>r.plan===data.plan)
  const week=days.map((_,i)=>routines.find(r=>r.day===i+1))
  const day=(now.getDay()||7)-1
  const latest=[...data.history].sort((a,b)=>b.date.localeCompare(a.date)).find(w=>routines.some(r=>r.id===w.routineId))
  const nextIndex=latest?routines.findIndex(r=>r.id===latest.routineId)+1:0
  const today=data.rotation?routines[nextIndex%routines.length]:week[day]
  const next=Array.from({length:7},(_,i)=>week[(day+i+1)%7]).find(Boolean)
  const done=!!today&&data.history.some(w=>w.routineId===today.id&&dayOf(w.date)===iso(now))
  return {routines,week,today,next,done}
}
