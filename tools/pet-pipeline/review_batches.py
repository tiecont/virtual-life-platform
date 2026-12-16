"""Loopback-only batch review. No production imports or writes to prior decisions."""
import fcntl
import hashlib
import json
import re
import runpy
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
BUILD = runpy.run_path(str(TOOLS / 'build-studio-catalog.py'))
LABELS = BUILD['LABELS']
DEFAULT = BUILD['DEFAULT_ROOT'] / 'studio-ready'


class Review:
    def __init__(self, output):
        self.output = output
        raw = (output / 'batch-previews.json').read_bytes()
        self.catalog = json.loads(raw)
        proposals = output / 'review-proposals.json'
        annotations = {}
        if proposals.is_file():
            data = json.loads(proposals.read_text())
            if data['digest'] != hashlib.sha256(raw).hexdigest():
                raise ValueError('Cần cập nhật đề xuất bậc cho danh sách mới.')
            annotations = data['suggestions']
        self.votes = output / 'batch-decisions.json'
        self.legacy = output / 'vision-focus-votes.json'
        self.items = {}
        self.files = {}
        for batch in self.catalog['batches']:
            name = batch['key'] + '.webp'
            file = output / 'batch-previews' / name
            if not file.is_file() or file.resolve().parent != (output / 'batch-previews').resolve():
                raise ValueError(name)
            self.files['/sheets/' + name] = file
            for cell in batch['cells']:
                self.items[cell['id']] = cell.get('previous')
                if annotations:
                    hint = annotations[cell['id']]
                    if hint['rank'] is not None and hint['rank'] not in LABELS:
                        raise ValueError('Bậc đề xuất không hợp lệ.')
                    cell['hint'] = hint
        if len(self.items) != self.catalog['stats']['views']:
            raise ValueError('Tổng vùng xem không khớp.')
        self.trial_files = {}
        unique = output / 'review-unique'
        batch = unique / 'trial.json'
        if batch.is_file() and not unique.is_symlink() and not batch.is_symlink():
            pets = json.loads(batch.read_text())['items']
            if len(pets) != 20 or any(len({p[k] for p in pets}) != 20 for k in ('id','name','code','hdSha256')):
                raise ValueError('Cần đủ 20 Pet riêng biệt.')
            for pet in pets:
                if not re.fullmatch('[0-9a-f]{28}',pet['id']) or max(pet['hdWidth'],pet['hdHeight'])!=1080:
                    raise ValueError('Ảnh Pet HD không hợp lệ.')
                for variant in ('original','hd'):
                    file = unique / (pet['id']+'-'+variant+'.png')
                    if file.is_symlink() or hashlib.sha256(file.read_bytes()).hexdigest()!=pet[variant+'Sha256']:
                        raise ValueError('Ảnh thử nghiệm đã thay đổi.')
                    self.trial_files['/review-unique/'+file.name]=file
            self.trial_files['/review-unique/trial.json']=batch
        trial = output / 'review-ai'
        manifest = trial / 'trial.json'
        if manifest.is_file() and not trial.is_symlink() and not manifest.is_symlink():
            data = json.loads(manifest.read_text())
            if data['digest'] == hashlib.sha256(raw).hexdigest():
                for item in data['items']:
                    key = item['id']
                    if key not in self.items:
                        raise ValueError('Ảnh thử nghiệm nằm ngoài danh sách duyệt.')
                    for variant in ('original', 'hd'):
                        file = trial / f'{key}-{variant}.png'
                        if file.is_symlink() or hashlib.sha256(file.read_bytes()).hexdigest()!=item[variant+'Sha256']:
                            raise ValueError('Ảnh so sánh đã thay đổi.')
                        self.trial_files['/review-ai/' + file.name] = file
                self.trial_files['/review-ai/trial.json'] = manifest
                video = output / 'review-video'
                index = video / 'trial.json'
                if index.is_file() and not index.is_symlink() and not video.is_symlink():
                    shots = json.loads(index.read_text())
                    keys = [(i['id'], i['code']) for i in data['items']]
                    if (shots['digest']==data['digest'] and
                            [(i['id'], i['code']) for i in shots['items']]==keys):
                        for item in shots['items']:
                            for variant in ('close','match'):
                                file = video / (item['id']+'-'+variant+'.png')
                                if file.is_symlink() or hashlib.sha256(file.read_bytes()).hexdigest()!=item[variant]['hash']:
                                    raise ValueError('Ảnh cắt từ video đã thay đổi.')
                                self.trial_files['/review-video/'+file.name] = file
                        self.trial_files['/review-video/trial.json'] = index

    def enlarged(self, path):
        key = path.removeprefix('/review-hd/').removesuffix('.jpg')
        if key not in self.items or path != '/review-hd/' + key + '.jpg':
            return self.output / '.not-found'
        file = self.output / 'review-hd' / (key + '.jpg')
        if file.is_symlink() or file.parent.is_symlink():
            return self.output / '.not-found'
        return file

    def decisions(self, request=None):
        with (self.output / '.catalog.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            saved = json.loads(self.votes.read_text()) if self.votes.exists() else {}
            old = json.loads(self.legacy.read_text()) if self.legacy.exists() else {}
            prior = {k: old[ref] for k, ref in self.items.items() if ref in old}
            if request is None:
                return {**{k: v for k, v in saved.items() if k in self.items}, **prior}
            key, choice, rank = request['id'], request['choice'], request.get('rank', '')
            if key not in self.items or key in prior:
                raise ValueError('Ảnh không có trong lô hoặc đã duyệt ở lượt trước. Hãy tải lại.')
            if request.get('before') != saved.get(key):
                raise ValueError('Lựa chọn đã thay đổi ở tab khác. Hãy tải lại.')
            if choice is None:
                saved.pop(key, None)
            elif choice in ('keep','remake','discard') and (rank == '' or rank in LABELS):
                saved[key] = {'choice': choice, 'rank': rank if choice != 'discard' else ''}
            else:
                raise ValueError('Lựa chọn không hợp lệ.')
            BUILD['write_json'](self.votes, saved)
            return {'vote': saved.get(key)}


class VideoReview(Review):
    """Read the latest atomic manifest, with stable votes across added batches."""

    def __init__(self, output):
        self.output = output
        self.votes = output / 'video-library-decisions.json'
        self.legacy = output / 'batch-decisions.json'
        self.items, self.files = {}, {}
        folder = output / 'review-library'
        path = folder / 'catalog.json'
        self.catalog = {'items': []}
        if not path.is_file() or folder.is_symlink() or path.is_symlink():
            return
        self.catalog = json.loads(path.read_bytes())
        for pet in self.catalog['items']:
            key = pet['id']
            if (not re.fullmatch('[0-9a-f]{28}', key) or key in self.items or
                    pet['rank'] not in LABELS or max(pet['hdWidth'], pet['hdHeight']) != 1080):
                raise ValueError('Dữ liệu Pet HD không hợp lệ.')
            self.items[key] = pet.get('previous')
            for suffix in ('original', 'hd'):
                name = f'{key}-{suffix}.png'
                self.files['/review-library/' + name] = folder / name

    def file(self, url):
        path = self.files.get(url)
        if path and path.is_file() and not path.is_symlink():
            return path
        return self.output / '.not-found'


class LegendReview(VideoReview):
    """Review reference crops and their HD versions with independent, stable votes."""

    def __init__(self, output):
        self.output = output
        self.votes = output / 'legend-review-decisions.json'
        self.legacy = output / 'batch-decisions.json'
        self.items, self.files = {}, {}
        folder = output / 'review-legend'
        enhanced = (folder/'hd.json').is_file()
        path = folder / ('hd.json' if enhanced else 'catalog.json')
        self.catalog = {'items': []}
        if not path.is_file() or folder.is_symlink() or path.is_symlink():
            return
        self.catalog = json.loads(path.read_bytes())
        for item in self.catalog['items']:
            key = item['id']
            if (not re.fullmatch('[0-9a-f]{28}', key) or key in self.items or
                    item['rank'] not in LABELS or item['side'] not in ('left', 'right', 'center') or
                    not 0 <= item['start'] <= 1 - item['span'] or not 0 < item['span'] <= .5):
                raise ValueError('Dữ liệu ảnh tham khảo không hợp lệ.')
            self.items[key] = None
            self.files[f'/review-legend/{key}.jpg'] = folder / f'{key}.jpg'

            if enhanced:
                if (max(item['hdWidth'], item['hdHeight']) != 1080 or
                        (folder/'edits').is_symlink()):
                    raise ValueError('Ảnh HD không hợp lệ.')
                for variant in ('original', 'hd'):
                    name = f'{key}-{variant}.png'
                    self.files['/review-legend/edits/'+name] = folder / 'edits' / name
