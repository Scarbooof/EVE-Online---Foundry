import {categories,parseBasket} from './comparison.mjs'

export function recipeIndex(db){
 const items={},names=new Map()
 for(const [id,item] of Object.entries(db))if(item.kind){
  items[id]=item
  names.set(item.name.toLowerCase(),id)
 }
 return {items,names}
}

// Keep original line numbers so removing an item leaves unrelated pasted text intact.
export function itemLines(text,index,overrides=false){
 const ids=[],lines=new Map(),bad=[],rules={}
 for(const [n,line] of text.split(/\r?\n/).entries()){
  const value=line.trim()
  if(!value)continue
  const suffix=overrides&&value.match(/[,;\t]\s*(buy|build)$/i)
  const {quantities,bad:errors}=parseBasket(suffix?value.slice(0,suffix.index):value,index)
  if(errors.length){bad.push(n+1);continue}
  for(const id of quantities.keys()){
   if(!lines.has(id)){ids.push(id);lines.set(id,[])}
   lines.get(id).push(n)
   if(suffix)rules[id]=suffix[1].toLowerCase()
  }
 }
 return {ids,lines,bad,rules}
}
export function updateLines(text,numbers,rule){
 const selected=new Set(numbers)
 return text.split(/\r?\n/).flatMap((line,n)=>!selected.has(n)?[line]:
  rule?[line.replace(/[,;\t]\s*(buy|build)\s*$/i,'').trimEnd()+'\t'+rule]:[]).join('\n')
}

export const categoryFormat='foundry-price-category'
export function categoryData(name,ids,items,others=[]){
 if(typeof name!=='string'||!name.trim()||name.trim().length>80)throw Error('Enter a category name of 1–80 characters.')
 name=name.trim()
 if([...categories,'Shopping list',...others].some(n=>n.toLowerCase()===name.toLowerCase()))throw Error('That name is already in use. Choose another name.')
 if(!Array.isArray(ids)||!ids.length)throw Error('Add at least one item.')
 const unique=[...new Set(ids.map(id=>{
  if(!['number','string'].includes(typeof id)||!Object.hasOwn(items,id))throw Error('Unknown market item in this category.')
  return String(id)
 }))]
 return {name,ids:unique}
}
export function writeCategory({name,ids}){
 return JSON.stringify({format:categoryFormat,version:1,name,ids},null,2)
}
export function readCategory(text,items){
 let file
 try{file=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('Choose a valid JSON file.')}
 if(file?.format!==categoryFormat||file.version!==1)throw Error('Choose a Foundry price category file.')
 return categoryData(file.name,file.ids,items)
}
