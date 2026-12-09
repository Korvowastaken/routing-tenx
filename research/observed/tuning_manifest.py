"""Summarise Harbor job output in jobs/ (not committed) into tuning-manifest.md.

Reads only Pi session files and route traces; writes counts, no prompts or keys.
Usage: python research/observed/tuning_manifest.py jobs 2026-12-09T16-17-58 > research/observed/tuning-manifest.md
The second argument freezes the snapshot: only Pi sessions whose file name (start time, UTC) sorts before it are counted.
Lines that are not valid JSON are counted and reported, not hidden.
"""
import glob, json, os, sys

def records(path):
    for line in open(path, encoding="utf-8"):
        try:
            yield json.loads(line)
        except ValueError:
            bad[0] += 1

root = sys.argv[1] if len(sys.argv) > 1 else "jobs"
cutoff = sys.argv[2] if len(sys.argv) > 2 else "9999"
bad = [0]
jobs = sorted(d for d in os.listdir(root) if os.path.isdir(os.path.join(root, d)))
print("# Tuning, smoke and rehearsal runs: manifest\n")
print(f"Generated from `{root}/` (Harbor job output, not committed) by `research/observed/tuning_manifest.py`, frozen at sessions started before {cutoff} UTC.")
print("One row per Pi session. `cached` = calls with `cacheRead > 0`; `first-call misses` = a provider's first call in the session with `cacheRead 0`.\n")
print("| Job | Session file | Calls | Largest reported input prompt (tokens) | Compactions | OpenRouter calls / cached / first-call misses | Codex calls / cached / first-call misses |")
print("|---|---|---|---|---|---|---|")
tot = {"sessions": 0, "compactions": 0, "maxctx": 0}
agg = {}
for job in jobs:
    for s in sorted(glob.glob(os.path.join(root, job, "*", "agent", "pi", "sessions", "*.jsonl"))):
        if os.path.basename(s) >= cutoff:
            continue
        calls = maxctx = comp = 0
        prov = {}
        for o in records(s):
            if o.get("type") == "compaction":
                comp += 1
            m = o.get("message") or {}
            if m.get("role") == "assistant" and "usage" in m:
                calls += 1
                u = m["usage"]
                maxctx = max(maxctx, u.get("input", 0) + u.get("cacheRead", 0) + u.get("cacheWrite", 0))
                p = prov.setdefault(m.get("provider"), [0, 0, 0])
                p[0] += 1
                if u.get("cacheRead", 0) > 0:
                    p[1] += 1
                elif p[0] == 1:
                    p[2] += 1
        tot["sessions"] += 1
        tot["compactions"] += comp
        tot["maxctx"] = max(tot["maxctx"], maxctx)
        cell = lambda k: "/".join(map(str, prov[k])) if k in prov else "-"
        for k, v in prov.items():
            a = agg.setdefault(k, [0, 0, 0])
            for i in range(3):
                a[i] += v[i]
        print(f"| {job} | {os.path.basename(s)[:24]} | {calls} | {maxctx:,} | {comp} | {cell('openrouter')} | {cell('openai-codex')} |")
print()
print("## Route traces (Best runs)\n")
print("| Job | `plugin_loaded` records | policyPath(s) | Decisions | Decisions with non-null `floorTier` |")
print("|---|---|---|---|---|")
dec_total = floor_total = 0
for job in jobs:
    for r in sorted(glob.glob(os.path.join(root, job, "*", "agent", "route", "route-*.jsonl"))):
        loads = sorted(glob.glob(os.path.join(os.path.dirname(os.path.dirname(r)), "pi", "sessions", "*.jsonl")))
        if loads and all(os.path.basename(x) >= cutoff for x in loads):
            continue
        paths, dec, floors, nload = set(), 0, 0, 0
        for o in records(r):
            if o.get("kind") == "plugin_loaded":
                nload += 1
                paths.add(o.get("policyPath"))
            if o.get("kind") == "decision":
                dec += 1
                floors += o.get("floorTier") is not None
        dec_total += dec
        floor_total += floors
        print(f"| {job} | {nload} | {', '.join(sorted(map(str, paths)))} | {dec} | {floors} |")
print()
print("## Totals\n")
print(f"- Pi sessions: {tot['sessions']}; compactions: {tot['compactions']}; largest reported input prompt (input + cacheRead + cacheWrite): {tot['maxctx']:,} tokens.")
for k, (n, c, f) in sorted(agg.items()):
    print(f"- {k}: {n} calls, {c} with cache reads, {n - c} without ({f} of them a session's first call on that provider).")
print(f"- Route decisions: {dec_total}; with non-null `floorTier`: {floor_total}.")
print(f"- Lines skipped as invalid JSON: {bad[0]}.")
print("- Failed or missing attempts: a Harbor trial with no Pi session file does not appear above; two jobs have no Pi session file and are excluded: rehearse-B-Delgan__loguru-1306 and smoke-B-markdownify-200 (both failed in setup before Pi started, one on an nvm install error and one on a container lookup error, and were rerun as -r2).")
