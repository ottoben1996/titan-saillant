import { describe, expect, it } from 'vitest'
import { parseLegacy } from './legacy'
import { seriesFor, updateReading } from './measurementData'
import { defaults } from './model'
import type { UserData } from './model'
import { parseBackup } from './suiviData'

describe('parité des mesures Flutter et React',()=>{
  it('récupère les mensurations sans poids, les mesures personnalisées et les relevés horodatés',()=>{
    const restored = parseLegacy('Laura',{
      profile:{name:'Laura',goal:5},
      nutrition:{wGoal:62},
      customMeasures:[{id:'cperso',n:'Test personnel',u:'pts',l:false}],
      measures:[
        {d:'2026-12-26T14:00:00.000',k:'waist',v:75},
        {d:'2026-12-24T11:00:00.000',k:'arm',v:30.5,l:30,r:31,n:'Après échauffement'},
        {d:'2026-12-24T11:00:00.000',k:'cperso',v:3},
        {d:'2026-12-24T10:00:00.000',k:'bp',v:113,lo:71,p:62},
        {d:'2026-12-24T18:00:00.000',k:'bp',v:117,lo:74,p:68},
      ],
    })
    expect(restored).toMatchObject({
      weightGoal:62,weeklyGoal:5,customMeasures:[{id:'cperso',name:'Test personnel',unit:'pts'}],
    })
    const rows = restored!.measurements!
    expect(rows).toContainEqual({date:'2026-12-26',kg:0,waist:75})
    expect(seriesFor(rows,'arm')[0].reading).toEqual({value:30.5,left:30,right:31,note:'Après échauffement'})
    expect(seriesFor(rows,'cperso')[0].reading.value).toBe(3)
    expect(seriesFor(rows,'bp').map(point=>point.reading.low)).toEqual([71,74])
  })

  it('modifie ou supprime une seule mesure par date',()=>{
    const stamp = '2026-12-24'
    const first = updateReading([{date:stamp,kg:65,hip:90}],stamp,'waist',{value:75,note:'Avant la séance'})
    expect(first[0]).toMatchObject({kg:65,hip:90,waist:75,details:{waist:{note:'Avant la séance'}}})
    const deleted = updateReading(first,stamp,'waist')
    expect(deleted).toEqual([{date:stamp,kg:65,hip:90}])
    expect(updateReading([{date:stamp,kg:0,waist:75}],stamp,'waist')).toEqual([])
  })

  it('restaure objectifs, favoris, mesures détaillées et exercices personnalisés',()=>{
    const state:UserData = {
      profile:'Laura',plan:1,routines:[],history:[],settings:defaults,live:null,
      measurements:[{date:'2026-12-24',kg:0,details:{cperso:{value:42}}}],
      weeklyGoal:6,weightGoal:63,favorites:['custom-r'],
      customExercises:[{id:'custom-r',name:'Mon exercice',notes:'',rest:60,sets:[{reps:8}]}],
      customMeasures:[{id:'cperso',name:'Mesure perso',unit:'cm'}],
    }
    const serialized = (data:UserData)=>JSON.stringify({format:'titan-react',version:1,data})
    expect(parseBackup(serialized(state),'Laura')).toMatchObject({
      weeklyGoal:6,weightGoal:63,favorites:state.favorites,customExercises:state.customExercises,
      customMeasures:state.customMeasures,measurements:state.measurements,
    })
    expect(()=>parseBackup(serialized({...state,weeklyGoal:8}),'Laura')).toThrow('illisible')
  })
})
