#!/usr/bin/env python3
"""mkexc.py LMLOG.json OUT.json : compare our libm results (from run.mjs LMLOG=...) with the host glibc (what Unicorn's x87 helpers call) and write the exception table
{fn:{hexkey:glibc_result}} that js/libm.mjs loadExc() applies.  Run on the machine that produced the golden frames (same glibc, same ifunc variant)."""
import json, math, struct, sys
def f(h): return struct.unpack('>d', bytes.fromhex(h))[0]
G = {'sin': math.sin, 'cos': math.cos, 'log': math.log, 'pow2': lambda x: math.pow(2.0, x), 'atan2': math.atan2}
old = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else {}
exc = {k: dict(v) for k, v in old.items()}; tot = {}
for key, r in json.load(open(sys.argv[1])):
    n = next(n for n in G if key.startswith(n)); h = key[len(n):]
    try: g = G[n](*[f(h[i:i + 16]) for i in range(0, len(h), 16)])
    except (ValueError, OverflowError): continue
    tot[n] = tot.get(n, 0) + 1
    if g != r and not (g != g and r != r): exc.setdefault(n, {})[h] = g
print('calls', tot, 'exceptions', {n: len(v) for n, v in exc.items()})
json.dump(exc, open(sys.argv[2], 'w'), separators=(',', ':'))
