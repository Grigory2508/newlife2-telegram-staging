"""Применяет правки волны 1 к файлам экспорта Construct.

  python3 patches/apply.py --dir <папка сборки>   — правит data.json и JSON-таблицы в папке на месте
  python3 patches/apply.py --check                 — берёт базу из git (коммит 4132b0b), применяет
                                                     правки во временной папке и сверяет с текущими
                                                     файлами репозитория байт в байт

Правила: каждая строка `old` из data_json.json должна встретиться ровно `count` раз;
каждая ячейка из tables.json перед заменой должна содержать `old`. Иначе — остановка,
ничего не записывается. Таблицы из списка `minify` сохраняются в одну строку
(json.dumps(ensure_ascii=False, separators=(',', ':'))), как в репозитории.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def load(name):
    with open(os.path.join(HERE, name), encoding='utf-8') as f:
        return json.load(f)


def apply(folder):
    dj = load('data_json.json')
    tb = load('tables.json')

    path = os.path.join(folder, 'data.json')
    with open(path, encoding='utf-8') as f:
        text = f.read()
    for r in dj['replacements']:
        n = text.count(r['old'])
        if n != r['count']:
            sys.exit(f"data.json: «{r['note']}» — найдено {n} вхождений вместо {r['count']}")
        text = text.replace(r['old'], r['new'])

    tables = {}
    for name in tb['minify']:
        with open(os.path.join(folder, name), encoding='utf-8') as f:
            tables[name] = json.load(f)
    for c in tb['cells']:
        node = tables[c['file']]
        for k in c['path'][:-1]:
            node = node[k]
        last = c['path'][-1]
        if node[last] != c['old']:
            sys.exit(f"{c['file']} {c['path']}: ожидалось {c['old']!r}, в файле {node[last]!r}")
        node[last] = c['new']

    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)
    for name, data in tables.items():
        with open(os.path.join(folder, name), 'w', encoding='utf-8') as f:
            f.write(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    return ['data.json'] + list(tables)


def check():
    base = load('data_json.json')['base']
    files = ['data.json'] + load('tables.json')['minify']
    with tempfile.TemporaryDirectory() as tmp:
        for name in files:
            blob = subprocess.run(['git', '-C', ROOT, 'show', f'{base}:{name}'], capture_output=True, check=True).stdout
            with open(os.path.join(tmp, name), 'wb') as f:
                f.write(blob)
        apply(tmp)
        bad = []
        for name in files:
            with open(os.path.join(tmp, name), 'rb') as a, open(os.path.join(ROOT, name), 'rb') as b:
                if a.read() != b.read():
                    bad.append(name)
    if bad:
        sys.exit('Не совпадают с репозиторием: ' + ', '.join(bad))
    print(f'OK: {len(files)} файлов из базы {base} + правки = текущий репозиторий')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--dir')
    g.add_argument('--check', action='store_true')
    a = ap.parse_args()
    if a.check:
        check()
    else:
        print('Изменены:', len(apply(a.dir)), 'файлов')
