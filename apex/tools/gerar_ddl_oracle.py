#!/usr/bin/env python3
"""Gera o DDL Oracle (tabelas, restrições, índices) a partir dos metadados do esquema Postgres.

Entrada : diretório com cols.json, cons.json e idx.json (ver extrair_metadados.sh)
Saída   : arquivos .sql em apex/db/ddl e o relatório apex/db/PENDENCIAS_TRADUCAO.md

Uso: python3 gerar_ddl_oracle.py <dir_metadados> <dir_saida>

Regras de conversão (resumo; detalhes em apex/README.md):
  uuid -> VARCHAR2(36 CHAR) | text/varchar -> VARCHAR2(n CHAR) (text = 4000) | numeric -> NUMBER
  boolean -> NUMBER(1) + CHECK | jsonb e arrays -> JSON em VARCHAR2/CLOB com CHECK IS JSON
  timestamptz -> TIMESTAMP WITH TIME ZONE | ON UPDATE CASCADE não existe no Oracle (vai ao relatório)
  colunas que apontavam para auth.users passam a apontar para TB_USUARIO(ID)
"""
import json
import pathlib
import re
import sys
from collections import defaultdict

ENT, SAI = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
COLS = json.load(open(ENT / "cols.json"))
CONS = json.load(open(ENT / "cons.json"))
IDX = json.load(open(ENT / "idx.json"))

UUID_EXPR = ("LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),"
             "'(.{8})(.{4})(.{4})(.{4})(.{12})','\\1-\\2-\\3-\\4-\\5'))")

pend = defaultdict(list)  # categoria -> linhas

# ---------------------------------------------------------------- agrupamento
GRUPOS = [
    ("10_base", r"^(roles|permissions|role_permissions|role_domain_scopes|user_roles|user_scope_assignments|"
                r"audit_logs|alert_settings|holidays|limites_lei_14133_art75|prazos_emendas|sincronizacao_fontes|"
                r"uasgs_cadastro|uasgs_grupo_gti)$"),
    ("14_alocacao", r"^(internal_departments|arp_allocations|item_allocation_state)$"),
    ("13_gestao", r"^(ata_managers|contract_managers|gestor_niveis.*|instrument_complexity_overrides|"
                  r"transferencias_temporarias.*|distribuicao_avisos|avisos_resolvidos|vinculo_automatico_.*|"
                  r"arp_item_contract_.*)$"),
    ("15_plano", r"^(ata_task_.*|contract_task_.*|ata_tasks|contract_tasks|plano_automatico_.*)$"),
    ("11_atas_itens", r"^(atas_.*|itens_ata.*|ata_item_.*|adesao_.*|ata_termos.*|ata_prazo.*|ata_reajuste.*|"
                      r"ata_reajustes|indices_precos_mensais|registrado_acima_decisoes|itens_nome_.*|"
                      r"participacao_.*|participantes_.*)$"),
    ("12_contratos", r"^(contratos_.*|itens_contrato.*|contract_ata_descartes|contract_sem_ata_.*|"
                     r"contrato_execucao_decisoes|contrato_item_.*|contrato_expectativa_pagamento)$"),
    ("20_financeiro", r"^(contrato_empenho.*|empenhos|empenho_.*|contrato_faturas.*|fatura_.*|ordens_bancarias|"
                      r"np_consultas|contract_payment_cycle.*|previsao_.*|saldo_contabil_cargas|"
                      r"ausente_da_fonte_decisoes|correcoes_.*|notas_inclusao_na_fonte)$"),
    ("30_emendas", r"^(emenda_.*|emendas_.*|siop_painel_emendas)$"),
    ("40_fiscalizacao", r"^fisc_.*$"),
]


def grupo(t):
    for nome, rx in GRUPOS:
        if re.match(rx, t):
            return nome
    return "19_outros"


# ---------------------------------------------------------------- estruturas
cols_por_tab = defaultdict(list)
for c in COLS:
    cols_por_tab[c["table_name"]].append(c)
cons_por_tab = defaultdict(list)
for k in CONS:
    cons_por_tab[k["tbl"]].append(k)

TABELAS = sorted(cols_por_tab)
BOOL = {(c["table_name"], c["column_name"]) for c in COLS if c["data_type"] == "boolean"}

# Decisões de projeto que se afastam do espelho 1:1 do Postgres
OMITIR_COLUNAS = {("user_roles", "role")}                      # legada: o perfil de verdade é role_id
OMITIR_CONSTRAINTS = {"uq_user_role", "user_roles_role_check"}  # dependiam da coluna omitida
CONSTRAINTS_EXTRAS = {"user_roles": ["  CONSTRAINT uq_user_roles_user_role UNIQUE (user_id, role_id)"]}

# colunas que apontavam para auth.users -> TB_USUARIO
REF_USUARIO = set()
for k in CONS:
    if k["typ"] == "f" and "auth.users" in k["def"]:
        for col in k["cols"]:
            REF_USUARIO.add((k["tbl"], col))


# ---------------------------------------------------------------- tipos
def tipo(c):
    t, n = c["data_type"], c["column_name"]
    if t == "uuid":
        return "VARCHAR2(36 CHAR)"
    if t == "character varying":
        return f"VARCHAR2({min(c['len'] or 4000, 4000)} CHAR)"
    if t == "character":
        return f"VARCHAR2({c['len'] or 1} CHAR)"
    if t == "text":
        return "VARCHAR2(4000 CHAR)"
    if t == "numeric":
        if c["prec"]:
            return f"NUMBER({c['prec']},{c['scale'] or 0})"
        return "NUMBER"
    if t == "integer":
        return "NUMBER(10)"
    if t == "bigint":
        return "NUMBER(19)"
    if t == "smallint":
        return "NUMBER(5)"
    if t == "boolean":
        return "NUMBER(1)"
    if t == "date":
        return "DATE"
    if t == "timestamp with time zone":
        return "TIMESTAMP WITH TIME ZONE"
    if t == "timestamp without time zone":
        return "TIMESTAMP"
    if t == "jsonb" or t == "json":
        return "CLOB"
    if t == "ARRAY":
        return "VARCHAR2(4000 CHAR)"
    pend["tipos não mapeados"].append(f"{c['table_name']}.{n}: {t}")
    return "VARCHAR2(4000 CHAR)"


def default(c, tp):
    d = c["def"]
    if d is None:
        return None, False, False  # (expr, vira_identidade, nulo_por_vazio)
    t = c["data_type"]
    if d.startswith("nextval("):
        return None, True, False
    if d == "now()":
        return ("SYSDATE" if t == "date" else "SYSTIMESTAMP"), False, False
    if d.upper() == "CURRENT_DATE":
        return "TRUNC(SYSDATE)", False, False
    if d == "gen_random_uuid()":
        return UUID_EXPR, False, False
    if d == "auth.uid()":
        return None, False, False  # preenchido por gatilho (99_gatilhos_usuario.sql)
    if d == "true":
        return "1", False, False
    if d == "false":
        return "0", False, False
    if re.fullmatch(r"-?\d+(\.\d+)?", d):
        return d, False, False
    m = re.fullmatch(r"'(.*)'::(?:jsonb|json)", d)
    if m:
        return f"'{m.group(1)}'", False, False
    if re.fullmatch(r"'\{\}'::[a-z]+\[\]", d):
        return "'[]'", False, False
    m = re.fullmatch(r"'((?:[^']|'')*)'::[a-z ]+(?:\(\d+\))?", d)
    if m:
        val = m.group(1)
        if val == "":
            return None, False, True
        return f"'{val}'", False, False
    pend["defaults não traduzidos (coluna ficou sem DEFAULT)"].append(
        f"{c['table_name']}.{c['column_name']}: {d}")
    return None, False, False


# ---------------------------------------------------------------- checks
PERMITIDAS = {"and", "or", "not", "in", "is", "null", "between", "like", "length", "trim", "upper", "lower",
              "regexp_like", "coalesce", "abs", "nullif", "i", "to_char", "substr", "instr", "trunc", "extract",
              "day", "from", "json"}
TIPOS_CAST = (r"(?:character varying|timestamp with time zone|timestamp without time zone|double precision|"
              r"numeric|integer|bigint|smallint|text|date|boolean|jsonb|uuid|bpchar|name)")


def traduz_check(expr, tbl):
    colunas = {c["column_name"] for c in cols_por_tab[tbl]}
    e = expr.strip()
    e = re.sub(r"^CHECK\s*", "", e)
    e = re.sub(r"\s*NOT VALID$", "", e)
    e = re.sub(r"::" + TIPOS_CAST + r"(\(\d+(,\s*\d+)?\))?(\[\])?", "", e)
    for _ in range(3):  # (coluna) -> coluna, (0) -> 0 (sem tocar em chamadas de função)
        e = re.sub(r"(?<![\w])\((\w+)\)", r"\1", e)
    e = re.sub(r"=\s*ANY\s*\((?:\(ARRAY\[(.*?)\]\)|ARRAY\[(.*?)\])\)", lambda m: f"IN ({m.group(1) or m.group(2)})", e, flags=re.S)
    e = re.sub(r"<>\s*ALL\s*\((?:\(ARRAY\[(.*?)\]\)|ARRAY\[(.*?)\])\)", lambda m: f"NOT IN ({m.group(1) or m.group(2)})", e, flags=re.S)
    e = re.sub(r"(\b\w+\b)\s*<>\s*''", r"\1 IS NOT NULL", e)
    e = re.sub(r"(\b\w+\b)\s*=\s*''", r"\1 IS NULL", e)
    e = re.sub(r"(\b\w+\b)\s*!~\*\s*('(?:[^']|'')*')", r"NOT REGEXP_LIKE(\1, \2, 'i')", e)
    e = re.sub(r"(\b\w+\b)\s*~\*\s*('(?:[^']|'')*')", r"REGEXP_LIKE(\1, \2, 'i')", e)
    e = re.sub(r"(\b\w+\b)\s*!~\s*('(?:[^']|'')*')", r"NOT REGEXP_LIKE(\1, \2)", e)
    e = re.sub(r"(\b\w+\b)\s*~\s*('(?:[^']|'')*')", r"REGEXP_LIKE(\1, \2)", e)
    e = re.sub(r"\bchar_length\b|\blength\b", "LENGTH", e)
    e = re.sub(r"\bbtrim\b", "TRIM", e)
    e = re.sub(r"TRIM\(BOTH FROM ", "TRIM(", e)
    e = re.sub(r"\bjsonb_typeof\((\w+)\)\s*=\s*'(?:array|object)'", r"\1 IS JSON", e)
    e = re.sub(r"!~~", " NOT LIKE ", e)
    e = re.sub(r"~~", " LIKE ", e)
    e = re.sub(r"\btrue\b", "1", e)
    e = re.sub(r"\bfalse\b", "0", e)
    # coluna booleana usada como predicado puro: NOT col -> col = 0 ; col -> col = 1
    for (t, cn) in BOOL:
        if t != tbl:
            continue
        e = re.sub(rf"\bNOT\s+\(?\b{cn}\b\)?", f"{cn} = 0", e)
        e = re.sub(rf"(?<![\w.]){cn}\b(?!\s*(=|<>|IN\b|IS\b|\())", f"{cn} = 1", e)
    sem_texto = re.sub(r"'(?:[^']|'')*'", "''", e)
    for ident in re.findall(r"[A-Za-z_][A-Za-z0-9_]*", sem_texto):
        low = ident.lower()
        if low not in colunas and low not in PERMITIDAS:
            return None, f"identificador/função não suportado: {ident}"
    if "::" in sem_texto or "ARRAY" in sem_texto or "@>" in sem_texto or "->" in sem_texto:
        return None, "operador não suportado"
    return e.strip(), None


# ---------------------------------------------------------------- DDL de tabela
def ddl_tabela(t):
    linhas, extras = [], []
    cs = cols_por_tab[t]
    for c in cs:
        n = c["column_name"]
        if (t, n) in OMITIR_COLUNAS:
            continue
        tp = tipo(c)
        expr, ident, vazio = default(c, tp)
        if (t, n) in REF_USUARIO:
            tp = "VARCHAR2(36 CHAR)"
        partes = [f"  {n:<30} {tp}"]
        if ident:
            partes.append("GENERATED BY DEFAULT ON NULL AS IDENTITY")
        elif expr is not None:
            partes.append(f"DEFAULT {expr}")
        nn = not c["nullable"]
        if nn and vazio:
            nn = False
            pend["NOT NULL com DEFAULT '' (Oracle trata '' como NULL; NOT NULL removido, validar na carga)"].append(f"{t}.{n}")
        if nn:
            partes.append("NOT NULL")
        linhas.append(" ".join(partes))
        if c["data_type"] in ("jsonb", "json") or c["data_type"] == "ARRAY":
            extras.append(f"  CONSTRAINT ck_{t}_{n}_json CHECK ({n} IS JSON)"[:200])
            if c["data_type"] == "ARRAY":
                pend["arrays do Postgres guardados como JSON (lista) em VARCHAR2"].append(
                    f"{t}.{n} ({c['udt_name']}): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS")
        if c["data_type"] == "boolean":
            extras.append(f"  CONSTRAINT ck_{t}_{n}_bool CHECK ({n} IN (0, 1))")
    extras.extend(CONSTRAINTS_EXTRAS.get(t, []))
    for k in cons_por_tab[t]:
        if k["name"] in OMITIR_CONSTRAINTS:
            continue
        if k["typ"] == "p":
            extras.append(f"  CONSTRAINT {k['name']} PRIMARY KEY ({', '.join(k['cols'])})")
        elif k["typ"] == "u":
            if "NULLS NOT DISTINCT" in k["def"]:
                pend["UNIQUE com NULLS NOT DISTINCT (Oracle trata NULL diferente)"].append(f"{t}.{k['name']}")
            extras.append(f"  CONSTRAINT {k['name']} UNIQUE ({', '.join(k['cols'])})")
        elif k["typ"] == "c":
            ex, motivo = traduz_check(k["def"], t)
            if ex is None:
                pend["CHECK não traduzidos (revisar à mão)"].append(f"{t}.{k['name']}: {motivo} :: {k['def']}")
            else:
                extras.append(f"  CONSTRAINT {k['name']} CHECK ({ex})")
    corpo = ",\n".join(linhas + extras)
    return f"CREATE TABLE {t} (\n{corpo}\n);\n"


# ---------------------------------------------------------------- FKs
def ddl_fks():
    saida = defaultdict(list)
    for k in CONS:
        if k["typ"] != "f":
            continue
        d = k["def"]
        if "auth.users" in d:
            ref_t, ref_c = "tb_usuario", "id"
        else:
            m = re.search(r"REFERENCES\s+(?:public\.)?(\w+)\s*\(([^)]*)\)", d)
            ref_t, ref_c = m.group(1), m.group(2)
        acao = ""
        m = re.search(r"ON DELETE (CASCADE|SET NULL)", d)
        if m:
            acao = f" ON DELETE {m.group(1)}"
        elif re.search(r"ON DELETE (RESTRICT|NO ACTION|SET DEFAULT)", d):
            pend["FK com ON DELETE RESTRICT/SET DEFAULT (virou NO ACTION)"].append(f"{k['tbl']}.{k['name']}")
        if "ON UPDATE CASCADE" in d:
            pend["FK com ON UPDATE CASCADE (inexistente no Oracle: a renomeação da chave natural "
                 "deve ser feita por procedure)"].append(f"{k['tbl']}.{k['name']} -> {ref_t}({ref_c})")
        defer = " DEFERRABLE INITIALLY DEFERRED" if "DEFERRABLE INITIALLY DEFERRED" in d else ""
        saida[grupo(k["tbl"])].append(
            f"ALTER TABLE {k['tbl']} ADD CONSTRAINT {k['name']} FOREIGN KEY ({', '.join(k['cols'])}) "
            f"REFERENCES {ref_t} ({ref_c}){acao}{defer};")
    return saida


# ---------------------------------------------------------------- índices
def ddl_indices():
    nomes_cons = {k["name"] for k in CONS}
    saida = defaultdict(list)
    for i in IDX:
        if i["name"] in nomes_cons:
            continue
        d = i["def"]
        m = re.match(r"CREATE (UNIQUE )?INDEX (\S+) ON public\.(\S+) USING (\w+) \((.*?)\)(?: INCLUDE \(.*?\))?(?: WHERE (.*))?$", d)
        if not m:
            pend["índices não reconhecidos"].append(f"{i['tbl']}.{i['name']}: {d}")
            continue
        uniq, nome, tbl, metodo, cols, onde = m.groups()
        if metodo != "btree":
            pend["índices não-btree (gin/gist) sem equivalente direto"].append(f"{tbl}.{nome}: {d}")
            continue
        partes = [p.strip() for p in re.split(r",\s*(?![^()]*\))", cols)]
        simples, saidas_col = True, []
        for p in partes:
            mm = re.fullmatch(r"(\w+)(?: (DESC|ASC))?(?: NULLS (?:FIRST|LAST))?", p)
            if mm:
                saidas_col.append((mm.group(1), mm.group(2)))
                continue
            mm = (re.fullmatch(r"(lower|upper)\((?:btrim\()?\(?(\w+)\)?(?:::text)?\)?(?:::text)?\)", p))
            if mm:
                fn = mm.group(1).upper()
                inner = f"TRIM({mm.group(2)})" if "btrim" in p else mm.group(2)
                saidas_col.append((f"{fn}({inner})", None))
                continue
            simples = False
        if not simples:
            pend["índices com expressão não traduzida"].append(f"{tbl}.{nome}: {d}")
            continue
        if onde:
            tw, motivo = traduz_check(f"CHECK ({onde})", tbl)
            if uniq:
                if tw is None:
                    pend["índices únicos parciais não traduzidos (perde a unicidade condicional)"].append(f"{tbl}.{nome}: {d}")
                    continue
                lista = ", ".join(f"CASE WHEN {tw} THEN {c} END" for c, _ in saidas_col)
                saida[grupo(tbl)].append(f"CREATE UNIQUE INDEX {nome} ON {tbl} ({lista});")
                continue
            # índice parcial comum: vira índice completo (mesmo resultado, só mais largo)
        lista = ", ".join(f"{c}{' ' + o if o else ''}" for c, o in saidas_col)
        saida[grupo(tbl)].append(f"CREATE {'UNIQUE ' if uniq else ''}INDEX {nome} ON {tbl} ({lista});")
    return saida


# ---------------------------------------------------------------- gatilhos de usuário
def ddl_gatilhos():
    linhas = ["-- Preenche as colunas que no Postgres tinham DEFAULT auth.uid() com o usuário da sessão APEX.",
              "-- Requer o package PKG_SEGURANCA (apex/db/packages)."]
    for c in COLS:
        if c["def"] == "auth.uid()":
            t, n = c["table_name"], c["column_name"]
            linhas.append(
                f"CREATE OR REPLACE TRIGGER trg_{t}_usr_{n}"[:128] + "\n"
                f"  BEFORE INSERT ON {t} FOR EACH ROW\nBEGIN\n"
                f"  IF :NEW.{n} IS NULL THEN :NEW.{n} := pkg_seguranca.usuario_id; END IF;\nEND;\n/\n")
    return "\n".join(linhas)


# ---------------------------------------------------------------- saída
def main():
    SAI.mkdir(parents=True, exist_ok=True)
    por_grupo = defaultdict(list)
    for t in TABELAS:
        por_grupo[grupo(t)].append(t)
    fks, idxs = ddl_fks(), ddl_indices()
    arquivos = []
    for g in sorted(por_grupo):
        corpo = [f"-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.",
                 f"-- Grupo: {g}. Tabelas: {len(por_grupo[g])}.\n"]
        for t in por_grupo[g]:
            corpo.append(ddl_tabela(t))
        nome = f"{g}_tabelas.sql"
        (SAI / nome).write_text("\n".join(corpo), encoding="utf-8")
        arquivos.append(nome)
    for g in sorted(por_grupo):
        if idxs[g]:
            (SAI / f"{g}_indices.sql").write_text(
                "-- Índices (gerado)\n" + "\n".join(idxs[g]) + "\n", encoding="utf-8")
    todas = ["-- Chaves estrangeiras (gerado). Rodar depois de criar todas as tabelas.\n"]
    for g in sorted(fks):
        todas.append(f"-- {g}")
        todas.extend(fks[g])
    (SAI / "80_chaves_estrangeiras.sql").write_text("\n".join(todas) + "\n", encoding="utf-8")
    (SAI / "99_gatilhos_usuario.sql").write_text(ddl_gatilhos(), encoding="utf-8")

    rel = ["# Pendências da tradução Postgres → Oracle\n",
           "Gerado por `apex/tools/gerar_ddl_oracle.py`. Itens que o gerador não converteu sozinho ou que mudam de "
           "comportamento no Oracle. Cada um precisa de decisão ou ajuste manual.\n"]
    pend["colunas que apontavam para auth.users (agora VARCHAR2(36) com FK para TB_USUARIO)"] = [
        f"{t}.{c}" for t, c in sorted(REF_USUARIO)]
    for cat in sorted(pend):
        rel.append(f"\n## {cat} ({len(pend[cat])})\n")
        rel.extend(f"- `{x}`" for x in pend[cat])
    (SAI.parent / "PENDENCIAS_TRADUCAO.md").write_text("\n".join(rel) + "\n", encoding="utf-8")
    print(f"{len(TABELAS)} tabelas, {sum(len(v) for v in fks.values())} FKs, "
          f"{sum(len(v) for v in idxs.values())} índices; pendências: "
          + ", ".join(f"{k}={len(v)}" for k, v in pend.items()))


main()
