"""Regression test for the daily reminder target selection (no network)."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent / 'cloud'))
import send_reminders as r  # noqa: E402

today = '2026-12-05'
devices = {
    'd/a1': {'uid': 'a', 'token': 'ta1'}, 'd/a2': {'uid': 'a', 'token': 'ta2'},
    'd/b': {'uid': 'b', 'token': 'tb'}, 'd/c': {'uid': 'c', 'token': 'tc'},
    'd/d': {'uid': 'd', 'token': 'td'}, 'd/e': {'uid': 'e', 'token': 'te'},
    'd/f': {'uid': 'f', 'token': 'tf'}, 'd/x': {'uid': 'x', 'token': 'tx'},
    'd/dup': {'uid': 'b', 'token': 'tb'},
}
statuses = {
    'a': {'date': today, 'active': True, 'done': False, 'restDates': []},      # not finished today
    'b': {'date': today, 'active': True, 'done': True, 'restDates': []},       # finished
    'c': {'date': '2026-12-04', 'active': True, 'done': True, 'restDates': []},  # app not opened today
    'd': {'date': today, 'active': True, 'done': False, 'restDates': [today]},  # day off
    'e': {'date': today, 'active': False, 'done': False, 'restDates': []},     # no route
    'x': {'date': today, 'active': True, 'done': False, 'restDates': []},      # blocked
}
blocked = {'x'}
morning = r.select_targets('morning', devices, statuses, blocked, today)
assert [t for _, t in morning] == ['ta1', 'ta2', 'tb', 'tc', 'td', 'te', 'tf'], morning
evening = r.select_targets('evening', devices, statuses, blocked, today)
assert [t for _, t in evening] == ['ta1', 'ta2', 'tc'], evening
message = r.message_for('evening', 'tok', today)['message']
assert message['token'] == 'tok' and 'notification' not in message and message['data']['tag'] == 'togo-evening-2026-12-05'
assert all(isinstance(v, str) for v in message['data'].values())
assert r.token_is_dead(404, {}) and r.token_is_dead(400, {'error': {'message': 'The registration token is not a valid FCM registration token'}})
assert not r.token_is_dead(500, {'error': 'backend'})
assert r.plain({'arrayValue': {'values': [{'stringValue': today}]}}) == [today]
assert r.plain({'arrayValue': {}}) == []
assert 8 in r.SEND_HOURS['morning'] and 21 in r.SEND_HOURS['evening'] and 13 not in r.SEND_HOURS['morning']
print('PASS reminders: morning to all registered devices, evening only to unfinished routes, blocked/day-off/no-route skipped')
