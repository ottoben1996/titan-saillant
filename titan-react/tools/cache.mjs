import {readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const files=readdirSync('dist',{recursive:true,withFileTypes:true}).filter(x=>x.isFile())
const sha=b=>createHash('sha256').update(b).digest('base64')
const payload=files.map(f=>[f.parentPath.replaceAll('\\','/').replace(/^dist\/?/,'')+'/'+f.name,sha(readFileSync(f.parentPath+'/'+f.name))]).map(([key,hash])=>[key.replace(/^\//,''),hash]).filter(([key])=>key!=='sw.js')
const worker=readFileSync('tools/sw.js','utf8')
const json=JSON.stringify(payload)
writeFileSync('dist/sw.js',worker.replace('/*MANIFEST*/[]',json).replace('/*VERSION*/0',JSON.stringify(sha(json+worker))))
console.log(payload.length+' fichiers hors connexion')
