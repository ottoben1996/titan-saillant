import {useEffect,useState} from 'react'
import {Camera,Download,Trash2,ArrowLeftRight} from 'lucide-react'
import type {Profile} from './model'
import {Sheet} from './Dashboard'
import {iso} from './store'
import './extras.css'

type Photo={id:string;profile:Profile;date:string;pose:string;image:Blob}
function album<T>(op:(s:IDBObjectStore)=>IDBRequest<T>,write=false){
 return new Promise<T>((resolve,reject)=>{
  const db=indexedDB.open('titan-progress-photos',1)
  db.onupgradeneeded=()=>db.result.createObjectStore('photos',{keyPath:'id'}).createIndex('profile','profile')
  db.onerror=()=>reject(db.error)
  db.onsuccess=()=>{
   const tx=db.result.transaction('photos',write?'readwrite':'readonly')
   let query:IDBRequest<T>
   try{query=op(tx.objectStore('photos'))}catch(err){db.result.close();reject(err);return}
   tx.oncomplete=()=>resolve(query.result)
   tx.onabort=()=>reject(tx.error)
   db.result.close()
  }
 })
}
function Picture({photo}:{photo:Photo}){
 const [url,set]=useState('')
 useEffect(()=>{const u=URL.createObjectURL(photo.image);set(u);return()=>URL.revokeObjectURL(u)},[photo])
 return <figure><img src={url||undefined} alt={photo.pose}/><figcaption>{photo.pose} · {photo.date.split('-').reverse().join('/')}</figcaption></figure>
}
export default function Photos({profile}:{profile:Profile}){
 const [open,toggle]=useState(false),[items,set]=useState<Photo[]>([])
 const [date,day]=useState(iso(new Date())),[pose,angle]=useState('Face')
 const [selected,select]=useState<string[]>([]),[compare,show]=useState(false)
 const [error,warn]=useState(''),[busy,wait]=useState(false)
 useEffect(()=>{
  if(!open)return
  let active=true
  album<(Omit<Photo,'image'>&{bytes:ArrayBuffer;mime:string})[]>(s=>s.index('profile').getAll(profile)).then(list=>{if(active)set(list.map(({mime,bytes,...p})=>({...p,image:new Blob([bytes],{type:mime})})).sort((a,b)=>b.date.localeCompare(a.date)))}).catch(()=>warn('Stockage local des photos indisponible.'))
  return()=>{active=false}
 },[open,profile])
 const chosen=selected.map(id=>items.find(p=>p.id===id)).filter((p):p is Photo=>!!p)
 async function run(op:()=>Promise<void>){
  wait(true);warn('')
  try{await op()}catch{warn('Opération impossible. Vérifie le format et l’espace disponible sur cet appareil.')}finally{wait(false)}
 }
 async function add(file:File){
  const u=URL.createObjectURL(file)
  try{const img=new Image();img.src=u;await img.decode()}finally{URL.revokeObjectURL(u)}
  const photo={id:crypto.randomUUID(),date,profile,pose,image:file}
  const bytes=await file.arrayBuffer()
  await album(s=>s.add({id:photo.id,date,profile,pose,bytes,mime:file.type}),true)
  set(old=>[photo,...old].sort((a,b)=>b.date.localeCompare(a.date)))
 }
 async function download(){
  const {zipSync}=await import('fflate')
  const files:Record<string,Uint8Array>={}
  for(const [i,p] of items.entries()){
   const ext=p.image.type.split('/')[1]?.replace(/[^a-z0-9]/gi,'')||'jpg'
   files[p.date+'-'+p.pose+'-'+i+'.'+ext]=new Uint8Array(await p.image.arrayBuffer())
  }
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([new Uint8Array(zipSync(files,{level:0}))],{type:'application/zip'}))
  link.download='TITAN-photos-'+profile+'.zip';link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 }
 return <div className="extras photo-entry"><button onClick={()=>toggle(true)}><Camera size={19}/>Photos de progression</button>
 {open&&<Sheet title="Photos de progression" close={()=>{toggle(false);select([]);show(false);set([])}}>
 <div className="extras">
 {compare?<><div className="photo-grid">{chosen.map(p=><Picture key={p.id} photo={p}/>)}</div><button onClick={()=>select([...selected].reverse())}><ArrowLeftRight size={17}/>Inverser</button><button onClick={()=>show(false)}>Retour aux photos</button></>:<>
 <small>Photos privées sur cet appareil, hors sauvegarde du profil. Exporte-les séparément pour les conserver.</small>
 <label>Date<input type="date" max={iso(new Date())} value={date} onChange={e=>day(e.target.value)}/></label>
 <label>Vue<select value={pose} onChange={e=>angle(e.target.value)}>{['Face','Profil','Dos','Autre'].map(n=><option key={n}>{n}</option>)}</select></label>
 <label><Camera size={19}/>{busy?'Patiente…':'Ajouter une photo'}<input hidden disabled={busy||!date||date>iso(new Date())} type="file" accept="image/*" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void run(()=>add(file))}}/></label>
 {items.length>0&&<>
 <button disabled={busy} onClick={()=>run(download)}><Download size={18}/>Exporter les photos ({items.length})</button>
 <small>Sélectionne deux photos pour les comparer.</small>
 {chosen.length===2&&<button className="photo-compare" onClick={()=>show(true)}>Comparer les deux photos</button>}
 {chosen.length===1&&<button disabled={busy} onClick={()=>{if(confirm('Supprimer cette photo de cet appareil ?'))void run(async()=>{await album(s=>s.delete(chosen[0].id),true);set(items.filter(p=>p!==chosen[0]));select([])})}}><Trash2 size={17}/>Supprimer la photo choisie</button>}
 <div className="photo-grid">{items.map(p=><button key={p.id} aria-pressed={selected.includes(p.id)} onClick={()=>select(selected.includes(p.id)?selected.filter(id=>id!==p.id):[...selected.slice(-1),p.id])}><Picture photo={p}/></button>)}</div></>}
 </>}{error&&<small role="alert">{error}</small>}</div></Sheet>}
 </div>
}
