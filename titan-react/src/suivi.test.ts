import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { defaults, type UserData, type Workout } from './model'
import { parseBackup, periods, recordsOf } from './suiviData'
import { readHealthMeasurements, readWorkoutBackup } from './suiviImport'

const profile: UserData = {
  profile:'Ottman', plan:1, history:[], routines:[], measurements:[], settings:defaults, live:null,
  rotation:true, planNames:{1:'Programme force'},
}
const archive = (contents:Record<string,string>) => {
  const zip = zipSync(Object.fromEntries(Object.entries(contents).map(([name,value])=>[name,strToU8(value)])))
  return new File([zip.slice().buffer as ArrayBuffer],'test.zip')
}

describe('sauvegarde TITAN',()=>{
  const backup=(data:unknown)=>JSON.stringify({format:'titan-react',version:1,data})
  it('restaure les choix de programme sans importer la séance en cours',()=>{
    const restored=parseBackup(backup({...profile,live:{id:'session-en-cours'}}),'Ottman')
    expect(restored).toMatchObject({plan:1,rotation:true,planNames:{1:'Programme force'}})
    expect(restored).not.toHaveProperty('live')
  })
  it('refuse la restauration sur le mauvais profil et les mesures invalides',()=>{
    expect(()=>parseBackup(backup(profile),'Laura')).toThrow('autre profil')
    expect(()=>parseBackup(backup({...profile,measurements:[{date:'2027-01-03',kg:72,hip:999}]}),'Ottman')).toThrow('illisible')
  })
  it('valide le propriétaire de sauvegarde GymMane avant l’import',async()=>{
    const file=archive({'titan-owner.txt':'Ottman','gymmane.json':JSON.stringify({profile:{name:'Ottman'},sessions:[]})})
    await expect(readWorkoutBackup(file,'Laura')).rejects.toThrow('autre profil')
    await expect(readWorkoutBackup(file,'Ottman')).resolves.toMatchObject({profile:'Ottman',history:[]})
  })
})

describe('import Santé en local',()=>{
  const record=(stamp:string,value:string,unit:string,type='HKQuantityTypeIdentifierBodyMass')=>
    '<Record type="'+type+'" value="'+value+'" unit="'+unit+'" startDate="'+stamp+' +0100"/>'
  const xml='<!DOCTYPE HealthData [<!ELEMENT HealthData ANY>]><HealthData locale="fr_FR">'+
    record('2027-01-03 14:30:00','185','lb')+record('2027-01-03 10:30:00','92','kg')+
    record('2027-01-03 16:00:00','32','count','HKQuantityTypeIdentifierBodyMassIndex')+'</HealthData>'
  it('importe le poids le plus récent par jour et convertit les livres',async()=>{
    await expect(readHealthMeasurements(new File([xml],'export.xml'))).resolves.toEqual([{date:'2027-01-03',kg:83.91}])
  })
  it('lit le ZIP Apple et refuse une archive ambiguë',async()=>{
    await expect(readHealthMeasurements(archive({'apple_health_export/export.xml':xml,'apple_health_export/export_cda.xml':'autre fichier'})))
      .resolves.toEqual([{date:'2027-01-03',kg:83.91}])
    await expect(readHealthMeasurements(archive({'a/export.xml':xml,'b/export.xml':xml}))).rejects.toThrow('un seul fichier')
  })
})

describe('suivi de l’entraînement',()=>{
  const workout = (date:string,sets:Workout['exercises'][number]['sets']):Workout =>
    ({id:date,routineId:'r',name:'Squat',date,duration:1500,exercises:[{id:'squat',name:'Squat',sets}]})
  it('compare des périodes calendaires consécutives',()=>{
    const current=workout('2027-01-04',[])
    const preceding=workout('2027-01-03',[])
    const outside=workout('2026-12-27',[])
    expect(periods([current,preceding,outside],7,new Date(2027,0,10,12))).toEqual([[current],[preceding]])
  })
  it('calcule les records sans les séries d’échauffement',()=>{
    const first=workout('2027-01-05',[{kg:200,reps:5,warmup:true},{kg:80,reps:8}])
    const second=workout('2027-01-08',[{kg:90,reps:6}])
    expect(recordsOf([first,second])).toMatchObject([{name:'Squat',date:second.date,label:'90 kg × 6'}])
  })
})
