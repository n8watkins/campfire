"""Bake per-vertex occlusion (inside mouths, hoods, under chins) into the spare byte 15 of each character vertex.
usage: bake_ao.py <people dir> id [id...]"""
import sys, json, struct
import numpy as np
import bpy  # noqa: provides mathutils
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def hemi(n):
    i = np.arange(n) + .5; r = np.sqrt(i / n); a = np.pi * (1 + 5 ** .5) * i
    return np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - i / n)], 1)

D = hemi(40)
for pid in sys.argv[2:]:
    f = f'{sys.argv[1]}/{pid}.bin'; b = bytearray(open(f, 'rb').read()); hl = struct.unpack_from('<I', b, 4)[0]; H = json.loads(b[8:8 + hl]); o = 8 + hl; nv, ni = H['nv'], H['ni']
    raw = np.frombuffer(bytes(b[o:o + nv * 28]), np.uint8).reshape(nv, 28); P = raw[:, 0:6].copy().view('<u2').astype(float) / 65535 * H['ext'] + np.array(H['lo']); N = raw[:, 8:11].copy().view('i1').astype(float) / 127; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    I = np.frombuffer(bytes(b[o + nv * 28:o + nv * 28 + ni * 2]), '<u2').astype(int); tris = []
    for s in H['subs']:
        if s['m'] != 'opacity': tris.append(I[s['s']:s['s'] + s['c']].reshape(-1, 3))
    T = np.concatenate(tris); bvh = BVHTree.FromPolygons([Vector(p) for p in P], T.tolist()); ao = np.ones(nv); key = {}
    up = np.where(np.abs(N[:, 1:2]) < .9, np.array([[0, 1., 0]]), np.array([[1., 0, 0]])); X = np.cross(up, N); X /= np.linalg.norm(X, axis=1, keepdims=True) + 1e-9; Y = np.cross(N, X); R = .22
    for v in range(nv):
        k = (tuple(np.round(P[v], 4)), tuple(np.round(N[v], 1)))
        if k in key: ao[v] = key[k]; continue
        W = D[:, 0:1] * X[v] + D[:, 1:2] * Y[v] + D[:, 2:3] * N[v]; p = Vector(P[v] + N[v] * .0025); s = 0.
        for w in W:
            d = bvh.ray_cast(p, Vector(w), R)[3]; s += 1. if d is None else (d / R) ** .8 * .9
        ao[v] = key[k] = s / len(W)
    a8 = np.clip(np.round(ao * 127), 0, 127).astype(np.uint8)
    for v in range(nv): b[o + v * 28 + 15] = int(a8[v])
    open(f, 'wb').write(b); print(pid, nv, 'ao min %.2f mean %.2f, share under .35: %.3f' % (ao.min(), ao.mean(), (ao < .35).mean()), flush=True)
