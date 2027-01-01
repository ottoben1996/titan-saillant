import { expect, it, vi } from 'vitest'
import { defaults, volume } from './model'
import { createLive, newClock, advanceClock, toWorkout, validateSet } from './sessionState'
import { read } from './store'

const settings = {...defaults, countdown:0, preparation:3}
const routine = {id:'a', name:'A', plan:1, day:1, exercises:[
  {id:'b', name:'B', notes:'', rest:60, eachSide:true, sets:[{sec:20}]}
]}
it('respecte le délai entre côtés et arrête la dernière série à son échéance',()=>{
  const live=createLive(routine,settings,[])
  const start=live.startedAt
  const timed={...live,clock:newClock('work',20,start,1)}
  expect(advanceClock(timed,settings,start+24000).clock?.side).toBe(2)
  expect(toWorkout(advanceClock(timed,settings,start+90000),start+92000).duration).toBe(43)
})
it('compte les deux côtés hors échauffement',()=>{
  const live=createLive({...routine,exercises:[{...routine.exercises[0],sets:[{kg:5,reps:5,warmup:true},{kg:10,reps:8}]}]},settings,[])
  expect(volume(toWorkout(validateSet(validateSet(live,settings),settings)))).toBe(160)
})
it('rétablit les programmes pour un profil sans routines',()=>{
  vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify({profile:'Laura',routines:[],history:[],measurements:[],settings,plan:9})})
  try {const data=read('Laura');expect(data.plan).toBe(1);expect(data.routines.length).toBeGreaterThan(0)}
  finally {vi.unstubAllGlobals()}
})
