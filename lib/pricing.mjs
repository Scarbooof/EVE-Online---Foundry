export const CJ='1049588174021',JITA='60003760'
export const quote=(v,key)=>v?.[key]>0?v[key]:null
export function prices(id,cache,localSide,jitaSide){
 const c=cache[CJ]?.[id],j=cache[JITA]?.[id]
 const local=quote(c,localSide),jita=quote(j,jitaSide)
 return {local,jita,ratio:local&&jita?local/jita:null}
}
export const purchasePrice=(unit,side,{brokerFee=0})=>unit==null?null:unit*(100+(side==='buy'?brokerFee:0))/100
export const salePrice=(unit,side,{saleTax=0,brokerFee=0})=>unit==null?null:unit*(100-saleTax-(side==='sell'?brokerFee:0))/100

export function estimates(p,db,c,r,cache){
 const quoteAt=(id)=>quote(cache[c.saleMarket]?.[id],c.saleSide)
 const outputs=Object.keys(p.targets).map(id=>{
  const qty=p.targets[id]*db[id].out,unit=c.salePrices?.[id]??quoteAt(id)
  const total=unit==null?null:qty*unit
  return {id,qty,unit,total,volume:qty*db[id].vol,proceeds:salePrice(total,c.saleSide,c)}
 })
 const sum=values=>values.includes(null)?null:values.reduce((s,x)=>s+x,0)
 const purchases=sum(r.shopping.map(j=>{
  const unit=quote(cache[c.market]?.[j.id],c.side)
  return unit==null?null:j.qty*unit
 }))
 const materials=purchasePrice(purchases,c.side,c)
 const gross=sum(outputs.map(x=>x.total))
 const sales=salePrice(gross,c.saleSide,c)
 const tax=gross==null?null:gross*c.saleTax/100
 const saleBroker=gross==null?null:c.saleSide==='sell'?gross*(c.brokerFee||0)/100:0
 const buyBroker=c.side==='buy'?(purchases==null?null:purchases*(c.brokerFee||0)/100):0
 const broker=buyBroker==null||saleBroker==null?null:buyBroker+saleBroker
 const surplusRows=(r.surplus||[]).map(j=>{
  const unit=quoteAt(j.id)
  return {...j,volume:j.spare*db[j.id].vol,unit,price:unit==null?null:j.spare*unit}
 })
 const expenses=materials!=null&&r.fees!=null?materials+r.fees:null
 return {outputs,purchases,broker,materials,gross,sales,tax,saleBroker,surplusRows,surplus:sum(surplusRows.map(j=>j.price)),missingSurplus:surplusRows.filter(j=>j.price==null).length,expenses,net:expenses!=null&&sales!=null?sales-expenses:null}
}

export function sortedShopping(items,db,price,[key,dir]){
 const rows=items.map(j=>{
  const unit=price(j.id)
  return {...j,name:db[j.id].name,unit,estimated:unit==null?null:unit*j.qty}
 })
 return rows.sort((a,b)=>{
  if(a[key]==null||b[key]==null)return Number(a[key]==null)-Number(b[key]==null)
  return dir*(key==='name'?a.name.localeCompare(b.name):a[key]-b[key])
 })
}

const wholeISK=new Intl.NumberFormat('en-US',{maximumFractionDigits:0})
const scales=[[1e12,'Tril'],[1e9,'Bil'],[1e6,'Mil']]
export function summaryISK(amount){
 if(!Number.isFinite(amount))return '—'
 const value=wholeISK.format(amount)+' ISK'
 const scale=scales.find(([unit])=>Math.abs(amount)>=unit)
 return scale?value+' ('+(amount/scale[0]).toFixed(2)+' '+scale[1]+')':value
}
export function sortedResults(rows,[key,direction]){
 if(!key)return rows
 return [...rows].sort((a,b)=>{
  if(a[key]==null||b[key]==null)return Number(a[key]==null)-Number(b[key]==null)
  return direction*(key==='name'?a.name.localeCompare(b.name):a[key]-b[key])
 })
}
