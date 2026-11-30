from flask import Flask, render_template, request, jsonify, send_from_directory, session, redirect, url_for
import numpy as np
import math
import os
import secrets
from auth_routes import bp as accounts_bp, init_auth, login_required, csrf_ok

app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.getenv("AEP_SECRET_KEY") or secrets.token_hex(32),
    DATABASE=os.path.join(app.instance_path, "analizador_pro.sqlite3"),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=False,  # Solo localhost; activar HTTPS al publicar.
    MAX_CONTENT_LENGTH=2 * 1024 * 1024,
)
os.makedirs(app.instance_path, exist_ok=True)
init_auth(app)
app.register_blueprint(accounts_bp)


def frame_element(E, A, I, L):
    EA, EI = E*A, E*I
    return np.array([
        [ EA/L, 0, 0, -EA/L, 0, 0],
        [ 0, 12*EI/L**3, 6*EI/L**2, 0, -12*EI/L**3, 6*EI/L**2],
        [ 0, 6*EI/L**2, 4*EI/L, 0, -6*EI/L**2, 2*EI/L],
        [-EA/L, 0, 0, EA/L, 0, 0],
        [ 0, -12*EI/L**3, -6*EI/L**2, 0, 12*EI/L**3, -6*EI/L**2],
        [ 0, 6*EI/L**2, 2*EI/L, 0, -6*EI/L**2, 4*EI/L]
    ], dtype=float)

def transform(c, s):
    R = np.array([[c,s,0],[-s,c,0],[0,0,1]], dtype=float)
    T = np.zeros((6,6))
    T[:3,:3] = R
    T[3:,3:] = R
    return T

def shape_point_load(P, a, L):
    # Consistent nodal loads for a point load in local +y direction.
    x = a/L
    return np.array([0, P*(1-3*x*x+2*x**3), P*L*(x-2*x*x+x**3),
                     0, P*(3*x*x-2*x**3), P*L*(-x*x+x**3)], dtype=float)


def solve_model(model):
    """Resuelve un modelo plano de pórtico 2D con 3 GDL por nodo.

    Convención: ux, uy, rz globales; qx y qy distribuidas en ejes locales.
    Elemento Euler-Bernoulli, pequeñas deformaciones y material elástico lineal.
    """
    nodes = np.asarray(model["nodes"], dtype=float)
    elements = model["elements"]
    n = len(nodes)
    if nodes.ndim != 2 or nodes.shape[1] != 2 or n < 2 or not elements:
        raise ValueError("El modelo requiere al menos dos nodos 2D y un elemento.")
    if not np.all(np.isfinite(nodes)):
        raise ValueError("Las coordenadas de los nodos deben ser finitas.")
    ndof = 3*n
    K = np.zeros((ndof, ndof), dtype=float)
    F = np.zeros(ndof, dtype=float)
    supports = model.get("supports", [[0,0,0] for _ in range(n)])
    if len(supports) != n or any(len(s) != 3 for s in supports):
        raise ValueError("Define tres restricciones (ux, uy, rz) para cada nodo.")
    for load in model.get("nodal_loads", []):
        i = int(load["node"])
        if i < 0 or i >= n: raise ValueError("Hay una carga nodal con un nodo inexistente.")
        vals = [float(load.get("fx",0)), float(load.get("fy",0)), float(load.get("mz",0))]
        if not np.all(np.isfinite(vals)): raise ValueError("Carga nodal no finita.")
        F[3*i:3*i+3] += vals
    element_data = []
    for ei, e in enumerate(elements):
        ni, nj = int(e["i"]), int(e["j"])
        if ni == nj or min(ni,nj) < 0 or max(ni,nj) >= n:
            raise ValueError(f"Conectividad inválida en el elemento {ei+1}.")
        dx,dy = nodes[nj]-nodes[ni]
        L = math.hypot(dx,dy)
        if L <= 1e-10: raise ValueError(f"El elemento {ei+1} tiene longitud cero.")
        c,s = dx/L,dy/L
        E,A,I = float(e["E"]),float(e["A"]),float(e["I"])
        if not np.all(np.isfinite([E,A,I])) or min(E,A,I) <= 0:
            raise ValueError(f"E, A e I deben ser finitos y positivos en el elemento {ei+1}.")
        kl = frame_element(E,A,I,L)
        T = transform(c,s)
        kg = T.T @ kl @ T
        dofs = [3*ni,3*ni+1,3*ni+2,3*nj,3*nj+1,3*nj+2]
        K[np.ix_(dofs,dofs)] += kg
        fl = np.zeros(6)
        qx = float(e.get("qx",0))
        qy = float(e.get("qy",0))
        if not np.all(np.isfinite([qx,qy])): raise ValueError("Carga distribuida no finita.")
        fl += np.array([qx*L/2,qy*L/2,qy*L**2/12,qx*L/2,qy*L/2,-qy*L**2/12])
        for pl in e.get("point_loads",[]):
            a=float(pl["a"]); P=float(pl["p"])
            if not np.all(np.isfinite([a,P])) or not 0 <= a <= L:
                raise ValueError(f"Carga puntual inválida en el elemento {ei+1}.")
            fl += shape_point_load(P,a,L)
        F[dofs] += T.T @ fl
        element_data.append((ei,e,L,T,kl,fl,dofs,c,s,qx,qy))
    restrained = []
    for i, sup in enumerate(supports):
        for j, fixed in enumerate(sup):
            if bool(fixed): restrained.append(3*i+j)
    restrained = sorted(set(restrained))
    free = [i for i in range(ndof) if i not in restrained]
    if not free: raise ValueError("Todos los grados de libertad están restringidos.")
    Kff = K[np.ix_(free,free)]
    # Symmetry and rank diagnostics; scaled rank tolerance avoids unit-dependent cutoff.
    scale = max(float(np.max(np.abs(Kff))), 1.0)
    rank = int(np.linalg.matrix_rank(Kff, tol=scale*1e-12))
    if rank < len(free):
        raise ValueError("La estructura es inestable o tiene mecanismos: revisa apoyos, conectividad y geometría.")
    cond = float(np.linalg.cond(Kff))
    try:
        d_free = np.linalg.solve(Kff,F[free])
    except np.linalg.LinAlgError:
        raise ValueError("No fue posible resolver la matriz reducida; revisa la estabilidad.")
    d = np.zeros(ndof)
    d[free] = d_free
    R = K @ d - F
    results = []
    for ei,e,L,T,kl,fl,dofs,c,s,qx,qy in element_data:
        dl = T @ d[dofs]
        end = kl @ dl - fl
        sample_points = [float(pl["a"]) for pl in e.get("point_loads",[])]
        xs = np.unique(np.concatenate((np.linspace(0,L,201), np.asarray(sample_points,dtype=float))))
        N=[]; V=[]; M=[]; vlocal=[]; ulocal=[]; xglobal=[]; yglobal=[]
        for x in xs:
            nval = -end[0] - qx*x
            vval = end[1] + qy*x
            mval = -end[2] + end[1]*x + qy*x*x/2
            for pl in e.get("point_loads",[]):
                if x >= float(pl["a"]):
                    vval += float(pl["p"])
                    mval += float(pl["p"])*(x-float(pl["a"]))
            N.append(float(nval)); V.append(float(vval)); M.append(float(mval))
        # Recover displacement along the member by integrating N/(EA) and
        # M/(EI), anchored at the solved i-end translation and rotation.
        # This captures curvature changes caused by point loads inside an element.
        du=[0.0]
        for k in range(1,len(xs)):
            dx=xs[k]-xs[k-1]
            du.append(du[-1]+0.5*(N[k-1]+N[k])/(E*A)*dx)
        slope_int=[0.0]
        v_int=[0.0]
        for k in range(1,len(xs)):
            x0,x1=xs[k-1],xs[k]
            dx=x1-x0
            xm=0.5*(x0+x1)
            mm=-end[2]+end[1]*xm+qy*xm*xm/2
            for pl in e.get("point_loads",[]):
                if xm >= float(pl["a"]):
                    mm += float(pl["p"])*(xm-float(pl["a"]))
            # Between point loads, M(x) is quadratic; integrate it exactly twice.
            m0,m1,mid=M[k-1],M[k],mm
            qa=2*(m1+m0-2*mid)/(dx*dx)
            qb=(m1-m0-qa*dx*dx)/dx
            slope_int.append(slope_int[-1]
                +(m0*dx+qb*dx*dx/2+qa*dx**3/3)/(E*I))
            v_int.append(v_int[-1]+slope_int[-2]*dx
                +(m0*dx*dx/2+qb*dx**3/6+qa*dx**4/12)/(E*I))
        for k,x in enumerate(xs):
            u=float(dl[0]+du[k])
            v=float(dl[1]+dl[2]*x+v_int[k])
            ulocal.append(u); vlocal.append(v)
            xglobal.append(float(nodes[int(e["i"]),0]+c*x - s*v))
            yglobal.append(float(nodes[int(e["i"]),1]+s*x + c*v))
        results.append({
            "element":ei+1,"node_i":int(e["i"])+1,"node_j":int(e["j"])+1,"length":L,
            "local_end_forces":end.tolist(),"local_displacements":dl.tolist(),
            "x":xs.tolist(),"N":N,"V":V,"M":M,
            "local_axial_displacement":ulocal,"local_transverse_displacement":vlocal,
            "deformed_x":xglobal,"deformed_y":yglobal,
            "max_abs_N":float(np.max(np.abs(N))),"max_abs_V":float(np.max(np.abs(V))),
            "max_abs_M":float(np.max(np.abs(M))),
            "max_abs_transverse_deflection":float(np.max(np.abs(vlocal))),
            "max_abs_axial_displacement":float(np.max(np.abs(ulocal)))
        })
    reactions=[]
    for i in range(n):
        if any(supports[i]):
            reactions.append({"node":i+1,"Fx":float(R[3*i]),"Fy":float(R[3*i+1]),"Mz":float(R[3*i+2])})
    disp=[{"node":i+1,"x":float(nodes[i,0]),"y":float(nodes[i,1]),
           "ux":float(d[3*i]),"uy":float(d[3*i+1]),"rz":float(d[3*i+2]),
           "translation":float(math.hypot(d[3*i],d[3*i+1]))} for i in range(n)]
    force_residual_x=float(np.sum(F[0::3])+np.sum(R[0::3]))
    force_residual_y=float(np.sum(F[1::3])+np.sum(R[1::3]))
    strain_energy=float(0.5*d@K@d)
    return {
        "reactions":reactions,"displacements":disp,"elements":results,
        "global_equilibrium":{"sum_Fx":force_residual_x,"sum_Fy":force_residual_y},
        "matrix_diagnostics":{
            "ndof":ndof,"restrained_dof":len(restrained),"free_dof":len(free),
            "rank_reduced":rank,"condition_number":cond,
            "strain_energy_kN_m":strain_energy,
            "free_dof_indices":[int(i+1) for i in free],
            "restrained_dof_indices":[int(i+1) for i in restrained],
            "K_global":K.tolist(),"F_global":F.tolist(),"D_global":d.tolist(),
            "K_reduced":Kff.tolist(),"F_reduced":F[free].tolist()
        }
    }

def build_preset(data):
    kind=data.get("kind","beam")
    E=float(data.get("E",200e6)) # E is entered in kN/m² (steel ≈ 200,000,000 kN/m²)
    # UI uses E in kN/m². Steel default 200,000,000 kN/m².
    A=float(data.get("A",0.02))
    I=float(data.get("I",8e-5))
    if kind=="beam":
        L=float(data.get("L",6))
        support=data.get("support","simple")
        nodes=[[0,0],[L,0]]
        supports={"simple":[[1,1,0],[0,1,0]],"fixed":[[1,1,1],[1,1,1]],"cantilever":[[1,1,1],[0,0,0]]}
        model={"nodes":nodes,"supports":supports[support],"elements":[{"i":0,"j":1,"E":E,"A":A,"I":I,
             "qy":-float(data.get("w",0)),"point_loads":[{"a":float(data.get("a",L/2)),"p":-float(data.get("P",0))}]}]}
        return model
    if kind=="column":
        H=float(data.get("H",3))
        # vertical member from fixed base to free top; global horizontal load at top.
        model={"nodes":[[0,0],[0,H]],"supports":[[1,1,1],[0,0,0]],
               "elements":[{"i":0,"j":1,"E":E,"A":A,"I":I}],
               "nodal_loads":[{"node":1,"fx":float(data.get("Hload",0)),"fy":-float(data.get("P",0))}]}
        return model
    if kind=="frame":
        L=float(data.get("L",6))
        H1=float(data.get("H1",data.get("H",3)))
        H2=float(data.get("H2",data.get("H",3)))
        if L <= 0 or H1 <= 0 or H2 <= 0:
            raise ValueError("La luz y las alturas de ambas columnas deben ser mayores que cero.")
        support_map = {
            "fixed": [1,1,1],
            "pinned": [1,1,0],
            "roller": [0,1,0]
        }
        s1=data.get("support1","fixed")
        s2=data.get("support2","fixed")
        if s1 not in support_map or s2 not in support_map:
            raise ValueError("Tipo de apoyo no reconocido para una de las columnas.")
        # Pórtico de dos columnas con alturas independientes y unión rígida
        # columna-viga. La viga puede quedar inclinada si H1 != H2.
        q=float(data.get("w",0))
        model={"nodes":[[0,0],[L,0],[0,H1],[L,H2]],
               "supports":[support_map[s1],support_map[s2],[0,0,0],[0,0,0]],
               "elements":[
                 {"i":0,"j":2,"E":E,"A":A,"I":I},
                 {"i":2,"j":3,"E":E,"A":A,"I":I,"qy":-q},
                 {"i":1,"j":3,"E":E,"A":A,"I":I}],
               "nodal_loads":[{"node":2,"fx":float(data.get("Q",0))/2},
                              {"node":3,"fx":float(data.get("Q",0))/2}]}
        return model
    raise ValueError("Tipo de estructura no reconocido.")

@app.route("/")
def index():
    if not session.get("user_id"):
        return redirect(url_for("accounts.login"))
    return render_template("index.html")

@app.route("/manifest.webmanifest")
def pwa_manifest():
    return send_from_directory(app.static_folder, "manifest.webmanifest", mimetype="application/manifest+json")

@app.route("/service-worker.js")
def pwa_service_worker():
    response = send_from_directory(app.static_folder, "service-worker.js", mimetype="application/javascript")
    response.headers["Service-Worker-Allowed"] = "/"
    response.headers["Cache-Control"] = "no-cache"
    return response

@app.route("/api/analyze", methods=["POST"])
@login_required
def analyze():
    """Analiza los tres modelos guiados y devuelve resultados claros y diagnóstico de equilibrio."""
    try:
        if not csrf_ok():
            return jsonify({"error": "Solicitud no autorizada (CSRF)."}), 400
        data = request.get_json(force=True)
        model = build_preset(data)
        result = solve_model(model)
        from auth_routes import record_event
        record_event("analysis_success", "institutional" if session.get("account_type") == "institutional" else "public", session.get("analytics_opt_in", False))
        result["model_summary"] = {
            "kind": data.get("kind"),
            "nodes": len(model["nodes"]),
            "elements": len(model["elements"])
        }

        # Equilibrio global: fuerzas y momentos externos equivalentes más reacciones.
        F = np.asarray(result["matrix_diagnostics"]["F_global"], dtype=float)
        coords = np.asarray(model["nodes"], dtype=float)
        rx = ry = rm = 0.0
        scale_x = scale_y = scale_m = 1.0
        for i, (x, y) in enumerate(coords):
            fx, fy, mz = F[3*i:3*i+3]
            rx += fx
            ry += fy
            rm += x*fy - y*fx + mz
            scale_x += abs(fx)
            scale_y += abs(fy)
            scale_m += abs(x*fy - y*fx + mz)
        for reaction in result["reactions"]:
            node = int(reaction["node"]) - 1
            x, y = coords[node]
            fx, fy, mz = reaction["Fx"], reaction["Fy"], reaction["Mz"]
            rx += fx
            ry += fy
            rm += x*fy - y*fx + mz
            scale_x += abs(fx)
            scale_y += abs(fy)
            scale_m += abs(x*fy - y*fx + mz)

        tol_x = max(1e-7, scale_x * 1e-8)
        tol_y = max(1e-7, scale_y * 1e-8)
        tol_m = max(1e-7, scale_m * 1e-8)
        equilibrium_ok = bool(
            np.all(np.isfinite([rx, ry, rm])) and
            abs(rx) <= tol_x and abs(ry) <= tol_y and abs(rm) <= tol_m
        )
        result["global_equilibrium"].update({"sum_M": float(rm)})
        result["diagnosis"] = {
            "analysis_solved": True,
            "equilibrium_ok": equilibrium_ok,
            "residual_x": float(rx),
            "residual_y": float(ry),
            "residual_m": float(rm),
            "tolerance_x": float(tol_x),
            "tolerance_y": float(tol_y),
            "tolerance_m": float(tol_m),
            "design_status": "not_evaluated",
            "message": "El equilibrio numérico no equivale a una verificación de seguridad o cumplimiento normativo."
        }
        return jsonify(result)
    except np.linalg.LinAlgError:
        return jsonify({"error": "No se pudo resolver el sistema. Revisa estabilidad, apoyos y propiedades."}), 400
    except Exception as ex:
        from auth_routes import record_event
        if session.get("user_id"):
            record_event("analysis_error", "institutional" if session.get("account_type") == "institutional" else "public", session.get("analytics_opt_in", False))
        return jsonify({"error": str(ex)}), 400

@app.route("/api/analyze-model", methods=["POST"])
@login_required
def analyze_model():
    """Endpoint para analizar modelos 2D definidos por nodos, barras, apoyos y cargas."""
    try:
        if not csrf_ok():
            return jsonify({"error": "Solicitud no autorizada (CSRF)."}), 400
        model = request.get_json(force=True)
        if not isinstance(model, dict):
            raise ValueError("Envía un objeto JSON con nodes, elements y supports.")
        result = solve_model(model)
        eqx = result["global_equilibrium"]["sum_Fx"]
        eqy = result["global_equilibrium"]["sum_Fy"]
        tol = 1e-7
        result["diagnosis"] = {
            "analysis_solved": True,
            "equilibrium_ok": bool(max(abs(eqx),abs(eqy)) <= tol),
            "residual_x": eqx, "residual_y": eqy, "tolerance": tol,
            "limitations": "Análisis lineal elástico 2D de primer orden; Euler-Bernoulli, pequeñas deformaciones y uniones rígidas."
        }
        return jsonify(result)
    except np.linalg.LinAlgError:
        return jsonify({"error":"Sistema singular: revisa estabilidad y restricciones."}),400
    except Exception as ex:
        return jsonify({"error":str(ex)}),400


if __name__=="__main__":
    app.run(host="127.0.0.1",port=5000,debug=False)
