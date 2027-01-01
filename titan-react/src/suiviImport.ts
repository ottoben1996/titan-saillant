import type { Measurement, UserData } from './model'
import { parseLegacy } from './legacy'
import { localDay } from './suiviData'

const textLimit = 64 * 1024 * 1024

async function archiveFiles(file: File, select: (name:string)=>boolean, maxBytes: number) {
  const { Unzip, AsyncUnzipInflate } = await import('fflate')
  const files = new Map<string,string>()
  if (file.size > 256 * 1024 * 1024) throw new Error('Choisis une archive de moins de 256 Mo.')
  let pending = 0
  let inputDone = false
  let total = 0
  let archive:InstanceType<typeof Unzip>
  const reader = file.stream().getReader()
  return new Promise<Map<string,string>>((resolve,reject)=>{
    const finish = ()=>{ if (pending===0 && inputDone) resolve(files) }
    const fail = (error:unknown)=>{
      void reader.cancel().catch(()=>{})
      reject(error instanceof Error ? error : new Error('Cette archive ne peut pas être ouverte.'))
    }
    archive = new Unzip((entry)=>{
      if (!select(entry.name)) return
      if (files.has(entry.name)) {fail(new Error('L’archive contient deux fichiers de même nom.'));return}
      if (entry.originalSize !== undefined && entry.originalSize > maxBytes) {
        fail(new Error('Les données sélectionnées dans l’archive sont trop volumineuses.'))
        return
      }
      pending++
      files.set(entry.name,'')
      const decode = new TextDecoder()
      const chunks:string[] = []
      entry.ondata=(error, bytes, final)=>{
        if (error) {fail(error);return}
        total+=bytes.length
        if (total > maxBytes) {
          entry.terminate()
          fail(new Error('Les données sélectionnées dans l’archive sont trop volumineuses.'))
          return
        }
        chunks.push(decode.decode(bytes,{stream:!final}))
        if (!final) return
        files.set(entry.name,chunks.join(''))
        pending--
        finish()
      }
      entry.start()
    })
    archive.register(AsyncUnzipInflate)
    async function read() {
      while (true) {
        const {done,value} = await reader.read()
        if (done) {
          archive.push(new Uint8Array(),true)
          inputDone=true
          finish()
          return
        }
        archive.push(value)
      }
    }
    void read().catch(fail)
  })
}

export async function readWorkoutBackup(file:File, profile:UserData['profile']) {
  const files = await archiveFiles(file,(name)=>name==='gymmane.json' || name==='titan-owner.txt',12*1024*1024)
  const owner = files.get('titan-owner.txt')?.trim()
  if (owner && owner.toLowerCase() !== profile.toLowerCase()) {
    throw new Error('Cette sauvegarde appartient à un autre profil.')
  }
  const raw = files.get('gymmane.json')
  if (!raw) throw new Error('Cette archive ne contient pas de sauvegarde GymMane.')
  const value = parseLegacy(profile,JSON.parse(raw))
  if (!value) throw new Error('Cette sauvegarde ne correspond pas au profil choisi.')
  const {live:_live,...patch}=value
  return patch
}

const weightIdentifier = 'HKQuantityTypeIdentifierBodyMass'
const expectedRecord = /<Record\s[^>]*>/
const attribute = (xml:string,name:string) => new RegExp('(?:^|\\s)'+name+'=(["\x27])(.*?)\\1').exec(xml)?.[2]

export async function readHealthMeasurements(file:File):Promise<Measurement[]> {
  const archive = file.name.toLowerCase().endsWith('.zip')
  if (!archive && file.size > textLimit) throw new Error('L’export XML dépasse 64 Mo.')
  const files = archive ? await archiveFiles(file,(name)=>/(^|\/)export\.xml$/i.test(name),textLimit) : null
  if (files && files.size !== 1) throw new Error('L’archive doit contenir un seul fichier export.xml.')
  const xml = files ? Array.from(files.values())[0] : await file.text()
  if (!/<HealthData(?:\s|>)/.test(xml) || !/<\/HealthData\s*>/.test(xml)) throw new Error('Le fichier ne semble pas être un export Santé Apple complet.')
  const readings = new Map<string,{time:number;kg:number}>()
  let cursor = 0
  let parsed = 0
  while ((cursor=xml.indexOf(weightIdentifier,cursor))!==-1) {
    const start=xml.lastIndexOf('<',cursor)
    const end=xml.indexOf('>',cursor)
    cursor+=weightIdentifier.length
    if (end<start || end-start>12000) continue
    const entry = xml.slice(start,end+1)
    if (!expectedRecord.test(entry) || attribute(entry,'type')!==weightIdentifier) continue
    const value = Number(attribute(entry,'value'))
    const unit = attribute(entry,'unit')
    const measured = attribute(entry,'startDate')
    const time = measured ? Date.parse(measured.replace(' ','T').replace(' ','')) : NaN
    const kg = unit==='kg' ? value : unit==='lb' ? value * .45359237 : NaN
    if (!Number.isFinite(kg) || kg<1 || kg>500 || !Number.isFinite(time)) continue
    const day = measured?.slice(0,10) || localDay(new Date(time))
    if (time >= (readings.get(day)?.time ?? 0)) readings.set(day,{time,kg})
    if (++parsed % 400 === 0) await new Promise<void>((done)=>window.setTimeout(done,0))
  }
  return Array.from(readings,([date,{kg}])=>({date,kg:Math.round(kg*100)/100}))
}
