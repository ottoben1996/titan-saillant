import {it,expect} from 'vitest'
import {prepareRoutine} from './training'
import {plates,points,share} from './calculators'
import {defaults,type Routine,type Workout} from './model'
const routine:Routine={id:'a',day:2,plan:1,name:'A',exercises:[{id:'b',name:'B',notes:'',rest:60,sets:[{kg:10,warmup:true,reps:5},{kg:40,reps:6,repsMax:8}]}]}
const workout:Workout={id:'c',routineId:'a',name:'A',duration:350,date:'2027-01-01',exercises:[{id:'b',name:'B',sets:[{kg:42.5,reps:8}]}]}
it('augmente après réussite et conserve la séance de base',()=>{
 const settings={...defaults,progressive:true,restOverride:90}
 const [ex]=prepareRoutine(routine,settings,[workout]).exercises
 expect(ex.sets.map(s=>s.kg)).toEqual([10,45])
 expect(ex.rest).toBe(90)
 expect(routine.exercises[0].sets[1].kg).toBe(40)
 expect(prepareRoutine(routine,{...settings,lightWeek:true},[workout]).exercises[0].sets.map(s=>s.kg)).toEqual([10,36])
 expect(prepareRoutine(routine,settings,[]).exercises[0].sets[1].kg).toBe(40)
})
it('respecte les paires de disques, le barème RPE et les scores',()=>{
 expect(plates(101,20)).toEqual({actual:100,result:[[25,1],[15,1]]})
 expect(share(1,10)).toBe(1)
 expect(share(12,6)).toBe(.574)
 expect(points(false,true,80,420)).toBeCloseTo(289.6,0)
 expect(points(true,true,80,420)).toBeCloseTo(286.7,0)
})
import {recoverExtras} from './recover'
import {parseLegacy} from './legacy'
it('fusionne les extras Flutter sans remplacer les séances ni les valeurs locales',()=>{
 const incoming=parseLegacy('Laura',{sessions:[],favorites:{x:true,y:false},custom:[{id:'x',n:'Test',p:'back',e:'Cable'}]})!
 const result=recoverExtras({profile:'Laura',routines:[],history:[],settings:defaults,live:null,plan:1,favorites:['z'],measurements:[{date:'2027-01-01',kg:72}]},{...incoming,measurements:[{date:'2027-01-01',waist:81,kg:71}]})
 expect(result.favorites).toEqual(['z','x'])
 expect(result.customExercises?.[0].name).toBe('Test')
 expect(result.measurements).toEqual([{date:'2027-01-01',kg:72,waist:81}])
 expect(result.history).toBeUndefined()
 expect(result.routines).toBeUndefined()
})
