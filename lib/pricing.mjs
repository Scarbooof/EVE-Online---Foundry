export const CJ='1049588174021',JITA='60003760'
export const quote=(v,key)=>v?.[key]>0?v[key]:null
export function prices(id,cache,localSide,jitaSide){
 const c=cache[CJ]?.[id],j=cache[JITA]?.[id]
 const local=quote(c,localSide),jita=quote(j,jitaSide)
 return {local,jita,ratio:local&&jita?local/jita:null}
}
export function estimates(p,db,c,r,cache){
 const inputs=r.shopping.map(j=>({...j,unit:quote(cache[c.market]?.[j.id],c.side)}))
 const outputs=Object.keys(p.targets).map(id=>({id,qty:p.targets[id]*db[id].out,unit:c.salePrices[id]??quote(cache[c.saleMarket]?.[id],c.saleSide)}))
 const total=rows=>rows.some(j=>!j.unit)?null:rows.reduce((s,j)=>s+j.qty*j.unit,0)
 const materials=total(inputs),gross=total(outputs)
 const afterTax=amount=>amount==null?null:amount*(100-c.saleTax)/100
 const sales=afterTax(gross)
 for(const row of outputs)row.proceeds=afterTax(row.unit==null?null:row.qty*row.unit)
 const expenses=materials!=null&&r.fees!=null?materials+r.fees:null
 return {outputs,materials,sales,expenses,net:expenses!=null&&sales!=null?sales-expenses:null}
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
