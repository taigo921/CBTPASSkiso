"""CATO公開問題の学習データを生成する。python3 scripts/build_cato_questions.py"""

import json
from pathlib import Path
from string import ascii_uppercase

from cato_questions_data import LESSONS, PAPER

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data' / 'cato-public.json'
IMAGE_NOTE = '問題文・選択肢・図は公式PDFで表示します（著作権の都合でアプリ内には載せていないため、通信が必要です）。'
ANSWER_LOCATION_NOTE = '正答がページの右下に載っているので、先に解いてから見てください。'
ANSWER_FRAME_NOTE = '選択肢の青い枠が正答なので、枠を気にせず自分で考えてから答えてください。'


def numbers(single_count, linked_counts):
    singles = [f'{number:02}' for number in range(1, single_count + 1)]
    linked = [
        f'{number:02}-{part}'
        for number, count in enumerate(linked_counts, single_count + 1)
        for part in range(1, count + 1)
    ]
    return singles + linked


def build_questions():
    years = {
        '2010': (80, numbers(46, [2] * 9 + [4] * 4)),
        '2009': (44, numbers(34, [2] * 3 + [4])),
        '2007': (64, numbers(40, [2, 2, 4, 4, 2, 2, 4, 4])),
    }
    expected = []
    for year, (count, display_numbers) in years.items():
        assert len(display_numbers) == count, year
        expected.extend(f'{year}-{number}' for number in display_numbers)
    assert len(PAPER) == len(expected) == 188
    assert [key for key, *_ in PAPER] == expected
    assert set(LESSONS) == set(expected)

    questions = []
    for index, (key, page, category, choice_count, answer) in enumerate(PAPER):
        year, display_no = key.split('-', 1)
        year_start = sum(count for earlier, (count, _) in years.items() if earlier > year)
        # 各PDFは先頭から1ページに2問ずつ掲載。
        assert page == (index - year_start) // 2 + 1, key
        assert category, key

        lesson = LESSONS[key]
        if isinstance(lesson, str):
            assert lesson in expected[:index], key
            lesson = LESSONS[lesson]
            assert isinstance(lesson, tuple), key
        subject, theme, intro, *notes = lesson
        assert subject and 1 <= len(theme) <= 20 and intro, key
        assert 5 <= choice_count <= 11 and len(notes) == choice_count, key

        labels = ascii_uppercase[:choice_count]
        assert len(answer) == 1 and answer in labels, key
        choices = {label: f'選択肢 {label}' for label in labels}
        explanation = [
            {'mark': '○' if label == answer else '✗', 'labels': label, 'text': note}
            for label, note in zip(labels, notes)
        ]
        assert [entry['labels'] for entry in explanation if entry['mark'] == '○'] == [answer], key
        assert [entry['labels'] for entry in explanation] == list(choices), key
        assert all(entry['text'].strip() for entry in explanation), key

        kind = '問題' if year == '2007' else '例題'
        question_no = display_no.lstrip('0')
        questions.append({
            'uid': f'ANS6-{key}',
            'display_no': display_no,
            'section': f'{year}年度 公開問題',
            'category': category,
            'subject': subject,
            'guide_ref': '',
            'has_image': True,
            'official_pdf': f'https://www.cato.or.jp/pdf/cbt_shigaku{year}.pdf#page={page}',
            'image_note': IMAGE_NOTE + (ANSWER_FRAME_NOTE if year == '2007' else ANSWER_LOCATION_NOTE),
            'source': (
                f'医療系大学間共用試験実施評価機構「{year}共用試験 歯学系CBT公開問題」'
                f'p.{page}（2026年12月29日閲覧）'
            ),
            'question': (
                f'{year}年度 {kind}{question_no}「{theme}」\n'
                f'公式PDFの{page}ページ目にある{kind}{question_no}を読み、答えの記号を選んでください。'
            ),
            'choices': choices,
            'answer': answer,
            'explanation_intro': intro,
            'explanation': explanation,
        })
    assert len({question['uid'] for question in questions}) == 188
    return questions


def main():
    questions = build_questions()
    with OUT.open('w', encoding='utf-8') as stream:
        json.dump(questions, stream, ensure_ascii=False, indent=2)
        stream.write('\n')
    with OUT.open(encoding='utf-8') as stream:
        assert json.load(stream) == questions
    print(f'{len(questions)} questions -> {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
