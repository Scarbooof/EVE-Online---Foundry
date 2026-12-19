import {build} from 'esbuild'
import {mkdir,cp,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
if(!process.argv[2])throw Error('Provide a new output directory')
const out=resolve(process.argv[2])
await mkdir(out,{recursive:true})
await cp('public',out,{recursive:true})
const bundle=(source,file,options={})=>build({
 stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},
 jsx:'automatic',bundle:true,minify:true,target:'es2022',format:'esm',outfile:resolve(out,file),
 define:{'process.env.NODE_ENV':'"production"'},...options})
await bundle(`
 import {createRoot} from 'react-dom/client'
 import Page from './app/page'
 import './app/globals.css'
 createRoot(document.getElementById('app')).render(<Page/>)
`,'foundry.js')
await bundle(`
 import {GET} from './app/api/market/route'
 export default {fetch(request,env){
  if(new URL(request.url).pathname!=='/api/market')return env.ASSETS.fetch(request)
  if(request.method!=='GET')return new Response('Method not allowed',{status:405})
  return GET(request)
 }}
`,'_worker.js',{platform:'neutral'})
await writeFile(resolve(out,'_routes.json'),JSON.stringify({version:1,include:['/api/market'],exclude:[]}))
await writeFile(resolve(out,'index.html'),`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Foundry 1.3.1 · EVE Industry Planner</title><link rel="icon" href="/favicon.svg">
<link rel="stylesheet" href="/foundry.css"></head>
<body><div id="app"></div><script type="module" src="/foundry.js"></script></body></html>`)
