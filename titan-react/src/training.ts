import type {Routine,Settings,Workout} from './model'

// Évalue la dernière séance de la même routine, sans changer le programme de base.
export function prepareRoutine(routine:Routine,settings:Settings,history:Workout[]){
 const copy=structuredClone(routine)
 const recent=history.filter(w=>w.routineId===routine.id&&!w.lightWeek).sort((a,b)=>b.date.localeCompare(a.date))[0]
 const step=settings.increment??2.5
 for(const ex of copy.exercises){
  if(ex.rest>0&&[30,45,60,90,120,150,180].includes(settings.restOverride??0))ex.rest=settings.restOverride!
  const work=ex.sets.filter(s=>!s.warmup&&(!s.kind||s.kind==='normal'))
  const prev=recent?.exercises.find(e=>e.id===ex.id)?.sets.filter(s=>!s.warmup&&(!s.kind||s.kind==='normal'))??[]
  if(settings.lightWeek===true){
    for(const s of work)if(s.kg)s.kg=Math.round(s.kg*.9*4)/4
  }else if(settings.progressive===true&&[.5,1,1.25,2,2.5,5].includes(step)&&work.length&&prev.length===work.length&&
    work.every((s,i)=>!s.sec&&s.reps&&s.kg&&prev[i].kg!>=s.kg&&(prev[i].reps??0)>=(s.repsMax||s.reps))){
    for(const [i,s] of work.entries())s.kg=prev[i].kg!+step
  }
 }
 return copy
}
