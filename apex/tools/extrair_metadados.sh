#!/usr/bin/env bash
# Extrai do Postgres (esquema já com todas as migrations aplicadas) os metadados que o gerador usa.
# Uso: extrair_metadados.sh "<string psql de conexão>" <dir_saida>
set -euo pipefail
P="psql $1 -At"; D="$2"; mkdir -p "$D"
$P -c "select json_agg(t) from (select c.table_name, c.column_name, c.ordinal_position pos, c.data_type, c.udt_name, c.character_maximum_length len, c.numeric_precision prec, c.numeric_scale scale, c.is_nullable='YES' nullable, c.column_default def from information_schema.columns c join information_schema.tables t using (table_schema,table_name) where c.table_schema='public' and t.table_type='BASE TABLE' order by 1,3) t" > "$D/cols.json"
$P -c "select json_agg(t) from (select cl.relname tbl, co.conname name, co.contype typ, pg_get_constraintdef(co.oid) def, (select json_agg(a.attname order by k.ord) from unnest(co.conkey) with ordinality k(attnum,ord) join pg_attribute a on a.attrelid=co.conrelid and a.attnum=k.attnum) cols from pg_constraint co join pg_class cl on cl.oid=co.conrelid join pg_namespace n on n.oid=cl.relnamespace where n.nspname='public' and co.contype in ('p','u','f','c') and cl.relkind='r' order by 1,2) t" > "$D/cons.json"
$P -c "select json_agg(t) from (select tablename tbl, indexname name, indexdef def from pg_indexes where schemaname='public' order by 1,2) t" > "$D/idx.json"
