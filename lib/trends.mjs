const day=86400000
const dateKey=ms=>new Date(ms).toISOString().slice(0,10)
export function historyWindow(now=Date.now()){
 const end=Math.floor(now/day)*day-day
 return {start:dateKey(end-29*day),end:dateKey(end)}
}
export function recentHighs(points,now=Date.now()){
 const {start,end}=historyWindow(now)
 const days=new Map()
 for(const [date,price] of points){
  if(date>=start&&date<=end&&Number.isFinite(price)&&price>0&&Number.isFinite(Date.parse(date))&&dateKey(Date.parse(date))===date)days.set(date,price)
 }
 return [...days].sort(([a],[b])=>a.localeCompare(b))
}
export function parseHistory(xml,ids,now=Date.now()){
 const result={}
 for(const [,id,body] of xml.matchAll(/<type\s+id="(\d+)"[^>]*>([\s\S]*?)<\/type>/g)){
  if(!ids.includes(id))continue
  const points=[]
  for(const [tag] of body.matchAll(/<history\s[^>]+>/g)){
   const date=tag.match(/\bdate="([0-9-]+)"/)?.[1]
   const value=Number(tag.match(/\bmaxPrice="([0-9.]+)"/)?.[1])
   if(date)points.push([date,value])
  }
  result[id]=recentHighs(points,now)
 }
 return result
}

// Monotone cubic Hermite interpolation on equally spaced daily quotes.
// Flatten turns and break the curve wherever a trading day is missing.
export function trendPath(points,x,y){
 const nodes=points.map(([date,price])=>({day:Date.parse(date),x:x(date),y:y(price)}))
 const adjacent=(a,b)=>a&&b&&b.day-a.day===day
 const slopes=nodes.map((b,i)=>{
  const a=nodes[i-1],c=nodes[i+1]
  const left=adjacent(a,b)?b.y-a.y:null,right=adjacent(b,c)?c.y-b.y:null
  if(left===null)return right??0
  if(right===null)return left
  return left*right<=0?0:2*left*right/(left+right)
 })
 return nodes.map((b,i)=>{
  const a=nodes[i-1]
  if(!adjacent(a,b))return 'M'+b.x+' '+b.y
  const dx=(b.x-a.x)/3
  return 'C'+[a.x+dx,a.y+slopes[i-1]/3,b.x-dx,b.y-slopes[i]/3,b.x,b.y].join(' ')
 }).join(' ')
}
