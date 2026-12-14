"""Summarize browser telemetry, or recheck the reported draw metrics from their histograms."""
import argparse
import csv
import hashlib
import json
import math
import re
from collections import Counter
from datetime import datetime
from pathlib import Path
from statistics import median

VIEWS = ('first_person', 'third_person', 'free_fly')
SITES = ('urban_xl', 'tunnel_xl', 'alpine_pass')
GRID = ((8, 72), (16, 120), (32, 180))


def write_table(path, items):
    with path.open('w', encoding='utf8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(items[0]), lineterminator='\n')
        w.writeheader()
        w.writerows(items)


def save(path, value):
    path.write_bytes((json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode())


def read(path):
    return json.loads(path.read_text('utf8'))


def csv_data(path):
    with path.open(encoding='utf8') as f:
        return list(csv.DictReader(f))


def rows(path):
    return [json.loads(s) for s in path.read_text('utf8').splitlines()]


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def quantile(sorted_values, pct):
    """Nearest rank, including the maximum when pct is 100."""
    return sorted_values[math.ceil(len(sorted_values) * pct / 100) - 1]


def rate_stats(gaps):
    ms = sorted(gaps)
    return dict(gaps=len(ms), draw_hz=round(1000 * len(ms) / math.fsum(ms), 3),
                p50_ms=quantile(ms, 50), p95_ms=quantile(ms, 95), p99_ms=quantile(ms, 99),
                max_ms=ms[-1], over_50_ms=sum(x > 50 for x in ms), over_100_ms=sum(x > 100 for x in ms))


def frames(path):
    with path.open(encoding='ascii') as f:
        for row in csv.reader(f):
            v = tuple(map(float, row))
            if len(v) != 7 or not all(math.isfinite(x) for x in v):
                raise ValueError(f'non-finite draw telemetry in {path.name}')
            yield v


def draw_stats(data, histograms, label, chase):
    dt = [round(b[0]-a[0], 5) for a, b in zip(data, data[1:])]
    if not dt or min(dt) < 0:
        raise ValueError(f'{label} draw clock')
    histograms[label] = sorted(Counter(dt).items())
    stats = rate_stats(dt)
    stats.update(stationary_pct='', px_p95='', px_p99='', px_max='', held_shift_px1='',
                 range_delta_max_m='', large_steps='', large_steps_px_max='')
    if chase:
        # A coordinate rebase moves the local origin by 256 m. Use only screen and
        # camera-relative differences when interpreting motion across these events.
        px = [round(math.hypot(b[3]-a[3], b[4]-a[4]), 5) for a, b in zip(data, data[1:])]
        dr = [abs(b[2]-a[2]) for a, b in zip(data, data[1:])]
        steps = [x[1] for x in data[1:]]
        large = [s for d, s in zip(steps, px) if d > 128]
        stats.update(stationary_pct=round(100*sum(d < .001 for d in steps)/len(steps), 3),
                     px_p95=quantile(sorted(px), 95), px_p99=quantile(sorted(px), 99),
                     px_max=max(px), held_shift_px1=sum(s >= 1 and d < .001 for s, d in zip(px, steps)),
                     range_delta_max_m=round(max(dr), 5), large_steps=len(large),
                     large_steps_px_max=max(large, default=''))
    return stats


def matrix(data, out, hist):
    samples, recordings, failures = [], [], []
    for scene in SITES:
        for rings, columns in GRID:
            for mode in VIEWS:
                key = f'{scene}-{rings}-{mode}'
                meta = data / f'{key}.json'
                raw = data / f'{key}.csv'
                if not meta.is_file():
                    failures.append(dict(key=key, errors=['missing record']))
                    continue
                m = read(meta)
                if not m.get('complete') or m.get('errors'):
                    failures.append(dict(key=key, errors=m.get('errors', [])))
                    continue
                arr = list(frames(raw))
                if len(arr) != m['frames'] or m['visibility'] != 'visible' or m['loss']:
                    raise ValueError(f'{key} draw count, visibility or WebGL context')
                if m['elapsed'] < 12 or m['azimuthSamples'] != columns:
                    raise ValueError(f'{key} observation too short or grid mismatch')
                if (rings, mode) == (16, 'third_person'):
                    recordings.append(dict(key=key, **m['record']))
                samples.append(dict(key=key, scene=scene, camera=mode, rings=rings, columns=columns,
                                    rays=rings*columns, route=m['route'], start_utc=m['started'], end_utc=m['ended'],
                                    duration_s=round(m['elapsed'], 4), final_hud_points=m['points'],
                                    heap_before_B=m['before']['JSHeapUsedSize'], heap_after_B=m['after']['JSHeapUsedSize'],
                                    **draw_stats(arr, hist, key, mode == 'third_person'),
                                    sha256=digest(raw), metadata_sha256=digest(meta)))
    if samples:
        write_table(out/'matrix.csv', samples)
    if recordings:
        write_table(out/'recordings.csv', recordings)
    save(out/'failures.json', failures)
    print('matrix', len(samples), 'of 27, recording downloads', len(recordings), 'of 3')
    return len(failures)


def soak(data, out, hist):
    meta = read(data/'soak.json')
    samples = rows(data/'samples.jsonl')
    duration = samples[-1]['elapsed']
    start = samples[0]['now'] - 1000*samples[0]['elapsed']
    draws = [r for r in frames(data/'frames.csv') if r[0] >= start]
    periods = []
    # Group each gap by the time of its later draw. Keep every gap, including
    # screenshot stalls, and include the final drain in the last minute.
    left = 0
    for minute in range(1, 31):
        right = left
        while right + 1 < len(draws) and (minute == 30 or draws[right+1][0] < start + minute*60000):
            right += 1
        if right == left:
            break
        label = f'minute-{minute}'
        periods.append(dict(key=label, **draw_stats(draws[left:right+1], hist, label, True)))
        left = right
    stats = draw_stats(draws, hist, 'soak', True)
    heaps = [x['JSHeapUsedSize'] for x in samples]
    times = [x['elapsed'] for x in samples]
    hud = rows(data/'hud.jsonl')
    # Descriptive check of long intervals relative to the screenshot trigger.
    # Keep all observed stalls in the published rates and percentiles.
    captures = [1000*x['elapsed']+start for x in hud]
    stalls = []
    for a,b in zip(draws, draws[1:]):
        if round(b[0]-a[0],5) > 100:
            nearest = min(captures,key=lambda t:abs(a[0]-t))
            stalls.append(dict(t_s=round((a[0]-start)/1000,5), gap_ms=round(b[0]-a[0],5),
                               delta_nearest_trigger_ms=round(a[0]-nearest,5)))
    route = []
    for x in hud:
        waypoint = re.search(r'(?:巡航|Auto) \((\d+)/(\d+)\)',x['hud'])
        points = re.search(r'(\d+) pts',x['hud'])
        if waypoint and points:
            route.append(dict(t_s=round(x['elapsed'],4), waypoint=int(waypoint.group(1)),
                              total=int(waypoint.group(2)), returns=int(points.group(1))))
    if route:
        write_table(out/'route.csv',route)
    save(out/'stalls.json',stalls)
    success = bool(meta.get('complete') and duration >= 1800 and samples[-1]['wall'] >= 1800
                   and len(periods) == 30 and not meta['errors']
                   and all(x['visible'] == 'visible' and x['loss'] == 0 for x in samples)
                   and len(route) == len(hud) and len(route) >= 30 and all(x['returns'] > 0 for x in route))
    summary = dict(success=success, draw_stats=stats, elapsed_s=round(duration, 4),
                   host_monotonic_s=round(samples[-1]['wall'], 4), started=meta['started'], ended=samples[-1]['utc'],
                   intervals=len(samples)-1, minutes=len(periods), hud_samples=len(hud),
                   gaps_over_100ms_within_500ms_after_trigger=sum(
                       0 <= item['delta_nearest_trigger_ms'] <= 500 for item in stalls),
                   js_heap_peak_B=max(heaps), js_heap_end_B=heaps[-1],
                   first_five_min_heap_median_B=median(h for h, t in zip(heaps, times) if t < 300),
                   last_five_min_heap_median_B=median(h for h, t in zip(heaps, times) if t >= duration-300),
                   context_losses=samples[-1]['loss'], errors=meta['errors'],
                   files={n:digest(data/n) for n in ['samples.jsonl', 'hud.jsonl', 'frames.csv', 'soak.json']})
    print(json.dumps(summary, ensure_ascii=False))
    save(out/'soak.json', summary)
    save(out/'environment.json', {k:v for k, v in meta.items() if k not in ('latest','errors','complete')})
    write_table(out/'minutes.csv', periods)
    # dist is a cumulative sum of rebased local steps. It is not mileage.
    write_table(out/'memory.csv', [{k:v for k,v in x.items() if k not in ('dist','now')} for x in samples])
    return 0 if success else 1



def compare_capture(data, out, hist):
    """Post-hoc diagnostic separate from the original soak."""
    reports = []
    for label, enabled in [('with-images', True), ('no-images', False)]:
        folder = data / label
        meta = read(folder / 'soak.json')
        samples = rows(folder / 'samples.jsonl')
        if not meta.get('complete') or samples[-1]['elapsed'] < 190 or meta.get('captureImages', True) != enabled:
            raise ValueError('incomplete screenshot diagnostic')
        start = samples[0]['now'] - 1000*samples[0]['elapsed']
        draws = [r for r in frames(folder/'frames.csv') if r[0] >= start]
        stats = draw_stats(draws,hist,label,True)
        # The last telemetry trigger follows the final analyzed draw.
        triggers = [1000*x['elapsed']+start for x in rows(folder/'hud.jsonl')][:-1]
        near = sum(round(b[0]-a[0],5)>100 and any(0<=a[0]-s<=500 for s in triggers)
                   for a,b in zip(draws,draws[1:]))
        reports.append(dict(key=label, starts_utc=meta['started'], duration_s=round(samples[-1]['elapsed'],5),
                            triggers=len(triggers), near_trigger_over_100ms=near, **stats,
                            sha256=digest(folder/'frames.csv')))
    write_table(out/'capture.csv',reports)


def verify(out):
    hist = read(out/'gaps.json')
    samples = csv_data(out/'matrix.csv')
    periods = csv_data(out/'minutes.csv')
    summary = read(out/'soak.json')
    expected = {f'{s}-{r}-{m}' for s in SITES for r, _ in GRID for m in VIEWS}
    if len(samples) != 27 or {x['key'] for x in samples} != expected or read(out/'failures.json'):
        raise ValueError('matrix incomplete')
    if len(periods) != 30 or not summary['success'] or summary['elapsed_s'] < 1800:
        raise ValueError('soak incomplete')
    diagnostic = csv_data(out/'capture.csv') if (out/'capture.csv').is_file() else []
    for item in samples + periods + diagnostic + [dict(key='soak',**summary['draw_stats'])]:
        gaps = [gap for gap,count in hist[item['key']] for _ in range(count)]
        for k,v in rate_stats(gaps).items():
            if float(item[k]) != v:
                raise ValueError(f"{item['key']} {k}")
    if Counter(gap for s in periods for gap,n in hist[s['key']] for _ in range(n)) != Counter(dict(hist['soak'])):
        raise ValueError('global and minute intervals disagree')
    mem = csv_data(out/'memory.csv')
    if max(int(r['JSHeapUsedSize']) for r in mem) != summary['js_heap_peak_B']:
        raise ValueError('heap statistic mismatch')
    if (datetime.fromisoformat(summary['ended'])-datetime.fromisoformat(summary['started'])).total_seconds() < 1800:
        raise ValueError('short wall time')
    if len(read(out/'stalls.json')) != summary['draw_stats']['over_100_ms']:
        raise ValueError('stall count mismatch')
    if len(csv_data(out/'route.csv')) != summary['hud_samples']:
        raise ValueError('route sample count mismatch')
    if len(csv_data(out/'recordings.csv')) != 3:
        raise ValueError('export coverage')
    print('verified browser draw statistics and duration')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('destination',type=Path)
    parser.add_argument('--raw',type=Path, help='generate tables from raw telemetry before checking them')
    args = parser.parse_args()
    dst = args.destination
    if args.raw:
        dst.mkdir(exist_ok=True, parents=True)
        histograms = {}
        failures = matrix(args.raw/'matrix',dst,histograms) + soak(args.raw,dst,histograms)
        if (args.raw/'with-images').is_dir() or (args.raw/'no-images').is_dir():
            compare_capture(args.raw,dst,histograms)
        (dst/'gaps.json').write_bytes(json.dumps(histograms,separators=(',',':')).encode()+b'\n')
        if failures:
            raise SystemExit(f'{failures} incomplete or failed conditions, see evidence')
    verify(dst)
