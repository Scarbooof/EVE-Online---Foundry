"""Build market-only data from CCP's JSONL SDE zip. Usage: python scripts/market-catalog.py <zip>"""
import json,sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    def records(key):
        return map(json.loads,z.open(key+'.jsonl'))
    groups={row['_key']:row for row in records('groups')}
    # CCP inventory groups mix protective, standard and advanced parts.
    # Keep the existing settings IDs but use market categories for sourcing.
    parents={r['_key']:r.get('parentGroupID') for r in records('marketGroups')}
    categories={65:334,781:873,1883:913}
    components={}
    types={}
    for row in records('types'):
        if not row.get('published') or not row.get('marketGroupID'):continue
        group=row['groupID']
        market=row['marketGroupID']
        if market in categories or parents[market] in categories:
            components[row['_key']]=categories.get(market) or categories[parents[market]]
        ship=groups[group]['categoryID']==6 and row.get('techLevel')==2
        types[row['_key']]=[row['name']['en'],row.get('packagedVolume',row.get('volume')),group,int(ship)]
    labels={i:g['name']['en'] for i,g in groups.items() if 'en' in g.get('name',{})}
    with open('public/market-types.json','w') as out:
        json.dump(dict(types=types,groups=labels),out,separators=(',',':'),ensure_ascii=False)
    with open('lib/component-groups.json','w') as out:
        json.dump(components,out,sort_keys=True,indent=2)
        out.write('\n')
