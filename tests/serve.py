"""Локальный сервер для тестов: отдаёт корень репозитория, а /test_tg.html — из tests/.

Запуск из корня репозитория:  python3 tests/serve.py  (порт 8767)
Страница-имитация Telegram лежит в tests/, чтобы не путаться с игрой, но открывается
по адресу корня — так у неё те же относительные пути и тот же origin, что у игры.
"""
import http.server
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8767


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def translate_path(self, path):
        if path.split('?')[0] == '/test_tg.html':
            return os.path.join(ROOT, 'tests', 'test_tg.html')
        return super().translate_path(path)

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
