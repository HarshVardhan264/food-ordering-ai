"""Read-only audit of an extracted Twiggy dataset. Python standard library only.

Usage: python audit_dataset.py PATH_TO_EXTRACTED_TWIGGY_GENIE_V1
The JSON report goes to stdout; original files are never modified.
"""
import collections
import csv
import hashlib
import json
import pathlib
import re
import sys

root = pathlib.Path(sys.argv[1])
names = ['README.md', 'restaurants.json', 'restaurants.csv', 'dishes.json', 'dishes.csv', 'intents.json']
data = {name: (root / name).read_bytes() for name in names}
restaurants = json.loads(data['restaurants.json'])
dishes = json.loads(data['dishes.json'])
intents = json.loads(data['intents.json'])

def stats(rows):
    fields = sorted(set().union(*(r.keys() for r in rows)))
    result = {}
    for f in fields:
        vals = [r.get(f) for r in rows]
        types = collections.Counter(type(v).__name__ if f in r else 'missing' for r, v in zip(rows, vals))
        out = {'types': dict(types), 'null': sum(v is None for v in vals), 'blank': sum(isinstance(v,str) and not v.strip() for v in vals)}
        if all(isinstance(v,(int,float)) and not isinstance(v,bool) for v in vals): out.update(min=min(vals),max=max(vals))
        if all(isinstance(v,(str,bool,int,float)) for v in vals):
            c=collections.Counter(str(v) for v in vals)
            out['distinct']=len(c)
            if len(c)<=40 or f in ('name','price'): out['distribution']=dict(sorted(c.items()))
        elif all(isinstance(v,list) for v in vals):
            out['empty_lists']=sum(not v for v in vals)
            out['element_distribution']=dict(sorted(collections.Counter(str(x) for v in vals for x in v).items()))
        result[f]=out
    return result

def parity(rows, filename):
    import io
    csvrows=list(csv.DictReader(io.StringIO(data[filename].decode('utf-8-sig'),newline='')))
    mismatches=[]
    if len(rows)!=len(csvrows): mismatches.append({'row_count':[len(rows),len(csvrows)]})
    for n,(j,c) in enumerate(zip(rows,csvrows),1):
        if set(j)!=set(c): mismatches.append({'row':n,'keys_json':sorted(j),'keys_csv':sorted(c)}); continue
        for k,v in j.items():
            x=c[k]
            try:
                if isinstance(v,bool): converted={'true':True,'false':False}[x.lower()]
                elif isinstance(v,int): converted=int(x)
                elif isinstance(v,float): converted=float(x)
                elif isinstance(v,list): converted=x.split(';') if x else []
                else: converted=x
                if converted!=v: mismatches.append({'row':n,'field':k,'json':v,'csv':converted})
            except (KeyError,ValueError) as e: mismatches.append({'row':n,'field':k,'error':str(e)})
    return {'json_rows':len(rows),'csv_rows':len(csvrows),'mismatches':mismatches}

def integrity(rows):
    ids=[x['id'] for x in rows]; full=[json.dumps(x,sort_keys=True,ensure_ascii=False) for x in rows]
    return {'duplicate_ids':{k:v for k,v in collections.Counter(ids).items() if v>1}, 'duplicate_full_records':sum(v-1 for v in collections.Counter(full).values() if v>1)}

restaurant_ids={x['id'] for x in restaurants}
desc=[]
for r in restaurants:
    expected=f"{r['cuisine']} favourites in {r['city']}, cooked fresh."
    if r['description'] != expected: desc.append({'id':r['id'],'name':r['name'],'description':r['description']})
intent_expect=collections.Counter(k for row in intents for k in row['expect'])
out={
 'file_sha256':{k:hashlib.sha256(v).hexdigest() for k,v in data.items()},
 'counts':{'restaurants':len(restaurants),'dishes':len(dishes),'intents':len(intents)},
 'restaurants_fields':stats(restaurants),'dishes_fields':stats(dishes),'intents_fields':stats(intents),
 'integrity':{'restaurants':integrity(restaurants),'dishes':integrity(dishes),'intents':integrity(intents),
   'orphan_dish_restaurant_ids':sorted({d['restaurant_id'] for d in dishes}-restaurant_ids),
   'dish_count_by_restaurant':dict(sorted(collections.Counter(d['restaurant_id'] for d in dishes).items())),
   'restaurant_id_gaps':sorted({f'R{x:03d}' for x in range(1,121)}-restaurant_ids),
   'dish_id_gaps':sorted({f'D{x:04d}' for x in range(1,3001)}-{d['id'] for d in dishes}),
   'restaurant_id_extras':sorted(restaurant_ids-{f'R{x:03d}' for x in range(1,121)}),
   'dish_id_extras':sorted({d['id'] for d in dishes}-{f'D{x:04d}' for x in range(1,3001)}),
   'intent_id_gaps':sorted(set(range(1,41))-{i['id'] for i in intents}),
   'intent_id_extras':sorted({i['id'] for i in intents}-set(range(1,41))),
   'invalid_coordinates':[r['id'] for r in restaurants if not (-90<=r['lat']<=90 and -180<=r['lng']<=180)],
   'nonpositive_prices':[d['id'] for d in dishes if d['price']<=0],
   'duplicate_allergen_entries':[d['id'] for d in dishes if len(d['allergens'])!=len(set(d['allergens']))],
   'jain_nonveg': [d['id'] for d in dishes if d['jain_friendly'] and d['veg_type']!='veg']},
 'csv_parity':{'restaurants':parity(restaurants,'restaurants.csv'),'dishes':parity(dishes,'dishes.csv')},
 'description_template_deviations':desc,
 'expectation_key_counts':dict(sorted(intent_expect.items())),
 'ingredient_name_heuristics':{word:{'matches':sum(word in d['name'].lower() for d in dishes),
    'missing_declared_allergen_ids':[d['id'] for d in dishes if word in d['name'].lower() and allergen not in d['allergens']]}
    for word,allergen in [('egg','egg'),('prawn','shellfish'),('paneer','dairy')]},
 'chicken_name_not_nonveg':[d['id'] for d in dishes if 'chicken' in d['name'].lower() and d['veg_type']!='nonveg'],
 'intents':intents,
 'pune_biryani':[{'id':d['id'],'name':d['name']} for d in dishes if 'biryani' in d['name'].lower() and any(r['id']==d['restaurant_id'] and r['city']=='Pune' for r in restaurants)],
 'spice_house_7':[r for r in restaurants if r['name'].lower()=='spice house 7' and r['city']=='Bengaluru']
}
print(json.dumps(out,ensure_ascii=False,indent=2))
