// Local counterpart of Cloudflare Pages' static asset binding.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import worker from '../dist/_worker.js'

const origin = 'http://127.0.0.1:8788'
const types = {html:'text/html', js:'text/javascript', css:'text/css',
  json:'application/json', png:'image/png', svg:'image/svg+xml'}

const ASSETS = {
  async fetch(request) {
    let path = new URL(request.url).pathname
    if (path === '/') path = '/index.html'
    if (!/^\/(?:index\.html|favicon\.svg|foundry\.(?:css|js)|(?:catalog|market-types)\.json|items\/\d+\.png)$/.test(path))
      return new Response('Not found', {status:404})
    try {
      const bytes = await readFile(new URL('../dist' + path, import.meta.url))
      return new Response(bytes, {headers:{'Content-Type':types[path.split('.').pop()]}})
    } catch (error) {
      if (error.code === 'ENOENT') return new Response('Not found', {status:404})
      throw error
    }
  }
}

createServer(async (req,res) => {
  try {
    if (req.headers.host !== new URL(origin).host || !['GET','HEAD'].includes(req.method)) {
      res.writeHead(403).end()
      return
    }
    const request = new Request(origin + req.url, {method:req.method})
    const result = await worker.fetch(request, {ASSETS})
    const body = await result.arrayBuffer()
    res.writeHead(result.status, Object.fromEntries(result.headers))
    res.end(Buffer.from(body))
  } catch (error) {
    console.error(error)
    res.writeHead(500).end('Preview error')
  }
}).listen(8788, '127.0.0.1', () => console.log('Foundry running at ' + origin))
