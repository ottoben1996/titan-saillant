import type {UserData} from './model'
import {readingFor,withReading} from './measurementData'

export function recoverExtras(current:UserData,incoming:Partial<UserData>):Partial<UserData>{
 const rows=new Map(current.measurements.map(row=>[row.date,row]))
 for(const row of incoming.measurements??[]){
  let next=rows.get(row.date)??{date:row.date,kg:0}
  for(const key of new Set(['kg','waist','hips','bodyfat',...Object.keys(row.details??{})])){
   const reading=readingFor(row,key)
   if(reading&&!readingFor(next,key))next=withReading(next,key,reading)
  }
  rows.set(row.date,next)
 }
 function keepLocal<T extends {id:string}>(local:T[]=[],backup:T[]=[]){
  const merged=new Map(local.map(x=>[x.id,x]))
  for(const x of backup)if(!merged.has(x.id))merged.set(x.id,x)
  return [...merged.values()]
 }
 return {
  measurements:[...rows.values()],
  customMeasures:keepLocal(current.customMeasures,incoming.customMeasures),
  favorites:[...new Set([...(current.favorites??[]),...(incoming.favorites??[])])],
  customExercises:keepLocal(current.customExercises,incoming.customExercises),
 }
}
