# Run from project root with a directory containing CCP SDE types and blueprints JSONL.
import sys,json,pathlib
root=pathlib.Path(sys.argv[1])
def read(name):return map(json.loads,open(root/name))
t={x['typeID']:x for x in read('types')}
products={}; items=set()
for b in read('blueprints'):
 if not t[b['blueprintTypeID']]['published']:continue
 for kind in ['manufacturing','reaction']:
  if kind not in b['activities']:continue
  a=b['activities'][kind]; p,=a['products']; i=p['typeID']
  if not a.get('materials'):print('missing materials',t[i]['name']['en']);continue
  m={r['typeID']:r['quantity'] for r in a['materials']}
  if i in m:continue # Obsolete self-consuming structure recipes
  products[i]=dict(kind=kind,out=p['quantity'],sec=a['time'],mats=m,bp=b['blueprintTypeID'])
  items.update(m);items.add(i)
data={i:dict(name=t[i]['name']['en'],group=t[i]['groupID'],vol=t[i].get('packagedVolume',t[i].get('volume',0)),tech=t[i].get('techLevel',1),**products.get(i,{})) for i in sorted(items)}
print(len(data),len(products))

# Classify manufacturing products by the scope of engineering/reaction rigs.
groups={r['groupID']:r for r in read('groups')}
def family(v):
 g=v['group'];cat=groups[g]['categoryID']
 if v['kind']=='reaction':
  if g==974:return 'Hybrid'
  if g==712:return 'Biochemical'
  return 'Composite'
 if cat==32:return 'Advanced Medium Ship'
 if cat==6:
  if g in (30,485,547,659,883,1538,4594,5120):return 'Capital Ship'
  size='Large' if g in (27,513,941,898,900,902) else 'Small' if g in (25,31,324,420,541,830,831,834,893,1283,1305,1527,1534) else 'Medium'
  return ('Advanced ' if v['tech']>=2 else 'Basic ')+size+' Ship'
 if g in (334,332,716,913,964):return 'Advanced Component'
 if g==873:return 'Basic Capital Component'
 if cat in (18,87):return 'Drone and Fighter'
 if cat==8:return 'Ammunition'
 if cat in (23,39,65,66) or g in (536,1136):return 'Structure'
 return 'Equipment'
inv={}
for b in read('blueprints'):
 i=b['blueprintTypeID']
 if not t[i]['published']:continue
 for p in b['activities'].get('invention',{}).get('products',[]):
  relic=next((s for s in ['Intact','Malfunctioning','Wrecked'] if s in t[i]['name']['en']),'base')
  inv.setdefault(p['typeID'],{})[relic]=p['quantity']
for i,v in data.items():
 if 'kind' in v:
  v['family']=family(v)
  if v['bp'] in inv:v['copies']=inv[v['bp']]
json.dump(data,open('public/catalog.json','w'),separators=(',',':'))
attributes={a['attributeID']:a['name'] for a in read('dogmaAttributes')}
rigs={};hulls={};decrypt={'None':[2,4,0]}
for item in read('typeDogma'):
 i=item['typeID']
 if i not in t or not t[i]['published']:continue
 n=t[i]['name']['en'].replace('\u00a0',' ')
 a={attributes[r['attributeID']]:r['value'] for r in item['dogmaAttributes']}
 if 34201<=i<=34208:decrypt[n.replace(' Decryptor','')]=[2+a['inventionMEModifier'],4+a['inventionTEModifier'],a['inventionMaxRunModifier']]
 if n in ('Raitaru','Azbel','Sotiyo','Athanor','Tatara') and a.get('rigSlots'):
  hulls[n]=dict(size=a['rigSize'],me=a.get('strEngMatBonus',1),te=a.get('strEngTimeBonus',1),cost=a.get('strEngCostBonus',1),reaction=a.get('strReactionTimeMultiplier',1),refinery=n in ('Athanor','Tatara'))
 if not n.startswith('Standup ') or 'Efficiency' not in n or not ('Manufacturing' in n or 'Reactor' in n):continue
 if 'rigSize' not in a:continue
 rx='Reactor' in n
 familyName=n.split('-Set ')[1].split(' Manufacturing')[0].split(' Reactor')[0] if not n.startswith('Standup L-Set Reactor') else 'All reactions'
 rigs[i]=dict(name=n.split('-Set ')[1].replace(' Manufacturing','').replace('Material Efficiency','ME').replace('Time Efficiency','TE').replace('Efficiency','ME + TE'),category=t[i]['groupID'],family=familyName,rx=rx,size=a['rigSize'],cal=a['upgradeCost'],me=-a.get('RefRigMatBonus' if rx else 'attributeEngRigMatBonus',0),te=-a.get('RefRigTimeBonus' if rx else 'attributeEngRigTimeBonus',0),scale=[a.get('hiSecModifier',0),a['lowSecModifier'],a['nullSecModifier']])
json.dump(dict(rigs=rigs,hulls=hulls,decrypt=decrypt),open('lib/eve.json','w'),separators=(',',':'))
costs={x['type_id']:x['adjusted_price'] for x in json.load(open(root/'prices')) if x['type_id'] in items and 'adjusted_price' in x}
import email.utils
date=next(l.split(': ',1)[1].strip() for l in open(root/'headers') if l.lower().startswith('last-modified:'))
json.dump(dict(stamp=email.utils.parsedate_to_datetime(date).isoformat(),prices=costs),open('lib/adjusted.json','w'),separators=(',',':'))
