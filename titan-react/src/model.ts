import type { Live } from './sessionState'
export type { Live }
export type Profile = 'Ottman'|'Laura'
export type SetEntry = { reps?: number; kg?: number; sec?: number; warmup?: boolean; repsMax?:number; km?:number; watts?:number; rpe?:number; kind?:string; note?:string; left?:number; right?:number }
export type Exercise = { id:string; name:string; notes:string; rest:number; eachSide?:boolean; sets:SetEntry[]; muscle?:string; equipment?:string; art?:string }
export type Routine = { id:string; name:string; plan:number; day:number; exercises:Exercise[] } // day 1=Lun ... 7=Dim
export type Result = {id:string; name:string; sets:SetEntry[]}
export type Workout = {lightWeek?:boolean; id:string; routineId:string; name:string; date:string; duration:number; exercises:Result[]; note?:string} // ISO date, duration in seconds
export type BodyReading = { value:number; left?:number; right?:number; low?:number; pulse?:number; note?:string }
export type CustomMeasure = { id:string; name:string; unit:string }
export type Measurement = {details?:Record<string,BodyReading>;  date:string; kg:number; hip?:number; waist?:number; fat?:number }
export type Settings = { startView?:"focus"|"cards"|"list"; progressive?:boolean; increment?:number; lightWeek?:boolean; restOverride?:number; sound:boolean; vibrate:boolean; awake:boolean; countdown:number; preparation?:number; autoRest:boolean }
export type UserData = {favorites?:string[]; customExercises?:Exercise[]; customMeasures?:CustomMeasure[]; weightGoal?:number; weeklyGoal?:number; profile:Profile; routines:Routine[]; plan:number; history:Workout[]; measurements:Measurement[]; settings:Settings; live:Live|null; legacy?:boolean; rotation?:boolean; planNames?:Record<number,string>}
export const defaults: Settings={ sound:true,vibrate:true,awake:true,countdown:5,preparation:5,autoRest:true }
export const volume=(w:Workout)=>w.exercises.reduce((total,x)=>total+x.sets.reduce((sum,s)=>sum+(s.warmup||s.kind==='warmup'?0:(s.kg||0)*(s.left!=null&&s.right!=null?s.left+s.right:(s.reps||0))),0),0)
export const mmss=(seconds:number)=>[Math.floor(seconds/60),Math.floor(seconds%60)].map(n=>String(n).padStart(2,'0')).join(':')




