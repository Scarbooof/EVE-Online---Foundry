export const CJ='1049588174021',JITA='60003760'
export const quote=(v,key)=>v?.[key]>0?v[key]:null
export function prices(id,cache,localSide,jitaSide){
 const c=cache[CJ]?.[id],j=cache[JITA]?.[id]
 const local=quote(c,localSide),jita=quote(j,jitaSide)
 return {local,jita,ratio:local&&jita?local/jita:null}
}
export const purchasePrice=(unit,side,{brokerFee=0})=>unit==null?null:unit*(100+(side==='buy'?brokerFee:0))/100
export const salePrice=(unit,side,{saleTax=0,brokerFee=0})=>unit==null?null:unit*(100-saleTax-(side==='sell'?brokerFee:0))/100

// Include freighters and jump freighters, which use large ship rigs.
const capitalGroups=new Set([30,485,513,547,659,883,902,1538,4594,5120])
const exempt=(c,item)=>c.capitalFee==='zero'&&capitalGroups.has(item?.group)
const waived={saleTax:0,brokerFee:0}
export const marketFees=(c,item)=>exempt(c,item)?waived:c

export function estimates(p,db,c,r,cache){
 const quoteAt=(id)=>quote(cache[c.saleMarket]?.[id],c.saleSide)
 const outputs=Object.keys(p.targets).map(id=>{
  const qty=p.targets[id]*db[id].out,unit=c.salePrices?.[id]??quoteAt(id)
  const total=unit==null?null:qty*unit
  return {id,qty,unit,total,volume:qty*db[id].vol,proceeds:salePrice(total,c.saleSide,marketFees(c,db[id]))}
 })
 const sum=values=>values.includes(null)?null:values.reduce((s,x)=>s+x,0)
 const inputs=r.shopping.map(j=>{
  const unit=quote(cache[c.market]?.[j.id],c.side)
  return {id:j.id,total:unit==null?null:j.qty*unit}
 })
 const taxable=rows=>sum(rows.filter(row=>!exempt(c,db[row.id])).map(row=>row.total))
 const purchases=sum(inputs.map(row=>row.total))
 const gross=sum(outputs.map(row=>row.total))
 const salesBase=taxable(outputs),purchaseBase=taxable(inputs)
 const tax=salesBase==null?null:salesBase*c.saleTax/100
 const saleBroker=c.saleSide==='sell'?(salesBase==null?null:salesBase*(c.brokerFee||0)/100):0
 const buyBroker=c.side==='buy'?(purchaseBase==null?null:purchaseBase*(c.brokerFee||0)/100):0
 const materials=purchases==null?null:purchases+buyBroker
 const sales=gross==null?null:gross-tax-saleBroker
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
  return dir*(typeof a[key]==='string'?a[key].localeCompare(b[key]):a[key]-b[key])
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
  return direction*(typeof a[key]==='string'?a[key].localeCompare(b[key]):a[key]-b[key])
 })
}
