export function SortHeaders({columns,sort,change}){
 return Object.entries(columns).map(([key,label])=>{
  const active=sort[0]===key,asc=sort[1]===1
  return <th key={key} aria-sort={active?(asc?'ascending':'descending'):'none'}>
   <button className="bare" onClick={()=>change([key,active&&asc?-1:1])}>{label}{active&&(asc?' ▲':' ▼')}</button>
  </th>
 })
}
