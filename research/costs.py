# Per-task cost model for the research notes. Prices in $ per million tokens.
# w = price charged for uncached input that gets cached (write rate, or input rate where no write fee)
N = 40
P0, P1 = 5000, 60000
OUT = 1500          # 300 visible + 1200 reasoning per call (assumption)
HIT = 0.90          # target hit rate for a single-model session
SEC_PER_CALL = 25   # assumed wall time per agent step (LLM + tool run)

prefix = [P0 + (P1 - P0) * i / (N - 1) for i in range(N)]
total_in = sum(prefix)
natural_reads = sum(prefix[:-1])
H = HIT * total_in / natural_reads   # fraction of the previous prefix that is read back

M = {
 # name: (input, write, read, output, ttl_seconds)
 'Opus 5.5':            (4.00, 5.00, 0.20, 20.0, 300),
 'Sonnet 5.5':          (2.00, 2.50, 0.10, 10.0, 300),
 'Sonnet 5.5 (1h TTL)': (2.00, 4.00, 0.10, 10.0, 3600),
 'Haiku 5.5':           (0.10, 0.125, 0.01, 0.50, 300),
 'Fable 5.2':           (8.00, 10.0, 0.20, 40.0, 300),
 'GPT-6.2 Astra':       (8.00, 10.0, 0.40, 40.0, 1800),
 'GPT-6.2 Sol':         (2.00, 2.50, 0.10, 10.0, 1800),
 'GPT-6.1 Terra':       (1.00, 1.25, 0.05, 5.0, 1800),
 'GPT-6 Luna':          (0.10, 0.125, 0.01, 0.50, 1800),
 'GPT-5.6 Luna':        (0.20, 0.25, 0.02, 1.20, 1800),
 'GPT-5.4 mini':        (0.75, 0.75, 0.075, 4.50, 600),
 'Gemini 4 Carbon':     (4.00, 4.00, 0.20, 20.0, 86400),
 'Gemini 4 Neon':       (3.00, 3.00, 0.15, 15.0, 86400),
 'Gemini 4 Hydrogen':   (1.50, 1.50, 0.075, 7.50, 86400),
 'Gemini 3.8 Flash (2026)': (0.75, 0.75, 0.075, 3.75, 86400),
 'Gemini 3.8 Flash (2027)': (1.50, 1.50, 0.15, 7.50, 86400),
 'Gemini 3.1 Flash-Lite':   (0.25, 0.25, 0.025, 1.50, 86400),
 'DeepSeek V4.1 Flash off-peak': (0.15, 0.15, 0.003, 0.60, 86400),
 'DeepSeek V4.1 Flash peak':     (0.30, 0.30, 0.006, 1.20, 86400),
 'DeepSeek V4 Pro off-peak':     (0.66, 0.66, 0.022, 1.98, 86400),
 'DeepSeek V4 Pro peak':         (1.32, 1.32, 0.044, 3.96, 86400),
 'Kimi K3.1 Pro':       (2.00, 2.00, 0.20, 10.0, 300),
 'GLM-5.4':             (1.40, 1.40, 0.26, 4.40, 3600),
 'GLM-5.3-Flash':       (0.15, 0.15, 0.03, 0.50, 3600),
 'MiniMax M4':          (0.80, 0.80, 0.05, 3.10, 3600),
 'MiniMax M3.1 Flash':  (0.15, 0.15, 0.015, 0.60, 3600),
 'Qwen4-max explicit':  (1.50, 1.875, 0.15, 4.50, 300),
 'Grok 4.7':            (2.00, 2.00, 0.50, 6.00, 3600),
}

def single(name):
    i, w, r, o, ttl = M[name]
    reads = HIT * total_in
    unc = total_in - reads
    out = N * OUT
    c_r, c_w, c_o = reads * r / 1e6, unc * w / 1e6, out * o / 1e6
    return c_r + c_w + c_o, c_r, c_w, c_o

def simulate(schedule):
    """schedule: list of model names, one per call."""
    state = {}
    cost = 0.0
    switches = 0
    prev = None
    for k, m in enumerate(schedule):
        i, w, r, o, ttl = M[m]
        P = prefix[k]
        if m in state and (k - state[m][1]) * SEC_PER_CALL <= ttl:
            read = H * state[m][0]
        else:
            read = 0.0
        unc = P - read
        cost += read * r / 1e6 + unc * w / 1e6 + OUT * o / 1e6
        state[m] = (P, k)
        if prev is not None and prev != m:
            switches += 1
        prev = m
    return cost, switches

print(f'total input {total_in:,.0f}; natural reads {natural_reads:,.0f} ({natural_reads/total_in:.1%}); H={H:.4f}')
print(f'reads at 90%: {HIT*total_in:,.0f}; uncached {total_in*(1-HIT):,.0f}; output {N*OUT:,}')
print()
print(f'{"model":32s} {"total":>8s} {"reads":>8s} {"writes":>8s} {"output":>8s}')
for name in M:
    t, a, b, c = single(name)
    print(f'{name:32s} {t:8.3f} {a:8.3f} {b:8.3f} {c:8.3f}')

def sched(strong, cheap):
    s = []
    for k in range(N):
        call = k + 1
        if call <= 3 or 26 <= call <= 31:
            s.append(strong)
        else:
            s.append(cheap)
    return s

pools = [
    ('A', 'Sonnet 5.5', 'DeepSeek V4.1 Flash off-peak'),
    ('A-peak', 'Sonnet 5.5', 'DeepSeek V4.1 Flash peak'),
    ('A-1h', 'Sonnet 5.5 (1h TTL)', 'DeepSeek V4.1 Flash off-peak'),
    ('B', 'GPT-6.2 Sol', 'Haiku 5.5'),
    ('B2', 'Sonnet 5.5', 'GPT-6 Luna'),
    ('C', 'GLM-5.4', 'DeepSeek V4.1 Flash off-peak'),
    ('C-peak', 'GLM-5.4', 'DeepSeek V4.1 Flash peak'),
    ('C2', 'MiniMax M4', 'DeepSeek V4.1 Flash off-peak'),
    ('D', 'GPT-6.1 Terra', 'DeepSeek V4.1 Flash off-peak'),
]
print()
print('Router schedule: strong on calls 1-3 and 26-31 (9 calls), cheap on the other 31; 3 switches; 25 s per call')
for tag, s, c in pools:
    rs, sw = simulate(sched(s, c))
    st = single(s)[0]; ch = single(c)[0]
    # what the same schedule would cost with perfectly warm caches (no switch penalty): mix of single-model per-call costs
    print(f'{tag:7s} {s:22s} + {c:30s} strong {st:6.3f} cheap {ch:6.3f} router {rs:6.3f}  | 3 configs/task {st+ch+rs:6.3f}  20 tasks {20*(st+ch+rs):7.2f}  40 tasks {40*(st+ch+rs):7.2f}')

print()
print('Extra cost of one switch (cold start on target) vs staying warm on the source, next call only, excluding output')
for P in (10000, 30000, 60000):
    for a, b in [('Sonnet 5.5','DeepSeek V4.1 Flash off-peak'),('DeepSeek V4.1 Flash off-peak','Sonnet 5.5'),('GPT-6.2 Sol','Haiku 5.5'),('Haiku 5.5','GPT-6.2 Sol'),('DeepSeek V4.1 Flash off-peak','GLM-5.4'),('GLM-5.4','DeepSeek V4.1 Flash off-peak')]:
        ia, wa, ra, oa, _ = M[a]; ib, wb, rb, ob, _ = M[b]
        d = 1410
        stay = (P - d) * ra / 1e6 + d * wa / 1e6
        switch = P * wb / 1e6
        print(f'P={P:>6} {a:30s} -> {b:30s} stay-input ${stay:.4f}  switch-input ${switch:.4f}  (+ output {OUT} tok: stay ${OUT*oa/1e6:.4f}, switch ${OUT*ob/1e6:.4f})')
