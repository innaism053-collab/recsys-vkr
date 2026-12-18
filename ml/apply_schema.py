"""Создаёт таблицы, если их ещё нет."""
import os, sys, psycopg
with psycopg.connect(os.environ["DATABASE_URL"]) as con:
    exists = con.execute("SELECT to_regclass('public.model_runs')").fetchone()[0]
    if exists:
        print("схема уже создана")
    else:
        con.execute(open(sys.argv[1], encoding="utf-8").read())
        print("схема создана")
