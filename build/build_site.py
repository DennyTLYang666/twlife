"""把 repo 的頁面組成一個 APP：複製到 _site，並替每一頁加上同一套外框（標題列、分頁列、搜尋、樣式）。

- 原始頁面不改：applications/ 由 CRM 匯出、exam/ 由考試頁產生程式產生，重新產生後不用再加任何東西。
- 試算清單、文件、商品、考試的搜尋資料，都從各頁自己的內容讀出來，不另外維護一份。
- 讀不到預期的內容就停止，不會部署出缺東西的網站。

用法：python build/build_site.py        → 產生 _site/
      python build/build_site.py --serve → 產生後在 http://127.0.0.1:8794/ 預覽（雙擊 preview.bat 也是這個）
只用 Python 內建模組。
"""
import functools
import hashlib
import html
import http.server
import json
import re
import shutil
import socket
import sys
import unicodedata
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / '_site'
HERE = Path(__file__).resolve().parent
NAME = '保險工作台'
COPY = ['index.html', 'calc', 'applications', 'exam', 'product', 'utils', 'app']
SKIP = {'.py', '.md'}

GROUPS = ['保險', '貸款', '買賣與出租', '稅務', '存錢與投資']
# 工具放哪一組；沒列到的照來源的分類放
GROUP_OF = {'house:gap': '保險', 'house:irr': '保險', 'biz:irr': '保險', 'house:grow': '存錢與投資',
            'house:loan': '貸款', 'house:afford': '貸款', 'house:prepay': '貸款'}
GROUP_DEFAULT = {'re': '買賣與出租', 'ta': '稅務', 'in': '保險', 'finance': '存錢與投資', 'loans': '貸款',
                 'realestate': '買賣與出租', 'insurance': '保險', 'tax': '稅務'}
HOUSE, BIZ, RATE = 'utils/房保工具箱', 'utils/business-toolkit/', 'utils/interest_calc/'
SUGGEST = [(RATE, '保單利率試算', '單利、複利 IRR、回本年度'), (HOUSE + '#gap', '保障缺口', '身故保障需求與年繳保費預算'),
           ('applications/', '文件目錄', '要保、契約變更、授權書'), ('product/twlife_product', '商品搜尋', '依幣別、需求、年齡找商品'), ('applications/#type=契約變更書', '契約變更', '變更申請書表單'),
           ('exam/', '考試複習', '條文、閃卡、情境題')]
TABS = [('home', '', '首頁', 'home'), ('docs', 'applications/', '文件', 'doc'), ('prod', 'product/twlife_product', '商品', 'shield'),
        ('calc', 'calc/', '試算', 'calc'), ('exam', 'exam/', '考試', 'book')]
ICONS = {
    'home': '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
    'doc': '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
    'shield': '<path d="M12 3 5 6v5c0 4.500 2.900 8 7 10 4.100-2 7-5.500 7-10V6zM9 12l2 2 4-4"/>',
    'calc': '<path d="M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>',
    'book': '<path d="M12 6c-2-1.500-4.500-2-8-2v14c3.500 0 6 .5 8 2 2-1.500 4.500-2 8-2V4c-3.500 0-6 .5-8 2zM12 6v14"/>',
    'search': '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',
    'pin': '<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6"/>',
    'back': '<path d="m14.500 5-7 7 7 7"/>',
    'up': '<path d="M12 19V6M6 11.500l6-6 6 6"/>',
    'x': '<path d="m6 6 12 12M18 6 6 18"/>',
    'sliders': '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
}
esc = functools.partial(html.escape, quote=True)


def norm(s):
    """和 app.js 的 norm 相同；先算好，手機搜尋時不用再算一次"""
    return unicodedata.normalize('NFKC', s).lower().replace('臺', '台')


def need(ok, msg):
    if not ok:
        sys.exit(f'::error::{msg}')


def read(rel):
    return (ROOT / rel).read_text(encoding='utf-8-sig')


# ---------- 從各頁讀出資料 ----------
def tools():
    out = [{'key': 'rate:', 'url': RATE, 'name': '保單利率試算', 'desc': '套商品範本，算單利、複利 IRR、回本年度', 'group': '保險'}]
    house = re.findall(r"\{id:'(\w+)'[^\n]*?g:'(\w+)',ic:'[^']+',n:'([^']+)',d:'([^']+)'", read('utils/房保工具箱.html'))
    biz = re.findall(r"\{id:'(\w+)',cat:'(\w+)',name:'([^']+)',desc:'([^']+)'", read('utils/business-toolkit/app.js'))
    need(len(house) >= 10, f'房保工具箱只讀到 {len(house)} 個工具，格式可能改了')
    need(len(biz) >= 10, f'業務工具箱只讀到 {len(biz)} 個工具，格式可能改了')
    for kind, base, rows in (('house', HOUSE, house), ('biz', BIZ, biz)):
        for tid, cat, name, desc in rows:
            key = f'{kind}:{tid}'
            out.append({'key': key, 'url': f'{base}#{tid}', 'name': name, 'desc': desc, 'group': GROUP_OF.get(key) or GROUP_DEFAULT.get(cat, GROUPS[-1])})
    return out


def documents():
    m = re.search(r'var DATA = (\{.*?\});\s*\n', read('applications/index.html'), re.S)
    need(m, 'applications/index.html 找不到文件清單')
    rows = []
    for d in json.loads(m[1])['docs']:
        sub = '・'.join(x for x in [d['type'], d.get('version', '')] if x)
        for f in d.get('files', []):
            rows.append(['docs', d['name'], sub, 'applications/' + f['path'], ' '.join(d.get('tags', []))])
        if d.get('link'):
            rows.append(['docs', d['name'], sub + '・官方表單', d['link'], ' '.join(d.get('tags', []))])
    return rows


def products():
    m = re.search(r'const P = (\[.*?\n\]);', read('product/twlife_product.html'), re.S)
    need(m, '商品頁找不到商品清單')
    rows = json.loads(m[1])
    need(len(rows) >= 50, f'商品只讀到 {len(rows)} 項')
    return [['prod', p['name'], '・'.join([p['cat'], p['cur'], *p['goals']]), 'product/twlife_product#q=' + p['name'], f"{p['fit']} {p['watch']} {p['id']}"] for p in rows]


def exams():
    page = read('exam/index.html')
    subj = {name: d for d, name in re.findall(r'<a class="ch" href="(\w+)/index\.html"><h3>([^<]+)</h3>', page)}
    m = re.search(r'<script id="idx" type="application/json">(.*?)</script>', page, re.S)
    need(subj and m, '考試首頁找不到科目或搜尋資料')
    rows, chapters, seen = [], [], set()
    for sub, file, ch, _type, title, text, anchor in json.loads(m[1]):
        need(sub in subj and (ROOT / 'exam' / subj[sub] / file).is_file(), f'考試搜尋資料指到不存在的檔案：{sub}/{file}')
        url = f'exam/{subj[sub]}/{file[:-5]}'
        if url not in seen:
            seen.add(url)
            chapters.append(['exam', ch, sub, url, ''])
        rows.append(['exam', title, f'{sub}・{ch}', f'{url}#{anchor}', text])
    return {d: n for n, d in subj.items()}, chapters, rows


# ---------- 外框 ----------
def svg(i):
    return f'<svg class="app-ic" aria-hidden="true"><use href="#i-{i}"/></svg>'


def describe(rel, text, subjects, titles):
    """這一頁：種類、在哪個分頁、標題、上一層、是不是分頁首頁、副標"""
    path = re.sub(r'(^|/)index\.html$', r'\1', rel).removesuffix('.html')
    m = re.search(r'<title>([^<]*)</title>', text)
    title = html.unescape(m[1]).strip() if m else path
    fixed = {'': ('home', 'home', NAME, None, True, ''), 'calc/': ('calc', 'calc', '試算', None, True, ''),
             'applications/': ('docs', 'docs', '文件', None, True, ''), 'product/twlife_product': ('prod', 'prod', '商品', None, True, ''),
             'exam/': ('exam', 'exam', '考試', None, True, ''), RATE: ('rate', 'calc', '保單利率試算', 'calc/', False, '試算'),
             HOUSE: ('house', 'calc', '試算', 'calc/', False, '試算'), BIZ: ('biz', 'calc', '試算', 'calc/', False, '試算')}
    if path in fixed:
        return path, fixed[path]
    top = path.split('/')
    if top[0] == 'exam' and len(top) == 3 and top[1] in subjects:
        s = subjects[top[1]]
        return path, (('examsub', 'exam', s, 'exam/', False, '考試') if not top[2] else ('examch', 'exam', title, f'exam/{top[1]}/', False, s))
    tab = {'applications': 'docs', 'product': 'prod', 'utils': 'calc', 'exam': 'exam'}.get(top[0], 'home')
    return path, ('page', tab, title, next(t[1] for t in TABS if t[0] == tab), False, '')


def wrap(rel, text, info, extra=''):
    kind, tab, title, parent, root, sub = info
    up = '../' * rel.count('/')
    here = up or './'
    attrs = f' data-app="{kind}" data-app-title="{esc(title)}" data-app-sub="{esc(sub)}"' + (' data-app-root="1"' if root else '')
    head = (f'<link rel="manifest" href="{up}app/manifest.webmanifest"><meta name="theme-color" content="#ffffff">'
            f'<link rel="icon" href="{up}app/icon-192.png"><link rel="apple-touch-icon" href="{up}app/icon-180.png">'
            f'<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="{NAME}">'
            f'<link rel="stylesheet" href="{up}app/app.css">{extra}<script src="{up}app/app.js"></script>\n')
    if 'name="robots"' not in text:
        head = '<meta name="robots" content="noindex">' + head
    back = f'<a class="app-btn" id="app-back" href="{here}{esc(parent)}" aria-label="返回">{svg("back")}</a>' if not root else ''
    cur = ' aria-current="page"'
    tabs = ''.join(f'<a href="{here + u}"{cur if k == tab else ""}><span>{svg(i)}</span>{n}</a>' for k, u, n, i in TABS)
    symbols = ''.join(f'<symbol id="i-{k}" viewBox="0 0 24 24">{v}</symbol>' for k, v in ICONS.items())
    frame = (f'<svg width="0" height="0" style="position:absolute" aria-hidden="true">{symbols}</svg>'
             f'<div class="app-bar" role="banner">{back}<div id="app-title">{esc(title)}</div><span id="app-pin-slot"></span>'
             f'<button type="button" class="app-btn" data-app-search aria-label="搜尋全部內容" title="搜尋（按 /）">{svg("search")}</button></div>'
             f'<div class="app-tabs" role="navigation" aria-label="主選單"><div class="app-brand"><img src="{up}app/icon-192.png" alt="" width="36" height="36"><b>{NAME}</b></div>{tabs}</div>'
             f'<button type="button" id="app-up" aria-label="回到頂部" title="回到頂部">{svg("up")}</button><div id="app-toast" role="status"></div>'
             f'<dialog id="app-search" aria-label="搜尋全部內容"><div class="app-search-top"><div><label class="app-find">{svg("search")}'
             f'<input id="app-q" type="search" placeholder="搜尋試算、文件、商品、考試" aria-label="關鍵字" autocomplete="off"></label>'
             f'<button type="button" class="app-btn" id="app-search-x" aria-label="關閉搜尋">{svg("x")}</button></div>'
             f'<div class="app-chips" id="app-scopes"></div></div><div id="app-results" aria-live="polite"></div></dialog>')
    text = re.sub(r'<meta\s+charset="[^"]*"\s*/?>', '<meta charset="utf-8">', text, count=1, flags=re.I)   # 業務工具箱曾寫成 utf-utf-8，整頁變亂碼
    text = re.sub(r'<link[^>]+fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*', '', text)                        # 統一用系統字型，離線也一樣
    if 'viewport-fit' not in text:
        text = re.sub(r'(<meta\s+name="viewport"\s+content="[^"]*)"', r'\1, viewport-fit=cover"', text, count=1)
    text, a = re.subn(r'<html\b', '<html' + attrs, text, count=1)
    i = text.find('</head>')
    b = re.search(r'<body[^>]*>', text)
    need(a and i > 0 and b, f'{rel} 沒有完整的 html／head／body')
    return text[:i] + head + text[i:b.end()] + frame + text[b.end():]


FACE = {'applications': ('docs', 'doc'), 'product': ('prod', 'shield'), 'exam': ('exam', 'book')}


def tile(url, title, sub):
    k, i = FACE.get(url.split('/')[0], ('calc', 'calc'))
    return (f'<a class="app-row" href="./{esc(url)}" data-url="{esc(url)}"><span class="app-face" data-k="{k}">{svg(i)}</span>'
            f'<span class="app-row-t">{esc(title)}</span><span class="app-row-s">{esc(sub)}</span></a>')


def tidy(rel, text):
    """部署時的小修：直接開原始檔的提示拿掉；各頁的表情符號拿掉（圖示由外框統一）、慢的地方改成用到才做"""
    text = re.sub(r'<!--RAW-->.*?<!--/RAW-->\n?', '', text, flags=re.S)
    if rel.startswith('applications/'):
        text = re.sub('[📁📎🔗📄] ', '', text)
    if rel.startswith('product/'):
        text = text.replace('<div class="watch">⚠ ', '<div class="watch"><b>注意：</b>')
    if rel.startswith('exam/'):
        text = re.sub('🎧 ?', '', text)
        # 考試首頁一打開就整理全部條文，改成第一次搜尋才做
        text, n = re.subn(r'const pre=(IDX\.map\(.*\));\n', r'let preRows;const pre={[Symbol.iterator]:()=>(preRows=preRows||\1)[Symbol.iterator]()};\n', text)
        if rel == 'exam/index.html' and not n:
            print('::warning::考試首頁的搜尋寫法改了，開頁會比較慢（build_site.py 的 tidy 要跟著改）')
    if rel == BIZ + 'index.html':
        text = re.sub(r'<script[^>]+src="(https://[^"]+xlsx[^"]+)"[^>]*></script>', r'<meta name="app-xlsx" content="\1">', text)   # 900KB，按匯出才載
    return text


def row(url, title, sub, up, data=''):
    return f'<a class="app-row" href="{up}{esc(url)}"{data}><span class="app-row-t">{esc(title)}</span><span class="app-row-s">{esc(sub)}</span></a>'


def copy_all():
    keep = set()
    for name in COPY:
        src = ROOT / name
        for f in ([src] if src.is_file() else sorted(p for p in src.rglob('*') if p.is_file())):
            rel = f.relative_to(ROOT)
            if f.suffix in SKIP or 'tests' in rel.parts or '__pycache__' in rel.parts:
                continue
            dst = OUT / rel
            keep.add(dst)
            if f.suffix != '.html' and dst.is_file() and dst.stat().st_size == f.stat().st_size and int(dst.stat().st_mtime) == int(f.stat().st_mtime):
                continue
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, dst)
    for f in [p for p in OUT.rglob('*') if p.is_file() and p not in keep]:
        f.unlink()


def build():
    OUT.mkdir(exist_ok=True)
    copy_all()
    T, docs, prods, (subjects, chapters, exam_rows) = tools(), documents(), products(), exams()
    small = [['calc', t['name'], t['group'] + '・' + t['desc'], t['url'], ''] for t in T] + docs + prods + chapters
    dump = functools.partial(json.dumps, ensure_ascii=False, separators=(',', ':'))
    for r in small + exam_rows:
        r[4] = norm(f'{r[1]} {r[2]} {r[4]}')
    (OUT / 'app/search.json').write_text(dump(small), encoding='utf-8')
    (OUT / 'app/search-exam.json').write_text(dump(exam_rows), encoding='utf-8')
    names = dump({t['key']: t['name'] for t in T}).replace('</', '<\\/')

    pages = sorted(OUT.rglob('*.html'))
    for p in pages:
        rel = p.relative_to(OUT).as_posix()
        text = p.read_text(encoding='utf-8-sig')
        need('<title>拜訪地圖' not in text, f'{rel} 是拜訪地圖，應該放在 schedule repo，停止建置')
        text = tidy(rel, text)
        _path, info = describe(rel, text, subjects, None)
        if info[0] == 'home':
            text = text.replace('<!--SUGGEST-->', ''.join(tile(*x) for x in SUGGEST))
            text = text.replace('<!--STAT-->', f'試算 <b>{len(T)}</b> 項、文件 <b>{len(docs)}</b> 份、商品 <b>{len(prods)}</b> 項、考試 <b>{len(subjects)}</b> 科')
        if info[0] == 'exam':   # 考試首頁重新產生後，搜尋結果會連到「人身保險/」這種不存在的資料夾，換成實際資料夾
            text = text.replace('encodeURI(e.sub)', dump({n: d for d, n in subjects.items()}) + '[e.sub]')
        if info[0] == 'calc':
            text = text.replace('<!--GROUPS-->', ''.join(f'<button type="button" class="app-chip" data-g="{g}" aria-pressed="false">{g}</button>' for g in GROUPS))
            text = text.replace('<!--TOOLS-->', ''.join(
                f'<div class="calc-sec" data-g="{g}"><h2 class="app-h">{g}</h2><div class="app-list app-two">'
                + ''.join(row(t['url'], t['name'], t['desc'], '../') for t in T if t['group'] == g) + '</div></div>' for g in GROUPS))
        p.write_text(wrap(rel, text, info, f'<script>window.APP_TOOLS={names}</script>' if info[0] in ('house', 'biz') else ''), encoding='utf-8', newline='\n')

    p = OUT / BIZ / 'app.js'
    p.write_text(re.sub('[↺▣⇄↗♡☆★] ', '', p.read_text(encoding='utf-8-sig')), encoding='utf-8', newline='\n')

    # 離線：版本＝全部內容（語音除外）的雜湊，內容有變就換一份快取
    h = hashlib.sha256()
    for f in sorted(p for p in OUT.rglob('*') if p.is_file() and p.suffix != '.mp3' and p.name != 'sw.js'):
        h.update(f.relative_to(OUT).as_posix().encode() + f.read_bytes())
    pre = ['', 'calc/', 'applications/', 'product/twlife_product.html', 'exam/', RATE, BIZ, HOUSE + '.html', 'app/app.css', 'app/app.js', 'app/search.json', 'app/icon-192.png', 'app/manifest.webmanifest']
    for q in [x for x in pre if x == '' or x.endswith(('/', '.html'))]:     # 這些頁面自己的程式與樣式也要存，不然離線開得了卻不能算
        f = OUT / q if q.endswith('.html') else OUT / q / 'index.html'
        for a in re.findall(r'<(?:script|link)\b[^>]*?(?:src|href)="([^":?#]+\.(?:js|css))"', f.read_text(encoding='utf-8')):
            rel = (f.parent / a).resolve().relative_to(OUT.resolve()).as_posix()
            if rel not in pre:
                pre.append(rel)
    later = ['app/search-exam.json'] + [p.relative_to(OUT).as_posix() for p in pages if p.relative_to(OUT).parts[0] == 'exam' and p.relative_to(OUT).as_posix() != 'exam/index.html']
    sw = (HERE / 'sw.js').read_text(encoding='utf-8').replace('__VER__', h.hexdigest()[:12]).replace('__PRE__', dump(pre)).replace('__LATER__', dump(later))
    (OUT / 'sw.js').write_text(sw, encoding='utf-8', newline='\n')

    # 檢查外框與清單裡的連結都指到存在的檔案
    for u in [t[1] for t in TABS] + [s[0] for s in SUGGEST] + [r[3] for r in small + exam_rows]:
        if re.match(r'https?:', u):
            continue
        q = u.split('#')[0]
        f = OUT / q
        need(f.is_file() or (f / 'index.html').is_file() or (OUT / (q + '.html')).is_file(), f'連結指到不存在的頁面：{u}')
    print(f'完成：{len(pages)} 頁、試算 {len(T)}、文件 {len(docs)}、商品 {len(prods)}、考試 {len(exam_rows)} 筆 → {OUT}')


class Preview(http.server.SimpleHTTPRequestHandler):
    """預覽：和 Cloudflare 一樣，網址沒有 .html 也找得到"""
    def translate_path(self, path):
        p = super().translate_path(path)
        return p + '.html' if not Path(p).exists() and Path(p + '.html').is_file() else p

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    build()
    if '--serve' in sys.argv:
        url = 'http://127.0.0.1:8794/'
        with socket.socket() as c:
            running = c.connect_ex(('127.0.0.1', 8794)) == 0
        if '--no-open' not in sys.argv:
            webbrowser.open(url)
        if running:
            print('預覽已經開著，內容已更新：' + url)
        else:
            print('預覽：' + url + '（關掉這個視窗就停止）', flush=True)
            http.server.ThreadingHTTPServer(('127.0.0.1', 8794), functools.partial(Preview, directory=str(OUT))).serve_forever()
