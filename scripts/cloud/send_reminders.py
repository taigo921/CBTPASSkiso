"""Send the daily toGO reminders through Firebase Cloud Messaging.

Run by .github/workflows/push-reminders.yml with a short-lived gcloud token
(no key file).  morning: every registered device.  evening: devices whose
owner has an active study route and has not finished today's required set.
"""
import argparse
import datetime
import json
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

PROJECT = 'cbtpass-a680e'
FIRESTORE = f'https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents/'
FCM = f'https://fcm.googleapis.com/v1/projects/{PROJECT}/messages:send'
APP_URL = 'https://taigo921.github.io/CBTPASSkiso/'
JST = datetime.timezone(datetime.timedelta(hours=9))
MESSAGES = {
    'morning': ('toGO', 'おはよう☀️ 今日のノルマもコツコツいこう！'),
    'evening': ('toGO', '今日のノルマがまだ終わってないよ📚 寝る前にもうひと頑張り！'),
}
# GitHub's scheduler can start late.  A morning reminder at noon would be noise.
SEND_HOURS = {'morning': range(6, 12), 'evening': range(19, 24)}


def plain(value):
    """Convert one Firestore REST value to a Python value."""
    if 'stringValue' in value:
        return value['stringValue']
    if 'booleanValue' in value:
        return value['booleanValue']
    if 'integerValue' in value:
        return int(value['integerValue'])
    if 'arrayValue' in value:
        return [plain(v) for v in value['arrayValue'].get('values', [])]
    if 'mapValue' in value:
        return {k: plain(v) for k, v in value['mapValue'].get('fields', {}).items()}
    return None


def doc_fields(document):
    return {k: plain(v) for k, v in document.get('fields', {}).items()}


def evening_needed(status, today):
    """True when the owner of a device should get tonight's reminder."""
    if not status or not status.get('active'):
        return False  # No route yet: there is no required set to finish.
    if today in (status.get('restDates') or []):
        return False  # Planned day off (written by the app from the route).
    return not (status.get('date') == today and status.get('done') is True)


def select_targets(kind, devices, statuses, blocked, today):
    """Return [(device_name, token)] for this run.  devices: name -> fields."""
    targets = []
    seen = set()
    for name, device in sorted(devices.items()):
        uid, token = device.get('uid'), device.get('token')
        if not uid or not token or uid in blocked or token in seen:
            continue
        if kind == 'evening' and not evening_needed(statuses.get(uid), today):
            continue
        seen.add(token)
        targets.append((name, token))
    return targets


def message_for(kind, token, today):
    title, body = MESSAGES[kind]
    return {'message': {
        'token': token,
        # Data only: the app's service worker shows it (sw.js "push" handler).
        'data': {'title': title, 'body': body, 'url': APP_URL, 'tag': f'togo-{kind}-{today}'},
        'webpush': {'headers': {'Urgency': 'high', 'TTL': str(6 * 3600)}},
    }}


def token_is_dead(status, body):
    text = json.dumps(body)
    return status == 404 or 'UNREGISTERED' in text or (status == 400 and 'registration token' in text.lower())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('kind', choices=sorted(MESSAGES))
    parser.add_argument('--dry-run', action='store_true', help='Count targets without sending')
    parser.add_argument('--ignore-hour', action='store_true', help='Send even outside the normal hours')
    args = parser.parse_args()

    now = datetime.datetime.now(JST)
    today = now.strftime('%Y-%m-%d')
    if not args.ignore_hour and now.hour not in SEND_HOURS[args.kind]:
        print(f'Skip: {args.kind} run started at {now:%H:%M} JST, outside the sending window')
        return

    token = subprocess.check_output(['gcloud', 'auth', 'print-access-token'], text=True).strip()
    if not token:
        raise ValueError('No access token available')

    def call(method, url, body=None):
        payload = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(url, data=payload, method=method, headers={
            'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=60) as response:
                raw = response.read()
                return response.status, (json.loads(raw) if raw else {})
        except urllib.error.HTTPError as error:
            raw = error.read()
            try:
                return error.code, json.loads(raw)
            except ValueError:
                return error.code, {'error': raw.decode(errors='replace')[:300]}

    def collection(name):
        documents, page = {}, ''
        while True:
            query = urllib.parse.urlencode({'pageSize': 300, **({'pageToken': page} if page else {})})
            status, body = call('GET', FIRESTORE + name + '?' + query)
            if status != 200:
                raise RuntimeError(f'Reading {name} failed: HTTP {status} {body}')
            for document in body.get('documents', []):
                documents[document['name']] = doc_fields(document)
            page = body.get('nextPageToken', '')
            if not page:
                return documents

    devices = collection('pushDevices')
    statuses = {name.rsplit('/', 1)[1]: fields for name, fields in collection('pushStatus').items()}
    blocked = {name.rsplit('/', 1)[1] for name, fields in collection('accessControl').items() if fields.get('blocked') is True}
    targets = select_targets(args.kind, devices, statuses, blocked, today)
    print(f'{args.kind} {today}: {len(devices)} registered devices, {len(targets)} targets')
    if args.dry_run:
        return

    sent = removed = failed = 0
    for name, device_token in targets:
        status, body = call('POST', FCM, message_for(args.kind, device_token, today))
        if status == 200:
            sent += 1
        elif token_is_dead(status, body):
            # The app was removed or notifications were turned off on that device.
            delete_status, _ = call('DELETE', 'https://firestore.googleapis.com/v1/' + name)
            removed += delete_status == 200
        else:
            failed += 1
            print(f'Send failed: HTTP {status} {json.dumps(body)[:300]}', file=sys.stderr)
    print(f'Sent {sent}, removed {removed} stale devices, failed {failed}')
    if failed and not sent:
        sys.exit(1)


if __name__ == '__main__':
    main()
