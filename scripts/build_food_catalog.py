"""Build a compact USDA SR Legacy catalogue from the official CSV ZIP."""
import csv
import io
import json
import re
import sys
import zipfile
from collections import defaultdict, deque
from pathlib import Path

CATEGORIES = {
    '1': 'Nabiał', '2': 'Przyprawy', '4': 'Oleje i tłuszcze', '5': 'Mięso',
    '6': 'Sosy', '7': 'Mięso', '8': 'Płatki śniadaniowe', '9': 'Owoce',
    '10': 'Mięso', '11': 'Warzywa', '12': 'Orzechy i nasiona', '13': 'Mięso',
    '14': 'Napoje', '15': 'Ryby', '16': 'Rośliny strączkowe', '17': 'Mięso',
    '18': 'Pieczywo', '19': 'Słodycze', '20': 'Produkty zbożowe',
    '21': 'Produkty gotowe', '22': 'Produkty gotowe', '23': 'Produkty gotowe',
}
POLISH = {
    '173944': 'Banan, surowy', '171688': 'Jabłko ze skórką, surowe',
    '167762': 'Truskawki, surowe', '171711': 'Borówki, surowe',
    '169097': 'Pomarańcza, surowa', '170000': 'Cebula, surowa',
    '170026': 'Ziemniaki ze skórką, surowe', '170379': 'Brokuł, surowy',
    '170393': 'Marchew, surowa', '170457': 'Pomidor, surowy',
    '168409': 'Ogórek ze skórką, surowy', '170108': 'Papryka czerwona, surowa',
    '171287': 'Jajko surowe bez skorupki', '172217': 'Mleko pełne 3,25% tłuszczu',
    '171284': 'Jogurt naturalny, pełnotłusty', '171413': 'Oliwa z oliwek',
    '169756': 'Ryż biały długoziarnisty, suchy', '169757': 'Ryż biały długoziarnisty, ugotowany bez soli',
    '169736': 'Makaron wzbogacany, suchy', '170685': 'Kasza gryczana prażona, sucha',
    '173904': 'Płatki owsiane, suche', '173905': 'Owsianka na wodzie, gotowana bez soli',
    '172420': 'Soczewica, sucha', '172430': 'Orzeszki ziemne, surowe',
    '172688': 'Chleb pełnoziarnisty pszenny', '175167': 'Łosoś atlantycki hodowlany, surowy',
}
NUTRIENTS = {'1008': 'kcal', '1003': 'protein_g', '1004': 'fat_g', '1005': 'carbs_g',
             '1079': 'fiber_g', '2000': 'sugar_g', '1258': 'saturated_g', '1093': 'sodium_mg'}


def build(archive):
    translations = json.loads(Path(__file__).with_name('food_names_pl.json').read_text(encoding='utf-8'))
    with zipfile.ZipFile(archive) as source:
        def table(name):
            filename = next(path for path in source.namelist() if path.split('/')[-1] == name + '.csv')
            with io.TextIOWrapper(source.open(filename), encoding='utf-8-sig', newline='') as stream:
                yield from csv.DictReader(stream)

        foods = {row['fdc_id']: row for row in table('food') if row['food_category_id'] in CATEGORIES}
        values = defaultdict(dict)
        for row in table('food_nutrient'):
            key = NUTRIENTS.get(row['nutrient_id'])
            if key and row['fdc_id'] in foods and row['amount']:
                values[row['fdc_id']][key] = float(row['amount'])
        portions = defaultdict(dict)
        for row in table('food_portion'):
            modifier = row['modifier'].strip().lower()
            match = re.fullmatch(r'cup|tbsp|tsp|serving', modifier)
            if match and row['fdc_id'] in foods and float(row['gram_weight'] or 0) > 0 and float(row['amount'] or 0) > 0:
                unit = match[0]
                portions[row['fdc_id']].setdefault(unit, float(row['gram_weight']) / float(row['amount']))

    def product(fid):
        english = foods[fid]['description']
        category = CATEGORIES[foods[fid]['food_category_id']]
        for term, tag in [('egg,', 'Jajka'), ('rice,', 'Ryż'), ('pasta,', 'Makarony'), ('buckwheat groats', 'Kasze')]:
            if english.lower().startswith(term):
                category = tag
                break
        data = dict(values[fid])
        sodium = data.pop('sodium_mg', None)
        if sodium is not None:
            data['salt_g'] = round(sodium * 0.0025, 6)
        name = POLISH.get(fid) or translations.get(fid, english)
        aliases = [english]
        if fid in POLISH:
            aliases.append(name.split(',')[0])
        return dict(id='usda-' + fid, name=name, aliases=aliases, category=category, base_unit='g',
                    default_amount=100, units=portions[fid], values=data, source='USDA SR Legacy',
                    external_id=fid)

    result = [product(fid) for fid in POLISH]
    buckets = defaultdict(deque)
    for fid, row in sorted(foods.items(), key=lambda pair: pair[1]['description'].lower()):
        if fid not in POLISH and all(key in values[fid] for key in ('kcal', 'protein_g', 'fat_g', 'carbs_g')):
            buckets[row['food_category_id']].append(fid)
    while len(result) < 1500 and any(buckets.values()):
        for bucket in buckets.values():
            if bucket and len(result) < 1500:
                result.append(product(bucket.popleft()))
    return result


if __name__ == '__main__':
    result = build(sys.argv[1])
    target = Path(__file__).resolve().parents[1] / 'web' / 'food-catalog.json'
    target.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'{len(result)} products, {target.stat().st_size} bytes')
