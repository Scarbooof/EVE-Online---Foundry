import test from 'node:test'
import assert from 'node:assert/strict'
import data from '../public/market-types.json' with {type:'json'}
import db from '../public/catalog.json' with {type:'json'}
import preset from '../lib/preset.json' with {type:'json'}
import {catalog,parseBasket,comparisonRow,ratioBand} from '../lib/comparison.mjs'
import {CJ,JITA} from '../lib/pricing.mjs'
const market=catalog(data,db),{lists,items}=market
test('Six complete watchlists in production and hull size order',()=>{
 assert.deepEqual(lists.map(l=>l.length),[30,53,36,62,49,101])
 assert.equal(new Set(lists.flat()).size,331)
 for(const l of lists)assert.ok(l.every((id,i)=>items[id].volume>0&&(!i||items[id].rank>=items[l[i-1]].rank)))
 for(const id of preset.ships)assert.ok(lists[5].includes(String(id)))
 for(const [id,v] of Object.entries(db))if(v.kind==='reaction')assert.equal(lists[3].includes(id),v.group!==712&&!v.name.startsWith('Unrefined '),v.name)
 for(const [id,[name,vol,g,ship]] of Object.entries(data.types))if(ship)assert.equal(lists[5].includes(id),!!db[id]?.copies&&![902,4594,5120].includes(g),name)
 assert.equal(lists[0].filter(i=>items[i].category==='Tier 4 PI').length,0)
 assert.deepEqual([...new Set(lists[5].map(i=>items[i].role))],['Combat','Hauling','Mining'])
 assert.equal(items['12005'].volume,10000)
})
test('Shopping list accepts pasted rows, merges repetitions, reports mistakes',()=>{
 const {quantities,bad}=parseBasket('Item\tQuantity\nTritanium\t12,500\tMineral\n34,100\n2 x Ishtar\nIshtar\nPyerite 0\nunknown\nRifter -2',market)
 assert.deepEqual([...quantities],[['34',12600],['12005',3]])
 assert.equal(bad.length,3)
})
test('Per-unit freight can reverse the choice, while the raw ratio stays fixed',()=>{
 const cache={[CJ]:{34:{sell:10,buy:2}},[JITA]:{34:{sell:4,buy:1}}}
 const row=rate=>comparisonRow(items[34],cache,rate,500)
 assert.equal(row(700).ratio,2.5)
 assert.equal(row(700).importRatio,10/11)
 assert.equal(row(600).importRatio,1)
 assert.equal(row(0).importRatio,row(0).ratio)
 assert.equal(row(null).importRatio,null)
 assert.equal(row(700).freight,7)
 assert.equal(row(700).delivered,11)
 assert.equal(row(700).destination,'C-J6MT')
 assert.equal(row(600).destination,'C-J6MT')
 assert.equal(row(599).destination,'Jita')
 assert.equal(row(0).destination,'Jita')
 assert.equal(row(null).destination,'C-J6MT')
 assert.equal(comparisonRow({...items[34],volume:null},cache,700).destination,'C-J6MT')
 delete cache[CJ][34].sell
 assert.equal(row(700).destination,'Jita')
 assert.equal(row(700).delivered,11)
 delete cache[JITA][34].sell
 assert.equal(row(700).destination,'Unresolved')
 cache[CJ][34].sell=2
 assert.equal(row(700).destination,'C-J6MT')
 assert.equal(comparisonRow(items[34],cache,700,1,'buy','buy').destination,'C-J6MT')
})

test('Raw materials follow the original moon tiers and eight minerals',()=>{
 const raw=lists[0].map(i=>items[i])
 assert.deepEqual(raw.slice(0,20).map(r=>r.tier),['R4','R8','R16','R32','R64'].flatMap(t=>Array(4).fill(t)))
 assert.deepEqual(raw.filter(r=>r.tier==='R32').map(r=>r.name),['Caesium','Hafnium','Mercury','Technetium'])
 assert.deepEqual(raw.filter(r=>r.category==='Minerals').map(r=>r.name),['Tritanium','Pyerite','Mexallon','Isogen','Nocxium','Zydrine','Megacyte','Morphite'])
 assert.equal(raw.filter(r=>r.category==='Triglavian materials').length,2)
 assert.equal(parseBasket('Neo-Jadarite 2',market).quantities.size,1)
})

import icons from '../lib/icons.json' with {type:'json'}
import {readFileSync} from 'node:fs'
test('Every comparison item has a bundled PNG icon',()=>{
 const local=new Set(icons)
 for(const id of lists.flat()){
  assert.ok(local.has(id),items[id].name)
  const png=readFileSync(new URL('../public/items/'+id+'.png',import.meta.url))
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a',items[id].name)
 }
})

test('Invention includes the full CCP research equipment groups in order',()=>{
 const entries=lists[4].map(id=>items[id])
 assert.deepEqual(entries.map(r=>r.category),[...Array(8).fill('Decryptors'),...Array(23).fill('Datacores'),...Array(18).fill('Ancient relics')])
 for(const quality of ['Intact','Malfunctioning','Wrecked'])assert.equal(entries.filter(r=>r.name.includes(quality)).length,6)
 assert.ok(entries.some(r=>r.name==='Accelerant Decryptor'))
 assert.ok(entries.some(r=>r.name==='Datacore - Upwell Starship Engineering'))
 assert.ok(entries.some(r=>r.name==='Small Wrecked Hull Section'))
})

test('Preset filters leave special ships and unrefined materials available for manual shopping',()=>{
 const hidden=['Malice','Freki','Vangel','Marshal','Unrefined Tritanium','Unrefined Hexite']
 const basket=parseBasket(hidden.join('\n'),market)
 assert.equal(basket.quantities.size,hidden.length)
 for(const id of basket.quantities.keys())assert.ok(!lists.flat().includes(id))
 for(const name of ['Ishtar','Hawk','Babaroga','Crane','Hulk'])assert.ok(lists[5].includes(market.names.get(name.toLowerCase())))
 assert.deepEqual(lists[1].map(i=>items[i].category),[...Array(8).fill('Tier 4 PI'),...Array(21).fill('Tier 3 PI'),...Array(24).fill('Tier 2 PI')])
 assert.ok(lists[2].slice(7,11).every(i=>items[i].category==='Fuel blocks'))
})

test('Ice products, reaction exclusions and mining command destroyers',()=>{
 const ice=lists[2].map(i=>items[i]).filter(r=>r.category==='Ice products')
 assert.deepEqual(ice.map(r=>r.name),['Helium Isotopes','Hydrogen Isotopes','Nitrogen Isotopes','Oxygen Isotopes','Heavy Water','Liquid Ozone','Strontium Clathrates'])
 const mining=lists[5].map(i=>items[i]).filter(r=>r.role==='Mining')
 assert.deepEqual(mining.map(r=>r.name),['Endurance','Prospect','Outrider','Hulk','Mackinaw','Skiff'])
 assert.equal(mining[2].category,'Mining · Command Destroyer')
 assert.equal(items[market.names.get('bifrost')].role,'Combat')
 const booster=market.names.get('pure standard blue pill booster')
 assert.ok(booster&&!lists[3].includes(booster))
 assert.equal(parseBasket('Pure Standard Blue Pill Booster 5',market).quantities.get(booster),5)
})

import {itemLines,recipeIndex,updateLines,categoryData,readCategory,writeCategory} from '../lib/item-lists.mjs'
test('Override paste keeps recipe items, flags raw materials and updates duplicate lines together',()=>{
 const index=recipeIndex(db)
 const raw='Ishtar, Buy\nTritanium\nIon Thruster\t5\n12005\tbuild\nUnknown'
 const result=itemLines(raw,index,true)
 assert.deepEqual(result.ids,['12005','11531'])
 assert.deepEqual(result.rules,{12005:'build'})
 assert.deepEqual(result.bad,[2,5])
 const lines=result.lines.get('12005')
 assert.equal(updateLines(raw,lines),'Tritanium\nIon Thruster\t5\nUnknown')
 assert.deepEqual(itemLines(updateLines(raw,lines,'buy'),index,true).rules,{12005:'buy'})
})
test('Price category files retain ordered unique market IDs including non-preset items',()=>{
 const parsed=itemLines('Tengu\nTritanium 4000\n34\nIshtar',market)
 assert.deepEqual(parsed.bad,[])
 assert.deepEqual(parsed.ids,['29984','34','12005'])
 const entry=categoryData('  My ships  ',parsed.ids,items)
 const file=writeCategory({...entry,id:'browser-only'})
 assert.equal(file.includes('browser-only'),false)
 assert.deepEqual(readCategory(file,items),{name:'My ships',ids:parsed.ids})
 for(const bad of ['bad','{}',file.replace('29984','999999999'),file.replace('"version": 1','"version": 2')])assert.throws(()=>readCategory(bad,items))
 for(const name of ['','Shopping list','mINERALS','my ships'])assert.throws(()=>categoryData(name,parsed.ids,items,['My ships']))
 assert.throws(()=>categoryData('Test',[],items))
})

import {esiHistory,historyWindow,recentHighs} from '../lib/trends.mjs'
import snapshot from '../lib/history.json' with {type:'json'}
test('Daily high history keeps separate series, sorted by completed UTC day, without filling gaps',()=>{
 const now=Date.parse('2026-01-07T13:00Z')
 assert.deepEqual(historyWindow(now),{start:'2025-10-07',end:'2026-01-06'})
 assert.deepEqual(historyWindow(Date.parse('2026-05-31T01:00Z')),{start:'2026-02-28',end:'2026-05-30'})
 assert.deepEqual(esiHistory([{date:'2026-01-07',highest:99},{date:'2026-01-06',highest:4.25},{date:'2025-10-07',highest:3.99},{date:'2025-10-06',highest:9}],now),[['2025-10-07',3.99],['2026-01-06',4.25]])
 assert.deepEqual(recentHighs([['2025-12-31',0],['2025-12-32',4]],now),[])
})
test('All built-in market items have a valid history snapshot',()=>{
 for(const id of lists.flat()){
  const points=snapshot[id]
  assert.ok(points?.length,id)
  assert.deepEqual(recentHighs(points,Date.parse(points.at(-1)[0])+86400000),points)
 }
})

test('Both price ratios use exact 100% and 105% cutoffs and leave unavailable quotes neutral',()=>{
 for(const [value,expected] of [[null,''],[undefined,''],[0.99999,'ratio-green'],[1,'ratio-yellow'],[1.04999,'ratio-yellow'],[1.05,'ratio-red'],[2,'ratio-red']]){
  assert.equal(ratioBand(value),expected)
 }
})

import {trendPath} from '../lib/trends.mjs'
test('Trend curve hits each daily quote, flattens peaks and skips missing days',()=>{
 const points=[['2026-01-01',1],['2026-01-02',7],['2026-01-03',4],['2026-01-05',10]]
 const x=date=>Number(date.slice(-2))*3
 assert.equal(trendPath(points,x,v=>v),'M3 1 C4 3 5 7 6 7 C7 7 8 5 9 4 M15 10')
 assert.equal(trendPath(points.slice(0,1),x,v=>v),'M3 1')
})
