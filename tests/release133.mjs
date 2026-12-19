import test from 'node:test'
import assert from 'node:assert/strict'
import db from '../public/catalog.json' with {type:'json'}
import cfg from '../lib/loadout.json' with {type:'json'}
import {readSettings,writeSettings} from '../lib/settings.mjs'
import {estimates,marketFees,CJ,JITA} from '../lib/pricing.mjs'
import {comparisonRow} from '../lib/comparison.mjs'
import {productionType} from '../lib/stages.mjs'
import {tree,layout} from '../lib/tree.mjs'

test('Capital exemption follows production hull types and excludes their components',()=>{
 const c={...cfg,capitalFee:'zero'}
 for(const [id,v] of Object.entries(db))if(v.kind){
  const capital=['capital1','capital2','super'].includes(productionType(id,db))
  assert.equal(marketFees(c,v).brokerFee,capital?0:c.brokerFee,v.name)
 }
})
test('Mixed hull sales and purchases, manual prices, and both listing sides',()=>{
 const p={targets:{23773:1,587:2}}
 const r={shopping:[{id:20185,qty:1},{id:34,qty:10}],fees:47}
 const cache={[JITA]:{34:{buy:10,sell:10},20185:{buy:500,sell:500}},[CJ]:{587:{buy:500,sell:500}}}
 for(const capitalFee of ['normal','zero'])for(const side of ['buy','sell'])for(const saleSide of ['buy','sell']){
  const c={...cfg,capitalFee,side,saleSide,market:JITA,saleMarket:CJ,saleTax:3,brokerFee:2,salePrices:{23773:10000}}
  const a=estimates(p,db,c,r,cache)
  const base=capitalFee==='zero'?1000:11000
  const broker=(saleSide==='sell'?base*.02:0)+(side==='buy'?(capitalFee==='zero'?2:12):0)
  assert.equal(a.tax,base*.03)
  assert.equal(a.broker,broker)
  assert.equal(a.net,11000-a.tax-broker-600-47)
  assert.equal(a.outputs.reduce((sum,x)=>sum+x.proceeds,0),a.sales)
  const row=comparisonRow({...db[20185],id:20185,volume:1},cache,700,1,side,side,c,'broker')
  assert.equal(row.jita,capitalFee==='normal'&&side==='buy'?510:500)
 }
})
test('Old settings keep normal fees, zero survives export',()=>{
 const old=JSON.parse(writeSettings(cfg,db))
 old.version=12
 delete old.settings.capitalFee
 assert.equal(readSettings(JSON.stringify(old),db).capitalFee,'normal')
 assert.equal(readSettings(writeSettings({...cfg,capitalFee:'zero'},db),db).capitalFee,'zero')
})
test('Type layout improves fit without dropping or duplicating material groups',()=>{
 for(const [id,oldHeight] of [[45649,5608],[11993,2276],[23773,5432],[28844,3496],[29984,2012]]){
  const graph=tree(db,id),p=layout(graph,true)
  assert.ok(p.height<oldHeight)
  assert.equal(Object.keys(p.positions).length,graph.nodes.size)
  assert.equal(p.labels.length,new Set(graph.order.slice(1).map(n=>n.type)).size)
  for(const n of graph.order.slice(1))assert.equal(p.positions[n.id].x,p.labels.find(l=>l.title===n.type).x)
 }
})
