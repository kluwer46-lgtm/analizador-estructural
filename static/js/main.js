const $ = id => document.getElementById(id);
let kind = "beam";
const configs = {
  beam: { title: "Datos de la viga", fields: [
    ["L", "Longitud de la viga L (m)", 6],
    ["support", "Tipo de apoyo", "simple", "select", [["simple","Simplemente apoyada"],["fixed","Empotrada en ambos extremos"],["cantilever","Voladizo"]]],
    ["P", "Carga puntual P", 12], ["a", "Distancia de la carga desde la izquierda a (m)", 2], ["w", "Carga distribuida w", 0]
  ]},
  column: { title: "Datos de la columna", fields: [
    ["H", "Altura de la columna H (m)", 3], ["P", "Carga axial vertical P", 20], ["Hload", "Carga horizontal en la parte superior", 5]
  ]},
  frame: { title: "Datos del pórtico", fields: [
    ["L", "Distancia entre columnas L (m)", 6], ["H1", "Altura de columna izquierda H₁ (m)", 3],
    ["support1", "Apoyo izquierdo", "fixed", "select", [["fixed","Empotrado"],["pinned","Fijo (articulado)"],["roller","Móvil (rodillo horizontal)"]]],
    ["H2", "Altura de columna derecha H₂ (m)", 3],
    ["support2", "Apoyo derecho", "fixed", "select", [["fixed","Empotrado"],["pinned","Fijo (articulado)"],["roller","Móvil (rodillo horizontal)"]]],
    ["w", "Carga distribuida sobre la viga w", 10], ["Q", "Carga horizontal total Q", 20]
  ]}
};

function renderFields() {
  const cfg = configs[kind];
  $("form-title").textContent = cfg.title;
  $("fields").innerHTML = cfg.fields.map(f => {
    if (f[3] === "select") return `<label>${f[1]}<select id="${f[0]}">${f[4].map(o => `<option value="${o[0]}">${o[1]}</option>`).join("")}</select></label>`;
    return `<label>${f[1]}<input id="${f[0]}" type="number" value="${f[2]}" step="any" required></label>`;
  }).join("");
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.kind === kind));
  refreshLoadLabels();
  drawPreview();
}

function sendAggregateEvent(eventName) {
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || "";
  fetch("/api/analytics/event", {method:"POST", headers:{"Content-Type":"application/json","X-CSRF-Token":csrf}, body:JSON.stringify({event:eventName})}).catch(()=>{});
}
document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => {
  kind = btn.dataset.kind;
  sendAggregateEvent(`module_${kind}`);
  renderFields();
  $("results").classList.add("hidden");
  $("error").textContent = "";
}));
$("force-unit").addEventListener("change", refreshLoadLabels);
$("line-unit").addEventListener("change", refreshLoadLabels);

function num(id, fallback = 0) { const el = $(id); return el ? Number(el.value) : fallback; }
function fmt(value, digits = 4) { return Number(value || 0).toLocaleString("es-PE", { maximumFractionDigits: digits, minimumFractionDigits: 0 }); }
const FORCE_TO_KN = { kN: 1, N: 0.001, kgf: 0.00980665, tf: 9.80665 };
const LINE_TO_KN_M = { "kN/m": 1, "N/m": 0.001, "kgf/m": 0.00980665, "tf/m": 9.80665 };
function chosenUnit(id, fallback) { return $(id)?.value || fallback; }
function refreshLoadLabels() {
  const fu = chosenUnit("force-unit", "kN");
  const wu = chosenUnit("line-unit", "kN/m");
  document.querySelectorAll("#fields label").forEach(label => {
    const input = label.querySelector("input");
    if (!input) return;
    if (!label.dataset.baseLabel) {
      label.dataset.baseLabel = label.childNodes[0]?.textContent?.trim() || "";
    }
    const id = input.id;
    const unit = id === "w" ? wu : (["P", "Hload", "Q"].includes(id) ? fu : "");
    const textNode = [...label.childNodes].find(n => n.nodeType === Node.TEXT_NODE);
    if (textNode && unit) textNode.textContent = `${label.dataset.baseLabel} (${unit})`;
  });
}
function getData() {
  const d = { kind, E: num("E", 200000000) };
  configs[kind].fields.forEach(f => { const el = $(f[0]); if (el) d[f[0]] = f[3] === "select" ? el.value : Number(el.value); });
  // El solucionador usa kN y kN/m internamente. Convertimos solo la copia enviada al motor.
  const forceFactor = FORCE_TO_KN[chosenUnit("force-unit", "kN")];
  const lineFactor = LINE_TO_KN_M[chosenUnit("line-unit", "kN/m")];
  ["P", "Hload", "Q"].forEach(id => { if (typeof d[id] === "number") d[id] *= forceFactor; });
  if (typeof d.w === "number") d.w *= lineFactor;
  const section = $("section").value;
  if (section === "rect") {
    const b = num("b"), h = num("h");
    if (b <= 0 || h <= 0) throw Error("El ancho y el alto de la sección deben ser mayores que cero.");
    d.A = b * h; d.I = b * Math.pow(h, 3) / 12;
  } else if (section === "circ") {
    const dia = num("b");
    if (dia <= 0) throw Error("El diámetro debe ser mayor que cero.");
    d.A = Math.PI * dia * dia / 4; d.I = Math.PI * Math.pow(dia, 4) / 64;
  } else {
    d.A = num("A"); d.I = num("I");
  }
  if (Object.entries(d).some(([,v]) => typeof v === "number" && !Number.isFinite(v))) throw Error("Hay un dato numérico vacío o no válido. Revísalo.");
  if (d.E <= 0 || d.A <= 0 || d.I <= 0) throw Error("E, A e I deben ser mayores que cero. Revisa las propiedades de material y sección.");
  if (kind === "beam" && (d.L <= 0 || d.a < 0 || d.a > d.L)) throw Error("La longitud debe ser positiva y la carga puntual debe estar entre 0 y L.");
  if (kind === "column" && d.H <= 0) throw Error("La altura de la columna debe ser mayor que cero.");
  if (kind === "frame" && (d.L <= 0 || d.H1 <= 0 || d.H2 <= 0)) throw Error("La luz y las dos alturas deben ser mayores que cero.");
  return d;
}

function drawPreview() {
  let svg = "";
  if (kind === "beam") {
    const L = Math.max(num("L", 6), .01), a = Math.max(0, Math.min(L, num("a", 2))), x = 70 + 480 * a / L;
    const support = $("support")?.value || "simple";
    const supportSvg = support === "simple"
      ? `<path d="M70 155 L53 181 H87 Z M550 155 L533 181 H567 Z" fill="#183d60"/><path d="M53 185 H87 M533 185 H567" stroke="#183d60" stroke-width="2"/>`
      : support === "fixed"
        ? `<path d="M70 112 V178 M58 116 l12 8 m-12 4 l12 8 m-12 4 l12 8 m-12 4 l12 8 M550 112 V178 M538 116 l12 8 m-12 4 l12 8 m-12 4 l12 8 m-12 4 l12 8" stroke="#183d60" stroke-width="2.2" fill="none"/>`
        : `<path d="M70 155 L53 181 H87 Z" fill="#183d60"/><path d="M53 185 H87 M550 155 V178 M538 185 H562 M538 192 H562" stroke="#183d60" stroke-width="2" fill="none"/>`;
    svg = `<svg viewBox="0 0 620 270" width="100%" height="100%" role="img" aria-label="Viga con apoyos y cargas"><line x1="70" y1="145" x2="550" y2="145" stroke="#2185bd" stroke-width="9" stroke-linecap="round"/>${supportSvg}${num("P",12)>0?`<path d="M${x} 45 V125 l-7 -12 m7 12 l7 -12" fill="none" stroke="#d98735" stroke-width="3"/><text x="${x+12}" y="55" class="svg-label">P</text>`:""}${num("w",0)>0?Array.from({length:12},(_,i)=>{const xx=90+i*40;return `<path d="M${xx} 55 V120 l-5 -9 m5 9 l5 -9" stroke="#d98735" stroke-width="1.7" fill="none"/>`}).join("")+`<text x="310" y="40" class="svg-label">w</text>`:""}<text x="310" y="225" text-anchor="middle" class="svg-label">L = ${fmt(L,2)} m</text></svg>`;
  } else if (kind === "column") {
    svg = `<svg viewBox="0 0 620 270" width="100%" height="100%" role="img" aria-label="Columna en voladizo con cargas"><path d="M235 220 H385 M245 220 l-15 20 m35 -20 l-15 20 m35 -20 l-15 20 m35 -20 l-15 20 m35 -20 l-15 20" stroke="#183d60" stroke-width="2.5" fill="none"/><line x1="310" y1="220" x2="310" y2="45" stroke="#2185bd" stroke-width="10"/><path d="M310 18 V40 l-7 -10 m7 10 l7 -10" stroke="#d98735" stroke-width="3" fill="none"/><text x="327" y="25" class="svg-label">P</text><path d="M310 65 H435 l-10 -7 m10 7 l-10 7" stroke="#d98735" stroke-width="3" fill="none"/><text x="444" y="69" class="svg-label">H</text><text x="330" y="140" class="svg-label">H = ${fmt(num("H",3),2)} m</text></svg>`;
  } else {
    const left = Math.max(num("H1",3),.01), right = Math.max(num("H2",3),.01), yb = 220, scale = 135 / Math.max(left,right), yl = yb-left*scale, yr = yb-right*scale;
    svg = `<svg viewBox="0 0 620 270" width="100%" height="100%" role="img" aria-label="Pórtico de un vano con dos columnas"><path d="M150 ${yb} V${yl} L470 ${yr} V${yb}" stroke="#2185bd" stroke-width="9" fill="none" stroke-linejoin="round"/><path d="M132 ${yb} h36 m-31 0 l-10 12 m22 -12 l-10 12 m22 -12 l-10 12 M452 ${yb} h36 m-31 0 l-10 12 m22 -12 l-10 12 m22 -12 l-10 12" stroke="#183d60" stroke-width="2" fill="none"/>${Array.from({length:7},(_,i)=>{const x=190+i*40,y=yl+(yr-yl)*(x-150)/320;return `<path d="M${x} ${y-32} V${y-9} l-5 -8 m5 8 l5 -8" stroke="#d98735" stroke-width="1.7" fill="none"/>`}).join("")}<text x="310" y="22" text-anchor="middle" class="svg-label">w</text><text x="310" y="258" text-anchor="middle" class="svg-label">L = ${fmt(num("L",6),2)} m</text><text x="115" y="${(yl+yb)/2}" text-anchor="end" class="svg-label">H₁ ${fmt(left,1)} m</text><text x="505" y="${(yr+yb)/2}" class="svg-label">H₂ ${fmt(right,1)} m</text></svg>`;
  }
  $("model-view").innerHTML = svg;
}


document.addEventListener("input", e => { if (e.target.closest("#fields") || ["b","h","E","A","I"].includes(e.target.id)) drawPreview(); });
document.addEventListener("change", e => {
  if (e.target.id === "section") updateSectionFields();
  if (e.target.id === "material") updateMaterial();
  if (e.target.closest("#fields")) drawPreview();
});
function updateMaterial() {
  const material = $("material").value;
  if (material === "steel") $("E").value = "200000000";
  if (material === "concrete") $("E").value = "25000000";
}
$("E").addEventListener("input", () => { if ($("material").value !== "custom") $("material").value = "custom"; });

function updateSectionFields() {
  const type = $("section").value;
  $("direct-props").classList.toggle("hidden", type !== "custom");
  $("section-extra").classList.toggle("hidden", type === "custom");
  $("dim1-label").firstChild.textContent = type === "circ" ? "Diámetro d (m)" : "Ancho b (m)";
  $("dim2-label").classList.toggle("hidden", type === "circ");
}

function table(headers, rows) {
  if (!rows.length) return "<p class='helper'>No hay datos para mostrar.</p>";
  return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${v}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function peak(elements, key) {
  let best = { value: 0, element: elements.length ? elements[0].element : "—", x: 0, signed: 0 };
  elements.forEach(e => e[key].forEach((v,i) => { if (Math.abs(v) > Math.abs(best.value)) best = {value: v, signed: v, element: e.element, x: e.x[i]}; }));
  return best;
}
function renderResults(r, data) {
  window.__currentResults = r;
  const elements = r.elements || [], pN=peak(elements,"N"), pV=peak(elements,"V"), pM=peak(elements,"M");
  const maxDisp = Math.max(0,...(r.displacements||[]).map(n=>n.translation||0));
  const maxDeflection = Math.max(0,...elements.map(e=>e.max_abs_transverse_deflection||0));
  const maxRot = Math.max(0,...(r.displacements||[]).map(n=>Math.abs(n.rz||0)));
  const dg = r.diagnosis || {}, eqOK = dg.equilibrium_ok === true;
  $("result-caption").textContent = `${data.kind === "beam" ? "Viga" : data.kind === "column" ? "Columna" : "Pórtico"} · ${r.model_summary.nodes} nodos · ${r.model_summary.elements} elementos.`;
  $("diagnosis").className = `diagnosis-card ${eqOK ? "" : "warn"}`;
  $("diagnosis").innerHTML = `<b>${eqOK ? "✓ Análisis matemático resuelto y equilibrio verificado" : "! Análisis resuelto: revisa el equilibrio"}</b><p>${eqOK ? "La suma de fuerzas horizontales y verticales, incluyendo las reacciones, está dentro de la tolerancia numérica." : "El residuo de equilibrio supera la tolerancia utilizada. Revisa el modelo antes de interpretar los resultados."} Esta comprobación es numérica: no determina si la estructura es segura ni si cumple una norma de diseño.</p>`;
  $("kpis").innerHTML = [
    ["Fuerza axial máxima |N|",Math.abs(pN.value),"kN",`Elemento ${pN.element} · x = ${fmt(pN.x,3)} m`],
    ["Cortante máximo |V|",Math.abs(pV.value),"kN",`Elemento ${pV.element} · x = ${fmt(pV.x,3)} m`],
    ["Momento máximo |M|",Math.abs(pM.value),"kN·m",`Elemento ${pM.element} · x = ${fmt(pM.x,3)} m`],
    ["Desplazamiento nodal máximo",maxDisp,"m","Magnitud de traslación en los nodos"],
    ["Flecha transversal máxima",maxDeflection,"m","Deformación a lo largo de los elementos"],
    ["Rotación nodal máxima",maxRot,"rad","Giro absoluto máximo en los nodos"]
  ].map(v=>`<div class="kpi"><span>${v[0]}</span><b>${fmt(v[1],7)}</b><small>${v[2]} · ${v[3]}</small></div>`).join("");

  $("reactions").innerHTML = table(["Nodo","Fx (kN)","Fy (kN)","Mz (kN·m)"],(r.reactions||[]).map(x=>[x.node,fmt(x.Fx),fmt(x.Fy),fmt(x.Mz)]));
  $("displacements").innerHTML = table(["Nodo","ux (m)","uy (m)","|u| (m)","rz (rad)"],(r.displacements||[]).map(x=>[x.node,fmt(x.ux,7),fmt(x.uy,7),fmt(x.translation,7),fmt(x.rz,7)]));
  $("deformation-summary").innerHTML = `<div class="diagnosis-details"><div><b>Traslación nodal máxima</b><span>${fmt(maxDisp,8)} m</span></div><div><b>Flecha transversal máxima</b><span>${fmt(maxDeflection,8)} m</span></div><div><b>Rotación nodal máxima</b><span>${fmt(maxRot,8)} rad</span></div></div>`;

  $("interpretation").innerHTML = [
    ["Fuerza axial",`El mayor valor absoluto es ${fmt(Math.abs(pN.value),4)} kN en el elemento ${pN.element}, a ${fmt(pN.x,3)} m de su inicio. Según la convención del programa, N positivo representa tracción y N negativo representa compresión. El signo debe revisarse junto con el diagrama.`],
    ["Fuerza cortante",`El mayor valor absoluto es ${fmt(Math.abs(pV.value),4)} kN en el elemento ${pV.element}, a ${fmt(pV.x,3)} m. Representa la acción interna transversal en la sección.`],
    ["Momento flector",`El mayor valor absoluto es ${fmt(Math.abs(pM.value),4)} kN·m en el elemento ${pM.element}, a ${fmt(pM.x,3)} m. Esa es la ubicación donde el momento calculado alcanza su mayor magnitud.`],
    ["Desplazamientos y deformación",`La mayor traslación nodal es ${fmt(maxDisp,7)} m y la flecha transversal máxima reportada es ${fmt(maxDeflection,7)} m. Compara estos valores con límites de servicio aplicables antes de evaluar un diseño.`],
    ["Reacciones y equilibrio",eqOK?"Las reacciones equilibran las cargas aplicadas dentro de la tolerancia numérica del análisis.":"El equilibrio global no está dentro de la tolerancia. Revisa cargas, apoyos y geometría antes de usar estos resultados."],
    ["Qué significa el resultado", "Los valores describen la respuesta del modelo matemático con las propiedades, apoyos y cargas ingresadas. Sirven como orientación preliminar para entender el comportamiento de la estructura, pero no equivalen a una aprobación de seguridad ni a una verificación normativa."]
  ].map((v,i)=>`<article class="interpret-card"><span class="interpret-number">${String(i+1).padStart(2,"0")}</span><div><b>${v[0]}</b><p>${v[1]}</p></div></article>`).join("");

  renderCharts(elements);
  renderDeformed(r);
  renderAdvanced(r);
  $("results").classList.remove("hidden");
  $("results").scrollIntoView({behavior:"smooth",block:"start"});
}

function renderCharts(elements) {
  $("charts").innerHTML = elements.map(e=>`<div class="element-charts"><div class="element-heading"><b>Elemento ${e.element} · longitud ${fmt(e.length,3)} m</b></div>${[["N","Fuerza axial","kN"],["V","Fuerza cortante","kN"],["M","Momento flector","kN·m"]].map(([key,label,unit])=>`<div class="chart-pair"><div><div class="chart-caption"><b>${key} · ${label} (${unit})</b></div><div id="plot${key}${e.element}" class="chart"></div></div><div class="chart-explain">${key==="N"?"N positivo indica tracción y N negativo indica compresión, según la convención del programa.":key==="V"?"Los cambios de la curva muestran cómo varía el cortante a lo largo del elemento.":"Los valores de mayor magnitud identifican las zonas con mayor momento flector."}</div></div>`).join("")}</div>`).join("");
  if (!window.Plotly) { $("charts").insertAdjacentHTML("afterbegin","<p class='helper'>No se pudo cargar el motor de gráficos. Comprueba tu conexión a internet.</p>"); return; }
  elements.forEach(e=>[["N","Fuerza axial","kN"],["V","Fuerza cortante","kN"],["M","Momento flector","kN·m"]].forEach(([key,label,unit])=>{
    const values=e[key], max=Math.max(...values.map(v=>Math.abs(v))), idx=values.findIndex(v=>Math.abs(v)===max), color=key==="M"?"#d98735":"#1976ad";
    Plotly.newPlot($(`plot${key}${e.element}`),[
      {x:e.x,y:values,type:"scatter",mode:"lines",name:label,line:{color,width:2.7},fill:"tozeroy",fillcolor:key==="M"?"rgba(217,135,53,.12)":"rgba(25,118,173,.09)",hovertemplate:"x = %{x:.3f} m<br>Valor = %{y:.4f} "+unit+"<extra></extra>"},
      {x:[e.x[idx]],y:[values[idx]],type:"scatter",mode:"markers",marker:{color:"#bd5146",size:8},hovertemplate:"Extremo<br>x = %{x:.3f} m<br>Valor = %{y:.4f} "+unit+"<extra></extra>"}
    ],{margin:{l:68,r:24,t:14,b:52},height:270,autosize:true,showlegend:false,paper_bgcolor:"#fff",plot_bgcolor:"#fff",xaxis:{title:"Distancia x (m)",gridcolor:"#edf1f4",zeroline:false},yaxis:{title:unit,gridcolor:"#edf1f4",zeroline:true,zerolinecolor:"#8294a3"},font:{family:"Arial",size:10,color:"#61778b"}},{responsive:true,displaylogo:false,modeBarButtonsToRemove:["lasso2d","select2d"]});
  }));
}
function renderDeformed(r) {
  const elements=r.elements||[];
  const target=$("deformed-shape");
  if (!window.Plotly || !elements.length) {
    target.textContent="No hay datos de deformada para mostrar.";
    return;
  }
  const maxReal=Math.max(1e-12,
    ...(r.displacements||[]).map(n=>n.translation||0),
    ...elements.map(e=>e.max_abs_transverse_deflection||0),
    ...elements.map(e=>e.max_abs_axial_displacement||0));
  const original=[], deformed=[], traces=[];
  const selected=$("deform-scale")?.value||"auto";
  const geometrySpan=Math.max(1,...elements.map(e=>e.length));
  const amp=selected==="auto" ? Math.min(100,Math.max(1,.18*geometrySpan/maxReal)) : Number(selected);

  elements.forEach(e=>{
    const ni=r.displacements[e.node_i-1], nj=r.displacements[e.node_j-1];
    const c=(nj.x-ni.x)/e.length, sn=(nj.y-ni.y)/e.length;
    const ox=[ni.x,nj.x], oy=[ni.y,nj.y];
    const dx=e.x.map((x,i)=>ni.x+c*x+amp*(c*e.local_axial_displacement[i]-sn*e.local_transverse_displacement[i]));
    const dy=e.x.map((x,i)=>ni.y+sn*x+amp*(sn*e.local_axial_displacement[i]+c*e.local_transverse_displacement[i]));
    original.push(...ox.map((x,i)=>[x,oy[i]]));
    deformed.push(...dx.map((x,i)=>[x,dy[i]]));
    traces.push({x:ox,y:oy,type:"scatter",mode:"lines+markers",name:`Original ${e.element}`,
      line:{color:"#9aa9b5",width:3,dash:"dot"},marker:{size:5},
      hovertemplate:"Original<br>X=%{x:.4f} m<br>Y=%{y:.4f} m<extra></extra>"});
    traces.push({x:dx,y:dy,type:"scatter",mode:"lines",name:`Deformada ${e.element}`,
      line:{color:"#df8a35",width:3},
      hovertemplate:"Deformada amplificada<br>X=%{x:.4f} m<br>Y=%{y:.4f} m<extra></extra>"});
  });
  const all=[...original,...deformed];
  const xs=all.map(p=>p[0]), ys=all.map(p=>p[1]);
  const xr=Math.max(1e-6,Math.max(...xs)-Math.min(...xs));
  const yr=Math.max(1e-6,Math.max(...ys)-Math.min(...ys));
  const px=xr*.08, py=yr*.12;
  const layout={
    autosize:true,height:380,margin:{l:68,r:28,t:28,b:58},
    paper_bgcolor:"#fff",plot_bgcolor:"#fff",
    transition:{duration:0},uirevision:"deformada-plana-estable",dragmode:false,
    xaxis:{title:"X (m)",range:[Math.min(...xs)-px,Math.max(...xs)+px],gridcolor:"#edf1f4",zeroline:true,automargin:true},
    yaxis:{title:"Y (m)",range:[Math.min(...ys)-py,Math.max(...ys)+py],gridcolor:"#edf1f4",zeroline:true,automargin:true,scaleanchor:"x",scaleratio:1},
    legend:{orientation:"h",y:-.24},
    annotations:[{xref:"paper",yref:"paper",x:1,y:1,text:`Amplificación gráfica: ${fmt(amp,1)}×`,showarrow:false,xanchor:"right"}]
  };
  const config={responsive:true,displaylogo:false,staticPlot:true,scrollZoom:false,
    modeBarButtonsToRemove:["lasso2d","select2d"]};
  // react actualiza la misma figura sin recrear la escena ni aplicar transiciones.
  Plotly.react(target,traces,layout,config);
}

function renderAdvanced(r) {
  const md=r.matrix_diagnostics||{};
  $("matrix-summary").innerHTML=`<div class="diagnosis-details"><div><b>Grados de libertad</b><span>${md.ndof||0}</span></div><div><b>GDL libres</b><span>${md.free_dof||0}</span></div><div><b>Rango de K reducida</b><span>${md.rank_reduced||0}</span></div><div><b>Número de condición</b><span>${fmt(md.condition_number,5)}</span></div><div><b>Energía de deformación</b><span>${fmt(md.strain_energy_kN_m,6)} kN·m</span></div></div><p class="helper">El rango completo de la matriz reducida es necesario para una solución única. El número de condición ayuda a identificar posibles sensibilidades numéricas.</p>`;
  const matrixTable=(name,mat)=>`<h4>${name}</h4>${table(["Fila",...mat.map((_,i)=>"GDL "+(i+1))],mat.map((row,i)=>[i+1,...row.map(v=>fmt(v,4))]))}`;
  const vecTable=(name,vec)=>`<h4>${name}</h4>${table(["GDL","Valor"],vec.map((v,i)=>[i+1,fmt(v,8)]))}`;
  $("global-matrices").innerHTML=matrixTable("Matriz global [K]",md.K_global||[])+vecTable("Vector global [F]",md.F_global||[])+vecTable("Desplazamientos globales [D]",md.D_global||[]);
  $("reduced-matrices").innerHTML=matrixTable("Matriz reducida [Kff]",md.K_reduced||[])+vecTable("Vector reducido [Ff]",md.F_reduced||[]);
}

$("section").addEventListener("change",updateSectionFields);
$("deform-scale").addEventListener("change",()=>{if(window.__currentResults)renderDeformed(window.__currentResults);});


$("analyze").addEventListener("click",async()=>{
  $("error").textContent=""; const button=$("analyze"); button.disabled=true; button.textContent="Calculando…";
  try {
    const data=getData();
    const csrf = document.querySelector('meta[name="csrf-token"]')?.content || "";
    const response=await fetch("/api/analyze",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},body:JSON.stringify(data)});
    const result=await response.json(); if(!response.ok) throw Error(result.error||"No se pudo completar el análisis.");
    renderResults(result,data);
  } catch(error) { $("error").textContent=error.message; }
  finally { button.disabled=false; button.innerHTML='Calcular estructura <span>→</span>'; }
});
renderFields(); updateSectionFields(); updateMaterial();


// Redimensiona Plotly após a montagem dos painéis e quando o contêiner muda.
function resizeAllPlots(){
  if(!window.Plotly)return;
  document.querySelectorAll(".js-plotly-plot").forEach(el=>{
    try{Plotly.Plots.resize(el);}catch(_){}
  });
}
if("ResizeObserver" in window){
  const ro=new ResizeObserver(entries=>entries.forEach(entry=>{
    const el=entry.target;
    if(el.classList.contains("js-plotly-plot")&&window.Plotly){try{Plotly.Plots.resize(el);}catch(_){}}
  }));
  const watchPlots=()=>document.querySelectorAll(".js-plotly-plot").forEach(el=>ro.observe(el));
  const mo=new MutationObserver(watchPlots);
  mo.observe(document.body,{childList:true,subtree:true});
}
window.addEventListener("resize",()=>requestAnimationFrame(resizeAllPlots));
document.addEventListener("click",e=>{
  if(e.target.closest(".tab")) setTimeout(resizeAllPlots,120);
});


const feedbackButton = $("send-feedback");
if (feedbackButton) feedbackButton.addEventListener("click", async () => {
  const message = $("feedback-message").value.trim();
  const status = $("feedback-status");
  if (!message) { status.textContent = "Escribe un comentario antes de enviarlo."; return; }
  feedbackButton.disabled = true;
  try {
    const csrf = document.querySelector('meta[name="csrf-token"]')?.content || "";
    const response = await fetch("/api/feedback", {method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},body:JSON.stringify({category:$("feedback-category")?.value || "otro",message})});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "No se pudo enviar el comentario.");
    $("feedback-message").value = "";
    status.textContent = "Sugerencia recibida. Gracias.";
  } catch (error) { status.textContent = error.message; }
  finally { feedbackButton.disabled = false; }
});
