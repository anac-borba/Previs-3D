import json,sys,numpy as np
from scipy.spatial.transform import Rotation as Rt
from scipy.sparse import coo_matrix,diags
D=sys.argv[1].rstrip('/')+'/makehuman/data/'
V=[];F=[];FG=[];g=None
for l in open(D+'3dobjs/base.obj'):
    p=l.split()
    if not p: continue
    if p[0]=='v': V.append([float(x) for x in p[1:4]])
    elif p[0]=='g': g=p[1]
    elif p[0]=='f': F.append([int(x.split('/')[0])-1 for x in p[1:]]); FG.append(g)
V=np.array(V);FG=np.array(FG)
def alvo(n):
    d=np.zeros_like(V)
    for l in open(D+'targets/macrodetails/'+n+'.target'):
        if l[0]=='#' or not l.strip(): continue
        a=l.split(); d[int(a[0])]=[float(x) for x in a[1:4]]
    return d
esq=json.load(open(D+'rigs/default.mhskel')); pes=json.load(open(D+'rigs/default_weights.mhw'))['weights']
B=esq['bones']
def corpo(sexo):
    v=V.copy()
    for e in('african','asian','caucasian'): v+=alvo(f'{e}-{sexo}-young')/3
    v+=alvo(f'universal-{sexo}-young-averagemuscle-averageweight')
    return v
def posar(v,rot):
    J=lambda n:v[esq['joints'][n]].mean(0)
    G={}
    def gl(b):
        if b in G: return G[b]
        P=gl(B[b]['parent']) if B[b]['parent'] else np.eye(4)
        L=np.eye(4)
        if b in rot:
            h=J(B[b]['head']);R=Rt.identity()
            for ax,ang in rot[b]: R=(Rt.from_euler(ax,ang,degrees=True) if isinstance(ax,str) else Rt.from_rotvec(np.array(ax)*np.radians(ang)))*R
            L[:3,:3]=R.as_matrix();L[:3,3]=h-L[:3,:3]@h
        G[b]=P@L; return G[b]
    out=np.zeros_like(v);tot=np.zeros(len(v));vh=np.c_[v,np.ones(len(v))]
    for b,ws in pes.items():
        if not ws: continue
        i=np.array([a for a,_ in ws],int);w=np.array([x for _,x in ws]);M=gl(b)
        np.add.at(out,i,(vh[i]@M.T)[:,:3]*w[:,None]);np.add.at(tot,i,w)
    ok=tot>1e-6;out[ok]/=tot[ok,None];out[~ok]=v[~ok]
    return out
def tri(fs):
    o=[]
    for f in fs:
        o.append([f[0],f[1],f[2]])
        if len(f)==4:o.append([f[0],f[2],f[3]])
    return np.array(o)
def compacta(v,f):
    u,inv=np.unique(f,return_inverse=True);return v[u],inv.reshape(f.shape),u
def normais(v,f):
    n=np.zeros_like(v);fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for k in range(3):np.add.at(n,f[:,k],fn)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def suave(v,f,n,l=.5):
    e=np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]];e=np.r_[e,e[:,::-1]]
    A=coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(len(v),)*2).tocsr();A.data[:]=1
    A=diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A
    borda=set()
    from collections import Counter
    c=Counter(tuple(sorted(x)) for x in np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]].tolist())
    for (a,b),k in c.items():
        if k==1:borda|={a,b}
    m=np.ones(len(v),bool);m[list(borda)]=False
    be=np.array([k for k,n_ in c.items() if n_==1]).reshape(-1,2);AB=None
    if len(be):
        be=np.r_[be,be[:,::-1]];AB=coo_matrix((np.ones(len(be)),(be[:,0],be[:,1])),shape=(len(v),)*2).tocsr();AB=diags(1/np.maximum(np.asarray(AB.sum(1)).ravel(),1))@AB
    for i in range(n):
        q=A@v
        if AB is not None: q=np.where(m[:,None],q,AB@v)
        v=v+(q-v)*l
    return v
S=lambda s:{'L':1,'R':-1}[s]
def pose(tipo,sexo):
    r={}
    for s in 'LR':
        k=S(s)
        if tipo=='pe':
            r[f'upperarm01.{s}']=[('z',-39*k),('x',4)]
            r[f'lowerarm01.{s}']=[('y',-6*k),('x',-10),('z',5*k)]
            r[f'upperleg01.{s}']=[('z',-5*k)]
            r[f'clavicle.{s}']=[('z',-5*k)]
        else:
            r[f'upperarm01.{s}']=[('z',-34*k),('x',-30)]
            r[f'lowerarm01.{s}']=[('y',-34*k),('x',-32),('y',-22*k)]
            r[f'clavicle.{s}']=[('z',-5*k)]
            r[f'upperleg01.{s}']=[('z',-6*k),('x',-84)]
            r[f'lowerleg01.{s}']=[('x',86)]
    if tipo=='andando':
        for s in 'LR':
            k=S(s);f=1 if s=='L' else -1
            r[f'clavicle.{s}']=[('z',-5*k)]
            r[f'upperarm01.{s}']=[('z',-38*k),('x',20*f)]
            r[f'lowerarm01.{s}']=[('y',-6*k),('x',-22+8*f)]
            r[f'upperleg01.{s}']=[('z',-5*k),('x',-24 if f>0 else 14)]
            r[f'lowerleg01.{s}']=[('x',8 if f>0 else 24)]
            r[f'foot.{s}']=[('x',-4 if f>0 else 12)]
    r['spine03']=[('x',2 if tipo=='pe' else 5)]
    r['neck01']=[('x',4)]
    v=corpo(sexo);J=lambda n:v[esq['joints'][n]].mean(0)
    for s in 'LR':
        a=J(f'finger2-1.{s}____head');b=J(f'finger5-1.{s}____head');m=J(f'wrist.{s}____head')
        n=np.cross(a-m,b-m)*(1 if s=='L' else -1);n/=np.linalg.norm(n)
        for d in range(2,6):
            for j in range(1,4):
                h,q=J(f'finger{d}-{j}.{s}____head'),J(f'finger{d}-{j}.{s}____tail');e=np.cross(q-h,n*CURVA);e/=np.linalg.norm(e)
                r[f'finger{d}-{j}.{s}']=[(e,(9+2*d)*(1 if j<3 else .7))]
        r[f'finger1-2.{s}']=[('y',-10*S(s))]
    return r
CURVA=1
FA=lambda *gs:[F[i] for i in np.where(np.isin(FG,gs))[0]]
dom={}
for b,ws in pes.items():
    for a,x in ws:
        if x>dom.get(int(a),('',0))[1]:dom[int(a)]=(b,x)

import trimesh
def dq(q): return max(((dom.get(a,('',0))[0]) for a in q),key=[dom.get(a,('',0))[0] for a in q].count)
def fino(a,f,n=1):
    for _ in range(n): a,f=trimesh.remesh.subdivide(a,f)
    m=trimesh.Trimesh(a,f,process=False);m.merge_vertices();return np.array(m.vertices),np.array(m.faces)
def faz(sexo,tipo):
    v0=corpo(sexo);J=lambda n:v0[esq['joints'][n]].mean(0)
    v=posar(v0,pose(tipo,sexo));partes={}
    BR=('upperarm','lowerarm','shoulder','clavicle','wrist','finger','metacarpal');PE=('upperleg','lowerleg','foot','toe')
    qb=FA('body');qt=FA('helper-tights')
    c=lambda q:v0[q].mean(0)
    cint=J('spine05____head')[1]+.45;pesc=J('neck01____head');tor=J('foot.L____head')[1];pul=abs(J('wrist.L____head')[0])
    cam=[];cal=[]
    for q in qt:
        d=dq(q);p=c(q)
        if d.startswith(BR):
            if abs(p[0])<pul-.2: cam.append(q)
        elif d.startswith(('lowerleg','foot','toe')) or (d.startswith('upperleg')and p[1]<cint-.3):
            if p[1]>tor-.05: cal.append(q)
        else:
            if p[1]>cint-.75: cam.append(q)
            if p[1]<cint+.1: cal.append(q)
    for nome,qs,inf,su in(('calca',cal,.10,9),('camisa',cam,.17,10)):
        a,f,_=compacta(v,tri(qs));a=suave(a,f,su);a=a+normais(a,f)*inf;partes[nome]=(a,f)
    pele=[];sap=[];olhoY=J('eye.L____head')[1];olhoZ=J('eye.L____head')[2]
    for q in qb:
        d=dq(q);p=c(q)
        if p[1]<tor+.3: sap.append(q)
        elif p[1]>pesc[1]-.75 and abs(p[0])<1.0 or (d.startswith(BR) and abs(p[0])>pul-.7): pele.append(q)
    partes['pele']=compacta(v,tri(pele))[:2]
    sv=[];sf=[];n0=0
    for lado in(1,-1):
        ids=np.unique([x for q in sap for x in q if v0[x,0]*lado>0 and v0[x,1]<tor-.02])
        h=trimesh.convex.convex_hull(v[ids]);a,f=trimesh.remesh.subdivide_to_size(h.vertices,h.faces,.16);m_=trimesh.Trimesh(a,f);m_.merge_vertices();a,f=np.array(m_.vertices),np.array(m_.faces)
        a=suave(a,f,5);a=a+normais(a,f)*.1;sv.append(a);sf.append(f+n0);n0+=len(a)
    partes['sapato']=(np.concatenate(sv),np.concatenate(sf))
    orelha=olhoZ-1.05
    def couro(p,folga=0):
        if p[1]<olhoY-1.05-folga: return False
        z=p[2]
        if p[1]>olhoY+.62-.25*abs(p[0]): return True
        if z<orelha-.18: return p[1]>olhoY-.95-folga
        return p[1]>olhoY+.05 and abs(p[0])>.62 and z<olhoZ-.55
    cq=[q for q in qb if v0[q].mean(0)[1]>olhoY-1.6 and couro(c(q))]
    a,f,_=compacta(v,tri(cq));a=suave(a,f,6);a,f=fino(a,f,1);a=suave(a,f,18);n=normais(a,f);a=a+n*.05
    from collections import Counter
    cc=Counter(tuple(sorted(x)) for x in np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]].tolist());bd={x for k,q in cc.items() if q==1 for x in k}
    P=a[list(bd)];from scipy.spatial import cKDTree
    d=cKDTree(P).query(a)[0];w=np.clip(d/.45,0,1);w=w*w*(3-2*w)
    a=a+n*(.015+w*(.2 if sexo=='male' else .16))[:,None];partes['cabelo']=(a,f)
    if sexo=='female':
        m_=trimesh.creation.icosphere(2,.42);hd=[q for q in cq if c(q)[2]<orelha-.35];nuca=v[np.array(hd).ravel()];p0=nuca[np.argmin(nuca[:,2]+.35*abs(nuca[:,1]-np.median(nuca[:,1])))]
        partes['cabelo2']=(m_.vertices*[1.05,.95,.85]+p0*[0,1,1]+[0,-.1,-.2],np.array(m_.faces))
    eo=FA('helper-l-eye','helper-r-eye');zf=v0[np.array([x for q in eo for x in q])][:,2].max()
    iris=[q for q in eo if c(q)[2]>zf-.02];esc=[q for q in eo if not c(q)[2]>zf-.02]
    partes['olho']=compacta(v,tri(esc))[:2]
    if iris:partes['iris']=compacta(v,tri(iris))[:2]
    return partes,v0
if __name__=='__main__':
    out={}
    for sexo in('female','male'):
        for tipo in('pe','sentado','andando'):
            p,v0=faz(sexo,tipo);H=v0[tri(FA('body'))].reshape(-1,3)[:,1];e=1/(H.max()-H.min())
            chao=min(a[:,1].min() for a,_ in p.values());ref=chao
            out[f'{sexo}-{tipo}']={k:{'v':np.round((a-[0,ref,0])*e*[-1,1,-1],5).ravel().tolist(),'f':f.ravel().tolist()} for k,(a,f) in p.items()}
            print(sexo,tipo,{k:len(a) for k,(a,f) in p.items()})
    dados=bytearray();cab={};visto={}
    def guarda(b):
        b=bytes(b)
        if b not in visto: visto[b]=len(dados);dados.extend(b);dados.extend(b'\0'*(-len(dados)%4))
        return visto[b]
    for n,ps in out.items():
        sx,po=n.split('-');P={}
        for k,m in ps.items():
            v=np.array(m['v']);f=np.array(m['f'],np.uint16)
            P[k]=[guarda(np.round(v*20000).astype('<i2').tobytes()),len(v),guarda(f.astype('<u2').tobytes()),len(f)]
        topo=max(max(m['v'][1::3]) for m in ps.values())
        cab[{'female':'feminino','male':'masculino'}[sx]+'-'+po]={'topo':round(topo,4),'partes':P}
    h=json.dumps(cab,separators=(',',':')).encode();h+=b' '*(-len(h)%4)
    open('atores/atores.bin','wb').write(len(h).to_bytes(4,'little')+h+dados)
    print(len(h)+len(dados),{k:v['topo'] for k,v in cab.items()})
