"""Sculpts the bear: smooth-blended volumes -> surface -> skin weights, fur length, comb direction, colour. usage: bear.py <out dir>"""
import sys, os, json, struct, time
import numpy as np
out = sys.argv[1]; os.makedirs(out, exist_ok=True); t0 = time.time()
BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'jaw', 'armL', 'foreL', 'pawL', 'armR', 'foreR', 'pawR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'earL', 'earR']; BI = {n: i for i, n in enumerate(BONES)}
J = dict(pelvis=(0, .90, -.52), spine=(0, .94, -.10), chest=(0, .94, .34), neck=(0, 1.00, .68), head=(0, 1.04, 1.00), jaw=(0, .985, 1.13), armL=(.19, .84, .44), foreL=(.225, .50, .37), pawL=(.215, .12, .46), thighL=(.16, .80, -.54), shinL=(.225, .47, -.36), footL=(.21, .12, -.62), earL=(.118, 1.155, 1.05))
for k in list(J):
    if k.endswith('L'): x, y, z = J[k]; J[k[:-1] + 'R'] = (-x, y, z)
A = lambda *v: np.array(v, np.float32)
def ell(p, c, r): q = p - A(*c); r = A(*r); k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1); return k0 * (k0 - 1) / (k1 + 1e-9)
def cone(p, a, b, ra, rb): a, b = A(*a), A(*b); ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1); return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
# name, blend, sdf
P = []; add = lambda n, k, f: P.append((n, k, f))
add('torso', .1, lambda p: ell(p, (0, .83, -.50), (.285, .31, .35)))
add('torso', .20, lambda p: ell(p, (0, .765, -.04), (.315, .335, .50)))
add('torso', .20, lambda p: ell(p, (0, .80, .36), (.27, .345, .34)))
add('torso', .16, lambda p: ell(p, (0, 1.085, .33), (.125, .125, .25)))
add('torso', .14, lambda p: ell(p, (0, .84, -.74), (.215, .235, .17)))
add('neck', .16, lambda p: cone(p, (0, .94, .56), (0, 1.015, .95), .225, .150))
add('neck', .10, lambda p: cone(p, (0, .84, .62), (0, .945, .98), .150, .100))
add('head', .10, lambda p: ell(p, (0, 1.045, 1.085), (.142, .132, .165)))
for s in (1, -1):
    add('head', .05, lambda p, s=s: ell(p, (s * .088, .995, 1.085), (.070, .078, .100)))
    add('head', .04, lambda p, s=s: ell(p, (s * .055, 1.100, 1.195), (.034, .026, .050)))
add('muzzle', .060, lambda p: cone(p, (0, 1.018, 1.19), (0, 1.000, 1.385), .078, .050))
add('muzzle', .030, lambda p: ell(p, (0, .985, 1.36), (.056, .036, .070)))
add('jaw', .014, lambda p: cone(p, (0, .952, 1.15), (0, .944, 1.350), .054, .031))
add('nose', .012, lambda p: ell(p, (0, 1.018, 1.436), (.036, .027, .024)))
for s, S in ((1, 'L'), (-1, 'R')):
    add('ear' + S, .030, lambda p, s=s: ell((p - A(s * .122, 1.185, 1.04)) @ np.array([[.90, s * .43, 0], [-s * .43, .90, 0], [0, 0, 1]], np.float32).T, (0, 0, 0), (.043, .058, .021)))
    add('arm' + S, .13, lambda p, s=s: cone(p, (s * .165, .84, .42), (s * .215, .50, .36), .165, .092))
    add('fore' + S, .06, lambda p, s=s: cone(p, (s * .215, .51, .36), (s * .212, .13, .455), .092, .064))
    add('paw' + S, .040, lambda p, s=s: ell(p, (s * .212, .058, .520), (.076, .046, .110)))
    add('thigh' + S, .15, lambda p, s=s: cone(p, (s * .145, .80, -.53), (s * .215, .48, -.37), .205, .112))
    add('shin' + S, .06, lambda p, s=s: cone(p, (s * .215, .48, -.37), (s * .205, .14, -.62), .108, .058))
    add('foot' + S, .040, lambda p, s=s: cone(p, (s * .205, .065, -.625), (s * .210, .052, -.42), .052, .056))
    for i in range(5):
        x = (i - 2) * .031; add('paw' + S, .014, lambda p, s=s, x=x: ell(p, (s * .212 + x, .038, .622 - abs(x) * .45), (.020, .025, .032))); add('foot' + S, .014, lambda p, s=s, x=x: ell(p, (s * .210 + x * .92, .036, -.345 - abs(x) * .45), (.018, .023, .030)))
add('tail', .05, lambda p: ell(p, (0, .86, -.905), (.040, .065, .050)))
def field(p):
    d = None
    for _, k, f in P: v = f(p); d = v if d is None else smin(d, v, k)
    return d
def grad(p, e=.002): return np.stack([field(p + A(*(e if i == a else 0 for i in range(3)))) - field(p - A(*(e if i == a else 0 for i in range(3)))) for a in range(3)], -1) / (2 * e)
def lines(lo, hi, f): v = [lo]; [v.append(v[-1] + f(v[-1])) for _ in range(2000) if v[-1] < hi]; return np.array(v, np.float32)
def nets(q):
    xs = lines(-.42, .42, lambda x: .0165 * q if abs(x) < .30 else .026 * q); ys = lines(-.03, 1.30, lambda y: .0125 * q if y < .09 else .0165 * q if y > .90 else .030 * q); zs = lines(-1.02, 1.52, lambda z: .0145 * q if z > .97 or .56 < z < .67 or -.42 < z < -.29 else .032 * q)
    G = np.stack(np.meshgrid(xs, ys, zs, indexing='ij'), -1); F = np.concatenate([field(G[i:i + 8]) for i in range(0, len(xs), 8)]); neg = F < 0; ci = np.zeros(tuple(n - 1 for n in F.shape), np.int32) - 1
    acc = np.zeros(ci.shape + (3,), np.float32); cnt = np.zeros(ci.shape, np.float32); sl = lambda a, o: tuple(slice(o[i] + 0, (o[i] - 1) or None) if True else None for i in range(3))
    for ax in range(3):
        o = [b for b in range(3) if b != ax]
        for i in (0, 1):
            for j in (0, 1):
                a = [0, 0, 0]; a[o[0]] = i; a[o[1]] = j; b = list(a); b[ax] = 1; Sa = tuple(slice(a[k], F.shape[k] - 1 + a[k]) for k in range(3)); Sb = tuple(slice(b[k], F.shape[k] - 1 + b[k]) for k in range(3)); fa, fb = F[Sa], F[Sb]; m = (fa < 0) != (fb < 0); t = (fa / (fa - fb + 1e-12))[..., None]; acc += np.where(m[..., None], G[Sa] * (1 - t) + G[Sb] * t, 0); cnt += m
    act = cnt > 0; ci[act] = np.arange(act.sum()); V = acc[act] / cnt[act][:, None]; Q = []
    for ax in range(3):
        o = [(ax + 1) % 3, (ax + 2) % 3]; a = [slice(None)] * 3; b = [slice(None)] * 3; a[ax] = slice(0, -1); b[ax] = slice(1, None); m = neg[tuple(a)] != neg[tuple(b)]; idx = np.argwhere(m); ok = (idx[:, o[0]] > 0) & (idx[:, o[1]] > 0) & (idx[:, o[0]] < F.shape[o[0]] - 1) & (idx[:, o[1]] < F.shape[o[1]] - 1); idx = idx[ok]; c = []
        for du, dv in ((-1, -1), (0, -1), (0, 0), (-1, 0)): k = idx.copy(); k[:, o[0]] += du; k[:, o[1]] += dv; c.append(ci[k[:, 0], k[:, 1], k[:, 2]])
        c = np.stack(c, 1); flip = ~neg[tuple(a)][m][ok]; c[flip] = c[flip][:, ::-1]; Q.append(c)
    Q = np.vstack(Q); T = np.vstack([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]); return V, T
def relax(V, T, n=6):
    from scipy.sparse import coo_matrix
    e = np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]]); M = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(V),) * 2).tocsr(); M.data[:] = 1; D = np.asarray(M.sum(1)).ravel()[:, None]
    for _ in range(n):
        L = M @ V / D - V; N = grad(V); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; V = V + .5 * (L - N * (L * N).sum(1, keepdims=True)); V = V - N * np.clip(field(V), -.02, .02)[:, None]
    return V.astype(np.float32), (lambda X, k: [X := M @ X / D for _ in range(k)][-1])
def ramp(v, a, b): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def bones(p, name):
    n = len(p); W = np.zeros((n, len(BONES)), np.float32); x, y, z = p.T; S = name[-1] if name[-1] in 'LR' else ''; w = lambda b, v: W.__setitem__((slice(None), BI[b]), W[:, BI[b]] + v)
    if name in ('torso', 'tail'): a = ramp(z, -.42, -.04); b = ramp(z, .02, .34); w('pelvis', 1 - a); w('spine', a * (1 - b)); w('chest', a * b)
    elif name == 'neck': a = ramp(z, .54, .76); b = ramp(z, .88, 1.05); w('chest', 1 - a); w('neck', a * (1 - b)); w('head', a * b)
    elif name in ('head', 'muzzle', 'nose'): b = ramp(z, .88, 1.05); w('neck', 1 - b); w('head', b)
    elif name == 'jaw': w('jaw', 1)
    elif name.startswith('ear'): w('ear' + S, 1)
    elif name.startswith(('arm', 'fore', 'paw')): a = ramp(y, .90, .62) * .92 + .08 * ramp(y, .7, .5); b = ramp(y, .57, .43); c = ramp(y, .175, .095); w('chest', 1 - a); w('arm' + S, a * (1 - b)); w('fore' + S, a * b * (1 - c)); w('paw' + S, a * b * c)
    else: a = ramp(y, .92, .60); u = np.clip(((p - A(*(np.array(J['thighL']) * [1 if S == 'L' else -1, 1, 1]))) @ A(0, -.9, .4)), 0, 1); b = ramp(y, .545, .40); c = ramp(y, .185, .095) * ramp(z, -.36, -.5) + ramp(y, .13, .07); c = np.clip(c, 0, 1); w('pelvis', 1 - a); w('thigh' + S, a * (1 - b)); w('shin' + S, a * b * (1 - c)); w('foot' + S, a * b * c)
    return W
srgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255
def ball(c, r, n=14):
    th = np.linspace(0, np.pi, n // 2 + 1); ph = np.linspace(0, 2 * np.pi, n + 1); v = np.array([(np.sin(a) * np.cos(b), np.cos(a), np.sin(a) * np.sin(b)) for a in th for b in ph], np.float32); f = [(i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j) for i in range(n // 2) for j in range(n)] + [(i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j) for i in range(n // 2) for j in range(n)]; return v * r + A(*c), v, np.array(f)
def horn(a, m, b, r, k=7):
    a, m, b = A(*a), A(*m), A(*b); V = []; N = []; F = []; n = 5
    for i in range(n):
        t = i / (n - 1); c = a * (1 - t) ** 2 + 2 * m * t * (1 - t) + b * t * t; d = (m - a) * (1 - t) + (b - m) * t; d /= np.linalg.norm(d); s = np.cross(d, A(1, 0, 0)); s /= np.linalg.norm(s); u = np.cross(d, s)
        for j in range(k): q = 2 * np.pi * j / k; o = s * np.cos(q) + u * np.sin(q); V.append(c + o * r * (1 - t) ** .7); N.append(o)
    for i in range(n - 1):
        for j in range(k): p, q = i * k + j, i * k + (j + 1) % k; F += [(p, q, p + k), (q, q + k, p + k)]
    return np.array(V, np.float32), np.array(N, np.float32), np.array(F)
DT = np.dtype([('p', '<f4', 3), ('n', 'i1', 3), ('f', 'u1'), ('c', 'i1', 3), ('m', 'u1'), ('col', 'u1', 4), ('j', 'u1', 4), ('w', 'u1', 4)])
def build(q, tier):
    V, T = nets(q); V, smooth = relax(V, T); N = grad(V); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; x, y, z = V.T; D = np.stack([f(V) for _, _, f in P], 1); nm = [n for n, _, _ in P]
    s = np.exp(-(D - D.min(1, keepdims=True)) / .016); s /= s.sum(1, keepdims=True); W = sum(s[:, i:i + 1] * bones(V, nm[i]) for i in range(len(P))); jw = W[:, BI['jaw']].copy(); W[:, BI['head']] += jw; W[:, BI['jaw']] = 0; W = smooth(W, 5 if tier == 'hi' else 2); W *= (1 - jw)[:, None]; W[:, BI['jaw']] = jw
    top = np.argsort(-W, 1)[:, :4]; tw = np.take_along_axis(W, top, 1); tw /= tw.sum(1, keepdims=True)
    g = lambda *n: sum(s[:, i] for i in range(len(P)) if nm[i] in n); head, muz, ear, jaw, nose = g('head'), g('muzzle'), g('earL', 'earR'), g('jaw'), g('nose'); arm, fore, paw = g('armL', 'armR', 'thighL', 'thighR'), g('foreL', 'foreR', 'shinL', 'shinR'), g('pawL', 'pawR', 'footL', 'footR'); body = g('torso', 'tail'); neck = g('neck')
    fl = body * .070 + neck * .076 + arm * .056 + fore * .030 + paw * .014 + head * .032 + muz * .0075 + jaw * .013 + ear * .022; fl += .022 * ramp(y, .98, 1.16) * ramp(z, .02, .2) * ramp(z, .68, .5); fl *= 1 - .5 * ramp(z, 1.14, 1.24) * head; fl *= 1 - .45 * ramp(y, .6, .5) * body
    dm = np.min(D[:, [i for i, n in enumerate(nm) if n == 'muzzle']], 1); dj = D[:, nm.index('jaw')]; lip = np.exp(-((dm - dj) / .0045) ** 2) * ramp(z, 1.18, 1.24) * (y < 1.0) * (y > .93); sole = (N[:, 1] < -.55) & (y < .035); leather = (nose > .5) | sole; mat = np.where(leather, 1, 0); fl = np.where(leather, 0, fl * (1 - np.clip(lip * 1.6, 0, 1)))
    comb = A(0, -.42, -1.) * (body + neck)[:, None] + np.stack([np.sign(x) * .10, np.full_like(x, -1), np.full_like(x, -.25)], 1) * (arm + fore)[:, None] + A(0, -.35, .9) * paw[:, None] + np.stack([x * 2.5, np.full_like(x, .12), np.full_like(x, -1)], 1) * (head + muz + jaw)[:, None] + A(0, 1, -.3) * ear[:, None]; comb = comb - N * (comb * N).sum(1, keepdims=True); comb /= np.linalg.norm(comb, axis=1, keepdims=True) + 1e-6
    r = np.random.default_rng(4); nz = sum(np.sin(V @ (r.normal(size=3) * f).astype(np.float32) + r.uniform(0, 6)) for f in (5, 9, 14, 22, 31, 47)) / 6
    mixc = lambda a, b, t: a * (1 - t[:, None]) + b * t[:, None]; c = np.tile(srgb('6a4427'), (len(V), 1)); c = mixc(c, srgb('8a6038'), np.clip(ramp(y, .82, 1.15) * .75 + nz * .22, 0, 1) * (body + neck)); c = mixc(c, srgb('3a2517'), np.clip(arm * .45 + fore * .95 + paw, 0, 1)); c = mixc(c, srgb('4a3120'), ramp(y, .62, .46) * body); c = mixc(c, srgb('7b5232'), head * .55); c = mixc(c, srgb('a07a52'), np.clip(muz + jaw * .7, 0, 1) * .85); c = mixc(c, srgb('4a2f1e'), ear * .7); eye = np.exp(-((np.abs(x) - .064) ** 2 + (y - 1.075) ** 2 + (z - 1.235) ** 2) / .0011); c = mixc(c, srgb('1c120c'), np.clip(eye * 1.1, 0, 1)); c = mixc(c, srgb('0d0909'), np.clip(lip * 1.5, 0, 1)); c = np.where(leather[:, None], srgb('17110f'), c)
    ao = np.ones(len(V))
    for h in (.03, .07, .13, .22): ao -= .30 * np.clip(h - field(V + N * h), 0, h) / h * (.9 if h < .1 else .7)
    ao = np.clip(ao, .12, 1) * (1 - .25 * ramp(y, .55, .0) * (paw < .3))
    vs = [np.zeros(len(V), DT)]; v = vs[0]; v['p'] = V; v['n'] = np.round(N * 127); v['f'] = np.clip(np.round(fl / .10 * 127), 0, 127); v['c'] = np.round(comb * 127); v['m'] = mat; v['col'][:, :3] = np.clip(c * 255, 0, 255); v['col'][:, 3] = ao * 255; v['j'] = top; w = np.round(tw * 255).astype(int); w[:, 0] += 255 - w.sum(1); v['w'] = w; ts = [T]; base = len(V); furT = len(T)
    def part(g, col, m, bone):
        nonlocal base; pv, pn, pf = g; u = np.zeros(len(pv), DT); u['p'] = pv; u['n'] = np.round(pn * 127); u['m'] = m; u['col'][:, :3] = srgb(col) * 255; u['col'][:, 3] = 255; u['j'][:, 0] = BI[bone]; u['w'][:, 0] = 255; fn = np.cross(pv[pf[:, 1]] - pv[pf[:, 0]], pv[pf[:, 2]] - pv[pf[:, 0]]); bad = (fn * pn[pf].mean(1)).sum(1) < 0; pf = pf.copy(); pf[bad] = pf[bad][:, ::-1]; vs.append(u); ts.append(pf + base); base += len(pv)
    for s, S in ((1, 'L'), (-1, 'R')):
        e = A(s * .0635, 1.074, 1.232); n = grad(e[None])[0]; n /= np.linalg.norm(n); e = e - n * (field(e[None])[0] - .0005); part(ball(e, .0165), '120a06', 2, 'head')
        for i in range(5):
            dx = (i - 2) * .031; X = s * .212 + dx; Z = .644 - abs(dx) * .45; part(horn((X, .050, Z), (X, .054, Z + .036), (X, .012, Z + .068), .0085), '3b3129', 3, 'paw' + S); X = s * .210 + dx * .92; Z = -.324 - abs(dx) * .45; part(horn((X, .044, Z), (X, .045, Z + .020), (X, .014, Z + .040), .0072), '3b3129', 3, 'foot' + S)
        part(horn((s * .030, .985, 1.372), (s * .031, .968, 1.374), (s * .029, .948, 1.366), .0065), 'd8cfb4', 3, 'head'); part(horn((s * .024, .952, 1.352), (s * .026, .972, 1.360), (s * .025, .988, 1.356), .0058), 'd8cfb4', 3, 'jaw')
    v = np.concatenate(vs); t = np.vstack(ts); assert len(v) < 65536, len(v)
    h = json.dumps(dict(nv=len(v), ni=int(t.size), nf=int(furT * 3), bones=BONES, J=[J[b] for b in BONES]), separators=(',', ':')).encode(); h += b' ' * ((4 - len(h) % 4) % 4); d = struct.pack('<4sI', b'BEAR', len(h)) + h + v.tobytes() + t.astype('<u2').tobytes(); open(f'{out}/bear_{tier}.bin', 'wb').write(d); print(tier, len(v), 'verts', len(t), 'tris', len(d) // 1024, 'KB', 'leather', int(leather.sum()), 'lip', int((lip > .5).sum()), '%.1fs' % (time.time() - t0))
build(1.0, 'hi'); build(1.75, 'lo')
