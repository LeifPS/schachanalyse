# Wandelt lc0/Maia-Gewichte (.pb.gz) in ein kompaktes Float16-Binärformat um.
# Aufruf: python3 scripts/gen-maia.py public/maia maia-1100.pb.gz … (Gewichte: github.com/CSSLab/maia-chess, GPL-3.0)
# Braucht net_pb2.py aus lc0 net.proto (python -m grpc_tools.protoc), Ordner per LC0_PROTO_DIR.
import gzip, os, sys, struct, numpy as np
sys.path.insert(0, os.environ.get('LC0_PROTO_DIR', '.'))
import net_pb2
EPS = 1e-5

def lay(l):
    if len(l.params) == 0: return None
    u = np.frombuffer(l.params, dtype='<u2').astype(np.float64)
    return (l.min_val + u / 65535.0 * (l.max_val - l.min_val)).astype(np.float32)

def conv_bn(cb, cin, cout, k):
    W = lay(cb.weights).reshape(cout, cin, k, k)
    b = lay(cb.biases); b = np.zeros(cout, np.float32) if b is None else b
    m = lay(cb.bn_means)
    if m is not None:
        v = lay(cb.bn_stddivs); g = lay(cb.bn_gammas); be = lay(cb.bn_betas)
        if g is None: g = np.ones(cout, np.float32)
        if be is None: be = np.zeros(cout, np.float32)
        s = g / np.sqrt(v + EPS)
        W = W * s[:, None, None, None]
        b = (b - m) * s + be
    return W.astype(np.float32), b.astype(np.float32)

def load(path):
    n = net_pb2.Net(); n.ParseFromString(gzip.open(path).read()); w = n.weights
    F = len(lay(w.input.bn_means))
    net = {'F': F, 'blocks': []}
    net['in'] = conv_bn(w.input, 112, F, 3)
    for r in w.residual:
        c1 = conv_bn(r.conv1, F, F, 3); c2 = conv_bn(r.conv2, F, F, 3)
        se1 = len(lay(r.se.b1))
        se = (lay(r.se.w1).reshape(se1, F), lay(r.se.b1), lay(r.se.w2).reshape(2 * F, se1), lay(r.se.b2))
        net['blocks'].append((c1, c2, se))
    net['p1'] = conv_bn(w.policy1, F, F, 3)
    PC = len(lay(w.policy.biases))
    net['p'] = conv_bn(w.policy, F, PC, 3)
    VC = len(lay(w.value.bn_means))
    net['v'] = conv_bn(w.value, F, VC, 1)
    VF = len(lay(w.ip1_val_b))
    net['v1'] = (lay(w.ip1_val_w).reshape(VF, VC * 64), lay(w.ip1_val_b))
    net['v2'] = (lay(w.ip2_val_w).reshape(3, VF), lay(w.ip2_val_b))
    net['SE'] = se1; net['PC'] = PC; net['VC'] = VC; net['VF'] = VF
    return net

def tensors(net):
    out = [*net['in']]
    for c1, c2, se in net['blocks']: out += [*c1, *c2, *se]
    out += [*net['p1'], *net['p'], *net['v'], *net['v1'], *net['v2']]
    return out

def write(net, path):
    hdr = struct.pack('<4s8I', b'MAIA', 1, len(net['blocks']), net['F'], net['SE'], net['PC'], net['VC'], net['VF'], 0)
    body = b''.join(np.ascontiguousarray(t, dtype=np.float32).astype('<f2').tobytes() for t in tensors(net))
    open(path, 'wb').write(hdr + body)

if __name__ == '__main__':
    for p in sys.argv[2:]:
        net = load(p)
        name = p.split('/')[-1].replace('.pb.gz', '.bin')
        write(net, sys.argv[1] + '/' + name)
        print(name, net['F'], len(net['blocks']), net['SE'], net['PC'], net['VC'], net['VF'])
