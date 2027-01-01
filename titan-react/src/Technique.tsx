import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
const cache = new Map<string,string[]>()
export default function Technique({art}:{art?:string}) {
  const [images,setImages]=useState<string[]>([])
  const [playing,setPlaying]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [step,advance]=useState(0)
  const svg=useRef<SVGSVGElement>(null)
  useEffect(()=>{
    let active=true
    setImages([]);advance(0)
    if(!art || !/^[a-z0-9_-]+$/i.test(art))return
    const saved=cache.get(art)
    if(saved){setImages(saved);return}
    fetch('./art/'+art+'.json').then(r=>r.ok?r.json():[]).then((frames:string[])=>{
      if(!Array.isArray(frames))return
      if(cache.size>=8)cache.delete(cache.keys().next().value!)
      cache.set(art,frames)
      if(active)setImages(frames)
    }).catch(()=>{})
    return()=>{active=false}
  },[art])
  useLayoutEffect(()=>{
    if(!svg.current||!images.length)return
    const {x,y,width,height}=svg.current.getBBox()
    svg.current.setAttribute('viewBox',[x-20,y-20,width+40,height+40].join(' '))
  },[images])
  useEffect(()=>{
    if(!playing||images.length<2)return
    const id=setInterval(()=>{if(!document.hidden)advance(i=>(i+1)%4)},390)
    return()=>clearInterval(id)
  },[playing,images])
  if(!images.length)return null
  return <button type="button" className="technique" aria-label={playing?'Suspendre la démonstration':'Lancer la démonstration'} onClick={()=>setPlaying(v=>!v)}>
    <svg ref={svg} aria-hidden="true">{images.map((d,i)=><path key={i} d={d} fill="currentColor" fillRule="evenodd" opacity={i===(step===3?1:step)?1:0}/>)}</svg>
    <span>{playing?<Pause size={17}/>:<Play size={17}/>}</span></button>
}
