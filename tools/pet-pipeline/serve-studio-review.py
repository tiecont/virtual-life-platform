#!/usr/bin/env python3
"""Serve the local Pet Studio review dashboard and persist each decision."""

import argparse
import fcntl
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import runpy
from urllib.parse import unquote, urlsplit


BUILD = runpy.run_path(str(Path(__file__).with_name('build-studio-catalog.py')))
REVIEW_TYPE = 'pet-studio-crop-review'
SELECTED = {'keep', 'remake'}
MAX_BODY = 4 * 1024 * 1024
SOURCE_REVIEW_ROUTE = '/api/pokiwar-web-review'
SOURCE_REVIEW_PAGE = 'pokiwar-web-review.html'
SOURCE_REVIEW_IMAGE = re.compile(r'/pokiwar-web-review-images/[a-z0-9-]+\.webp')


def local_batch(batch):
    # The public review model needs only local image names and decisions.
    rows = []
    for entry in batch['entries']:
        row = {k: entry[k] for k in ('id', 'name', 'series', 'status') if k in entry}
        row['images'] = [{'file': image['file'], 'caption': image.get('caption', '')}
                         for image in entry.get('images', [])
                         if SOURCE_REVIEW_IMAGE.fullmatch('/pokiwar-web-review-images/' + image['file'])]
        rows.append(row)
    return {'batch_id': batch['batch_id'], 'entries': rows}


class ReviewWorkspace:
    def __init__(self, output):
        self.output = output
        self.review_path = output / 'pet-studio-crop-review.json'
        self.approved_path = output / 'pet-studio-approved-catalog.json'
        self.index_path = output / 'index.html'
        self.catalog_stamp = None
        self.focus_files = {}
        self.batches = None
        if (output / 'batch-previews.json').exists():
            module = runpy.run_path(str(Path(__file__).with_name('review_batches.py')))
            self.batches = module['Review'](output)
            self.legend_review = lambda: module['LegendReview'](output)
            self.video_review = lambda: module['VideoReview'](output)

    def recheck(self, request=None):
        queue = {item['id']: item for item in json.loads((self.output / 'vision-recheck.json').read_text())}
        focus = json.loads((self.output / 'vision-focus.json').read_text())
        gallery = (self.output.parent / 'local-gallery').resolve()
        path = self.output / 'vision-focus-votes.json'
        with (self.output / '.catalog.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            votes = json.loads(path.read_text()) if path.exists() else {}
            rows, files = [], {}
            for key, box in focus.items():
                if key not in queue or queue[key]['reason'] == 'compare_with_reviewed':
                    continue
                item = queue[key]
                file = (gallery / item['path']).resolve()
                if not file.is_relative_to(gallery) or file.suffix.lower() not in BUILD['IMAGE_SUFFIXES']:
                    raise ValueError('Tệp không hợp lệ.')
                version = sha256(json.dumps([item['sha256'], box]).encode()).hexdigest()
                url = '/focus/' + version + file.suffix
                files[url] = file
                rows.append({'id': key, 'version': version, 'box': box, 'image': url})
            self.focus_files = files
            if request is not None:
                version = request['version']
                if not any(row['version'] == version for row in rows):
                    raise ValueError('Lô duyệt đã thay đổi.')
                choice = request['choice']
                rank = request.get('rank', '')
                if choice is None:
                    votes.pop(version, None)
                elif choice in ('keep', 'discard', 'remake') and (not rank or rank in BUILD['LABELS']):
                    votes[version] = {'choice': choice, 'rank': rank if choice != 'discard' else ''}
                else:
                    raise ValueError('Lựa chọn không hợp lệ.')
                BUILD['write_json'](path, votes)
            return {'rows': rows, 'votes': votes, 'labels': BUILD['LABELS']}

    def catalog(self):
        stamp = self.index_path.stat().st_mtime_ns
        if stamp != self.catalog_stamp:
            text = self.index_path.read_text()
            match = re.search(r'<script type="application/json" id="catalog">(.*?)</script>', text, re.S)
            if not match:
                raise ValueError('Chưa có dashboard Pet Studio. Hãy xuất catalog Vision trước.')
            data = json.loads(match[1])
            if data.get('mode') != 'vision':
                raise ValueError('Dashboard hiện tại cần dùng dữ liệu Vision.')
            self.data = data
            self.queue = {crop['path']: crop for crop in data['sourceQueue']}
            paths = {crop[key] for crop in self.queue.values() for key in ('path', 'thumbnail')}
            paths.update(path for pet in data['pets'] for path in pet['stages'] if path)
            paths.update(('index.html', 'master-catalog.json', 'image-inventory.json',
                          self.review_path.name, self.approved_path.name, SOURCE_REVIEW_PAGE))
            self.assets = {
                '/' + path.removeprefix('../'): self.output / path for path in paths
            }
            self.assets['/'] = self.index_path
            self.catalog_stamp = stamp
        return self.data

    def prepare(self, incoming, *, strict):
        return BUILD['prepare_vision_review'](incoming, self.data['sourceQueue'], self.data['pets'], strict=strict)

    def source_review(self, request=None):
        batch = json.loads((self.output / 'pokiwar-web-review.json').read_text())
        path = self.output / 'pokiwar-web-review-decisions.json'
        with (self.output / '.pokiwar-web-review.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            saved = json.loads(path.read_text()) if path.exists() else {}
            if saved.get('batch_id') != batch['batch_id']:
                saved = {'batch_id': batch['batch_id'], 'decisions': {}}
            if request is not None:
                item_id, choice = request['id'], request['choice']
                if request.get('batch_id') != batch['batch_id'] or not any(
                    row['id'] == item_id for row in batch['entries']
                ):
                    raise ValueError('Mục duyệt đã đổi. Hãy tải lại lô.')
                if choice is None:
                    saved['decisions'].pop(item_id, None)
                elif choice in ('keep', 'discard'):
                    saved['decisions'][item_id] = choice
                else:
                    raise ValueError('Lựa chọn không hợp lệ.')
                BUILD['write_json'](path, saved)
        return {'batch': local_batch(batch), 'decisions': saved['decisions']}

    def slot(self, path):
        crop = self.queue[path]
        return crop['pet_id'], crop['stage']

    def update(self, request=None):
        with (self.output / '.catalog.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            self.catalog()
            has_review = self.review_path.exists()
            saved = (json.loads(self.review_path.read_text()) if has_review else
                     {'type': REVIEW_TYPE, 'schema_version': 2, 'decisions': [], 'ranks': {}})
            review, approved = self.prepare(saved, strict=False)
            details = {}
            if request is not None:
                details = self.apply(review, request)
                review, approved = self.prepare(review, strict=True)
                BUILD['write_json'](self.review_path, review)
            needs_export = (not self.approved_path.exists() or
                            (has_review and self.approved_path.stat().st_mtime_ns < self.review_path.stat().st_mtime_ns))
            if request is not None or needs_export:
                BUILD['write_json'](self.approved_path, approved)
            return {'review': review, **details}

    def apply(self, review, request):
        operation = request.get('op')
        decisions = {row['path']: row for row in review['decisions']}
        ranks = review['ranks']
        details = {}
        if operation == 'decision':
            path = request.get('path')
            crop = self.queue.get(path)
            choice = request.get('choice')
            if not crop or request.get('version') != crop['version']:
                raise ValueError('Ảnh đã đổi phiên bản. Hãy làm mới catalog.')
            if choice is None:
                decisions.pop(path, None)
            else:
                if choice not in ('keep', 'remake', 'discard'):
                    raise ValueError('Lựa chọn không hợp lệ.')
                if choice in SELECTED:
                    slot = self.slot(path)
                    decisions = {key: row for key, row in decisions.items()
                                 if row['choice'] not in SELECTED or self.slot(key) != slot}
                decisions[path] = {'path': path, 'choice': choice, 'version': crop['version']}
                if choice == 'remake':
                    decisions[path]['remake_note'] = request.get('remake_note', '')
        elif operation == 'rank':
            pet_id, rank = request.get('pet_id'), request.get('rank')
            if not isinstance(pet_id, str) or not isinstance(rank, str):
                raise ValueError('Mã Pet hoặc bậc không hợp lệ.')
            ranks[pet_id] = rank
        elif operation == 'import':
            incoming, _ = self.prepare(request['review'], strict=True)
            occupied = {self.slot(row['path']) for row in decisions.values() if row['choice'] in SELECTED}
            start = len(decisions)
            start_ranks = len(ranks)
            for row in incoming['decisions']:
                path = row['path']
                if path in decisions or (row['choice'] in SELECTED and self.slot(path) in occupied):
                    continue
                decisions[path] = row
                if row['choice'] in SELECTED:
                    occupied.add(self.slot(path))
            for pet_id, rank in incoming['ranks'].items():
                ranks.setdefault(pet_id, rank)
            details = {'added': len(decisions) - start, 'added_ranks': len(ranks) - start_ranks}
        else:
            raise ValueError('Thao tác lượt duyệt không hợp lệ.')
        review['decisions'] = list(decisions.values())
        return details


class ReviewHandler(SimpleHTTPRequestHandler):
    def allowed_host(self):
        if self.headers.get('Host') == self.server.host_header:
            return True
        self.send_error(403)
        return False

    @property
    def request_path(self):
        return unquote(urlsplit(self.path).path)

    def translate_path(self, path):
        workspace = self.server.workspace
        request_path = self.request_path
        if request_path.startswith('/review-legend/') and workspace.batches:
            return str(workspace.legend_review().file(request_path))
        if request_path in ('/recheck/library', '/recheck/legend') and workspace.batches:
            return str(Path(__file__).with_name('review-library.html'))
        if request_path.startswith('/review-library/') and workspace.batches:
            return str(workspace.video_review().file(request_path))
        if request_path in ('/recheck/ai','/recheck/video','/recheck/unique') and workspace.batches:
            return str(Path(__file__).with_name('review-ai.html'))
        if request_path.startswith(('/review-ai/','/review-video/','/review-unique/')) and workspace.batches:
            return str(workspace.batches.trial_files.get(request_path, workspace.output / '.not-found'))
        if request_path == '/recheck':
            page = 'review-batches.html' if workspace.batches else 'vision-recheck.html'
            return str(Path(__file__).with_name(page))
        if request_path.startswith('/sheets/') and workspace.batches:
            return str(workspace.batches.files.get(request_path, workspace.output / '.not-found'))
        if request_path.startswith('/review-hd/') and workspace.batches:
            return str(workspace.batches.enlarged(request_path))
        if request_path.startswith('/focus/'):
            return str(workspace.focus_files.get(request_path, workspace.output / '.not-found'))
        if SOURCE_REVIEW_IMAGE.fullmatch(request_path):
            name = Path(request_path).name
            asset = workspace.output.parent / 'library' / 'original' / 'assets' / ('web-' + name)
            if asset.is_file() and not asset.is_symlink():
                return str(asset)
            return str(workspace.output / request_path.removeprefix('/'))
        workspace.catalog()
        return str(workspace.assets.get(request_path or '/', workspace.output / '.not-found'))

    def send_json(self, status, result):
        body = json.dumps(result, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_HEAD(self):
        if self.allowed_host():
            super().do_HEAD()

    def do_GET(self):
        if not self.allowed_host():
            return
        batches = self.server.workspace.batches
        if self.request_path in ('/api/library', '/api/legend') and batches:
            workspace = self.server.workspace
            library = workspace.legend_review() if self.request_path == '/api/legend' else workspace.video_review()
            return self.send_json(200, {**library.catalog, 'votes': library.decisions(), 'labels': BUILD['LABELS']})
        if self.request_path == '/api/batches' and batches:
            return self.send_json(200, {**batches.catalog, 'votes': batches.decisions(), 'labels': BUILD['LABELS']})
        if self.request_path in ('/api/review', SOURCE_REVIEW_ROUTE, '/api/recheck'):
            try:
                workspace = self.server.workspace
                load = workspace.source_review if self.request_path == SOURCE_REVIEW_ROUTE else workspace.update
                if self.request_path == '/api/recheck':
                    load = workspace.recheck
                self.send_json(200, load())
            except (OSError, ValueError, KeyError, TypeError) as error:
                self.send_json(500, {'error': str(error)})
        else:
            super().do_GET()

    def do_POST(self):
        if not self.allowed_host():
            return
        if self.request_path not in ('/api/review', SOURCE_REVIEW_ROUTE, '/api/recheck', '/api/vote', '/api/library-vote', '/api/legend-vote'):
            self.send_error(404)
            return
        if self.headers.get('Origin') != f'http://{self.server.host_header}':
            self.send_error(403)
            return
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= MAX_BODY or self.headers.get_content_type() != 'application/json':
                raise ValueError('Yêu cầu lưu lượt duyệt không hợp lệ.')
            request = json.loads(self.rfile.read(size))
            if not isinstance(request, dict):
                raise ValueError('Yêu cầu lưu lượt duyệt không hợp lệ.')
            workspace = self.server.workspace
            update = workspace.source_review if self.request_path == SOURCE_REVIEW_ROUTE else workspace.update
            if self.request_path == '/api/recheck':
                update = workspace.recheck
            if self.request_path in ('/api/vote', '/api/library-vote', '/api/legend-vote'):
                if not workspace.batches:
                    return self.send_error(404)
                if self.request_path == '/api/legend-vote':
                    update = workspace.legend_review().decisions
                elif self.request_path == '/api/library-vote':
                    update = workspace.video_review().decisions
                else:
                    update = workspace.batches.decisions
            result = update(request)
        except (ValueError, KeyError, TypeError) as error:
            self.send_json(400, {'error': str(error)})
        except OSError as error:
            self.send_json(500, {'error': str(error)})
        else:
            self.send_json(200, result)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=BUILD['DEFAULT_ROOT'] / 'studio-ready')
    parser.add_argument('--port', type=int, default=3438)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('--port must be between 1 and 65535')
    workspace = ReviewWorkspace(args.output.resolve())
    workspace.update()
    with ThreadingHTTPServer(('127.0.0.1', args.port), ReviewHandler) as server:
        server.workspace = workspace
        server.host_header = f'127.0.0.1:{args.port}'
        print(f'Pet Studio: http://{server.host_header}/', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    main()
