import type {UserData,Settings} from './model'
import './extras.css'
export default function TrainingOptions({data,update}:{data:UserData;update:(patch:Partial<UserData>)=>void}){
 const s=data.settings
 const change=(patch:Partial<Settings>)=>update({settings:{...s,...patch}})
 return <div className="extras">
 <h3>Prochaines séances</h3>
 <label>Vue au démarrage<select value={s.startView??'focus'} onChange={e=>change({startView:e.target.value as Settings['startView']})}><option value="focus">Focus</option><option value="cards">Cartes</option><option value="list">Liste</option></select></label>
 <label>Repos entre les séries<select value={s.restOverride??0} onChange={e=>change({restOverride:Number(e.target.value)})}>{[0,30,45,60,90,120,150,180].map(n=><option value={n} key={n}>{n?n+' s':'Selon la séance'}</option>)}</select></label>
 <label>Progression automatique<input type="checkbox" checked={s.progressive===true} onChange={e=>change({progressive:e.target.checked})}/></label>
 {s.progressive&&<><label>Incrément<select value={s.increment??2.5} onChange={e=>change({increment:Number(e.target.value)})}>{[.5,1,1.25,2,2.5,5].map(n=><option key={n} value={n}>{n.toLocaleString('fr-FR')} kg</option>)}</select></label>
 <small>La charge augmente si tu as atteint le haut de la plage de répétitions sur toutes les séries normales de la dernière séance identique.</small></>}
 <label>Alléger les charges de 10 %<input type="checkbox" checked={s.lightWeek===true} onChange={e=>change({lightWeek:e.target.checked})}/></label>
 <small>L’allègement suspend la progression et reste actif jusqu’à désactivation. Le programme d’origine est conservé.</small>
 </div>
}
