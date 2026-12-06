# -*- coding: utf-8 -*-
"""data/atlas-patho-radio.json を組み立てる。

使い方: python3 scripts/build_atlas_questions.py
画像は埋め込まない。日本臨床口腔病理学会「口腔病理基本画像アトラス」の画像URLへのリンク
（image_link）と、解答後に開く該当ページ（atlas_page）だけを持たせる。
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from atlas_questions_data import QUESTIONS, R, P  # noqa: E402

ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'data', 'atlas-patho-radio.json')
LETTERS = 'ABCDE'
ACCESSED = '2026年12月6日'
ATLAS_PREFIX = 'https://www.jsop.or.jp/atlas/'


def main():
    images = json.load(open(os.path.join(HERE, 'atlas_image_map.json'), encoding='utf-8'))
    out = []
    counters = {'XR': 0, 'PA': 0}
    for i, (uid, key, category, question, intro, options) in enumerate(QUESTIONS):
        prefix = uid.split('-')[0]
        counters[prefix] += 1
        assert uid == f'{prefix}-{counters[prefix]:03d}', uid
        assert len(options) == 5 and options[0][1] and not any(o[1] for o in options[1:]), uid
        img = images[key]
        assert img['image'].startswith(ATLAS_PREFIX) and img['page'].startswith(ATLAS_PREFIX), uid
        # 正解の位置を A〜E に散らす（固定の規則なので再生成しても変わらない）
        pos = (i * 3 + 2) % 5
        order = list(options[1:])
        order.insert(pos, options[0])
        choices = {LETTERS[j]: o[0] for j, o in enumerate(order)}
        assert len(set(choices.values())) == 5, uid
        explanation = [{'mark': '○' if o[1] else '✗', 'labels': LETTERS[j], 'text': o[2]}
                       for j, o in enumerate(order)]
        radiology = prefix == 'XR'
        out.append({
            'uid': f'ANS5-{uid}',  # ANSWER①〜④（ANS1-〜ANS4-）と同じ規則で巻を表す
            'display_no': f'{counters[prefix]:03d}',
            'section': '画像演習・放射線' if radiology else '画像演習・病理',
            'category': category,
            'subject': R if radiology else P,
            'guide_ref': '',
            'has_image': True,
            'image_link': img['image'],
            'image_note': '画像は日本臨床口腔病理学会『口腔病理基本画像アトラス』の掲載画像です（著作権の都合でアプリ内には表示せず、リンク先で表示します）。',
            'atlas_page': img['page'],
            'source': (f'日本臨床口腔病理学会 口腔病理基本画像アトラス作製委員会（編）. '
                       f'「{img["title"]}」. 口腔病理基本画像アトラス. {img["page"]}（{ACCESSED}閲覧）'),
            'question': question,
            'choices': choices,
            'answer': LETTERS[pos],
            'explanation_intro': intro,
            'explanation': explanation,
        })
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print(f'{len(out)} questions -> {os.path.relpath(OUT, ROOT)}')


if __name__ == '__main__':
    main()
