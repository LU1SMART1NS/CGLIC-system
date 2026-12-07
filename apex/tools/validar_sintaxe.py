#!/usr/bin/env python3
"""Valida a sintaxe Oracle dos .sql gerados com o parser sqlglot (não executa nada no banco).
Uso: python3 validar_sintaxe.py <dir_ddl>   (requer: pip install sqlglot)"""
import glob, re, sys
import sqlglot
ok = bad = 0
for f in sorted(glob.glob(sys.argv[1] + "/*.sql")):
    if "gatilhos" in f:
        continue
    txt = re.sub(r"^--.*$", "", open(f, encoding="utf-8").read(), flags=re.M)
    for st in [x.strip() for x in txt.split(";\n") if x.strip()]:
        try:
            sqlglot.parse_one(st, read="oracle")
            ok += 1
        except Exception as e:  # noqa
            bad += 1
            print(f.split("/")[-1], str(e)[:140].replace("\n", " "), "|", st[:110].replace("\n", " "))
print(f"declarações válidas: {ok}; com erro: {bad}")
sys.exit(1 if bad else 0)
