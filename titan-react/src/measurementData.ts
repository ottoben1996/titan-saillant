import type { BodyReading, CustomMeasure, Measurement } from './model'

export type MeasureKind = CustomMeasure & { sided?:boolean; max?:number }

export const measureKinds: MeasureKind[] = [
  {id:'kg',name:'Poids',unit:'kg',max:500},
  {id:'neck',name:'Tour de cou',unit:'cm'},
  {id:'shoulders',name:'Épaules',unit:'cm'},
  {id:'chest',name:'Tour de poitrine',unit:'cm'},
  {id:'arm',name:'Bras',unit:'cm',sided:true},
  {id:'forearm',name:'Avant-bras',unit:'cm',sided:true},
  {id:'waist',name:'Tour de taille',unit:'cm'},
  {id:'abdomen',name:'Tour d’abdomen',unit:'cm'},
  {id:'hips',name:'Tour de hanches',unit:'cm'},
  {id:'thigh',name:'Cuisses',unit:'cm',sided:true},
  {id:'calf',name:'Mollets',unit:'cm',sided:true},
  {id:'bodyfat',name:'Masse grasse',unit:'%',max:100},
  {id:'bp',name:'Tension artérielle',unit:'mmHg',max:300},
]

const flatFields = {kg:'kg',waist:'waist',hips:'hip',bodyfat:'fat'} as const
const flatField = (key:string) => Object.hasOwn(flatFields,key) ? flatFields[key as keyof typeof flatFields] : undefined
export const customMeasureId = (id:string) => /^c[\w-]{0,80}$/.test(id)

export function readingFor(row:Measurement | undefined, key:string): BodyReading | undefined {
  if (!row) return
  const detailed = row.details?.[key]
  if (detailed) return detailed
  const field = flatField(key)
  const value = field && row[field]
  return value ? {value} : undefined
}

export function withReading(row:Measurement, key:string, reading?:BodyReading): Measurement {
  const next = {...row}
  const field = flatField(key)
  if (field==='kg') next.kg = reading?.value ?? 0
  else if (field) {
    if (reading) next[field] = reading.value
    else delete next[field]
  }
  const details = {...next.details}
  delete details[key]
  if (reading && (!field || Object.keys(reading).length>1)) details[key] = reading
  if (Object.keys(details).length) next.details = details
  else delete next.details
  return next
}

export function updateReading(rows:Measurement[], date:string, key:string, reading?:BodyReading): Measurement[] {
  const existing = rows.find(row=>row.date===date)
  const changed = withReading(existing ?? {date,kg:0},key,reading)
  const rest = rows.filter(row=>row.date!==date)
  if (!changed.kg && !changed.waist && !changed.hip && !changed.fat && !changed.details) return rest
  return [changed,...rest]
}

export function seriesFor(rows:Measurement[], key:string) {
  return rows.flatMap(row=>{
    const reading = readingFor(row,key)
    return reading ? [{date:row.date,reading}] : []
  }).sort((a,b)=>a.date.localeCompare(b.date))
}
