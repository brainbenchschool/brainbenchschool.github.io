"""Builds assets/i18n.js from the translation sheets tr_hi.py, tr_te.py and tr_ur.py.
Each sheet maps English text (EN) or a page key (KEY) to its translation; UI holds sentences the script writes.
Run: python3 tools/i18n/build_i18n.py   (needs beautifulsoup4). It stops if a string is missing or its markup differs."""
import json, re, sys, importlib.util
from bs4 import BeautifulSoup, NavigableString
import os
D = os.path.dirname(os.path.abspath(__file__)) + '/'
SITE = os.path.normpath(D + '../../') + '/'
s = BeautifulSoup(open(SITE + 'index.html', encoding='utf8').read(), 'html.parser')
en = {}
for el in s.select('[data-i]'): en[el['data-i']] = re.sub(r' data-i-[a-z-]+="[^"]*"', '', ''.join(str(c) for c in el.children).strip())
for el in s.select('[data-ix]'): en[el['data-ix']] = next(c for c in el.children if isinstance(c, NavigableString) and c.strip()).strip()
for a, real in [('alt', 'alt'), ('aria-label', 'aria-label'), ('placeholder', 'placeholder'), ('title', 'title'), ('caption', 'data-caption')]:
    for el in s.select(f'[data-i-{a}]'): en[el[f'data-i-{a}']] = el[real]
# strings that are names, numbers or codes: the English is right in every language
SAME = re.compile(r'^(Ahmedi Umaima Imtiyaz|Mubasshira Aymen|Umme Aiman|Ahmed Ayesha Imtiyaz|Mohammed Quizer Danish|Mohammed Imtiyaz Ahmed|Brainbench|LKG|UKG|VI – X|SSC 2024–25|WhatsApp)(, \d+)?$')
tags = lambda h: sorted(re.findall(r'<(sup|a|mark-hl|br|small|b|em|i|span)\b', h))
out, ok = {}, True
for lang in ('hi', 'te', 'ur'):
    spec = importlib.util.spec_from_file_location('tr_' + lang, D + f'tr_{lang}.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    t, used = {}, set()
    for k, e in en.items():
        if k in m.KEY: t[k] = m.KEY[k]
        elif e in m.EN: t[k] = m.EN[e]; used.add(e)
        elif SAME.match(e): continue
        else: print(lang, 'MISSING', k, '|', e); ok = False; continue
        if tags(t[k]) != tags(e): print(lang, 'MARKUP', k, tags(e), tags(t[k])); ok = False
    for k in m.KEY:
        if k not in en: print(lang, 'UNKNOWN KEY', k); ok = False
    for e in m.EN:
        if e not in used: print(lang, 'UNUSED', repr(e)); ok = False
    if lang == 'ur':   # numbers keep their order inside right-to-left sentences: 2024–25 must not read 25–2024
        iso = lambda x: re.sub(r'(?<!\u2066)((?:\+91 )?77997 79913|\d{4}–\d{2}|\{yr\})', '\u2066\\1\u2069', x)
        t = {k: iso(v) for k, v in t.items()}
        m.UI = {k: (iso(v) if isinstance(v, str) else v) for k, v in m.UI.items()}
    out[lang] = {'t': t, 'ui': m.UI}
    print(lang, len(t), 'strings')
if not ok: sys.exit('fix the problems above')
js = ('/* Brainbench High School: the page in Hindi, Telugu and Urdu. Built from the translation sheets; the English lives in index.html.\n'
      '   t: text by key (data-i, data-ix, data-i-<attr> in the page). ui: sentences the script writes. */\n'
      'window.BB_I18N = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
open(SITE + 'assets/i18n.js', 'w', encoding='utf8').write(js)
print('wrote', len(js.encode()), 'bytes')
