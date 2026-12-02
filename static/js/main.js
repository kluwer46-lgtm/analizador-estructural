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
  $("material-scope").textContent = kind === "frame"
    ? "En este modelo simplificado, la misma propiedad E y la misma sección A-I se aplican a todas las barras del pórtico. No permite asignar propiedades distintas a cada columna y viga."
    : "La propiedad E y la sección A-I corresponden al elemento que estás analizando. Se usan para calcular rigidez y deformaciones, no para comprobar por sí solas la resistencia normativa.";
  $("fields").innerHTML = cfg.fields.map(f => {
    if (f[3] === "select") return `<label>${f[1]}<select id="${f[0]}">${f[4].map(o => `<option value="${o[0]}">${o[1]}</option>`).join("")}</select></label>`;
    return `<label>${f[1]}<input id="${f[0]}" type="number" value="${f[2]}" step="any" required></label>`;
  }).join("");
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.kind === kind));
  refreshLoadLabels();
  drawPreview();
}

document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => {
  kind = btn.dataset.kind;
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
  const d = { kind, E: num("E", 200000000), material: $("material").value };
  if (d.material === "concrete") {
    d.fc = num("fc", 28);
    if (d.fc <= 0) throw Error("La resistencia f'c debe ser mayor que cero.");
  }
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
  const fcLabel = $("fc-label"), eInput = $("E");
  const reference = $("material-reference"), eHelp = $("E-help");
  if (material === "steel") {
    fcLabel.classList.add("hidden");
    eInput.value = "200000000"; eInput.readOnly = true;
    reference.textContent = "Acero: E = 200 000 MPa (200 GPa), valor de referencia habitual.";
    eHelp.textContent = "Valor de referencia; editable al seleccionar «Personalizado».";
  } else if (material === "concrete") {
    fcLabel.classList.remove("hidden");
    const fc = Math.max(1, num("fc", 28));
    eInput.value = String(Math.round(4700 * Math.sqrt(fc) * 1000));
    eInput.readOnly = true;
    reference.textContent = "E.060, 8.5.2: Ec = 4700√f'c (MPa), para concreto de peso normal.";
    eHelp.textContent = "Calculado automáticamente desde f'c. Se expresa internamente en kN/m².";
  } else {
    fcLabel.classList.add("hidden");
    eInput.readOnly = false;
    reference.textContent = "Propiedades definidas por el usuario. Usa datos de ensayo o ficha técnica.";
    eHelp.textContent = "Ingresa E en kN/m².";
  }
}
$("fc").addEventListener("input", () => {
  if ($("material").value === "concrete") updateMaterial();
});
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
function renderDeformed(r, requestedScale) {
  const elements = r.elements || [];
  const nodes = r.displacements || [];
  const target = $("deformed-shape");
  const scaleControl = $("deform-scale");
  const scaleFactor = Number(requestedScale || (scaleControl && scaleControl.value) || 50);
  if (!window.Plotly || !elements.length || !nodes.length) {
    target.textContent = "No hay datos suficientes para mostrar la estructura.";
    return;
  }

  // El solucionador permanece en 2D (X-Y). La profundidad Y de la escena
  // solo da volumen visual a las barras; no introduce grados de libertad Z.
  const xs = nodes.map(n => Number(n.x)).filter(Number.isFinite);
  const zs = nodes.map(n => Number(n.y)).filter(Number.isFinite);
  if (!xs.length || !zs.length) {
    target.textContent = "La geometría recibida no contiene coordenadas válidas.";
    return;
  }
  const xMin = Math.min(...xs), xMax = Math.max(...xs);
  const zMin = Math.min(...zs), zMax = Math.max(...zs);
  const spanX = Math.max(1e-3, xMax - xMin);
  const spanZ = Math.max(1e-3, zMax - zMin);
  const depth = Math.max(0.08, Math.min(spanX, spanZ) * 0.06);
  const front = -depth / 2, back = depth / 2;
  const traces = [];
  const displayX = [xMin, xMax];
  const displayZ = [zMin, zMax];

  function line(name, x, z, y, color, width, dash) {
    traces.push({
      type: "scatter3d", mode: "lines", name,
      x, y, z,
      line: {color, width, ...(dash ? {dash} : {})},
      hovertemplate: `${name}<br>X=%{x:.3f} m<br>Altura=%{z:.3f} m<extra></extra>`
    });
  }

  elements.forEach(e => {
    const ni = nodes[e.node_i - 1], nj = nodes[e.node_j - 1];
    if (!ni || !nj || !Array.isArray(e.x) ||
        !Array.isArray(e.local_axial_displacement) ||
        !Array.isArray(e.local_transverse_displacement)) return;
    const L = Number(e.length);
    if (!(L > 0) || !Number.isFinite(L)) return;
    const c = (Number(nj.x) - Number(ni.x)) / L;
    const s = (Number(nj.y) - Number(ni.y)) / L;

    const x0 = e.x.map(v => Number(ni.x) + c * Number(v));
    const z0 = e.x.map(v => Number(ni.y) + s * Number(v));
    // Amplificación exclusivamente gráfica: los resultados físicos permanecen intactos.
    const xd = e.x.map((v,i) => x0[i] + scaleFactor * (
      c * (Number(e.local_axial_displacement[i]) || 0) -
      s * (Number(e.local_transverse_displacement[i]) || 0)));
    const zd = e.x.map((v,i) => z0[i] + scaleFactor * (
      s * (Number(e.local_axial_displacement[i]) || 0) +
      c * (Number(e.local_transverse_displacement[i]) || 0)));

    displayX.push(...x0, ...xd);
    displayZ.push(...z0, ...zd);
    const yf = e.x.map(() => front), yb = e.x.map(() => back);

    // Caras frontal y posterior de cada barra: volumen parcial visible.
    line(`Original · E${e.element}`, x0, z0, yf, "#1976ad", 5);
    line(`Original fondo · E${e.element}`, x0, z0, yb, "#8bb8d2", 4);
    line(`Deformada · E${e.element}`, xd, zd, yf, "#df8a35", 7);
    line(`Deformada fondo · E${e.element}`, xd, zd, yb, "#bd7028", 5);
    [0, e.x.length - 1].forEach(i => {
      line(`Canto original · E${e.element}`,
        [x0[i],x0[i]],[z0[i],z0[i]],[front,back],"#1976ad",4);
      line(`Canto deformado · E${e.element}`,
        [xd[i],xd[i]],[zd[i],zd[i]],[front,back],"#df8a35",5);
    });
  });

  if (!traces.length) {
    target.textContent = "No se pudieron construir los elementos de la estructura.";
    return;
  }

  const loX = Math.min(...displayX), hiX = Math.max(...displayX);
  const loZ = Math.min(...displayZ), hiZ = Math.max(...displayZ);
  const padX = Math.max((hiX-loX)*0.10, 0.05);
  const padZ = Math.max((hiZ-loZ)*0.10, 0.05);
  const padY = depth * 1.5;

  const layout = {
    autosize: true, height: 470,
    margin: {l:0,r:0,t:12,b:0}, paper_bgcolor:"#fff",
    showlegend:true, legend:{orientation:"h",y:0.01,x:0.02,font:{size:10}},
    uirevision:`estructura-deformada-${scaleFactor}-v45`,
    scene: {
      bgcolor:"#fff",
      aspectmode:"manual",
      aspectratio:{
        x:Math.max(0.55,Math.min(1.5,spanX/spanZ)),
        y:0.22, z:1
      },
      camera:{
        projection:{type:"perspective"},
        eye:{x:0.12,y:3.0,z:0.10},
        up:{x:0,y:0,z:1},
        center:{x:0,y:0,z:0}
      },
      dragmode:"orbit",
      xaxis:{title:"Ancho X (m)",range:[loX-padX,hiX+padX],autorange:false,
        showbackground:true,backgroundcolor:"#fbfcfd",gridcolor:"#e7edf1"},
      yaxis:{title:"Profundidad visual",range:[-padY,padY],autorange:false,
        showbackground:true,backgroundcolor:"#f5f8fa",gridcolor:"#e7edf1"},
      zaxis:{title:"Altura Y (m)",range:[loZ-padZ,hiZ+padZ],autorange:false,
        showbackground:true,backgroundcolor:"#fbfcfd",gridcolor:"#e7edf1"}
    }
  };
  const config={
    responsive:true, displaylogo:false, scrollZoom:false,
    modeBarButtonsToRemove:["lasso2d","select2d","toImage"]
  };
  target.style.height = "470px";
  target.style.minHeight = "470px";
  Plotly.react(target,traces,layout,config).then(()=>Plotly.Plots.resize(target)).catch(()=>{
    target.textContent="No se pudo dibujar la vista 3D. Vuelve a calcular la estructura.";
  });
}

$("deform-scale").addEventListener("change", () => {
  if (window.__currentResults) renderDeformed(window.__currentResults, Number($("deform-scale").value));
});

$("section").addEventListener("change",updateSectionFields);


$("analyze").addEventListener("click",async()=>{
  $("error").textContent=""; const button=$("analyze"); button.disabled=true; button.textContent="Calculando…";
  try {
    const data=getData();
    const response=await fetch("/api/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    const result=await response.json(); if(!response.ok) throw Error(result.error||"No se pudo completar el análisis.");
    renderResults(result,data);
  } catch(error) { $("error").textContent=error.message; }
  finally { button.disabled=false; button.innerHTML='Calcular estructura <span>→</span>'; }
});
renderFields(); updateSectionFields(); updateMaterial();


// Mantém a vista 3D congelada: não a redimensionar por observers, tabs ou resize.
// Os gráficos 2D continuam a poder reajustar-se normalmente.
function resizeAllPlots(){
  if(!window.Plotly)return;
  document.querySelectorAll(".js-plotly-plot").forEach(el=>{
    if(el.id === "deformed-shape") return;
    try{Plotly.Plots.resize(el);}catch(_){}
  });
}
window.addEventListener("resize",()=>requestAnimationFrame(resizeAllPlots));
document.addEventListener("click",e=>{
  if(e.target.closest(".tab")) setTimeout(resizeAllPlots,120);
});
