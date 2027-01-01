import {createRoot} from 'react-dom/client'
import App from './App'
import './base.css'

createRoot(document.getElementById('root')!).render(<App/>)
if(import.meta.env.PROD&&'serviceWorker' in navigator){
  window.addEventListener('load',async()=>{
    try{
      const reg=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
      const worker=reg.installing
      if(worker)worker.addEventListener('statechange',()=>{
        if(worker.state==='activated')document.dispatchEvent(new CustomEvent('titan-notice',{detail:'TITAN est prêt hors connexion.'}))
        if(worker.state==='redundant'&&!reg.active)document.dispatchEvent(new CustomEvent('titan-notice',{detail:'Préparation hors connexion interrompue. Rouvre TITAN en ligne.'}))
      })
    }catch{if(navigator.onLine)document.dispatchEvent(new CustomEvent('titan-notice',{detail:'Mode hors connexion indisponible sur ce navigateur.'}))}
  })
}
