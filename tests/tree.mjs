import {test} from 'node:test'
import assert from 'node:assert/strict'
import db from '../public/catalog.json' with {type:'json'}
import {tree,chain,layout} from '../lib/tree.mjs'

test('base recipe quantities and directional highlights',()=>{
 const g=tree(db,11993), c=chain(g,'621')
 assert.equal(g.nodes.get('3828').volume,112.5)
 assert.equal(g.nodes.get('34').amount,540100.08)
 assert.equal(g.nodes.get('11399').type,'Minerals')
 assert.ok(c.includes('11993')&&c.includes('34')&&!c.includes('11544'))
 assert.ok(c.link('621','34')&&!c.link('11993','11544'))
})
test('shared inputs propagate fractional quantities once',()=>{
 const g=tree({a:{out:3,mats:{b:1,c:2}},b:{out:4,mats:{c:3}},c:{out:2,mats:{d:5}},d:{vol:2}},'a')
 assert.equal(g.nodes.get('d').volume,13.75)
 assert.equal(g.nodes.size,4)
 assert.equal(g.nodes.get('a').amount,3)
})
test('all catalog trees have positive quantities, finite volumes and forward edges',()=>{
 for(const id in db)if(db[id].kind){
  const g=tree(db,id)
  for(const n of g.order){
   assert.ok(n.amount>0&&Number.isFinite(n.volume),n.name)
   for(const j of n.inputs)assert.ok(g.nodes.get(j).depth>n.depth,n.name)
  }
 }
})
test('Komodo in both modes',()=>{
 const g=tree(db,45649)
 for(const types of [true,false]){
  const p=layout(g,types)
  assert.equal(new Set(Object.values(p.positions).map(v=>JSON.stringify(v))).size,g.nodes.size)
  if(types)assert.ok(p.labels.some(l=>l.title==='General components'))
  else for(const [a,b] of g.edges)assert.ok(p.positions[a].x<p.positions[b].x)
 }
})
