/* Tauchgang – Darstellung der Ergebnisse.
   Wird von index.html (Kollegium) und auswertung.html (Auswertung) genutzt.
   Tauchgang.mount(element) baut die Ansicht, Tauchgang.show(modell) zeigt Daten.

   Modell:
   {
     rounds: [ { label: "Runde 1", people: Map(id -> zone 0..4) } ],
     relief: null | { question: "...", cats: ["trifft nicht zu", ...], ordinal: true, counts: [[3,5,...], ...] }  // counts je Runde
   }
*/
"use strict";

const Tauchgang = (() => {

  const ZONES = [
    {name:"Uli",   role:"am Ufer",          samr:"Ufer – kein Technikeinsatz", color:"#E2C68F", keys:["uli","ufer"]},
    {name:"Sasha", role:"Kanufahrer",       samr:"Substitution – Ersetzung",   color:"#A9DAEA", keys:["sasha","kanu","substitution","ersetz"]},
    {name:"Aylin", role:"Schnorchlerin",    samr:"Augmentation – Erweiterung", color:"#5FA8DA", keys:["aylin","schnorch","augmentation","erweiter"]},
    {name:"Malik", role:"Taucher",          samr:"Modification – Änderung",    color:"#2F72B8", keys:["malik","taucher","modification","änderung","aenderung"]},
    {name:"Ronja", role:"U-Boot-Kapitänin", samr:"Redefinition – Neubelegung", color:"#15294D", keys:["ronja","u-boot","uboot","redefinition","neubeleg"]}
  ];

  let root = null, model = null, sel = 0, playing = null;

  /* ---------- Helfer ---------- */
  const q = id => root.querySelector(`[data-id="${id}"]`);
  const fmt1 = x => x.toLocaleString("de-DE", {minimumFractionDigits:1, maximumFractionDigits:1});
  function el(tag, attrs, text){
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function hash(str){
    let h = 2166136261;
    for (let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function escapeHTML(s){ return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
  function textOn(hex){ const n = parseInt(hex.slice(1), 16); const L = 0.299*(n>>16) + 0.587*((n>>8)&255) + 0.114*(n&255); return L < 140 ? "#FFFFFF" : "#15294D"; }
  function shortLabel(s, bw){ const max = Math.max(6, Math.floor(bw/7.2)); return s.length > max ? s.slice(0, max-1) + "…" : s; }
  function mean(people){ let s = 0; people.forEach(z => s += z); return people.size ? s / people.size : NaN; }

  function personaIndex(value){
    if (value == null) return -1;
    const v = String(value).toLowerCase();
    // zuerst die Namen (eindeutig), dann die übrigen Stichwörter
    for (let z = 0; z < ZONES.length; z++) if (new RegExp("\\b" + ZONES[z].keys[0] + "\\b").test(v)) return z;
    for (let z = 0; z < ZONES.length; z++) if (ZONES[z].keys.slice(1).some(k => v.includes(k))) return z;
    return -1;
  }

  /* ---------- Gerüst ---------- */
  function mount(container){
    root = container;
    root.innerHTML = `
    <section class="card" aria-labelledby="tg-h">
      <div class="stagehead">
        <h2 id="tg-h" style="margin:0;">Der Tauchgang</h2>
        <div class="tabs" data-id="tabs" role="group" aria-label="Runde wählen"></div>
        <button type="button" data-id="play" class="primary">▶ Abspielen</button>
      </div>
      <div class="stage"><svg data-id="sea" viewBox="0 0 1664 430" role="img" aria-label="Querschnitt vom Ufer ins tiefe Wasser. Jeder Punkt ist eine Person."></svg></div>
      <div class="zones" data-id="zones"></div>
      <div class="kpis">
        <div class="kpi"><p class="lab">Dabei in dieser Runde</p><p class="val" data-id="kN">–</p><p class="sub" data-id="kNsub"></p></div>
        <div class="kpi"><p class="lab">Durchschnittliche Tiefe</p><p class="val" data-id="kDepth">–</p><p class="sub" data-id="kDepthSub"></p></div>
        <div class="kpi"><p class="lab">Tiefer getaucht seit Start</p><p class="val" data-id="kDeeper">–</p><p class="sub" data-id="kDeeperSub"></p></div>
        <div class="kpi"><p class="lab">Seit der letzten Runde</p><p class="val" data-id="kMoves">–</p><p class="sub" data-id="kMovesSub"></p><div class="moves" data-id="kMovesBar"></div></div>
      </div>
    </section>
    <section class="card white">
      <div class="charts">
        <div class="chart">
          <h2>Verteilung pro Runde</h2>
          <div data-id="chStack"></div>
          <div class="legend" data-id="legStack"></div>
        </div>
        <div class="chart">
          <h2>Durchschnittliche Tiefe im Verlauf</h2>
          <div data-id="chDepth"></div>
          <p class="muted" style="margin-top:8px;">0 = Ufer (Uli) · 4 = U-Boot (Ronja). Je weiter die Linie sinkt, desto tiefer taucht das Kollegium.</p>
        </div>
        <div class="chart hidden" data-id="reliefWrap">
          <h2 data-id="reliefTitle">Entlastung</h2>
          <div data-id="chRelief"></div>
          <div class="legend" data-id="legRelief"></div>
        </div>
      </div>
    </section>`;
    drawSea();
    q("play").addEventListener("click", () => {
      if (playing){ stop(); return; }
      q("play").textContent = "❚❚ Pause";
      select(0);
      playing = setInterval(() => {
        if (sel >= model.rounds.length - 1){ stop(); return; }
        select(sel + 1);
      }, 2200);
    });
  }
  function stop(){ if (playing){ clearInterval(playing); playing = null; } if (root) q("play").textContent = "▶ Abspielen"; }

  /* ---------- Meer ---------- */
  const W = 1664, H = 430, SURF = 128;
  const ZX = [0, 332, 664, 996, 1328, 1664];
  const BED = [[330,196],[700,286],[1050,348],[1400,392],[1664,414]];
  function seabed(x){
    if (x <= BED[0][0]) return BED[0][1];
    for (let i = 1; i < BED.length; i++){
      if (x <= BED[i][0]){ const [x0,y0] = BED[i-1], [x1,y1] = BED[i]; return y0 + (y1-y0) * (x-x0) / (x1-x0); }
    }
    return BED[BED.length-1][1];
  }
  function shoreTop(x){ return x < 240 ? SURF - 14 - 32 * (x / 240) * (1 - x / 240) : SURF - 14 + (x - 240) * 0.9; }
  function drawSea(){
    const svg = q("sea"); svg.innerHTML = "";
    const defs = el("defs", {});
    const g = el("linearGradient", {id:"tg-wg", gradientUnits:"userSpaceOnUse", x1:"330", y1:"0", x2:"1664", y2:"0"});
    [["0","#D8EFF7"],["0.35","#A9DAEA"],["0.7","#4F95CF"],["1","#1E4E8C"]].forEach(([o,c]) => g.appendChild(el("stop", {offset:o, "stop-color":c})));
    defs.appendChild(g);
    const sky = el("linearGradient", {id:"tg-sky", x1:"0", y1:"0", x2:"0", y2:"1"});
    sky.appendChild(el("stop", {offset:"0", "stop-color":"#FFFFFF"}));
    sky.appendChild(el("stop", {offset:"1", "stop-color":"#F2FAFD"}));
    defs.appendChild(sky);
    svg.appendChild(defs);
    svg.appendChild(el("rect", {x:0, y:0, width:W, height:H, fill:"url(#tg-sky)"}));
    let water = `M300 ${SURF} L${W} ${SURF} L${W} ${H}`;
    for (let i = BED.length-1; i >= 0; i--) water += ` L${BED[i][0]} ${BED[i][1]}`;
    water += ` Q318 ${SURF+18} 300 ${SURF} Z`;
    svg.appendChild(el("path", {d:water, fill:"url(#tg-wg)"}));
    let sand = `M0 ${H} L0 ${SURF-14} Q130 ${SURF-30} 240 ${SURF-14} Q300 ${SURF-6} 330 ${BED[0][1]}`;
    BED.slice(1).forEach(([x,y]) => sand += ` L${x} ${y}`);
    sand += ` L${W} ${H} Z`;
    svg.appendChild(el("path", {d:sand, fill:"#F1E3C6"}));
    let wave = `M300 ${SURF}`;
    for (let x = 300; x < W; x += 60) wave += ` Q${x+15} ${SURF-7} ${x+30} ${SURF} T${x+60} ${SURF}`;
    svg.appendChild(el("path", {d:wave, fill:"none", stroke:"#fff", "stroke-width":4, "stroke-opacity":.85}));
    [664, 996, 1328].forEach(x => svg.appendChild(el("line", {x1:x, y1:SURF+6, x2:x, y2:seabed(x)-4, stroke:"#fff", "stroke-opacity":.55, "stroke-width":3, "stroke-dasharray":"8 8"})));
    ZONES.forEach((z, i) => {
      const cx = (ZX[i] + ZX[i+1]) / 2;
      svg.appendChild(el("text", {x:cx, y:52, "text-anchor":"middle", "font-family":"Nunito, system-ui, sans-serif", "font-weight":900, "font-size":34, fill:"#15294D"}, z.name));
      svg.appendChild(el("text", {x:cx, y:86, "text-anchor":"middle", "font-family":"Nunito Sans, system-ui, sans-serif", "font-size":22, fill:"#5D6B80"}, z.role));
    });
    svg.appendChild(el("g", {"data-id":"dots"}));
    svg.appendChild(el("text", {"data-id":"empty", x:W/2, y:H-30, "text-anchor":"middle", "font-size":22, fill:"#3D4F6B", opacity:0}, ""));
  }
  function zonePoints(z, n){
    for (let s = 40; s >= 13; s -= 1){
      const pts = [], dy = s * 0.87;
      const x1 = z === 0 ? 18 : ZX[z] + 14, x2 = z === 0 ? 300 : ZX[z+1] - 14;
      for (let row = 0, y = SURF + 16; y < H - 10; row++, y += dy){
        for (let x = x1 + (row % 2 ? s/2 : 0); x <= x2; x += s){
          if (z === 0){ if (y > shoreTop(x) + 14 && y < H - 12) pts.push([x, y]); }
          else if (y < seabed(x) - 12) pts.push([x, y]);
        }
      }
      if (pts.length >= n || s === 13){
        const depthOf = ([x, y]) => (y - SURF) / (seabed(x) - SURF);
        const target = [null, 0, 0.3, 0.55, 0.8][z];
        // möglichst mittig in der Zone und in der passenden Tiefe
        const cx = (x1 + x2) / 2, zw = x2 - x1;
        const cost = z === 0
          ? p => (p[1] - SURF) / (H - SURF) + 0.6 * Math.abs(p[0] - cx) / zw
          : p => Math.abs(depthOf(p) - target) + 0.6 * Math.abs(p[0] - cx) / zw;
        pts.sort((a, b) => cost(a) - cost(b) || a[0] - b[0]);
        const chosen = pts.slice(0, n).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        return {pts: chosen, r: Math.max(5, Math.min(10, s / 2 - 2))};
      }
    }
  }
  function layout(people){
    const pos = new Map();
    for (let z = 0; z < ZONES.length; z++){
      const ids = [...people.entries()].filter(e => e[1] === z).map(e => e[0]).sort((a, b) => hash(a) - hash(b));
      if (!ids.length) continue;
      const {pts, r} = zonePoints(z, ids.length);
      ids.forEach((id, i) => {
        const p = pts[i % pts.length], h = hash(id + "j"), j = r * 0.35;
        pos.set(id, [p[0] + ((h % 101) / 50 - 1) * j, p[1] + (((h >>> 8) % 101) / 50 - 1) * j, r]);
      });
    }
    return pos;
  }
  // Punkte werden über cx/cy bewegt (nicht über CSS-Transform): so sitzen sie
  // in jedem Browser und auch eingebettet (iframe) an der richtigen Stelle.
  let anim = null;
  function updateDots(){
    const g = root.querySelector('[data-id="dots"]');
    const cur = model.rounds[sel].people;
    const pos = layout(cur);
    const ids = new Set(); model.rounds.forEach(r => r.people.forEach((_, id) => ids.add(id)));
    const existing = new Map(); g.querySelectorAll("circle").forEach(c => existing.set(c.dataset.k, c));
    const moves = [];
    ids.forEach(id => {
      const key = String(hash(id));
      let c = existing.get(key);
      const p = pos.get(id);
      if (!c){
        const start = p || [W / 2, SURF, 10];
        c = el("circle", {r:start[2], cx:start[0], cy:start[1], fill:"#FFFFFF", stroke:"#15294D", "stroke-width":2.5});
        c.dataset.k = key;
        c.style.opacity = 0;
        c.style.transition = "opacity .7s ease";
        g.appendChild(c);
      }
      existing.delete(key);
      if (p){
        const z = cur.get(id);
        moves.push({c, x0:+c.getAttribute("cx"), y0:+c.getAttribute("cy"), x1:p[0], y1:p[1]});
        c.setAttribute("r", p[2]);
        c.setAttribute("stroke", z === 4 ? "#FFFFFF" : "#15294D");
        c.setAttribute("fill", z === 4 ? "#7CC95F" : "#FFFFFF");
        c.style.opacity = 1;
      } else c.style.opacity = 0;
    });
    existing.forEach(c => c.remove());
    if (anim) cancelAnimationFrame(anim);
    const t0 = performance.now(), dur = 1100;
    const ease = t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2;
    const step = now => {
      const t = Math.min(1, (now - t0) / dur), e = ease(t);
      moves.forEach(m => {
        m.c.setAttribute("cx", (m.x0 + (m.x1 - m.x0) * e).toFixed(1));
        m.c.setAttribute("cy", (m.y0 + (m.y1 - m.y0) * e).toFixed(1));
      });
      anim = t < 1 ? requestAnimationFrame(step) : null;
    };
    anim = requestAnimationFrame(step);
    const empty = root.querySelector('[data-id="empty"]');
    empty.textContent = cur.size ? "" : "In dieser Runde gibt es keine auswertbaren Antworten.";
    empty.setAttribute("opacity", cur.size ? 0 : 1);
  }

  /* ---------- Zonen und Kennzahlen ---------- */
  function renderZones(){
    const people = model.rounds[sel].people;
    const box = q("zones"); box.innerHTML = "";
    const counts = [0,0,0,0,0]; people.forEach(z => counts[z]++);
    const n = people.size || 1;
    ZONES.forEach((z, i) => {
      const div = document.createElement("div");
      div.className = "zone"; div.dataset.z = i; div.style.setProperty("--zc", z.color);
      div.innerHTML = `<div class="hd"><div class="lt">${z.name[0]}</div><h3>${z.name}</h3></div>
        <p class="role">${z.samr}</p>
        <p class="cnt">${counts[i]}</p><p class="pct">${Math.round(100*counts[i]/n)} %</p>`;
      box.appendChild(div);
    });
  }
  function renderKpis(){
    const R = model.rounds, d = R[sel].people;
    q("kN").textContent = d.size;
    q("kNsub").textContent = sel > 0 ? `Runde 1: ${R[0].people.size}` : "Personen mit gültiger Antwort";

    const m = mean(d), m0 = mean(R[0].people);
    q("kDepth").textContent = isNaN(m) ? "–" : fmt1(m);
    const nearest = isNaN(m) ? "" : ZONES[Math.round(m)].name;
    if (sel > 0 && !isNaN(m0)){
      const diff = m - m0;
      q("kDepthSub").textContent = `${diff >= 0 ? "+" : "−"}${fmt1(Math.abs(diff))} seit Runde 1 · etwa ${nearest}`;
    } else q("kDepthSub").textContent = nearest ? `von 4 · etwa auf Höhe von ${nearest}` : "";

    let deeper = 0, same = 0, shallower = 0;
    d.forEach((z, id) => {
      let first = null;
      for (let i = 0; i < sel; i++){ if (R[i].people.has(id)){ first = R[i].people.get(id); break; } }
      if (first == null) return;
      if (z > first) deeper++; else if (z === first) same++; else shallower++;
    });
    const both = deeper + same + shallower;
    if (sel === 0 || both === 0){
      q("kDeeper").textContent = "–";
      q("kDeeperSub").textContent = sel === 0 ? "Startpunkt – noch kein Vergleich" : "Niemand war schon vorher dabei";
    } else {
      q("kDeeper").textContent = deeper;
      q("kDeeperSub").textContent = `von ${both}, die schon vorher dabei waren (${Math.round(100*deeper/both)} %)`;
    }

    const bar = q("kMovesBar"); bar.innerHTML = "";
    if (sel === 0){ q("kMoves").textContent = "–"; q("kMovesSub").textContent = "Startpunkt – noch kein Vergleich"; return; }
    const prev = R[sel-1].people;
    let dn = 0, eq = 0, up = 0;
    d.forEach((z, id) => {
      if (!prev.has(id)) return;
      const p = prev.get(id);
      if (z > p) dn++; else if (z === p) eq++; else up++;
    });
    const tot = dn + eq + up;
    if (!tot){ q("kMoves").textContent = "–"; q("kMovesSub").textContent = "Niemand war in beiden Runden dabei"; return; }
    q("kMoves").textContent = `${dn} tiefer`;
    q("kMovesSub").textContent = `${eq} gleich · ${up} Richtung Ufer (von ${tot} in beiden Runden)`;
    [[dn,"#2F72B8"],[eq,"#A9DAEA"],[up,"#E2C68F"]].forEach(([v,c]) => {
      if (!v) return; const s = document.createElement("span"); s.style.width = (100*v/tot) + "%"; s.style.background = c; bar.appendChild(s);
    });
  }

  /* ---------- Diagramme ---------- */
  function stackChart(target, cols, cats, colors, markSel){
    const w = 560, h = 300, l = 40, r = 10, t = 10, b = 46;
    const svg = el("svg", {viewBox:`0 0 ${w} ${h}`, role:"img"});
    const n = cols.length, gap = 16;
    const bw = Math.min(90, (w - l - r - gap*(n-1)) / Math.max(n,1));
    const totalW = n*bw + (n-1)*gap, x0 = l + (w - l - r - totalW)/2;
    [0, .25, .5, .75, 1].forEach(f => {
      const y = t + (1-f) * (h - t - b);
      svg.appendChild(el("line", {x1:l, x2:w-r, y1:y, y2:y, stroke:"#E6EDF4"}));
      svg.appendChild(el("text", {x:l-6, y:y+4, "text-anchor":"end", "font-size":12}, `${f*100} %`));
    });
    cols.forEach((col, i) => {
      const tot = col.counts.reduce((a,c) => a+c, 0);
      const x = x0 + i*(bw+gap); let y = h - b;
      col.counts.forEach((c, k) => {
        if (!tot || !c) return;
        const hh = (c/tot) * (h - t - b);
        const rect = el("rect", {x, y:y-hh, width:bw, height:Math.max(hh-1.5,0.5), fill:colors[k], rx:3});
        rect.appendChild(el("title", {}, `${col.label} · ${cats[k]}: ${c} (${Math.round(100*c/tot)} %)`));
        svg.appendChild(rect);
        if (hh > 20) svg.appendChild(el("text", {x:x+bw/2, y:y-hh/2+5, "text-anchor":"middle", "font-size":13, "font-weight":700, fill:textOn(colors[k])}, c));
        y -= hh;
      });
      svg.appendChild(el("text", {x:x+bw/2, y:h-b+20, "text-anchor":"middle", "font-size":13, "font-weight": markSel && i === sel ? 800 : 400}, shortLabel(col.label, bw)));
      svg.appendChild(el("text", {x:x+bw/2, y:h-b+38, "text-anchor":"middle", "font-size":12, fill:"#7F8DA0"}, `n = ${tot}`));
    });
    target.innerHTML = ""; target.appendChild(svg);
  }
  function legend(target, cats, colors){
    target.innerHTML = cats.map((c,i) => `<span><i style="background:${colors[i]}"></i>${escapeHTML(c)}</span>`).join("");
  }
  function depthChart(){
    const target = q("chDepth"), R = model.rounds;
    const w = 560, h = 300, l = 70, r = 16, t = 24, b = 46, pad = 40;
    const svg = el("svg", {viewBox:`0 0 ${w} ${h}`, role:"img"});
    const n = R.length;
    const X = i => n === 1 ? (l + w - r)/2 : l + pad + i * (w - l - r - 2*pad) / (n - 1);
    const Y = v => t + (v/4) * (h - t - b);
    ZONES.forEach((z, k) => {
      const y1 = Y(Math.max(k-.5, 0)), y2 = Y(Math.min(k+.5, 4));
      svg.appendChild(el("rect", {x:l, y:y1, width:w-l-r, height:y2-y1, fill:z.color, opacity:.22}));
      svg.appendChild(el("text", {x:l-8, y:Y(k)+4, "text-anchor":"end", "font-size":13, "font-weight":700}, z.name));
    });
    const pts = R.map((d,i) => [X(i), mean(d.people)]).filter(p => !isNaN(p[1]));
    if (pts.length > 1){
      svg.appendChild(el("path", {d:pts.map((p,i) => `${i ? "L" : "M"}${p[0]} ${Y(p[1])}`).join(" "), fill:"none", stroke:"#12807C", "stroke-width":4, "stroke-linejoin":"round", "stroke-linecap":"round"}));
    }
    R.forEach((d,i) => {
      const m = mean(d.people);
      svg.appendChild(el("text", {x:X(i), y:h-b+22, "text-anchor":"middle", "font-size":13, "font-weight": i === sel ? 800 : 400}, shortLabel(d.label, (w-l-r)/Math.max(n,1))));
      if (isNaN(m)) return;
      const c = el("circle", {cx:X(i), cy:Y(m), r: i === sel ? 9 : 6, fill: i === sel ? "#12807C" : "#FFFFFF", stroke:"#12807C", "stroke-width":3});
      c.appendChild(el("title", {}, `${d.label}: ${fmt1(m)}`));
      svg.appendChild(c);
      svg.appendChild(el("text", {x:X(i), y:Y(m)-14, "text-anchor":"middle", "font-size":13, "font-weight":800, fill:"#15294D"}, fmt1(m)));
    });
    target.innerHTML = ""; target.appendChild(svg);
  }
  function reliefChart(){
    const wrap = q("reliefWrap"), rel = model.relief;
    if (!rel || !rel.cats.length){ wrap.classList.add("hidden"); return; }
    wrap.classList.remove("hidden");
    q("reliefTitle").textContent = rel.question ? `„${rel.question.replace(/[„“"]/g, "").trim()}“` : "Entlastung";
    const scale = ["#E2C68F","#F1E3C6","#D5E0EE","#A8DB8E","#4FAE55"];
    const L = rel.cats.length;
    const pal = rel.ordinal
      ? rel.cats.map((_, i) => scale[L === 1 ? 4 : Math.round(i * 4 / (L - 1))])
      : ["#E2C68F","#A9DAEA","#7CC95F","#5FA8DA","#2F72B8","#C3D0DD"].slice(0, L);
    const cols = model.rounds.map((r, i) => ({label: r.label, counts: rel.counts[i] || rel.cats.map(() => 0)}));
    stackChart(q("chRelief"), cols, rel.cats, pal, false);
    legend(q("legRelief"), rel.cats, pal);
  }
  function renderCharts(){
    const colors = ZONES.map(z => z.color);
    const cols = model.rounds.map(r => { const c = [0,0,0,0,0]; r.people.forEach(z => c[z]++); return {label: r.label, counts:c}; });
    stackChart(q("chStack"), cols, ZONES.map(z => z.name), colors, true);
    legend(q("legStack"), ZONES.map(z => `${z.name} – ${z.role}`), colors);
    depthChart();
    reliefChart();
  }

  /* ---------- Steuerung ---------- */
  function renderTabs(){
    const box = q("tabs"); box.innerHTML = "";
    model.rounds.forEach((r, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = r.label; b.setAttribute("aria-pressed", i === sel);
      b.addEventListener("click", () => { stop(); select(i); });
      box.appendChild(b);
    });
    q("play").classList.toggle("hidden", model.rounds.length < 2);
  }
  function select(i){
    sel = i;
    [...q("tabs").children].forEach((b, k) => b.setAttribute("aria-pressed", k === i));
    updateDots(); renderZones(); renderKpis(); renderCharts();
  }
  function show(m, startAt){
    stop();
    model = m;
    if (!model || !model.rounds.length){ root.classList.add("hidden"); return; }
    root.classList.remove("hidden");
    sel = Math.min(startAt != null ? startAt : sel, model.rounds.length - 1);
    renderTabs(); select(sel);
  }
  function clear(){ stop(); if (!root) return; const g = root.querySelector('[data-id="dots"]'); if (g) g.innerHTML = ""; sel = 0; }

  /* ---------- Datei-Format ergebnisse.json ---------- */
  function toJSON(m){
    return {
      format: "tauchgang-1",
      stand: new Date().toISOString().slice(0, 10),
      runden: m.rounds.map(r => {
        const arr = [...r.people.entries()];
        for (let i = arr.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
        return {name: r.label, personen: arr};
      }),
      entlastung: m.relief ? {frage: m.relief.question, kategorien: m.relief.cats, skala: m.relief.ordinal, anzahlen: m.relief.counts} : null
    };
  }
  function fromJSON(data){
    if (!data || data.format !== "tauchgang-1" || !Array.isArray(data.runden)) throw new Error("Unbekanntes Dateiformat");
    return {
      stand: data.stand || null,
      rounds: data.runden.map(r => ({
        label: String(r.name || ""),
        people: new Map((r.personen || []).filter(p => Array.isArray(p) && p[1] >= 0 && p[1] <= 4).map(p => [String(p[0]), Number(p[1])]))
      })),
      relief: data.entlastung && Array.isArray(data.entlastung.kategorien) ? {
        question: String(data.entlastung.frage || ""),
        cats: data.entlastung.kategorien.map(String),
        ordinal: !!data.entlastung.skala,
        counts: (data.entlastung.anzahlen || []).map(a => a.map(Number))
      } : null
    };
  }

  return {ZONES, personaIndex, mount, show, clear, stop, toJSON, fromJSON, escapeHTML};
})();
