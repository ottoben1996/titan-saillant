const files=/*MANIFEST*/[]
const prefix='titan-react:'+self.registration.scope+':'
const cacheName=prefix+/*VERSION*/0
const resolve=path=>new URL(path,self.registration.scope).href
const extra=new Map((/*LAZY*/[]).map(([path,sha])=>[resolve(path),sha]))
const urls=new Set(files.map(([path])=>resolve(path)))
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  const pending=files.values()
  async function fill(){
    for(const [path,sha] of pending){
      const url=resolve(path)
      const response=await fetch(url,{cache:'no-cache',integrity:'sha256-'+sha})
      if(!response.ok)throw Error(path)
      await cache.put(url,response)
    }
  }
  const done=await Promise.allSettled(Array.from({length:4},fill))
  if(done.some(item=>item.status==='rejected')){
    await caches.delete(cacheName)
    throw Error('Téléchargement incomplet')
  }
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return
  const url=new URL(event.request.url)
  url.search=''
  const key=url.href===resolve('./')?resolve('index.html'):url.href
  if(extra.has(key)){
    event.respondWith((async()=>{
      const store=await caches.open(cacheName)
      const hit=await store.match(key)
      if(hit)return hit
      const response=await fetch(key,{integrity:'sha256-'+extra.get(key)})
      if(response.ok)await store.put(key,response.clone()).catch(()=>{})
      return response
    })())
    return
  }
  if(!urls.has(key))return
  event.respondWith((async()=>{
    const r=await (await caches.open(cacheName)).match(key)
    if(!r)return fetch(event.request)
    const m=/^bytes=(\d*)-(\d*)$/.exec(event.request.headers.get('Range')||'')
    if(!m)return r
    const blob=await r.blob()
    const a=m[1]?+m[1]:Math.max(0,blob.size-Number(m[2]))
    const b=m[1]&&m[2]?Math.min(+m[2],blob.size-1):blob.size-1
    if(a>b)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+blob.size}})
    return new Response(blob.slice(a,b+1),{status:206,headers:{'Content-Type':blob.type,'Accept-Ranges':'bytes','Content-Length':String(b-a+1),'Content-Range':'bytes '+a+'-'+b+'/'+blob.size}})
  })())
})
