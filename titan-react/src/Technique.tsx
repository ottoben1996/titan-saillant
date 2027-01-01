import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
const bundled = new Set(["assisted-pull-up", "barbell-row", "bench-press", "bodyweight-squat", "bulgarian-split-squat", "cable-kickback", "cross-body-crunch", "cycling", "dumbbell-bench-press", "dumbbell-sumo-squat", "elliptical", "glute-bridge", "hip-abduction-machine", "hip-adduction-machine", "hip-thrust", "incline-push-up", "jumping-jack", "kettlebell-goblet-squat", "kettlebell-swing", "leg-extension", "leg-press", "machine-chest-press", "machine-row", "machine-shoulder-press", "mountain-climber", "pec-deck", "plank", "push-up", "romanian-deadlift", "rowing", "running", "seated-dumbbell-press", "seated-leg-curl", "smith-machine-romanian-deadlift", "stair-climber", "treadmill-incline-walk", "walking", "wide-grip-lat-pulldown"])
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
    fetch((bundled.has(art)?'./art/':'./art-extra/')+art+'.json').then(r=>r.ok?r.json():[]).then((frames:string[])=>{
      if(!Array.isArray(frames)||!frames.length)return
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
    const id=setInterval(()=>{if(!document.hidden)advance(i=>(i+1)%(2*images.length-2))},390)
    return()=>clearInterval(id)
  },[playing,images])
  if(!images.length)return null
  return <button type="button" className="technique" aria-label={playing?'Suspendre la démonstration':'Lancer la démonstration'} onClick={()=>setPlaying(v=>!v)}>
    <svg ref={svg} aria-hidden="true">{images.map((d,i)=><path key={i} d={d} fill="currentColor" fillRule="evenodd" opacity={i===(step>=images.length?2*images.length-2-step:step)?1:0}/>)}</svg>
    <span>{playing?<Pause size={17}/>:<Play size={17}/>}</span></button>
}
