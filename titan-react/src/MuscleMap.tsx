import { useId } from 'react'
import type { Profile } from './model'
import paths from './muscleMapPaths.json'

const idle = '#42454a'
const ramp = ['#7a4028','#b4632c','#e38b3a','#ffc168']

type Props = {
  counts: Record<string,number>
  profile: Profile
}

export default function MuscleMap({counts,profile}: Props) {
  const shape = profile==='Laura' ? paths.female : paths.male
  const headId = useId()
  const musclesId = useId()
  const groups = Object.entries(shape.groups)
  const max = Math.max(0,...groups.map(([group])=>counts[group] || 0))
  const render = (items:string[],color:string) => items.map((path,index)=><path key={index} d={path} fill={color}/>)
  return <svg viewBox="0 0 535 462" width="84" height="76" aria-hidden="true" focusable="false" style={{display:'block',flexShrink:0}}>
    {shape.head.length>0 && <defs>
      <clipPath id={headId}><rect x="0" y="80" width="535" height="382"/></clipPath>
      <clipPath id={musclesId}>
        <rect x="0" y="80" width="535" height="382"/>
        {shape.headInner.map((path,index)=><path key={index} d={path}/>)}
      </clipPath>
    </defs>}
    <g clipPath={shape.head.length>0 ? 'url(#'+headId+')' : undefined}>
      {render(shape.base,'#2d3035')}
      {render(shape.lite,idle)}
    </g>
    {render(shape.head,idle)}
    <g clipPath={shape.head.length>0 ? 'url(#'+musclesId+')' : undefined}>
      {groups.map(([group,items])=>{
        const count = counts[group] || 0
        const color = max>0 && count>0 ? ramp[Math.round(count / max * 3)] : idle
        return <g key={group}>{render(items,color)}</g>
      })}
    </g>
  </svg>
}
