#!/usr/bin/env python3
"""External uptime probe for the public site, run by .github/workflows/uptime.yml.

Checks only public URLs. Prints check names and HTTP status codes, never response
bodies or the webhook. State (consecutive failed runs, last alert) is a small JSON
file the workflow carries between runs with the Actions cache.

Exit code: 0 when the run finished (healthy or not); 1 only when an alert or a
recovery notice was due but could not be delivered, so GitHub's failed-run e-mail
becomes the fallback channel.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.request

FAILED_RUNS_BEFORE_ALERT = 2
REMIND_EVERY_SECONDS = 6 * 3600
ATTEMPTS = 3
RETRY_DELAY_SECONDS = 30
TIMEOUT_SECONDS = 10
FX_MAX_AGE_DAYS = 5
USER_AGENT = 'DiscordBot (https://github.com/gepetton/orne, 1) orne-uptime-probe'
KST = dt.timezone(dt.timedelta(hours=9))


def fetch_json(url: str) -> tuple[int, object | None]:
    request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT, 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            status, raw = response.status, response.read(1_000_000)
    except urllib.error.HTTPError as error:
        return error.code, None
    except Exception as error:  # network, TLS, timeout
        return 0, type(error).__name__
    try:
        return status, json.loads(raw)
    except ValueError:
        return status, None


def judge_health(status: int, body: object) -> str | None:
    if status != 200:
        return f'HTTP {status or "no response"}'
    return None if isinstance(body, dict) and body.get('status') == 'UP' else 'status is not UP'


def judge_site_status(status: int, body: object) -> str | None:
    if status != 200:
        return f'HTTP {status or "no response"}'
    return None if isinstance(body, dict) and body.get('unavailable') is False else 'site reports unavailable'


def judge_fx(status: int, body: object, today: dt.date) -> str | None:
    if status != 200:
        return f'HTTP {status or "no response"}'
    items = body.get('items') if isinstance(body, dict) else None
    item = next((i for i in items or [] if isinstance(i, dict) and i.get('id') == 'usd-krw'), None)
    period = ((item or {}).get('latest') or {}).get('periodStart')
    try:
        age = (today - dt.date.fromisoformat(period)).days
    except (TypeError, ValueError):
        return 'usd-krw reference date missing'
    return None if age <= FX_MAX_AGE_DAYS else f'usd-krw reference date is {age} days old'


def checks(site: str, api: str, broken: bool) -> dict:
    health_path = '/health/uptime-probe-missing' if broken else '/health'
    return {
        'api health': (f'{api}{health_path}', judge_health),
        'site status': (f'{site}/site-status.json', judge_site_status),
        'fx reference date': (f'{api}/api/v1/fx/reference-rates',
                              lambda s, b: judge_fx(s, b, dt.datetime.now(dt.timezone.utc).date())),
    }


def run_checks(targets: dict, fetch=fetch_json, sleep=time.sleep) -> dict[str, str]:
    """Retries only the failing checks; returns the failures left after the last attempt."""
    pending = dict(targets)
    failures: dict[str, str] = {}
    for attempt in range(1, ATTEMPTS + 1):
        failures = {}
        for name, (url, judge) in pending.items():
            reason = judge(*fetch(url))
            print(f'attempt {attempt}: {name}: {"ok" if reason is None else reason}')
            if reason is not None:
                failures[name] = reason
        if not failures:
            return {}
        pending = {name: pending[name] for name in failures}
        if attempt < ATTEMPTS:
            sleep(RETRY_DELAY_SECONDS)
    return failures


def decide(state: dict, failures: dict[str, str], now: float) -> tuple[dict, str | None]:
    """Returns the next state and 'down', 'recovered' or None."""
    if not failures:
        return {'failed_runs': 0}, 'recovered' if state.get('alerted') else None
    nxt = {
        'failed_runs': int(state.get('failed_runs', 0)) + 1,
        'down_since': state.get('down_since') or now,
        'alerted': bool(state.get('alerted')),
        'last_alert_at': state.get('last_alert_at'),
    }
    due = nxt['failed_runs'] >= FAILED_RUNS_BEFORE_ALERT and (
        not nxt['alerted'] or now - float(nxt['last_alert_at'] or 0) >= REMIND_EVERY_SECONDS)
    return nxt, 'down' if due else None


def message(kind: str, state: dict, previous: dict, failures: dict[str, str], now: float, test: bool) -> str:
    prefix = '[시험] ' if test else ''
    if kind == 'down':
        since = dt.datetime.fromtimestamp(state['down_since'], KST).strftime('%m/%d %H:%M KST')
        lines = [f'{prefix}🔴 오르네 외부 감시: 장애 ({state["failed_runs"]}회 연속 실패, {since}부터)']
        lines += [f'- {name}: {reason}' for name, reason in failures.items()]
        return '\n'.join(lines)
    minutes = round((now - float(previous.get('down_since') or now)) / 60)
    return f'{prefix}🟢 오르네 외부 감시: 복구 (장애 약 {minutes}분)'


def notify(webhook: str, text: str) -> bool:
    payload = json.dumps({'content': text, 'allowed_mentions': {'parse': []}}).encode()
    request = urllib.request.Request(webhook, data=payload, method='POST', headers={
        'User-Agent': USER_AGENT, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            print(f'notice sent: HTTP {response.status}')
            return 200 <= response.status < 300
    except urllib.error.HTTPError as error:
        print(f'notice failed: HTTP {error.code}')
    except Exception as error:
        print(f'notice failed: {type(error).__name__}')
    return False


def main() -> int:
    state_path = os.environ['UPTIME_STATE_FILE']
    test = os.environ.get('UPTIME_TEST') == 'true'
    try:
        with open(state_path, encoding='utf-8') as handle:
            previous = json.load(handle)
    except (OSError, ValueError):
        previous = {}
    failures = run_checks(checks(os.environ['ORNE_SITE_ORIGIN'], os.environ['ORNE_API_ORIGIN'],
                                 os.environ.get('UPTIME_PROBE') == 'broken'))
    now = time.time()
    state, kind = decide(previous, failures, now)
    print(f'result: {"healthy" if not failures else "failing"}, failed runs in a row: {state["failed_runs"]}')
    delivered = True
    if kind:
        webhook = os.environ.get('ORNE_MONITOR_DISCORD_WEBHOOK', '').strip()
        delivered = bool(webhook) and notify(webhook, message(kind, state, previous, failures, now, test))
        if not webhook:
            print(f'{kind} notice due but the webhook secret is not set')
        if delivered and kind == 'down':
            state.update(alerted=True, last_alert_at=now)
        if not delivered and kind == 'recovered':
            state = previous  # keep the outage open so the recovery notice is retried
    with open(state_path, 'w', encoding='utf-8') as handle:
        json.dump(state, handle)
    return 0 if delivered else 1


if __name__ == '__main__':
    sys.exit(main())
