"""Summarise the tuning, smoke and rehearsal runs into tuning-manifest.md.

Two steps, so another grader can reproduce the counts without the uncommitted jobs/ directory:

  python research/observed/tuning_manifest.py extract jobs 2026-12-09T16-17-58 > research/observed/tuning-extract.jsonl
  python research/observed/tuning_manifest.py report research/observed/tuning-extract.jsonl > research/observed/tuning-manifest.md

`extract` reads Harbor's job output and writes one JSON line per Pi session with only the fields the counts need
(no prompts, no keys): the job, the session id, per-call provider and token counts as Pi reported them, the
compaction count, and that session's own route trace (joined by session id), if any. Only sessions whose file
name (start time, UTC) sorts before the cutoff are kept. Lines that are not valid JSON are counted, not hidden.
`report` rebuilds every count in the manifest from that extract alone.
"""
import glob, json, os, sys


def records(path, bad):
    for line in open(path, encoding="utf-8"):
        try:
            yield json.loads(line)
        except ValueError:
            bad[0] += 1


def extract(root, cutoff):
    bad = [0]
    for job in sorted(d for d in os.listdir(root) if os.path.isdir(os.path.join(root, d))):
        for s in sorted(glob.glob(os.path.join(root, job, "*", "agent", "pi", "sessions", "*.jsonl"))):
            name = os.path.basename(s)
            if name >= cutoff:
                continue
            sid = name.rsplit("_", 1)[-1][:-len(".jsonl")]
            calls, comp = [], 0
            for o in records(s, bad):
                if o.get("type") == "compaction":
                    comp += 1
                m = o.get("message") or {}
                if m.get("role") == "assistant" and "usage" in m:
                    u = m["usage"]
                    calls.append({"provider": m.get("provider"), "input": u.get("input", 0),
                                  "cacheRead": u.get("cacheRead", 0), "cacheWrite": u.get("cacheWrite", 0),
                                  "stopReason": m.get("stopReason")})
            route = None
            r = glob.glob(os.path.join(os.path.dirname(os.path.dirname(s)), "..", "route", f"route-{sid}.jsonl"))
            if r:
                loads, dec, floors = [], 0, 0
                for o in records(r[0], bad):
                    if o.get("kind") == "plugin_loaded":
                        loads.append(o.get("policyPath"))
                    if o.get("kind") == "decision":
                        dec += 1
                        floors += o.get("floorTier") is not None
                route = {"plugin_loaded": loads, "decisions": dec, "floorTier_nonnull": floors}
            print(json.dumps({"job": job, "session": sid, "started": name[:24], "compactions": comp,
                              "calls": calls, "route": route}))
    sys.stderr.write(f"invalid JSON lines skipped: {bad[0]}\n")


def report(path):
    rows = [json.loads(l) for l in open(path, encoding="utf-8")]
    print("# Tuning, smoke and rehearsal runs: manifest\n")
    print(f"Rebuilt from `{os.path.basename(path)}` (committed; one line per Pi session, extracted from Harbor's uncommitted `jobs/` "
          "and frozen at sessions started before 2026-12-09T16-17-58 UTC) by `research/observed/tuning_manifest.py report`.")
    print("Counts are what Pi reported: \"positive\" = calls with `cacheRead > 0`, \"zero\" = calls with `cacheRead` 0. "
          "A zero report alone shows neither a cache miss nor a schema change.\n")
    print("| Job | Session | Calls | Largest reported input prompt (tokens) | Compactions | OpenRouter calls / positive / first-call zero | Codex calls / positive / first-call zero |")
    print("|---|---|---|---|---|---|---|")
    agg, tot = {}, {"maxctx": 0, "comp": 0}
    for r in rows:
        prov, maxctx = {}, 0
        for c in r["calls"]:
            maxctx = max(maxctx, c["input"] + c["cacheRead"] + c["cacheWrite"])
            p = prov.setdefault(c["provider"], [0, 0, 0])
            p[0] += 1
            if c["cacheRead"] > 0:
                p[1] += 1
            elif p[0] == 1:
                p[2] += 1
        for k, v in prov.items():
            a = agg.setdefault(k, [0, 0, 0])
            for i in range(3):
                a[i] += v[i]
        tot["maxctx"] = max(tot["maxctx"], maxctx)
        tot["comp"] += r["compactions"]
        cell = lambda k: "/".join(map(str, prov[k])) if k in prov else "-"
        print(f"| {r['job']} | {r['session'][:13]} | {len(r['calls'])} | {maxctx:,} | {r['compactions']} | {cell('openrouter')} | {cell('openai-codex')} |")
    print("\n## Route traces (Best runs), joined by session id\n")
    print("| Job | Session | `plugin_loaded` records | policyPath(s) | Decisions | Decisions with non-null `floorTier` |")
    print("|---|---|---|---|---|---|")
    dec = flo = loads = 0
    for r in rows:
        t = r["route"]
        if not t:
            continue
        dec += t["decisions"]; flo += t["floorTier_nonnull"]; loads += len(t["plugin_loaded"])
        print(f"| {r['job']} | {r['session'][:13]} | {len(t['plugin_loaded'])} | {', '.join(sorted(set(map(str, t['plugin_loaded']))))} | {t['decisions']} | {t['floorTier_nonnull']} |")
    print("\n## Totals\n")
    print(f"- Pi sessions: {len(rows)}; compactions: {tot['comp']}; largest reported input prompt (input + cacheRead + cacheWrite): {tot['maxctx']:,} tokens.")
    for k, (n, c, f) in sorted(agg.items()):
        print(f"- {k}: {n} calls; Pi reported positive cache reads on {c} and zero on {n - c} ({f} of the zeros on a session's first call to that provider).")
    print(f"- Route traces: {sum(1 for r in rows if r['route'])}; `plugin_loaded` records: {loads}; decisions: {dec}; with non-null `floorTier`: {flo}.")
    print("- Excluded: rehearse-B-Delgan__loguru-1306 and smoke-B-markdownify-200 have no Pi session file (both failed in setup "
          "before Pi started, one on an nvm install error and one on a container lookup error) and were rerun as -r2.")


if __name__ == "__main__":
    if sys.argv[1] == "extract":
        extract(sys.argv[2], sys.argv[3])
    else:
        report(sys.argv[2])
