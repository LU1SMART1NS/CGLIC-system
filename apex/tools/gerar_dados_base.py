#!/usr/bin/env python3
"""Gera INSERTs Oracle dos cadastros de configuração (perfis, permissões, limites, plano automático).
Uso: python3 gerar_dados_base.py <dir_metadados> "<conexao psql>" <arquivo_saida.sql>"""
import json, subprocess, sys, re, pathlib
ent, conn, saida = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3]
cols = {}
for c in json.load(open(ent / "cols.json")):
    cols.setdefault(c["table_name"], []).append(c)
TABELAS = ["roles", "permissions", "role_permissions", "role_domain_scopes",
           "limites_lei_14133_art75", "plano_automatico_config"]
IGNORAR = {"created_at", "updated_at"}

def lit(v, tipo):
    if v is None:
        return "NULL"
    if tipo == "boolean":
        return "1" if v else "0"
    if tipo in ("integer", "bigint", "smallint", "numeric"):
        return str(v)
    if tipo == "date":
        return f"DATE '{v}'"
    if tipo == "timestamp with time zone":
        return f"TIMESTAMP '{v.replace('T', ' ')}'"
    if isinstance(v, (dict, list)):
        v = json.dumps(v, ensure_ascii=False)
    return "'" + str(v).replace("'", "''") + "'"

linhas = ["-- Gerado por apex/tools/gerar_dados_base.py (cadastros de configuração). Reexecutável: usa MERGE.\n"]
for t in TABELAS:
    cs = [c for c in cols[t] if c["column_name"] not in IGNORAR]
    out = subprocess.run(["psql", *conn.split(), "-At", "-c",
        f"select coalesce(json_agg(x), '[]') from (select {', '.join(c['column_name'] for c in cs)} from {t} order by 1,2) x"],
        capture_output=True, text=True, check=True).stdout
    pk = [k for k in json.load(open(ent / "cons.json")) if k["tbl"] == t and k["typ"] == "p"][0]["cols"]
    linhas.append(f"-- {t}")
    for r in json.loads(out):
        sel = ", ".join(f"{lit(r[c['column_name']], c['data_type'])} AS {c['column_name']}" for c in cs)
        on = " AND ".join(f"d.{k} = s.{k}" for k in pk)
        nao_pk = [c for c in cs if c["column_name"] not in pk]
        upd = (" WHEN MATCHED THEN UPDATE SET " + ", ".join(f"d.{c['column_name']} = s.{c['column_name']}" for c in nao_pk)) if nao_pk else ""
        ins = ", ".join(c["column_name"] for c in cs); vals = ", ".join(f"s.{c['column_name']}" for c in cs)
        linhas.append(f"MERGE INTO {t} d USING (SELECT {sel} FROM dual) s ON ({on}){upd} "
                      f"WHEN NOT MATCHED THEN INSERT ({ins}) VALUES ({vals});")
    linhas.append("")
linhas.append("COMMIT;")
pathlib.Path(saida).write_text("\n".join(linhas) + "\n", encoding="utf-8")
print("ok", sum(1 for l in linhas if l.startswith("MERGE")), "linhas")
