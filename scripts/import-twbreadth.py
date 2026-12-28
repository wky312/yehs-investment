"""一次性：把 ~/Claude/twbreadth 的 FinMind 日 K 快取（parquet）轉成回補用的 JSON。
用法：~/Claude/twbreadth/.venv/bin/python -I scripts/import-twbreadth.py <輸出.json.gz>
"""
import sys, glob, gzip, json, os
import pandas as pd

src = os.path.expanduser('~/Claude/twbreadth/data/raw/prices')
out = {}
for f in sorted(glob.glob(f'{src}/*.parquet')):
    d = pd.read_parquet(f)
    d = d[(d['date'] >= '2019-01-01') & (d['close'] > 0)]
    if d.empty:
        continue
    sid = os.path.basename(f)[:-8]
    out[sid] = [[r.date.strftime('%Y-%m-%d'), round(float(r.open), 2), round(float(r.high), 2), round(float(r.low), 2),
                 round(float(r.close), 2), int(round(r.volume / 1000))] for r in d.itertuples()]
with gzip.open(sys.argv[1], 'wt') as fp:
    json.dump(out, fp)
print(len(out), 'stocks')
