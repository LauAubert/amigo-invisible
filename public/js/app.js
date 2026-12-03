const DEFAULTS = {team:"", place:"la oficina", min:30000, max:50000, goal:15, deadline:"", swap:""};
const SAMPLE_NAMES = ["Juli","Nico","Caro","Fede","Lu","Martu","Seba","Pau","Rami","Agus"];
const TZ = "America/Argentina/Buenos_Aires";
const MAX_CLUES = 600;
const PROMPTS = ["Me copa ", "Mate, café o té: ", "Lo que escucho: ", "Un hobby: ", "Mi lugar en el mundo: ", "Ni loco me regales "];
const SAMPLE_CLUES = "Me copa cocinar los domingos y probar cervezas raras.\nMate, café o té: mate, siempre.\nLo que escucho: rock nacional y algún podcast de historia.\nUn hobby: armar Legos con mi sobrina.\nNi loco me regales otra taza.";
const TONES = ["--mint","--sky","--lime","--sun","--violet","--blue","--coral"];
const SHAPES = [["ball","Esfera"],["star","Estrella"],["cane","Bastón"],["bell","Campanita"]];
const TONE_NAMES = ["menta","celeste","lima","amarillo","violeta","azul","coral"];
const MAX_NOTE = 280;
const SAMPLE_NOTE = "Ojo con abrir el regalo delante de todos: hace ruido.\nFeliz Navidad.";
const FX_COLORS = ["#5E3BEB","#20BBFC","#25E0A6","#A9FA5C","#285AFF","#FFD24A","#FF8A6B","#FFFFFF"];
const goal = () => Math.max(3, Math.min(80, +S.cfg.goal || 15));
const MS_DEF = [[1/20,"first","Primer adorno"],[2/20,"l1","Guirnalda de arriba"],[4/20,"l2","Segunda guirnalda"],[6/20,"tinsel","Festón dorado"],[8/20,"star","Se prende la estrella"],[10/20,"l3","Tercera guirnalda"],[12/20,"l4","Guirnalda de abajo"],[15/20,"sparkle","Lluvia de brillos"],[1,"full","Árbol completo"]];
function milestones(){ const g = goal(), k = MS_DEF.length - 1; let last = 0; return MS_DEF.map(([f, key, t], i) => { const n = g > k ? (i === 0 ? 1 : Math.max(last + 1, Math.round(f * g))) : Math.max(1, Math.round(i * g / k)); last = n; return {n, key, t}; }); }
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SVGNS = "http://www.w3.org/2000/svg";

const S = {db:null, user:null, uid:null, me:null, canEdit:false, canWrite:true, loaded:false, initialDone:false,
  parts:new Map(), cfg:{...DEFAULTS}, draw:null, key:null, profiles:{},
  opened:false, animating:false, skip:false, recipient:null, preview:null, fakeFill:false, revealErr:"", confirm:null, busy:false, editing:false,
  bought:new Map(), guesses:new Map(), notes:[], myNote:null, noteTexts:null, lookDraft:null};

const $ = id => document.getElementById(id);
function el(tag, cls, text){ const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function sv(tag, attrs, parent){ const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.append(e); return e; }
function canon(s){ return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim(); }
function showNotice(msg){ const n = $("notice"); n.textContent = msg; n.hidden = !msg; }
const isDemo = uid => /^demo-/.test(uid);
const isFake = uid => /^fake-/.test(uid);
function hash(s){ let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return Math.abs(h); }
function mulberry(seed){ return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const sleep = ms => new Promise(r => setTimeout(r, S.skip ? 0 : ms));
function tween(ms, fn, ease = x => x){
  return new Promise(res => {
    if (S.skip){ fn(ease(1), 1); res(); return; }
    const t0 = performance.now();
    const step = now => { if (S.skip){ fn(ease(1), 1); res(); return; } const p = Math.min(1, (now - t0) / ms); fn(ease(p), p); if (p < 1) requestAnimationFrame(step); else res(); };
    requestAnimationFrame(step);
  });
}
const easeOut = p => 1 - Math.pow(1 - p, 4);
const easeInOut = p => p < .5 ? 8 * p * p * p * p : 1 - Math.pow(-2 * p + 2, 4) / 2;

/* ---------- Fechas ---------- */
const configured = () => !!(S.cfg.deadline && S.cfg.swap);
const deadline = () => new Date(S.cfg.deadline || "2100-01-01T00:00:00Z");
const swapAt = () => new Date(S.cfg.swap || "2100-01-01T00:00:00Z");
const place = () => S.cfg.place || "la oficina";
const money = v => "$" + Math.round(+v || 0).toLocaleString("es-AR");
const budgetText = () => `${money(S.cfg.min)} a ${money(S.cfg.max)}`;
function fmtWhen(d, withArticle){
  const p = Object.fromEntries(new Intl.DateTimeFormat("es-AR", {timeZone:TZ, weekday:"long", day:"numeric", month:"numeric", hour:"2-digit", minute:"2-digit", hour12:false}).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.weekday} ${p.day}/${p.month}${withArticle ? " a las " : ", "}${p.hour}:${p.minute}`;
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function toLocalInput(d){ return new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 16); }
function fromLocalInput(v){ return v ? new Date(v + ":00-03:00") : null; }
const hasDemo = () => [...S.parts.keys()].some(isDemo);
function phase(){ if (S.draw) return "drawn"; if (!configured()) return "setup"; return Date.now() < deadline().getTime() ? "open" : "closed"; }
function ago(iso){
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!isFinite(m)) return ""; if (m < 1) return "recién"; if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `hace ${h} h`; const d = Math.round(h / 24); return `hace ${d} d`;
}

/* ---------- Cripto: cada participante tiene un par de llaves RSA; el sorteo guarda solo destinatarios cifrados ---------- */
const RSA = {name:"RSA-OAEP", hash:"SHA-256"};
async function makeKeys(){
  const kp = await crypto.subtle.generateKey({...RSA, modulusLength:2048, publicExponent:new Uint8Array([1,0,1])}, true, ["encrypt","decrypt"]);
  return {pub: await crypto.subtle.exportKey("jwk", kp.publicKey), priv: await crypto.subtle.exportKey("jwk", kp.privateKey)};
}
const b64 = buf => { let s = ""; new Uint8Array(buf).forEach(b => s += String.fromCharCode(b)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function randInt(n){ const lim = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1); let x; do { crypto.getRandomValues(a); x = a[0]; } while (x >= lim); return x % n; }
function shuffle(arr){ const a = arr.slice(); for (let i = a.length - 1; i > 0; i--){ const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/* Regla dura del sorteo: cada anotado regala a exactamente una persona y recibe de exactamente una,
   nadie se regala a sí mismo, y es una sola ronda que pasa por todos. Si algo no cierra, no se guarda. */
function checkAssignment(map, ids){
  const set = new Set(ids), givers = Object.keys(map), recips = Object.values(map);
  if (ids.length < 3 || set.size !== ids.length) return false;
  if (givers.length !== ids.length || new Set(givers).size !== ids.length || !givers.every(g => set.has(g))) return false;
  if (recips.length !== ids.length || new Set(recips).size !== ids.length || !recips.every(r => set.has(r))) return false;
  if (givers.some(g => map[g] === g)) return false;
  let cur = ids[0], len = 0;
  do { cur = map[cur]; len++; } while (cur !== ids[0] && len <= ids.length);
  return len === ids.length;
}
/* Un solo ciclo al azar. Solo se guarda el destinatario de cada uno cifrado con su llave; el orden no se guarda. */
async function buildDraw(list){
  const ids = list.map(x => x.uid), order = shuffle(list), map = {};
  order.forEach((g, i) => { map[g.uid] = order[(i + 1) % order.length].uid; });
  if (!checkAssignment(map, ids)) throw new Error("asignacion-invalida");
  /* "Quién te regaló" va cifrado dos veces: con la llave de quien recibe y con una llave de revelación
     que queda privada del organizador hasta después del intercambio. */
  const K = await crypto.subtle.generateKey({name:"AES-GCM", length:256}, true, ["encrypt","decrypt"]);
  const byUid = Object.fromEntries(list.map(x => [x.uid, x])), enc = t => new TextEncoder().encode(t);
  const pairs = [], back = [];
  for (const g of list){
    const k = await crypto.subtle.importKey("jwk", g.pub, RSA, false, ["encrypt"]);
    pairs.push([g.uid, b64(await crypto.subtle.encrypt(RSA, k, enc(map[g.uid])))]);
    const r = map[g.uid], kr = await crypto.subtle.importKey("jwk", byUid[r].pub, RSA, false, ["encrypt"]);
    const inner = await crypto.subtle.encrypt(RSA, kr, enc(g.uid)), iv = crypto.getRandomValues(new Uint8Array(12));
    back.push([r, b64(iv) + "." + b64(await crypto.subtle.encrypt({name:"AES-GCM", iv}, K, inner))]);
  }
  const sortPairs = p => Object.fromEntries(p.sort((a, b) => a[0] < b[0] ? -1 : 1));
  return {ciphers: sortPairs(pairs), from: sortPairs(back), key: b64(await crypto.subtle.exportKey("raw", K))};
}
async function openFrom(entry, keyB64, privJwk){
  const [ivb, ctb] = String(entry).split(".");
  const K = await crypto.subtle.importKey("raw", unb64(keyB64), {name:"AES-GCM"}, false, ["decrypt"]);
  const inner = await crypto.subtle.decrypt({name:"AES-GCM", iv:unb64(ivb)}, K, unb64(ctb));
  const k = await crypto.subtle.importKey("jwk", privJwk, RSA, false, ["decrypt"]);
  return new TextDecoder().decode(await crypto.subtle.decrypt(RSA, k, inner));
}
async function openCipher(cipher, privJwk){
  const k = await crypto.subtle.importKey("jwk", privJwk, RSA, false, ["decrypt"]);
  return new TextDecoder().decode(await crypto.subtle.decrypt(RSA, k, unb64(cipher)));
}

/* Nota del duende: texto cifrado con una llave AES nueva, y esa llave cifrada con la llave pública de quien recibe.
   Solo quien recibe la puede abrir; el documento no dice quién la escribió. */
async function sealFor(pubJwk, text){
  const K = await crypto.subtle.generateKey({name:"AES-GCM", length:256}, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name:"AES-GCM", iv}, K, new TextEncoder().encode(text));
  const pk = await crypto.subtle.importKey("jwk", pubJwk, RSA, false, ["encrypt"]);
  const wk = await crypto.subtle.encrypt(RSA, pk, await crypto.subtle.exportKey("raw", K));
  return [b64(wk), b64(iv), b64(ct)].join(".");
}
async function unseal(c, privJwk){
  const [wk, iv, ct] = String(c).split(".");
  const k = await crypto.subtle.importKey("jwk", privJwk, RSA, false, ["decrypt"]);
  const K = await crypto.subtle.importKey("raw", await crypto.subtle.decrypt(RSA, k, unb64(wk)), {name:"AES-GCM"}, false, ["decrypt"]);
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM", iv:unb64(iv)}, K, unb64(ct)));
}
const rid = () => "n" + [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, "0")).join("");

/* ---------- Personas ---------- */
/* El nombre que cada uno puso al anotarse; el sorteo guarda una copia por si alguien se va */
function nameOf(uid){ const p = S.parts.get(uid); if (p && p.name) return p.name; const rn = S.draw && S.draw.roster && S.draw.roster[uid]; if (typeof rn === "string" && rn) return rn; if (uid && uid === S.uid && S.me && S.me.name) return S.me.name; if (isFake(uid)) return SAMPLE_NAMES[hash(uid) % SAMPLE_NAMES.length]; return (S.profiles[uid] || {}).name || "Alguien"; }
function subOf(uid){ return ""; }
function avatarUrl(uid){ if (!uid || isDemo(uid) || isFake(uid)) return ""; return (S.profiles[uid] || {}).avatarUrl || (uid === S.uid && S.me ? S.me.avatarUrl : ""); }
function initials(name){ return String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?"; }
function avatarEl(uid, name, size){
  const a = el("span","av"); if (size){ a.style.width = a.style.height = size + "px"; }
  a.style.background = `var(${TONES[uid ? lookOf(uid).tone : hash(name) % TONES.length]})`;
  const url = avatarUrl(uid);
  if (url){ const img = el("img"); img.alt = ""; img.src = url; a.append(img); } else a.textContent = initials(name);
  return a;
}
async function refreshProfiles(){
  if (!S.user) return;
  const ids = [...S.parts.keys()].filter(id => !isDemo(id)); if (S.recipient && !isDemo(S.recipient)) ids.push(S.recipient); if (S.giver && !isDemo(S.giver)) ids.push(S.giver);
  const need = ids.filter(id => !S.profiles[id]); if (!need.length) return;
  try { Object.assign(S.profiles, await S.user.profiles(need)); } catch(_){}
}
/* Los que cuelgan del árbol, en orden de llegada */
function treeIds(){
  const real = [...S.parts.entries()].sort((a, b) => String(a[1].joinedAt || "").localeCompare(String(b[1].joinedAt || "")) || (a[0] < b[0] ? -1 : 1)).map(([u]) => u);
  if (!S.fakeFill) return real;
  const fakes = [];
  for (let i = 0; fakes.length < 80; i++) fakes.push("fake-n" + i);
  return real.concat(fakes).slice(0, Math.max(real.length, goal()));
}

/* =====================================================================
   EL ÁRBOL
   ===================================================================== */
const T = {svg:null, treeG:null, bbLayer:null, fallLayer:null, ring:null, items:new Map(), slots:[], lights:[], tinsel:null, star:null, rays:null, sparkles:null, gifts:[], angle:0};
const CX = 300;
const TIERS = [
  {top:66, bot:188, hw:80, sc:4, fill:"--leaf-0"},
  {top:122, bot:286, hw:130, sc:5, fill:"--leaf-1"},
  {top:196, bot:390, hw:180, sc:6, fill:"--leaf-2"},
  {top:282, bot:498, hw:228, sc:7, fill:"--leaf-3"},
  {top:374, bot:606, hw:274, sc:8, fill:"--leaf-4"}
];
function tierPath(t){
  const L = CX - t.hw, R = CX + t.hw, yb = t.bot, mid = t.top + (yb - t.top) * .52, seg = (R - L) / t.sc;
  let d = `M${CX} ${t.top} Q${CX + t.hw * .4} ${mid} ${R} ${yb}`;
  for (let i = 0; i < t.sc; i++){ const x1 = R - seg * i, x2 = R - seg * (i + 1); d += ` Q${(x1 + x2) / 2} ${yb + 28} ${x2} ${yb}`; }
  return d + ` Q${CX - t.hw * .4} ${mid} ${CX} ${t.top} Z`;
}
function buildTree(){
  const svg = $("tree"); T.svg = svg; svg.replaceChildren();
  const defs = sv("defs", {}, svg);
  const needles = sv("pattern", {id:"needles", width:16, height:12, patternUnits:"userSpaceOnUse"}, defs);
  sv("path", {d:"M2 10 L8 3 M9 10 L15 3", stroke:"#0b2a1c", "stroke-opacity":".16", "stroke-width":"2.2", "stroke-linecap":"round", fill:"none"}, needles);
  const stripes = sv("pattern", {id:"bstripes", width:8, height:8, patternUnits:"userSpaceOnUse", patternTransform:"rotate(40)"}, defs);
  sv("rect", {width:4, height:8, fill:"#fff", "fill-opacity":".45"}, stripes);
  const glow = sv("radialGradient", {id:"starGlow"}, defs);
  sv("stop", {offset:"0", "stop-color":"#FFE680", "stop-opacity":".9"}, glow); sv("stop", {offset:"1", "stop-color":"#FFE680", "stop-opacity":"0"}, glow);
  const lglow = sv("radialGradient", {id:"leak"}, defs);
  sv("stop", {offset:"0", "stop-color":"#F4FFD6", "stop-opacity":"1"}, lglow); sv("stop", {offset:".5", "stop-color":"#A9FA5C", "stop-opacity":".6"}, lglow); sv("stop", {offset:"1", "stop-color":"#A9FA5C", "stop-opacity":"0"}, lglow);

  /* Piso, pollera y regalos (no se agitan) */
  sv("ellipse", {cx:CX, cy:742, rx:250, ry:22, style:"fill:var(--fir-deep)"}, svg);
  const skirt = sv("g", {}, svg);
  sv("ellipse", {cx:CX, cy:690, rx:205, ry:34, style:"fill:var(--violet);stroke:var(--edge)", "stroke-width":4}, skirt);
  sv("ellipse", {cx:CX, cy:688, rx:180, ry:26, fill:"none", style:"stroke:var(--lime)", "stroke-width":5, "stroke-dasharray":"2 14", "stroke-linecap":"round"}, skirt);
  const giftsBack = sv("g", {}, svg);

  /* Lo que se agita */
  const treeG = sv("g", {}, svg); T.treeG = treeG;
  sv("rect", {x:CX - 24, y:590, width:48, height:96, rx:6, style:"fill:var(--bark);stroke:var(--edge)", "stroke-width":4}, treeG);
  sv("path", {d:`M${CX - 12} 610 v60 M${CX + 6} 604 v70`, style:"stroke:var(--edge)", "stroke-opacity":".3", "stroke-width":3, "stroke-linecap":"round"}, treeG);
  [...TIERS].reverse().forEach((t, ri) => {
    const i = TIERS.length - 1 - ri, d = tierPath(t);
    const clip = sv("clipPath", {id:"tc" + i}, defs); sv("path", {d}, clip);
    const g = sv("g", {}, treeG);
    sv("path", {d, style:`fill:var(${t.fill})`}, g);
    sv("rect", {x:CX, y:t.top - 4, width:t.hw + 10, height:t.bot - t.top + 40, fill:"#0b2a1c", "fill-opacity":".14", "clip-path":`url(#tc${i})`}, g);
    sv("rect", {x:CX - t.hw, y:t.top, width:t.hw * 2, height:t.bot - t.top + 40, fill:"url(#needles)", "clip-path":`url(#tc${i})`}, g);
    const yb = t.bot, R = CX + t.hw, seg = t.hw * 2 / t.sc; let rim = `M${R} ${yb}`;
    for (let k = 0; k < t.sc; k++){ const x1 = R - seg * k, x2 = R - seg * (k + 1); rim += ` Q${(x1 + x2) / 2} ${yb + 28} ${x2} ${yb}`; }
    sv("path", {d:rim, fill:"none", stroke:"#0b2a1c", "stroke-opacity":".22", "stroke-width":7, "clip-path":`url(#tc${i})`, transform:"translate(0,-6)"}, g);
    sv("path", {d, fill:"none", style:"stroke:var(--edge)", "stroke-width":4.5, "stroke-linejoin":"round"}, g);
    const h1 = t.top + (t.bot - t.top) * .3, h2 = t.top + (t.bot - t.top) * .78;
    sv("path", {d:`M${CX - t.hw * .14} ${h1} Q${CX - t.hw * .3} ${(h1 + h2) / 2} ${CX - t.hw * .5} ${h2}`, fill:"none", stroke:"#F4FFE0", "stroke-opacity":".6", "stroke-width":6, "stroke-linecap":"round"}, g);
  });

  /* Festón dorado */
  T.tinsel = sv("g", {class:"lit off"}, treeG);
  [[2, .55], [4, .45]].forEach(([i, f]) => {
    const t = TIERS[i], y = t.top + (t.bot - t.top) * f, w = t.hw * (f * .95);
    const d = `M${CX - w} ${y - 10} Q${CX - w * .3} ${y + 40} ${CX + w * .15} ${y + 18} T${CX + w} ${y - 6}`;
    sv("path", {d, fill:"none", stroke:"#B8860B", "stroke-width":13, "stroke-linecap":"round"}, T.tinsel);
    sv("path", {d, fill:"none", stroke:"#FFD24A", "stroke-width":9, "stroke-dasharray":"3 5", "stroke-linecap":"round"}, T.tinsel);
  });

  /* Guirnaldas de luces */
  T.lights = [];
  [[1, .62], [2, .82], [3, .7], [4, .78]].forEach(([i, f], li) => {
    const t = TIERS[i], y = t.top + (t.bot - t.top) * f, w = t.hw * f * .98;
    const g = sv("g", {class:"lit off"}, treeG);
    const d = `M${CX - w} ${y - 14} Q${CX} ${y + 46} ${CX + w} ${y - 22}`;
    const p = sv("path", {d, fill:"none", style:"stroke:var(--edge)", "stroke-width":2.5}, g);
    const len = p.getTotalLength(), n = 7 + i * 2;
    for (let k = 0; k < n; k++){
      const pt = p.getPointAtLength(len * (k + .5) / n), c = FX_COLORS[(k + li) % 6];
      const b = sv("g", {transform:`translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)})`}, g);
      sv("rect", {x:-3.5, y:-2, width:7, height:5, rx:1, style:"fill:var(--edge)"}, b);
      const bulb = sv("ellipse", {cx:0, cy:8, rx:5.5, ry:8, fill:c, style:"stroke:var(--edge)", "stroke-width":2, class:"bulb-s"}, b);
      bulb.style.setProperty("--tw", (1.1 + (k % 3) * .35) + "s"); bulb.style.setProperty("--td", ((k * 0.37) % 1.2) + "s");
      bulb.style.filter = `drop-shadow(0 0 5px ${c})`;
    }
    T.lights.push(g);
  });

  /* Lo mínimo que tiene el árbol aunque no haya nadie: un collar de cuentas doradas, moños y ganchitos esperando */
  const base = sv("g", {}, treeG);
  [[0, .7], [3, .42]].forEach(([i, f]) => {
    const t = TIERS[i], y = t.top + (t.bot - t.top) * f, w = t.hw * f * .95;
    sv("path", {d:`M${CX - w} ${y - 8} Q${CX} ${y + 30} ${CX + w} ${y - 12}`, fill:"none", stroke:"#FFD24A", "stroke-width":6, "stroke-dasharray":"0 11", "stroke-linecap":"round", style:"filter:drop-shadow(0 1px 0 #6b4e00)"}, base);
  });
  [[1, -.62], [2, .66], [3, -.7], [4, .6], [2, -.2]].forEach(([i, f], k) => {
    const t = TIERS[i], x = CX + t.hw * f * .78, y = t.top + (t.bot - t.top) * .82 - (k === 4 ? 40 : 0);
    const g = sv("g", {transform:`translate(${x.toFixed(0)},${y.toFixed(0)}) rotate(${k % 2 ? 12 : -10})`}, base);
    sv("path", {d:"M0 0 q-16 -12 -18 0 q2 10 18 0 q16 -12 18 0 q-2 10 -18 0 M0 0 l-8 16 M0 0 l8 16", style:"fill:var(--coral);stroke:var(--edge)", "stroke-width":3, "stroke-linejoin":"round", "stroke-linecap":"round"}, g);
    sv("circle", {r:4, style:"fill:var(--coral);stroke:var(--edge)", "stroke-width":2.5}, g);
  });
  T.ghosts = sv("g", {}, treeG);

  /* Esferas */
  T.bbLayer = sv("g", {}, treeG);
  T.ring = sv("circle", {r:30, fill:"none", stroke:"#A9FA5C", "stroke-width":7, opacity:0, style:"filter:drop-shadow(0 0 10px #A9FA5C)"}, treeG);

  /* Estrella */
  const starG = sv("g", {transform:`translate(${CX},50)`}, treeG); T.star = starG;
  sv("circle", {r:90, fill:"url(#starGlow)", class:"lit off", id:"starGlowC"}, starG);
  T.rays = sv("g", {class:"lit off"}, starG);
  const raysInner = sv("g", {class:"star-rays"}, T.rays);
  for (let k = 0; k < 12; k++){ const a = k * 30 * Math.PI / 180; sv("line", {x1:Math.cos(a) * 52, y1:Math.sin(a) * 52, x2:Math.cos(a) * (k % 2 ? 72 : 86), y2:Math.sin(a) * (k % 2 ? 72 : 86), stroke:"#FFD24A", "stroke-width":5, "stroke-linecap":"round"}, raysInner); }
  let sp = ""; for (let k = 0; k < 10; k++){ const r = k % 2 ? 20 : 46, a = -Math.PI / 2 + k * Math.PI / 5; sp += (k ? "L" : "M") + (Math.cos(a) * r).toFixed(1) + " " + (Math.sin(a) * r).toFixed(1); }
  T.starPath = sv("path", {d:sp + "Z", style:"fill:var(--sun);stroke:var(--edge)", "stroke-width":4.5, "stroke-linejoin":"round"}, starG);
  sv("path", {d:"M-10 -14 L-4 -26", stroke:"#fff", "stroke-opacity":".7", "stroke-width":5, "stroke-linecap":"round"}, starG);

  /* Brillos alrededor */
  T.sparkles = sv("g", {class:"lit off"}, svg);
  const rnd = mulberry(7);
  for (let k = 0; k < 18; k++){
    const x = 40 + rnd() * 520, y = 40 + rnd() * 600; if (Math.abs(x - CX) < 70 + y * .4 && y > 60) continue;
    const s = sv("path", {d:"M0 -12 Q2 -2 12 0 Q2 2 0 12 Q-2 2 -12 0 Q-2 -2 0 -12Z", fill:k % 3 ? "#FFF6C8" : "#A9FA5C", transform:`translate(${x.toFixed(0)},${y.toFixed(0)}) scale(${(.6 + rnd() * .7).toFixed(2)})`}, T.sparkles);
    const inner = sv("g", {class:"sparkle"}, T.sparkles); inner.append(s); inner.style.setProperty("--sd", (rnd() * 2.4).toFixed(2) + "s");
  }

  /* Regalos */
  const GIFTS = [[150,676,62,48,"--blue","--lime"],[442,680,58,44,"--coral","--sun"],[212,700,50,40,"--sun","--violet"],[384,706,54,36,"--sky","--coral"],
                 [96,708,48,40,"--mint","--violet"],[500,712,46,38,"--violet","--lime"],[280,716,66,34,"--lime","--blue"],[330,664,40,34,"--violet","--mint"],[250,668,36,30,"--sky","--sun"]];
  T.gifts = GIFTS.map(([x, y, w, h, c, r], i) => {
    const g = sv("g", {class:"gift off"}, giftsBack);
    sv("rect", {x:x - w / 2, y:y - h, width:w, height:h, rx:4, style:`fill:var(${c});stroke:var(--edge)`, "stroke-width":3.5}, g);
    sv("rect", {x:x - w / 2 - 4, y:y - h - 10, width:w + 8, height:12, rx:3, style:`fill:var(${c});stroke:var(--edge)`, "stroke-width":3.5}, g);
    sv("rect", {x:x - 5, y:y - h - 10, width:10, height:h + 10, style:`fill:var(${r});stroke:var(--edge)`, "stroke-width":2.5}, g);
    sv("path", {d:`M${x} ${y - h - 10} q-18 -16 -20 -2 q2 8 20 2 q18 -16 20 -2 q-2 8 -20 2`, style:`fill:var(${r});stroke:var(--edge)`, "stroke-width":3, "stroke-linejoin":"round"}, g);
    return g;
  });

  T.fallLayer = sv("g", {}, svg);
  T.slots = makeSlots();
  svg.addEventListener("pointermove", poke);
  svg.addEventListener("pointerdown", poke);
}
/* Lugares para colgar esferas: en las puntas de las ramas y una fila por piso. Se llenan de a uno por piso,
   empezando por los del medio, así con pocas personas el árbol ya se ve parejo. */
function makeSlots(){
  const rnd = mulberry(2026), per = TIERS.map(() => []);
  TIERS.forEach((t, i) => {
    const seg = t.hw * 2 / t.sc, r = 17 + Math.min(i, 3);
    for (let k = 0; k < t.sc; k++){ const x = CX + t.hw - seg * (k + .5); per[i].push({x, y:t.bot + 10, r}); }
    const yi = t.top + (t.bot - t.top) * .64, wi = t.hw * .48, n = Math.max(1, t.sc - 2);
    for (let k = 0; k < n; k++){ const x = n === 1 ? CX - 26 : CX - wi + (2 * wi) * k / (n - 1); per[i].push({x:x + (rnd() - .5) * 14, y:yi + (rnd() - .5) * 10, r:r - 1}); }
    for (let a = per[i].length - 1; a > 0; a--){ const b = Math.floor(rnd() * (a + 1)); [per[i][a], per[i][b]] = [per[i][b], per[i][a]]; }
  });
  const order = [2, 3, 1, 4, 2, 3, 0, 4, 1, 3, 2, 4], s = [];
  while (per.some(p => p.length)){ for (const i of order){ if (per[i].length) s.push(per[i].shift()); } }
  return s;
}
function slotFor(i){
  if (i < T.slots.length) return T.slots[i];
  const rnd = mulberry(i * 97), t = TIERS[1 + Math.floor(rnd() * 4)], y = t.top + (t.bot - t.top) * (.4 + rnd() * .45), w = t.hw * ((y - t.top) / (t.bot - t.top)) * .7;
  return {x:CX + (rnd() * 2 - 1) * w, y, r:12};
}
/* Forma y color de cada adorno: lo que eligió la persona, o uno fijo al azar sacado de su id */
function cleanLook(lk){ return lk && SHAPES.some(x => x[0] === lk.shape) && Number.isInteger(lk.tone) && lk.tone >= 0 && lk.tone < TONES.length ? {shape:lk.shape, tone:lk.tone} : null; }
function lookOf(uid){
  const p = S.parts.get(uid), h = hash(uid);
  const lk = cleanLook(uid === S.uid && S.lookDraft ? S.lookDraft : p && p.look);
  return lk || {shape:SHAPES[(h >>> 3) % SHAPES.length][0], tone:h % TONES.length};
}
function drawShape(g, shape, r, cy, color, variant, clipId){
  const E = "stroke:var(--edge)";
  if (shape === "star"){
    const R = r * 1.18, ri = R * .48, c0 = cy + r * .2; let d = "";
    for (let k = 0; k < 10; k++){ const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? ri : R; d += (k ? "L" : "M") + (Math.cos(a) * rr).toFixed(1) + " " + (c0 + Math.sin(a) * rr).toFixed(1); }
    sv("path", {d:d + "Z", class:"body", style:`fill:${color};${E}`, "stroke-width":3, "stroke-linejoin":"round"}, g);
    sv("circle", {cx:-R * .2, cy:c0 - R * .22, r:R * .12, fill:"#fff", "fill-opacity":".8"}, g);
    return;
  }
  if (shape === "bell"){
    const top = cy - r, bot = cy + r * .72;
    sv("circle", {cx:0, cy:bot + r * .14, r:r * .22, style:`fill:var(--sun);${E}`, "stroke-width":2.5}, g);
    sv("path", {d:`M${-r} ${bot} C${-r * .82} ${cy + r * .1} ${-r * .78} ${top} 0 ${top} C${r * .78} ${top} ${r * .82} ${cy + r * .1} ${r} ${bot} Z`, class:"body", style:`fill:${color};${E}`, "stroke-width":3, "stroke-linejoin":"round"}, g);
    sv("rect", {x:-r * 1.08, y:bot - r * .16, width:r * 2.16, height:r * .3, rx:r * .15, style:`fill:${color};${E}`, "stroke-width":3}, g);
    sv("path", {d:`M${-r * .5} ${cy - r * .05} q${r * .08} ${-r * .5} ${r * .42} ${-r * .62}`, fill:"none", stroke:"#fff", "stroke-opacity":".75", "stroke-width":3, "stroke-linecap":"round"}, g);
    return;
  }
  if (shape === "cane"){
    const w = r * .52, x1 = r * .5, d = `M${x1} ${cy + r * 1.05} V${cy - r * .3} A${r * .5} ${r * .5} 0 0 0 ${-x1} ${cy - r * .3} V${cy + r * .05}`;
    sv("path", {d, fill:"none", style:E, "stroke-width":w + 6, "stroke-linecap":"round"}, g);
    sv("path", {d, fill:"none", class:"body stroke", style:`stroke:${color}`, "stroke-width":w, "stroke-linecap":"round"}, g);
    sv("path", {d, fill:"none", stroke:"#fff", "stroke-opacity":".85", "stroke-width":w, "stroke-dasharray":`${(w * .6).toFixed(1)} ${(w * .9).toFixed(1)}`}, g);
    return;
  }
  sv("circle", {cx:0, cy, r, class:"body", style:`fill:${color}`}, g);
  if (clipId){
    if (variant === 1) sv("rect", {x:-r, y:cy - 4, width:r * 2, height:8, fill:"#fff", "fill-opacity":".55", "clip-path":`url(#${clipId})`}, g);
    if (variant === 2) sv("rect", {x:-r, y:cy - r, width:r * 2, height:r * 2, fill:"url(#bstripes)", "clip-path":`url(#${clipId})`}, g);
    if (variant === 3){ [[-.45,-.1],[.3,.35],[.4,-.4],[-.15,.5]].forEach(([a, b]) => sv("circle", {cx:a * r, cy:cy + b * r, r:2.6, fill:"#fff", "fill-opacity":".75"}, g)); }
    if (variant === 4) sv("path", {d:`M${-r} ${cy} q${r / 2} -6 ${r} 0 t${r} 0`, fill:"none", stroke:"#fff", "stroke-opacity":".65", "stroke-width":3, "clip-path":`url(#${clipId})`}, g);
  }
  sv("circle", {cx:0, cy, r, fill:"none", style:E, "stroke-width":3}, g);
  sv("ellipse", {cx:-r * .38, cy:cy - r * .38, rx:r * .22, ry:r * .3, fill:"#fff", "fill-opacity":".8", transform:`rotate(35 ${-r * .38} ${cy - r * .38})`}, g);
}
/* Un adorno suelto, para el selector y para "Tu lugar" */
function lookSvg(shape, tone, size){
  const s = document.createElementNS(SVGNS, "svg");
  s.setAttribute("viewBox", "-27 -2 54 64"); s.setAttribute("width", size); s.setAttribute("height", Math.round(size * 64 / 54)); s.setAttribute("aria-hidden", "true");
  sv("line", {x1:0, y1:0, x2:0, y2:9, style:"stroke:var(--edge)", "stroke-width":2.5}, s);
  sv("rect", {x:-5.5, y:6, width:11, height:8, rx:2, style:"fill:var(--sun);stroke:var(--edge)", "stroke-width":2.5}, s);
  drawShape(s, shape, 18, 31, `var(${TONES[tone]})`, 0, null);
  return s;
}
function makeBauble(uid, slot){
  const h = hash(uid), lk = lookOf(uid), color = `var(${TONES[lk.tone]})`, own = uid === S.uid, r = slot.r + (h % 3) + (own ? 5 : 0), variant = h % 5;
  const g = sv("g", {class:"bb", transform:`translate(${slot.x.toFixed(1)},${slot.y.toFixed(1)})`});
  const sw = sv("g", {}, g);
  sv("line", {x1:0, y1:0, x2:0, y2:9, style:"stroke:var(--edge)", "stroke-width":2.5}, sw);
  sv("rect", {x:-5.5, y:6, width:11, height:8, rx:2, style:"fill:var(--sun);stroke:var(--edge)", "stroke-width":2.5}, sw);
  const cy = 13 + r, id = "bc" + (h % 1e9);
  if (lk.shape === "ball" && !document.getElementById(id)){ const cp = sv("clipPath", {id}, T.svg.querySelector("defs")); sv("circle", {cx:0, cy, r}, cp); }
  const ball = sv("g", {}, sw);
  if (own) sv("circle", {cx:0, cy, r:r + 7, fill:"none", stroke:"#A9FA5C", "stroke-width":4, "stroke-dasharray":"4 5", class:"own-ring"}, ball);
  drawShape(ball, lk.shape, r, cy, color, variant, id);
  if (own){
    const lab = sv("g", {transform:`translate(0,${cy + r + 12})`}, sw);
    sv("rect", {x:-17, y:-9, width:34, height:18, rx:9, fill:"#A9FA5C", style:"stroke:var(--edge)", "stroke-width":2.5}, lab);
    const tx = sv("text", {x:0, y:4.5, "text-anchor":"middle", "font-size":12, "font-weight":800, "font-family":"Gabarito, system-ui, sans-serif", fill:"#0b1e42"}, lab); tx.textContent = "vos";
  }
  const title = sv("title", {}, g); title.textContent = own ? "Tu adorno" : "Un adorno más";
  return {uid, g, sw, slot, r, cy, color, look:lk.shape + lk.tone, th:(h % 100) / 400 - .12, om:0, ph:(h % 628) / 100, drop:0, dv:0};
}
function renderBaubles(){
  if (!T.svg) return;
  const ids = treeIds(), keep = new Set(ids);
  for (const [uid, it] of T.items){ if (!keep.has(uid)){ it.g.remove(); T.items.delete(uid); } }
  ids.forEach((uid, i) => {
    const slot = slotFor(i); let it = T.items.get(uid);
    const lk = lookOf(uid);
    if (it && !it.falling && (it.slot.x !== slot.x || it.slot.y !== slot.y || (uid === S.uid) !== !!it.g.querySelector(".own-ring") || it.look !== lk.shape + lk.tone)){ it.g.remove(); T.items.delete(uid); it = null; }
    if (!it){
      it = makeBauble(uid, slot); T.items.set(uid, it); T.bbLayer.append(it.g);
      if (S.initialDone && !reduced){ it.drop = 260 + Math.random() * 120; it.dv = 0; it.g.setAttribute("transform", `translate(${slot.x},${slot.y - it.drop})`); }
    }
  });
  /* Ganchitos vacíos hasta llegar a la meta: el árbol muestra dónde van las esferas que faltan */
  T.ghosts.replaceChildren();
  const stillOpen = phase() === "open" || phase() === "setup" || S.fakeFill;
  for (let i = ids.length; stillOpen && i < Math.max(goal(), ids.length); i++){
    const s = slotFor(i), g = sv("g", {transform:`translate(${s.x.toFixed(1)},${s.y.toFixed(1)})`, class:"ghost"}, T.ghosts);
    g.style.setProperty("--gd", ((i * .37) % 2.4).toFixed(2) + "s");
    sv("path", {d:"M0 0 v7 q0 4 -4 4", fill:"none", stroke:"#FFD24A", "stroke-width":2.5, "stroke-linecap":"round"}, g);
    sv("circle", {cx:0, cy:13 + s.r, r:s.r, fill:"none", stroke:"#F4FFE0", "stroke-opacity":".55", "stroke-width":2.5, "stroke-dasharray":"4 6"}, g);
  }
  renderDecor(ids.length);
}
function renderDecor(n){
  const MILESTONES = milestones(), GOAL = goal();
  const on = k => (MILESTONES.find(m => m.key === k) || {n:Infinity}).n <= n;
  T.lights.forEach((g, i) => g.classList.toggle("off", !on(["l1","l2","l3","l4"][i])));
  T.tinsel.classList.toggle("off", !on("tinsel"));
  T.rays.classList.toggle("off", !on("star"));
  $("starGlowC").classList.toggle("off", !on("star"));
  T.starPath.style.fill = on("star") ? "var(--sun)" : "oklch(0.86 0.04 95)";
  T.sparkles.classList.toggle("off", !on("sparkle"));
  const gb = giftStats();
  const gifts = gb ? (gb.total <= T.gifts.length ? gb.n : gb.n ? Math.max(1, Math.round(gb.n / gb.total * T.gifts.length)) : 0) : Math.min(T.gifts.length, Math.floor(n / 2));
  if (gb && S.lastBought != null && gb.n > S.lastBought && S.initialDone && !reduced){ sparkAtSvg(CX, 680, 18); Snd.pop(); }
  S.lastBought = gb ? gb.n : null;
  T.gifts.forEach((g, i) => { g.classList.toggle("off", i >= gifts); g.style.transitionDelay = (i * 80) + "ms"; });
  const ms = $("milestones"); ms.replaceChildren();
  const next = MILESTONES.find(m => m.n > n);
  const lastDone = [...MILESTONES].reverse().find(m => m.n <= n);
  MILESTONES.forEach(m => {
    const li = el("li","ms" + (m.n <= n ? " done" : m === next ? " next" : "") + (m === lastDone ? " last" : ""));
    li.append(el("span","dot", m.n <= n ? "✓" : String(m.n)), el("span",null,m.t));
    if (m === next && (phase() === "open" || phase() === "setup")) li.append(el("small",null, `faltan ${m.n - n}`));
    ms.append(li);
  });
  if (gb){
    $("pbar").style.setProperty("--p", Math.round(gb.n / gb.total * 100) + "%");
    $("ptext").replaceChildren();
    if (gb.n >= gb.total) $("ptext").textContent = "¡Están todos los regalos debajo del árbol!";
    else { const b = el("b",null,String(gb.n)); $("ptext").append(b, ` de ${gb.total} regalos listos debajo del árbol`); }
    S.lastN = n; return;
  }
  const pct = Math.min(100, Math.round(n / GOAL * 100));
  $("pbar").style.setProperty("--p", pct + "%");
  $("ptext").replaceChildren();
  if (!n) $("ptext").textContent = "El árbol está esperando el primer adorno";
  else { const b = el("b",null,String(n)); $("ptext").append(b, ` ${n === 1 ? "adorno colgado" : "adornos colgados"}`, next ? `. Con ${next.n}: ${next.t.toLowerCase()}` : ". ¡Árbol completo!"); }
  if (S.lastN != null && n > S.lastN && S.initialDone){
    const crossed = MILESTONES.filter(m => m.n > S.lastN && m.n <= n);
    if (crossed.length && !reduced){ celebrateAt($("stage"), 40); Snd.chime(); }
  }
  S.lastN = n;
}

/* Física de péndulo para que las esferas se balanceen */
let lastT = performance.now();
function physics(now){
  const dt = Math.min(.033, (now - lastT) / 1000); lastT = now; const t = now / 1000;
  for (const it of T.items.values()){
    if (it.falling) continue;
    if (it.drop > 0){
      it.dv += 2400 * dt; it.drop = Math.max(0, it.drop - it.dv * dt);
      it.g.setAttribute("transform", `translate(${it.slot.x},${it.slot.y - it.drop})`);
      if (it.drop === 0){ it.om += (Math.random() < .5 ? -1 : 1) * 3.2; sparkAtSvg(it.slot.x, it.slot.y + it.cy, 10); }
    }
    const target = .03 * Math.sin(t * 1.1 + it.ph);
    const acc = -20 * (it.th - target) - 1.6 * it.om;
    it.om += acc * dt; it.th += it.om * dt;
    it.sw.setAttribute("transform", `rotate(${(it.th * 57.3).toFixed(2)})`);
  }
  requestAnimationFrame(physics);
}
function poke(e){
  if (S.animating) return;
  if (e.type === "pointerdown") Snd.ensure();
  const pt = toSvg(e.clientX, e.clientY); let hit = false;
  for (const it of T.items.values()){
    const dx = pt.x - it.slot.x, dy = pt.y - (it.slot.y + it.cy);
    if (dx * dx + dy * dy < (it.r + 18) ** 2){ hit = true; it.om += (e.movementX || (dx > 0 ? -4 : 4)) * .06 + (e.type === "pointerdown" ? (dx > 0 ? -2.5 : 2.5) : 0); }
  }
  if (hit && e.type === "pointerdown") Snd.ting();
}
function toSvg(x, y){ const p = T.svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(T.svg.getScreenCTM().inverse()); }
function toScreen(x, y){ const p = T.svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(T.svg.getScreenCTM()); }
function setTreeAngle(a){ T.angle = a; T.treeG.setAttribute("transform", `rotate(${a.toFixed(2)} ${CX} 690)`); }

/* =====================================================================
   EFECTOS EN CANVAS: confeti, chispas, fuegos, agujas
   ===================================================================== */
const FX = {c:null, ctx:null, parts:[], running:false};
function fxInit(){
  FX.c = $("fx"); FX.ctx = FX.c.getContext("2d");
  const size = () => { const d = Math.min(2, devicePixelRatio || 1); FX.c.width = innerWidth * d; FX.c.height = innerHeight * d; FX.ctx.setTransform(d, 0, 0, d, 0, 0); };
  size(); addEventListener("resize", size);
}
function fxAdd(p){ if (reduced) return; FX.parts.push(p); if (!FX.running){ FX.running = true; requestAnimationFrame(fxLoop); } }
function fxLoop(){
  const ctx = FX.ctx; ctx.clearRect(0, 0, innerWidth, innerHeight);
  FX.parts = FX.parts.filter(p => p.life > 0);
  for (const p of FX.parts){
    p.life -= 1 / 60; p.vy += p.g; p.vx *= p.drag; p.vy *= p.drag; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
    const a = Math.max(0, Math.min(1, p.life / p.fade));
    ctx.save(); ctx.globalAlpha = a; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    if (p.kind === "conf"){ ctx.scale(1, Math.cos(p.rot * 3)); ctx.fillStyle = p.color; ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s / 1.5); ctx.strokeStyle = "#0b1e42"; ctx.lineWidth = 1.5; ctx.strokeRect(-p.s / 2, -p.s / 3, p.s, p.s / 1.5); }
    else if (p.kind === "spark"){ ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(0, 0, p.s * a + .5, 0, 7); ctx.fill(); }
    else if (p.kind === "star"){ ctx.fillStyle = p.color; ctx.beginPath(); for (let k = 0; k < 8; k++){ const r = k % 2 ? p.s * .35 : p.s; const an = k * Math.PI / 4; ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r); } ctx.fill(); }
    else if (p.kind === "needle"){ ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(-p.s, 0); ctx.lineTo(p.s, 0); ctx.stroke(); }
    else if (p.kind === "shard"){ ctx.fillStyle = p.color; ctx.strokeStyle = "#0b1e42"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -p.s); ctx.lineTo(p.s * .9, p.s * .7); ctx.lineTo(-p.s * .8, p.s * .5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }
  if (FX.parts.length) requestAnimationFrame(fxLoop); else { FX.running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
}
const pick = a => a[Math.floor(Math.random() * a.length)];
function confettiCannon(x, y, dir, n){
  for (let i = 0; i < n; i++){
    const ang = -Math.PI / 2 + dir * (.25 + Math.random() * .55), sp = 9 + Math.random() * 13;
    fxAdd({kind:"conf", x, y, vx:Math.cos(ang) * sp, vy:Math.sin(ang) * sp, g:.32, drag:.985, rot:Math.random() * 6, vr:(Math.random() - .5) * .35, s:9 + Math.random() * 8, color:pick(FX_COLORS), life:3.8 + Math.random() * 1.6, fade:1});
  }
}
function firework(x, y, color){
  for (let i = 0; i < 48; i++){
    const ang = i / 48 * Math.PI * 2, sp = 3 + Math.random() * 4.5;
    fxAdd({kind:"spark", x, y, vx:Math.cos(ang) * sp, vy:Math.sin(ang) * sp, g:.06, drag:.975, rot:0, vr:0, s:3.2, color, life:1.3 + Math.random() * .5, fade:1});
  }
  for (let i = 0; i < 8; i++) fxAdd({kind:"star", x, y, vx:(Math.random() - .5) * 3, vy:(Math.random() - .5) * 3, g:.03, drag:.98, rot:0, vr:.08, s:7, color:"#FFF6C8", life:1.2, fade:.6});
}
function sparkAtSvg(x, y, n){ const p = toScreen(x, y); for (let i = 0; i < n; i++){ const a = Math.random() * 6.28, sp = 1 + Math.random() * 3; fxAdd({kind:i % 3 ? "spark" : "star", x:p.x, y:p.y, vx:Math.cos(a) * sp, vy:Math.sin(a) * sp - 1, g:.08, drag:.96, rot:0, vr:.1, s:i % 3 ? 2.6 : 6, color:i % 3 ? pick(FX_COLORS) : "#FFF6C8", life:.8 + Math.random() * .5, fade:.5}); } }
function needlesFromTree(n){
  const rect = $("stage").getBoundingClientRect();
  for (let i = 0; i < n; i++){
    fxAdd({kind:"needle", x:rect.left + rect.width * (.2 + Math.random() * .6), y:rect.top + rect.height * (.15 + Math.random() * .6), vx:(Math.random() - .5) * 2, vy:Math.random() * 2, g:.12, drag:.97, rot:Math.random() * 6, vr:(Math.random() - .5) * .2, s:5, color:pick(["#2E8B57","#3BA55C","#57C26B"]), life:1.4, fade:.6});
  }
}
function celebrateAt(node, n){
  const r = node.getBoundingClientRect();
  for (let i = 0; i < n; i++){ const a = -Math.PI / 2 + (Math.random() - .5) * 2.2, sp = 5 + Math.random() * 7; fxAdd({kind:"conf", x:r.left + r.width / 2, y:r.top + r.height * .3, vx:Math.cos(a) * sp, vy:Math.sin(a) * sp, g:.25, drag:.98, rot:Math.random() * 6, vr:(Math.random() - .5) * .3, s:8 + Math.random() * 6, color:pick(FX_COLORS), life:2.4, fade:.8}); }
}

/* =====================================================================
   SONIDO: todo sintetizado con Web Audio. Arranca recién después de un toque; se puede silenciar.
   ===================================================================== */
const Snd = {ctx:null, noise:null, on:true};
try { Snd.on = localStorage.getItem("ai-sound") !== "off"; } catch(_){}
Snd.ensure = function(){
  if (this.ctx || reduced) return this.ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = .55; this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
  } catch(_){ this.ctx = null; }
  return this.ctx;
};
Snd.ok = function(){ if (!this.on || !this.ctx) return false; if (this.ctx.state === "suspended") this.ctx.resume(); return true; };
Snd.tone = function(freq, start, dur, {type = "triangle", vol = .3, slide = 0} = {}){
  const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + start;
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
  o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + .05);
};
Snd.hiss = function(start, dur, {vol = .25, freq = 1800, q = .8, type = "bandpass", sweep = 0} = {}){
  const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + start;
  s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(freq * sweep, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
  s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * .5); s.stop(t + dur + .05);
};
Snd.roll = function(ms, amp){ if (!this.ok()) return; const n = Math.floor(ms / 42); for (let i = 0; i < n; i++){ const p = i / n; this.hiss(i * .042, .05, {vol:.05 + .16 * Math.sin(Math.PI * p) * (amp / 10), freq:2600, q:.7}); } this.tone(70, 0, ms / 1000, {type:"sine", vol:.12 * amp / 10, slide:.8}); };
Snd.tick = function(p){ if (!this.ok()) return; this.tone(520 + p * 500, 0, .08, {type:"square", vol:.09}); this.hiss(0, .03, {vol:.08, freq:4000}); };
Snd.ting = function(){ if (!this.ok()) return; const f = 1400 + Math.random() * 900; this.tone(f, 0, .5, {type:"sine", vol:.12}); this.tone(f * 2.01, 0, .3, {type:"sine", vol:.05}); };
Snd.whoosh = function(){ if (!this.ok()) return; this.hiss(0, 1, {vol:.22, freq:500, q:1.2, sweep:6}); this.tone(900, 0, 1, {type:"sine", vol:.06, slide:.25}); };
Snd.thud = function(){ if (!this.ok()) return; this.tone(140, 0, .28, {type:"sine", vol:.5, slide:.4}); this.hiss(0, .12, {vol:.2, freq:400, type:"lowpass"}); };
Snd.crack = function(){ if (!this.ok()) return; for (let i = 0; i < 7; i++) this.hiss(i * .11 + Math.random() * .05, .04, {vol:.18, freq:3000 + Math.random() * 3000, q:3}); };
Snd.heart = function(){ if (!this.ok()) return; this.tone(90, 0, .18, {type:"sine", vol:.4, slide:.6}); this.tone(80, .2, .2, {type:"sine", vol:.3, slide:.6}); };
Snd.boom = function(){ if (!this.ok()) return; this.tone(110, 0, .9, {type:"sine", vol:.6, slide:.25}); this.hiss(0, .9, {vol:.4, freq:900, type:"lowpass", sweep:.3}); for (let i = 0; i < 10; i++) this.tone(2000 + Math.random() * 2500, .05 + i * .04, .25, {type:"sine", vol:.05}); };
Snd.pop = function(){ if (!this.ok()) return; this.hiss(0, .35, {vol:.25, freq:1200, sweep:.4}); for (let i = 0; i < 6; i++) this.tone(1800 + Math.random() * 2200, .05 + Math.random() * .3, .2, {type:"sine", vol:.04}); };
Snd.tada = function(){
  if (!this.ok()) return;
  [[523.25,0],[659.25,.09],[783.99,.18]].forEach(([f, t]) => this.tone(f, t, .22, {type:"square", vol:.11}));
  [523.25, 659.25, 783.99, 1046.5].forEach(f => { this.tone(f, .3, 1.3, {type:"triangle", vol:.13}); this.tone(f * 1.003, .3, 1.3, {type:"sawtooth", vol:.025}); });
  for (let i = 0; i < 8; i++) this.tone(2093 + i * 260, .35 + i * .05, .4, {type:"sine", vol:.04});
};
Snd.chime = function(){ if (!this.ok()) return; [1046.5, 1318.5, 1568, 2093].forEach((f, i) => this.tone(f, i * .08, .6, {type:"sine", vol:.09})); };
function renderSoundBtn(){
  const b = $("soundBtn"); if (!b) return;
  b.setAttribute("aria-pressed", String(Snd.on));
  b.querySelector("span").textContent = Snd.on ? "Sonido" : "Sin sonido";
  b.classList.toggle("muted", !Snd.on);
}
$("soundBtn").onclick = () => {
  Snd.on = !Snd.on; try { localStorage.setItem("ai-sound", Snd.on ? "on" : "off"); } catch(_){}
  Snd.ensure(); renderSoundBtn(); if (Snd.on) Snd.ting();
};
renderSoundBtn();
if (reduced) $("soundBtn").hidden = true;

/* =====================================================================
   EL SORTEO EN EL ÁRBOL: se agita, ruleta, cae una esfera al azar, se rompe y aparece tu amigo invisible
   ===================================================================== */
function myCipher(){ return S.draw && S.draw.ciphers && S.uid ? S.draw.ciphers[S.uid] : null; }
function canReveal(){ return phase() === "drawn" && !!myCipher(); }
async function shakeOnly(){
  S.animating = true; $("shakeBtn").disabled = true;
  await shakeTree(1100, 5);
  S.animating = false; renderTree();
}
async function shakeTree(ms, amp){
  let prev = 0; if (!reduced) needlesFromTree(Math.round(amp * 3));
  if (!S.skip) Snd.roll(ms, amp);
  T.svg.classList.add("frenzy");
  await tween(ms, (_, p) => {
    const a = amp * Math.sin(Math.PI * p) * Math.sin(p * Math.PI * 2 * (ms / 230));
    const d = a - prev; prev = a; setTreeAngle(a);
    for (const it of T.items.values()) it.om -= d * .09;
  });
  setTreeAngle(0); T.svg.classList.remove("frenzy");
}
const DIM = {on:false, x:CX, y:350, r:.42, raf:0};
function placeDim(){
  const d = $("dim"), w = $("stage").getBoundingClientRect().width, p = toScreen(DIM.x, DIM.y);
  d.style.setProperty("--x", p.x + "px"); d.style.setProperty("--y", p.y + "px"); d.style.setProperty("--r", (w * DIM.r) + "px");
}
function dimLoop(){ placeDim(); if (DIM.on) DIM.raf = requestAnimationFrame(dimLoop); }
function setDim(on){
  cancelAnimationFrame(DIM.raf); DIM.on = on;
  if (on){ Object.assign(DIM, {x:CX, y:350, r:.42}); dimLoop(); }
  $("dim").classList.toggle("on", on); $("stage").classList.toggle("raised", on);
}
async function roulette(cands, want){
  const wantIt = want ? cands.find(c => c.uid === want) : null;
  const ring = T.ring, hops = 18 + Math.floor(Math.random() * 6);
  let cur = null, last = -1;
  for (let i = 0; i < hops; i++){
    let k; do { k = Math.floor(Math.random() * cands.length); } while (cands.length > 1 && k === last);
    last = k; cur = (i === hops - 1 && wantIt) || cands[k];
    ring.setAttribute("cx", cur.slot.x); ring.setAttribute("cy", cur.slot.y + cur.cy); ring.setAttribute("r", cur.r + 10); ring.setAttribute("opacity", 1);
    cur.om += (Math.random() < .5 ? -1 : 1) * 1.6;
    if (!S.skip) Snd.tick(i / hops);
    $("treeCaption").textContent = i < hops - 5 ? "¿Cuál se cae…?" : "¿Cuál se cae…? ¿Este?";
    await sleep(55 + Math.pow(i / hops, 2.6) * 420);
  }
  return cur;
}
async function fallAndOpen(it){
  const ring = T.ring;
  /* La elegida tiembla */
  $("treeCaption").textContent = "¡Este!";
  await tween(800, (_, p) => { it.th = Math.sin(p * 60) * .12 * p; ring.setAttribute("r", it.r + 10 + Math.sin(p * 30) * 4); });
  ring.setAttribute("opacity", 0);
  /* Se suelta y cae hacia vos */
  it.falling = true; T.fallLayer.append(it.g);
  const x0 = it.slot.x, y0 = it.slot.y, xl = CX, yl = 520, rot0 = it.th * 57.3;
  sparkAtSvg(x0, y0, 8);
  $("treeCaption").textContent = "¡Se cae!";
  if (!S.skip) Snd.whoosh();
  const fy = yl + it.cy * 2.9;
  await tween(1000, (_, p) => {
    const y = y0 + (yl - y0) * p * p, x = x0 + (xl - x0) * easeInOut(p), s = 1 + 1.9 * p * p, rot = rot0 + 420 * p;
    const q = easeInOut(p); DIM.x = CX; DIM.y = 350 + (fy - 350) * q; DIM.r = .42 - .1 * q;
    it.g.setAttribute("transform", `translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s.toFixed(3)}) rotate(${rot.toFixed(1)} 0 ${it.cy})`);
  });
  const S2 = 2.9, base = `translate(${xl},${yl}) scale(${S2})`;
  sparkAtSvg(xl, yl + it.cy * S2 + it.r * S2 * .6, 26);
  if (!S.skip) Snd.thud();
  await tween(260, (_, p) => { const q = Math.sin(p * Math.PI); it.g.setAttribute("transform", `${base} translate(0,${(it.cy + it.r) * q * .08}) scale(${1 + .12 * q},${1 - .14 * q}) rotate(${(rot0 + 420) % 360} 0 ${it.cy})`); });
  it.g.setAttribute("transform", `${base}`);
  it.sw.setAttribute("transform", "rotate(0)");
  /* Suspenso: late, se raja, sale luz */
  const leak = sv("circle", {cx:0, cy:it.cy, r:it.r, fill:"url(#leak)", opacity:0}, it.sw);
  it.sw.insertBefore(leak, it.sw.firstChild);
  const cracks = sv("path", {d:`M${-it.r * .1} ${it.cy - it.r} l${it.r * .25} ${it.r * .45} l${-it.r * .3} ${it.r * .25} l${it.r * .4} ${it.r * .35} l${-it.r * .2} ${it.r * .5} M${-it.r} ${it.cy + 2} l${it.r * .5} ${-it.r * .15} l${it.r * .25} ${it.r * .2} M${it.r} ${it.cy - 3} l${-it.r * .45} ${it.r * .12}`, fill:"none", stroke:"#F4FFD6", "stroke-width":2.2, "stroke-linecap":"round", "stroke-linejoin":"round", style:"filter:drop-shadow(0 0 4px #A9FA5C)"}, it.sw);
  const len = 400; cracks.setAttribute("stroke-dasharray", len); cracks.setAttribute("stroke-dashoffset", len);
  $("treeCaption").textContent = "…";
  if (!S.skip) Snd.heart();
  await tween(420, (_, p) => it.g.setAttribute("transform", `${base} scale(${1 + .08 * Math.sin(p * Math.PI)})`));
  await tween(420, (_, p) => it.g.setAttribute("transform", `${base} scale(${1 + .1 * Math.sin(p * Math.PI)})`));
  if (!S.skip) Snd.crack();
  await tween(900, (_, p) => {
    cracks.setAttribute("stroke-dashoffset", len * (1 - p));
    leak.setAttribute("opacity", p); leak.setAttribute("r", it.r * (1 + p * 1.4));
    it.g.setAttribute("transform", `${base} rotate(${Math.sin(p * 80) * 7 * p} 0 ${it.cy})`);
  });
  /* ¡Explota! */
  const c = toScreen(xl, yl + it.cy * S2), bodyEl = it.g.querySelector(".body"), col = (bodyEl ? getComputedStyle(bodyEl)[bodyEl.classList.contains("stroke") ? "stroke" : "fill"] : "") || "#25E0A6";
  it.g.style.visibility = "hidden";
  Snd.boom();
  for (let i = 0; i < 22; i++){ const a = Math.random() * 6.28, sp = 6 + Math.random() * 9; fxAdd({kind:"shard", x:c.x, y:c.y, vx:Math.cos(a) * sp, vy:Math.sin(a) * sp - 3, g:.35, drag:.98, rot:Math.random() * 6, vr:(Math.random() - .5) * .5, s:8 + Math.random() * 10, color:col, life:1.6, fade:.6}); }
  for (let i = 0; i < 40; i++){ const a = Math.random() * 6.28, sp = 2 + Math.random() * 8; fxAdd({kind:i % 4 ? "spark" : "star", x:c.x, y:c.y, vx:Math.cos(a) * sp, vy:Math.sin(a) * sp, g:.05, drag:.96, rot:0, vr:.1, s:i % 4 ? 3 : 8, color:i % 4 ? "#F4FFD6" : "#FFD24A", life:1.2, fade:.6}); }
  confettiCannon(0, innerHeight, 1, 110); confettiCannon(innerWidth, innerHeight, -1, 110);
  [[.2,.25,"#A9FA5C"],[.8,.22,"#20BBFC"],[.32,.12,"#FFD24A"],[.68,.14,"#5E3BEB"],[.5,.08,"#25E0A6"]].forEach(([fx, fy, col2], i) => setTimeout(() => { firework(innerWidth * fx, innerHeight * fy, col2); if (i % 2 === 0) Snd.pop(); }, S.skip ? 0 : 250 + i * 260));
  return it;
}
async function showCard(t){
  const reveal = $("reveal"), card = $("card");
  reveal.hidden = false;
  $("cardTest").hidden = !t.test;
  const mystery = el("span","av","?"); mystery.id = "cardAv"; mystery.style.background = "var(--sun)";
  $("cardAv").replaceWith(mystery);
  $("cardHandle").textContent = "";
  const nm = $("cardName"); nm.classList.remove("stamp");
  if (!reduced && !S.skip){
    card.animate([{transform:"scale(.2) rotate(-14deg)", opacity:0},{transform:"scale(1.04) rotate(2deg)", opacity:1, offset:.7},{transform:"rotate(-1.5deg)", opacity:1}], {duration:700, easing:"cubic-bezier(.16,1,.3,1)", fill:"forwards"});
    $("cardAv").animate([{transform:"rotate(0)"},{transform:"rotate(-12deg)"},{transform:"rotate(12deg)"},{transform:"rotate(0)"}], {duration:380, iterations:4, easing:"ease-in-out"});
    $("rays").classList.add("on");
    /* La tragamonedas pasa solo por los que juegan (sin vos); si son pocos, se repiten */
    const roster = S.draw && S.draw.roster ? Object.keys(S.draw.roster) : treeIds();
    const pool = roster.filter(u => u !== S.uid).map(nameOf).filter(Boolean);
    if (pool.length < 2) pool.push(t.name);
    let i = 0, prevName = ""; const steps = 26;
    while (i < steps && !S.skip){ let nmx; do { nmx = pick(pool); } while (pool.length > 1 && nmx === prevName); prevName = nmx; nm.textContent = nmx; Snd.tick(.2 + i / steps * .5); i++; await sleep(40 + Math.pow(i / steps, 3) * 260); }
  } else { card.style.transform = "rotate(-1.5deg)"; $("rays").classList.toggle("on", !reduced); }
  nm.textContent = t.name; void nm.offsetWidth; nm.classList.add("stamp");
  Snd.tada();
  $("cardHandle").textContent = t.sub;
  const real = Object.assign(avatarEl(t.uid, t.name), {id:"cardAv"}); $("cardAv").replaceWith(real);
  if (!reduced && !S.skip) real.animate([{transform:"rotateY(90deg) scale(.5)"},{transform:"rotateY(0) scale(1)"}], {duration:600, easing:"cubic-bezier(.16,1,.3,1)"});
  if (!reduced){ const r = nm.getBoundingClientRect(); for (let k = 0; k < 24; k++){ const a = Math.random() * 6.28, sp = 2 + Math.random() * 5; fxAdd({kind:k % 2 ? "star" : "spark", x:r.left + r.width / 2 + (Math.random() - .5) * r.width, y:r.top + r.height / 2, vx:Math.cos(a) * sp, vy:Math.sin(a) * sp, g:.05, drag:.95, rot:0, vr:.1, s:k % 2 ? 7 : 3, color:k % 2 ? "#FFD24A" : pick(FX_COLORS), life:1.1, fade:.6}); } }
}
/* Ya lo viste una vez en este navegador: después se muestra con un botón, sin animación */
const seenKey = () => S.draw ? "ai-visto:" + S.draw.at + ":" + S.uid : "";
function wasSeen(){ try { return !!localStorage.getItem(seenKey()); } catch(_){ return false; } }
function markSeen(){ try { localStorage.setItem(seenKey(), "1"); } catch(_){} }
async function loadRecipient(){
  if (S.recipient) return;
  const keyDoc = S.key || (await S.db.doc(`data/users/${S.uid}/key`).get()).data();
  if (!keyDoc || !keyDoc.priv) throw new Error("nokey");
  const rec = await openCipher(myCipher(), keyDoc.priv), roster = rosterOf();
  if (rec === S.uid || !(rec in roster)) throw new Error("invalido");
  S.recipient = rec; await refreshProfiles();
}
async function showMine(btn){
  if (btn) btn.disabled = true;
  try { await loadRecipient(); S.shown = true; markSeen(); }
  catch(e){ S.revealErr = e && e.message === "nokey" ? "No encontramos tu llave en esta cuenta. Avisale al organizador." : "No se pudo abrir. Probá recargar la página."; }
  renderMine(); renderHero();
}
function goTo(id){ const n = $(id); if (n) n.scrollIntoView({behavior: reduced ? "auto" : "smooth", block:"start"}); }
function target(){
  if (S.preview) return S.preview;
  if (!S.recipient) return null;
  const p = S.parts.get(S.recipient);
  return {uid:S.recipient, name:nameOf(S.recipient), sub:subOf(S.recipient), clues:p ? (p.gustos || "") : null, gone:!p, test:!!(S.draw && S.draw.test)};
}
async function runReveal(){
  if (S.animating) return;
  S.revealErr = "";
  if (!S.preview){
    try {
      const keyDoc = S.key || (await S.db.doc(`data/users/${S.uid}/key`).get()).data();
      if (!keyDoc || !keyDoc.priv) throw new Error("nokey");
      const rec = await openCipher(myCipher(), keyDoc.priv);
      const roster = S.draw.roster || S.draw.ciphers;
      if (rec === S.uid || !(rec in roster)) throw new Error("invalido");
      S.recipient = rec;
      await refreshProfiles();
    } catch(e){
      const m = e && e.message;
      S.revealErr = m === "nokey" ? "No encontramos tu llave en esta cuenta. Avisale al organizador." : m === "invalido" ? "Tu adorno trae un resultado que no es válido. Avisale al organizador antes de comprar nada." : "No se pudo abrir tu adorno. Probá recargar la página.";
      renderTree(); return;
    }
  }
  const t = target(); if (!t) return;
  if (!S.preview){ S.shown = true; markSeen(); }
  $("toClues").hidden = !!S.preview;
  S.animating = true; S.skip = false; renderTree();
  $("shakeBtn").hidden = true;
  if (reduced){ S.opened = true; await showCard(t); S.animating = false; renderTree(); renderMine(); renderHero(); return; }
  $("stage").scrollIntoView({behavior:"smooth", block:"center", inline:"nearest"});
  await sleep(450);
  $("skipBtn").hidden = false; setDim(true);
  $("treeCaption").textContent = "Agitando el árbol…";
  await shakeTree(900, 4); await sleep(150);
  await shakeTree(1100, 7); await sleep(150);
  await shakeTree(1300, 10);
  const cands = [...T.items.values()].filter(it => it.uid !== S.uid && !it.falling);
  const chosen = cands.length ? await roulette(cands, S.preview ? null : S.recipient) : null;
  if (chosen){ S.fallen = chosen; await fallAndOpen(chosen); }
  setDim(false); $("skipBtn").hidden = true;
  S.opened = true;
  await showCard(t);
  S.animating = false; S.skip = false; renderTree(); renderMine(); renderHero();
}
function restoreFallen(){
  const it = S.fallen; if (!it) return;
  it.g.remove(); T.items.delete(it.uid); S.fallen = null;
  renderBaubles();
}
function hideTarget(){
  S.opened = false; S.preview = null; $("reveal").hidden = true; $("rays").classList.remove("on");
  $("card").getAnimations().forEach(a => a.cancel()); $("card").style.transform = "";
  T.ring && T.ring.setAttribute("opacity", 0);
  restoreFallen();
  if (S.previewFill){ S.fakeFill = false; S.previewFill = false; renderBaubles(); }
  S.shown = false;
  renderTree(); renderMine(); renderHero();
}
$("skipBtn").onclick = () => { S.skip = true; };
$("hideBtn").onclick = hideTarget;
$("shakeBtn").onclick = () => { Snd.ensure(); canReveal() || S.preview ? runReveal() : shakeOnly(); };

function renderTree(){
  renderBaubles();
  const ph = phase(), mine = S.uid && S.parts.get(S.uid), btn = $("shakeBtn"), cap = $("treeCaption");
  if (S.animating) return;
  btn.hidden = S.opened; btn.disabled = false;
  btn.textContent = "Agitar el árbol";
  btn.className = canReveal() || S.preview ? "btn lime huge" : "btn quiet";
  if (S.opened) cap.textContent = S.preview ? "Así se va a ver cuando salga el sorteo." : "Guardá el secreto. Podés volver a agitarlo cuando quieras.";
  else if (!S.loaded) cap.textContent = "Cargando…";
  else if (ph === "setup") cap.textContent = "El organizador todavía está armando el amigo invisible. Mientras tanto, agitalo o pasá el mouse por los adornos.";
  else if (ph === "drawn" && revealed() && S.draw.from[S.uid]) cap.textContent = "Ya pasó el intercambio: abajo, en Tu lugar, podés adivinar quién te regaló.";
  else if (ph === "drawn" && canReveal()) cap.textContent = S.revealErr || "¡Salió el sorteo! Agitalo: el adorno que se caiga te dice a quién le regalás. Que nadie esté mirando tu pantalla.";
  else if (ph === "drawn") cap.textContent = "El sorteo se hizo sin vos esta vez, pero podés agitarlo igual.";
  else if (!S.uid) cap.textContent = ph === "open" ? "Anotate abajo y tu adorno aparece colgado. Mientras tanto, agitalo o pasá el mouse por los adornos." : "Si te habías anotado, entrá con tu link personal.";
  else if (!mine) cap.textContent = ph === "open" ? "Anotate y tu adorno aparece colgado. Mientras tanto, agitalo o pasá el mouse por los adornos." : "La inscripción cerró y no te anotaste.";
  else cap.textContent = "Tu adorno es el del cartelito. Cuando salga el sorteo, agitalo y mirá cuál se cae.";
  renderClues();
}
function renderClues(){
  /* Las pistas y las preguntas ahora viven en "Le regalás a…", dentro de Tu lugar */
  $("pistas").hidden = true; return;
  const t = target(), panel = $("pistas");
  panel.hidden = false;
  $("cluesTitle").textContent = `Pistas de ${t.name}`;
  const ct = $("clueText"); ct.replaceChildren();
  if (t.gone) ct.textContent = "Esta persona se dio de baja después del sorteo. Avisale al organizador.";
  else if (t.clues) linkify(ct, t.clues);
  else ct.textContent = "Todavía no dejó pistas. Si las carga, aparecen acá.";
  $("clueMeta").textContent = `Presupuesto: ${budgetText()}. Intercambio: ${fmtWhen(swapAt(), true)} en ${place()}.`;
  renderAsk();
}

/* ---------- Preguntas anónimas: quien regala le pregunta algo a quien le toca, sin firmar ---------- */
const MAX_Q = 200, MAX_A = 300, MAX_PENDING = 3;
function qaItem(q, who){
  const li = el("li","qa");
  li.append(el("p","q", who === "me" ? `Vos: ${q.q}` : q.q));
  if (q.a) li.append(el("p","a", `${who === "me" ? "Respuesta" : "Vos"}: ${q.a}`));
  else if (who === "me") li.append(el("p","a pending","Todavía no respondió."));
  return li;
}
function renderAsk(){ const b = $("ask"); if (b) keepDrafts(b, renderAskInner); }
function renderAskInner(){
  const box = $("ask"); box.replaceChildren();
  const t = target(); if (!t) return;
  box.append(el("b","blk-title","Preguntale algo sin firmar"));
  if (S.preview || !S.db){ box.append(el("p","hint","En el sorteo de verdad, acá le podés hacer una pregunta anónima, por ejemplo qué talle usa. Le llega en su página y te responde ahí.")); return; }
  if (t.gone){ box.append(el("p","hint","Esta persona ya no está en la página.")); return; }
  const mine = (S.questions || []).filter(q => q.to === S.recipient).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (mine.length){ const ul = el("ul","qa-list"); mine.forEach(q => ul.append(qaItem(q, "me"))); box.append(ul); }
  const pending = mine.filter(q => !q.a).length;
  const ta = el("textarea"); ta.id = "askText"; ta.maxLength = MAX_Q; ta.rows = 2; ta.placeholder = "Ej.: ¿Qué talle de remera usás?"; ta.style.minHeight = "70px";
  const st = el("span","status");
  const go = el("button","btn lime","Preguntar sin firmar"); go.type = "button";
  go.disabled = pending >= MAX_PENDING || !S.canWrite;
  go.onclick = async () => {
    const text = ta.value.trim().slice(0, MAX_Q); if (!text) return;
    go.disabled = true; st.textContent = "Mandando…"; ta.value = "";
    try { await S.db.collection("questions").doc().set({to: S.recipient, q: text, at: new Date().toISOString(), test: !!(S.draw && S.draw.test)}); Snd.ting(); }
    catch(_){ const cur = $("askText"); if (cur) cur.value = text; st.textContent = "No se pudo mandar. Probá de nuevo."; go.disabled = false; return; }
  };
  const row = el("div","row"); row.append(go, st);
  box.append(ta, row);
  if (pending >= MAX_PENDING) box.append(el("p","hint",`Tenés ${pending} preguntas sin responder. Esperá alguna respuesta antes de mandar otra.`));
  else box.append(el("p","hint","No queda guardado quién preguntó. Le llega como una pregunta de quien le regala y te responde acá."));
}
/* ---------- Después del intercambio: adiviná quién te regaló ---------- */
const MAX_TRIES = 3;
function maxTries(){ return Math.max(1, Math.min(MAX_TRIES, Object.keys(rosterOf()).length - 2)); }
function revealed(){ return !!(S.reveal && S.draw && S.draw.from && S.reveal.drawAt === S.draw.at); }
async function publishReveal(){
  if (!S.isOwner || !S.draw || !S.draw.from || revealed()) return false;
  const mine = (await S.db.doc(`data/users/${S.uid}/reveal`).get()).data();
  if (!mine || mine.drawAt !== S.draw.at){ showNotice("No encontramos en tu cuenta la llave para revelar este sorteo."); return false; }
  await S.db.doc("reveal/key").set({k: mine.k, drawAt: S.draw.at, at: new Date().toISOString()});
  return true;
}
function maybeAutoReveal(){
  if (S.autoTried || !S.isOwner || !S.db || !S.draw || S.draw.test || !S.draw.from || revealed() || Date.now() < swapAt().getTime()) return;
  S.autoTried = true; publishReveal().catch(() => { S.autoTried = false; });
}
async function resolveGiver(){
  if (!revealed() || !S.uid || !S.draw.from[S.uid] || S.giver || S.resolving) return;
  S.resolving = true; S.giverErr = "";
  try {
    const keyDoc = S.key || (await S.db.doc(`data/users/${S.uid}/key`).get()).data();
    if (!keyDoc || !keyDoc.priv) throw new Error("nokey");
    const g = await openFrom(S.draw.from[S.uid], S.reveal.k, keyDoc.priv);
    const roster = S.draw.roster || S.draw.ciphers;
    if (g === S.uid || !(g in roster)) throw new Error("invalido");
    S.giver = g;
    const gs = (await S.db.doc(`data/users/${S.uid}/guess`).get()).data();
    S.guess = gs && gs.drawAt === S.draw.at ? gs : {tries:[], done:false};
    await refreshProfiles();
  } catch(_){ S.giverErr = "No se pudo abrir quién te regaló. Probá recargar la página."; }
  S.resolving = false; renderMine(); renderTree();
}
function renderGuess(box){
  if (!revealed() || !S.uid || !S.draw.from[S.uid]) return;
  const sec = el("div","guess"); sec.id = "adivinar";
  sec.append(el("b","blk-title","Adiviná quién fue"));
  if (!S.giver){ sec.append(el("p","hint", S.giverErr || "Abriendo…")); box.append(sec); return; }
  const g = S.giver, gp = S.parts.get(g), st = S.guess || {tries:[], done:false};
  const solved = st.tries.includes(g), done = solved || st.done || st.tries.length >= maxTries();
  sec.append(el("p",null,"Lo que contó de sí quien te regaló:"));
  const cb = el("div","clue-box"); if (gp && gp.gustos) linkify(cb, gp.gustos); else cb.textContent = "No dejó pistas. Vas a tener que adivinar a ciegas."; sec.append(cb);
  if (!done){
    const left = maxTries() - st.tries.length;
    sec.append(el("p","hint",`Tocá a quién creés que fue. Te ${left === 1 ? "queda 1 intento" : `quedan ${left} intentos`}.`));
    const wrap = el("div","guess-chips");
    Object.keys(S.draw.roster || S.draw.ciphers).filter(u => u !== S.uid).sort((a, b) => nameOf(a).localeCompare(nameOf(b), "es")).forEach(u => {
      const no = st.tries.includes(u), b = el("button","gchip" + (no ? " no" : "")); b.type = "button"; b.disabled = no;
      b.append(avatarEl(u, nameOf(u), 26), el("span",null,nameOf(u)));
      b.setAttribute("aria-label", (no ? "No fue " : "Adivinar: ") + nameOf(u));
      b.onclick = () => makeGuess(u, b); wrap.append(b);
    });
    sec.append(wrap);
    const give = el("button","btn ghost","Me rindo, decime quién fue"); give.type = "button"; give.onclick = () => { S.confirm = "giveup"; renderMine(); }; sec.append(give);
    if (S.confirm === "giveup") sec.append(confirmBox("Te mostramos quién te regaló y ya no podés seguir adivinando.", "Sí, decime", () => saveGuess({...st, done:true})));
  } else {
    const res = el("div","guess-res"); res.append(avatarEl(g, nameOf(g), 56));
    const t = el("div");
    t.append(el("b",null, solved ? `¡Sí! Te regaló ${nameOf(g)}` : `Te regaló ${nameOf(g)}`),
             el("span",null, solved ? (st.tries.length === 1 ? "Lo adivinaste de una." : `Lo adivinaste en ${st.tries.length} intentos.`) : "Esta vez no lo adivinaste."));
    res.append(t); sec.append(res);
  }
  box.append(sec);
}
async function makeGuess(u, btn){
  Snd.ensure();
  const st = S.guess || {tries:[], done:false}; if (S.guessing || st.tries.includes(u) || u === undefined) return;
  S.guessing = true;
  if (u === S.giver){ Snd.tada(); setTimeout(() => { const n = $("adivinar"); if (n) celebrateAt(n, 90); }, 60); }
  else { Snd.thud(); if (!reduced) btn.animate([{transform:"translateX(0)"},{transform:"translateX(-7px)"},{transform:"translateX(7px)"},{transform:"translateX(0)"}], {duration:300}); }
  if (u !== S.giver && !reduced) await sleep(320);
  await saveGuess({...st, tries:[...st.tries, u]});
  S.guessing = false;
}
async function saveGuess(st){
  S.guess = {...st, drawAt: S.draw.at}; renderMine();
  try { await S.db.doc(`data/users/${S.uid}/guess`).set(S.guess); } catch(_){}
  const n = st.tries.length, solved = st.tries.includes(S.giver), done = solved || !!st.done || n >= maxTries();
  const pub = {drawAt: S.draw.at, n, solved, done, at: new Date().toISOString(), test: !!S.draw.test};
  if (done && !solved) pub.giver = S.giver;
  try { await S.db.doc(`guesses/${S.uid}`).set(pub); S.guesses.set(S.uid, pub); renderBoard(); } catch(_){}
}
function renderRevealAdmin(z){
  if (!S.draw || !S.draw.from) return;
  if (revealed()){ z.append(el("p","hint","Ya está revelado: cada uno puede adivinar quién le regaló.")); return; }
  const due = Date.now() >= swapAt().getTime();
  z.append(el("p","hint", due || S.draw.test ? "Quién le regaló a cada uno todavía está oculto." : `Quién le regaló a cada uno se revela después del intercambio (${fmtWhen(swapAt())}). Pasa solo la primera vez que abras la página después de esa hora.`));
  if (!S.isOwner || !(due || S.draw.test)) return;
  const b = el("button","btn", S.draw.test ? "Revelar quién regaló (prueba)" : "Revelar quién regaló"); b.type = "button";
  b.onclick = () => { S.confirm = "reveal"; renderAdmin(); };
  z.append(b);
  if (S.confirm === "reveal") z.append(confirmBox("Cada uno va a ver las pistas de quien le regaló y va a poder adivinar quién fue. No se puede volver a ocultar.", "Revelar", async () => { try { await publishReveal(); } catch(_){ showNotice("No se pudo revelar. Probá de nuevo."); } renderAll(); }));
}
function renderInbox(box){
  if (!S.draw || !S.uid) return;
  const inbox = (S.questions || []).filter(q => q.to === S.uid).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (!inbox.length) return;
  const sec = el("div","inbox");
  sec.append(el("b","blk-title", inbox.some(q => !q.a) ? "Quien te regala te preguntó algo" : "Preguntas de quien te regala"));
  const ul = el("ul","qa-list");
  inbox.forEach(q => {
    const li = qaItem(q, "them");
    if (!q.a || S.answering === q.id){
      const ta = el("textarea"); ta.id = "ans-" + q.id; ta.maxLength = MAX_A; ta.rows = 2; ta.placeholder = "Tu respuesta"; ta.value = q.a || ""; ta.style.minHeight = "64px";
      ta.setAttribute("aria-label", "Respuesta a: " + q.q);
      const b = el("button","btn lime","Responder"); b.type = "button"; b.disabled = !S.canWrite;
      b.onclick = async () => {
        const a = ta.value.trim().slice(0, MAX_A); if (!a) return; b.disabled = true;
        try { await S.db.doc("questions/" + q.id).update({a, aAt: new Date().toISOString()}); S.answering = null; Snd.ting(); }
        catch(_){ b.disabled = false; showNotice("No se pudo guardar la respuesta. Probá de nuevo."); }
      };
      const r = el("div","row"); r.append(b);
      if (q.a){ const c = el("button","btn ghost","Cancelar"); c.type = "button"; c.onclick = () => { S.answering = null; renderMine(); }; r.append(c); }
      li.append(ta, r);
    } else {
      const e = el("button","btn ghost","Cambiar respuesta"); e.type = "button"; e.onclick = () => { S.answering = q.id; renderMine(); }; li.append(e);
    }
    ul.append(li);
  });
  sec.append(ul, el("p","hint","Respondé tranquilo: no sabés quién pregunta y nadie más ve quién te regala."));
  box.append(sec);
}
/* ---------- Ya lo compré: cada uno marca su regalo, sin decir para quién ---------- */
function rosterOf(){ return S.draw ? (S.draw.roster || S.draw.ciphers || {}) : {}; }
function giftStats(){
  if (phase() !== "drawn" || !S.draw || !S.draw.ciphers || S.fakeFill) return null;
  const roster = rosterOf(), total = Object.keys(S.draw.ciphers).length;
  const n = [...S.bought.entries()].filter(([u, b]) => u in roster && b && b.drawAt === S.draw.at).length;
  return {n: Math.min(n, total), total};
}
function iBought(){ const b = S.bought.get(S.uid); return !!(b && S.draw && b.drawAt === S.draw.at); }
async function setBought(on, btn){
  btn.disabled = true;
  try {
    const ref = S.db.doc(`bought/${S.uid}`);
    if (on){ const d = {drawAt:S.draw.at, test:!!S.draw.test}; await ref.set(d); S.bought.set(S.uid, d); Snd.chime(); celebrateAt(btn, 40); }
    else { await ref.delete(); S.bought.delete(S.uid); }
  } catch(_){ showNotice("No se pudo guardar. Probá de nuevo."); }
  renderTree(); renderMine();
}

/* ---------- El duende ---------- */
const ELF_SVG = `<svg viewBox="0 0 120 150" aria-hidden="true">
<g class="elf-all">
  <ellipse cx="60" cy="146" rx="30" ry="4" fill="var(--edge)" opacity=".25"/>
  <path d="M46 118 v18 q0 6 -8 6 h-6 q-6 0 -3 -6" fill="none" stroke="var(--edge)" stroke-width="3"/>
  <rect x="43" y="116" width="11" height="22" rx="4" style="fill:var(--violet);stroke:var(--edge)" stroke-width="3"/>
  <rect x="66" y="116" width="11" height="22" rx="4" style="fill:var(--violet);stroke:var(--edge)" stroke-width="3"/>
  <path d="M41 136 h15 v6 h-17 q-8 0 -9 -6 q-1 -5 4 -4 q2 4 7 4z" style="fill:oklch(0.45 0.12 30);stroke:var(--edge)" stroke-width="3" stroke-linejoin="round"/>
  <path d="M64 136 h15 q5 0 7 -4 q5 -1 4 4 q-1 6 -9 6 h-17z" style="fill:oklch(0.45 0.12 30);stroke:var(--edge)" stroke-width="3" stroke-linejoin="round"/>
  <path d="M40 84 q20 -8 40 0 l10 36 l-7 -4 l-6 5 l-7 -5 l-6 5 l-7 -5 l-6 5 l-7 -5 l-7 4z" style="fill:oklch(0.62 0.17 150);stroke:var(--edge)" stroke-width="3" stroke-linejoin="round"/>
  <rect x="38" y="100" width="44" height="8" rx="3" style="fill:var(--edge)"/>
  <rect x="55" y="98" width="11" height="12" rx="2" style="fill:var(--sun);stroke:var(--edge)" stroke-width="2.5"/>
  <path d="M38 62 L18 50 L34 74 Z" style="fill:oklch(0.86 0.06 60);stroke:var(--edge)" stroke-width="3" stroke-linejoin="round"/>
  <path d="M82 62 L102 50 L86 74 Z" style="fill:oklch(0.86 0.06 60);stroke:var(--edge)" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="60" cy="64" r="23" style="fill:oklch(0.86 0.06 60);stroke:var(--edge)" stroke-width="3"/>
  <circle cx="51" cy="63" r="3" style="fill:var(--edge)"/><circle cx="69" cy="63" r="3" style="fill:var(--edge)"/>
  <circle cx="45" cy="71" r="4.5" style="fill:var(--coral)" opacity=".7"/><circle cx="75" cy="71" r="4.5" style="fill:var(--coral)" opacity=".7"/>
  <path d="M53 73 q7 7 14 0" fill="none" stroke="var(--edge)" stroke-width="3" stroke-linecap="round"/>
  <g class="elf-hat">
    <path d="M37 50 Q38 22 66 14 Q92 8 104 30 Q90 22 80 30 Q84 40 83 50 Z" style="fill:oklch(0.62 0.17 150);stroke:var(--edge)" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="104" cy="31" r="7.5" style="fill:var(--lime);stroke:var(--edge)" stroke-width="3"/>
  </g>
  <rect x="33" y="44" width="54" height="12" rx="6" style="fill:oklch(0.97 0.01 95);stroke:var(--edge)" stroke-width="3"/>
  <g class="elf-env">
    <g transform="rotate(-8 64 104)">
      <rect x="46" y="92" width="38" height="26" rx="3" style="fill:oklch(0.98 0.01 95);stroke:var(--edge)" stroke-width="3"/>
      <path d="M46 93 L65 107 L84 93" fill="none" stroke="var(--edge)" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="65" cy="107" r="4.5" style="fill:var(--coral);stroke:var(--edge)" stroke-width="2"/>
    </g>
  </g>
  <circle cx="44" cy="104" r="6" style="fill:oklch(0.86 0.06 60);stroke:var(--edge)" stroke-width="3"/>
  <circle cx="86" cy="100" r="6" style="fill:oklch(0.86 0.06 60);stroke:var(--edge)" stroke-width="3"/>
</g></svg>`;
function elfEl(hop){ const d = el("div","elf" + (hop && !reduced ? " hop" : "")); d.innerHTML = ELF_SVG; return d; }
function noteValid(){ return !!(S.myNote && S.draw && S.myNote.drawAt === S.draw.at); }
function myNotes(){ return S.draw ? (S.notes || []).filter(n => n.to === S.uid && n.drawAt === S.draw.at) : []; }
function noteOpenable(){ return !!S.draw && (S.draw.test || Date.now() >= swapAt().getTime()); }
async function sendNote(text, st, btn){
  btn.disabled = true; st.textContent = "El duende la está guardando…";
  try {
    const keyDoc = S.key || (await S.db.doc(`data/users/${S.uid}/key`).get()).data();
    if (!keyDoc || !keyDoc.priv) throw new Error("nokey");
    const rec = await openCipher(myCipher(), keyDoc.priv), roster = rosterOf();
    if (rec === S.uid || !(rec in roster)) throw new Error("invalido");
    const p = S.parts.get(rec); if (!p || !p.pub) throw new Error("sinllave");
    const id = noteValid() && S.myNote.id ? S.myNote.id : rid(), at = new Date().toISOString();
    await S.db.doc("notes/" + id).set({to:rec, c: await sealFor(p.pub, text), drawAt:S.draw.at, at, test:!!S.draw.test});
    S.myNote = {id, drawAt:S.draw.at, text, at};
    await S.db.doc(`data/users/${S.uid}/note`).set(S.myNote);
    S.noteEdit = false; S.elfHop = true; Snd.whoosh();
  } catch(e){
    const m = e && e.message;
    st.textContent = m === "sinllave" ? "Tu amigo invisible ya no está en la página. Avisale al organizador." : "No se pudo guardar la nota. Probá de nuevo.";
    btn.disabled = false; return;
  }
  renderMine();
}
async function dropNote(){
  if (!noteValid()) return;
  try { await S.db.doc("notes/" + S.myNote.id).delete(); await S.db.doc(`data/users/${S.uid}/note`).delete(); S.myNote = null; }
  catch(_){ showNotice("No se pudo sacar la nota. Probá de nuevo."); }
  renderMine();
}
function renderGift(box){
  if (!S.draw || !S.uid || !myCipher() || (!S.draw.test && Date.now() >= swapAt().getTime())) return;
  const sec = el("div","gift-sec");
  const toName = S.shown && S.recipient ? nameOf(S.recipient) : "";
  sec.append(el("b","blk-title","El regalo"));
  const gs = giftStats() || {n:0, total:0}, row = el("div","row");
  if (iBought()){
    row.append(el("span","done-tag","Ya lo compraste: tu paquete está debajo del árbol"));
    const un = el("button","btn ghost","Desmarcar"); un.type = "button"; un.disabled = !S.canWrite; un.onclick = () => setBought(false, un); row.append(un);
  } else {
    const b = el("button","btn lime","Ya lo compré"); b.type = "button"; b.disabled = !S.canWrite; b.onclick = () => setBought(true, b); row.append(b);
  }
  sec.append(row, el("p","hint", `${gs.n} de ${gs.total} regalos listos. Marcarlo no dice para quién es: solo suma un paquete debajo del árbol.`));
  /* La nota del duende */
  sec.append(el("b","blk-title", toName ? `Nota sin firma para ${toName}` : "Nota sin firma"));
  const wrap = el("div","elf-note"), hop = S.elfHop; S.elfHop = false;
  wrap.append(elfEl(hop));
  const side = el("div","note-form");
  if (noteValid() && !S.noteEdit){
    side.append(el("p","bubble", `Ya tengo tu nota. Se la doy ${toName ? "a " + toName : "a quien le regalás"} el ${fmtWhen(swapAt(), true)}, sin firma.`));
    side.append(el("div","clue-box", S.myNote.text));
    const r = el("div","row");
    const ch = el("button","btn","Cambiarla"); ch.type = "button"; ch.onclick = () => { S.noteEdit = true; renderMine(); };
    const rm = el("button","btn ghost","Sacar la nota"); rm.type = "button"; rm.onclick = dropNote;
    r.append(ch, rm); side.append(r);
  } else {
    side.append(el("p","bubble", noteValid() ? "Cambiala tranquilo. Sigue sin firma." : `¿Le dejamos una nota ${toName ? "a " + toName : "a quien le regalás"}? Yo se la entrego el día del intercambio. No va firmada.`));
    const ta = el("textarea"); ta.id = "noteText"; ta.maxLength = MAX_NOTE; ta.rows = 3; ta.style.minHeight = "84px";
    ta.placeholder = "Ej.: Ojo, es frágil. Feliz Navidad."; ta.value = noteValid() ? S.myNote.text : "";
    ta.setAttribute("aria-label", "Nota para tu amigo invisible");
    const cnt = el("span","count-chars"); const upd = () => cnt.textContent = `${ta.value.length} / ${MAX_NOTE}`; upd(); ta.addEventListener("input", upd);
    const st = el("span","status"), r = el("div","row");
    const go = el("button","btn lime", noteValid() ? "Guardar cambios" : "Dársela al duende"); go.type = "button"; go.disabled = !S.canWrite;
    go.onclick = () => { const t = ta.value.trim().slice(0, MAX_NOTE); if (!t){ st.textContent = "Escribí algo primero."; return; } sendNote(t, st, go); };
    r.append(go);
    if (noteValid()){ const c = el("button","btn ghost","Cancelar"); c.type = "button"; c.onclick = () => { S.noteEdit = false; renderMine(); }; r.append(c); }
    r.append(st);
    side.append(ta, cnt, r);
  }
  wrap.append(side); sec.append(wrap);
  box.append(sec);
}
async function openNotes(btn){
  btn.disabled = true; S.noteErr = "";
  try {
    const keyDoc = S.key || (await S.db.doc(`data/users/${S.uid}/key`).get()).data();
    if (!keyDoc || !keyDoc.priv) throw new Error("nokey");
    const texts = [];
    for (const n of myNotes()){ try { texts.push(await unseal(n.c, keyDoc.priv)); } catch(_){} }
    if (!texts.length) throw new Error("vacio");
    S.noteTexts = texts; S.notePop = true; Snd.tada();
  } catch(_){ S.noteErr = "No se pudo abrir la nota. Probá recargar la página."; }
  renderMine();
}
function renderNoteIn(box){
  const notes = myNotes(); if (!S.uid || !notes.length) return;
  const sec = el("div","note-in"), head = el("div","elf-row");
  const ready = noteOpenable(), opened = S.noteTexts && S.noteTexts.length;
  head.append(elfEl(false), el("p","bubble", opened ? "Te la dejó quien te regala. Yo no digo quién es." :
    ready ? "Tengo una nota para vos de quien te regala." : `Tengo una nota para vos de quien te regala. Te la doy el ${fmtWhen(swapAt(), true)}.`));
  sec.append(el("b","blk-title","Nota del duende para vos"), head);
  if (opened){
    const pop = S.notePop; S.notePop = false;
    S.noteTexts.forEach(t => {
      const p = el("div","note-paper" + (pop && !reduced ? " pop" : "")); p.append(document.createTextNode(t), el("span","sign","Tu amigo invisible"));
      sec.append(p);
      if (pop) setTimeout(() => celebrateAt(p, 60), 250);
    });
  } else if (ready){
    const b = el("button","btn lime","Abrir la nota"); b.type = "button"; b.onclick = () => openNotes(b);
    sec.append(b);
    if (S.noteErr) sec.append(el("p","hint",S.noteErr));
  }
  box.append(sec);
}

/* ---------- Tabla de adivinos ---------- */
function nameChips(ids){ const w = el("div","nchips"); ids.forEach(u => { const c = el("span","nchip"); c.append(avatarEl(u, nameOf(u), 26), el("span",null,nameOf(u))); w.append(c); }); return w; }
function renderBoard(){
  const sec = $("tabla"); if (!sec) return;
  const on = revealed(); sec.hidden = !on; if (!on) return;
  const roster = rosterOf(), ids = Object.keys(S.draw.ciphers || roster);
  const rows = ids.map(u => [u, S.guesses.get(u)]).filter(([, g]) => g && g.drawAt === S.draw.at);
  const won = rows.filter(([, g]) => g.solved).sort((a, b) => a[1].n - b[1].n || String(a[1].at).localeCompare(String(b[1].at)));
  const lost = rows.filter(([, g]) => g.done && !g.solved);
  const playing = rows.filter(([, g]) => !g.done && !g.solved).length, idle = ids.length - rows.length;
  const body = $("boardBody"); body.replaceChildren();
  const main = el("div");
  if (won.length){
    const ol = el("ol","board");
    won.forEach(([u, g], i) => {
      const li = el("li","brow" + (i < 3 ? " top" + (i + 1) : "")); li.style.animationDelay = Math.min(i * 50, 600) + "ms";
      li.append(el("span","pos",String(i + 1)), avatarEl(u, nameOf(u), 34), el("b",null, u === S.uid ? `${nameOf(u)} (vos)` : nameOf(u)));
      if (g.n === 1) li.append(el("span","badge hawk","de una"));
      li.append(el("span","tries", g.n === 1 ? "1 intento" : `${g.n} intentos`));
      ol.append(li);
    });
    main.append(ol);
  } else main.append(el("p","lead","Nadie adivinó todavía. El primero que acierte arranca arriba de la tabla."));
  const side = el("div","board-side");
  if (lost.length){ const l = el("div","lost"); l.append(el("b",null,"No lo sacaron"), nameChips(lost.map(([u]) => u))); side.append(l); }
  /* El premio se anuncia recién cuando nadie está jugando, para que no sirva de pista */
  const late = Date.now() > swapAt().getTime() + 2 * 864e5, myst = [...new Set(lost.map(([, g]) => g.giver).filter(g => g && g in roster))];
  const aw = el("div","award");
  if ((playing === 0 && idle === 0) || late){
    aw.append(el("b","gtitle", myst.length > 1 ? "Los más misteriosos" : "El más misterioso"));
    if (myst.length){ aw.append(el("span",null, myst.length > 1 ? "Nadie descubrió que eran ellos:" : "Nadie descubrió que era quien regalaba:"), nameChips(myst)); }
    else aw.append(el("span",null,"Nadie se salvó: a todos los descubrieron."));
  } else {
    aw.append(el("b","gtitle","El más misterioso"), el("span",null, `Para quien regaló sin que lo descubrieran. Se anuncia cuando hayan jugado todos, o el ${fmtWhen(new Date(swapAt().getTime() + 2 * 864e5), true)}.`));
  }
  side.append(aw);
  const parts = []; if (playing) parts.push(`${playing} jugando`); if (idle) parts.push(`${idle} sin jugar todavía`);
  side.append(el("p","hint", parts.length ? parts.join(", ") + "." : "Ya jugaron todos."));
  body.append(main, side);
}
function linkify(node, text){
  String(text).split(/(https:\/\/[^\s]+)/g).forEach(part => {
    if (/^https:\/\/[^\s]+$/.test(part)){ const a = el("a",null,part); a.href = part; a.target = "_blank"; a.rel = "noopener noreferrer"; node.append(a); }
    else if (part) node.append(document.createTextNode(part));
  });
}

/* =====================================================================
   RESTO DE LA PÁGINA
   ===================================================================== */
(function decorate(){
  const bulbs = $("bulbs"), n = Math.max(9, Math.min(24, Math.round(innerWidth / 62)));
  const colors = ["--lime","--sky","--violet","--mint","--sun","--blue","--coral"];
  for (let i = 0; i < n; i++){
    const b = el("span","bulb"); b.style.setProperty("--c", `var(${colors[i % colors.length]})`);
    b.style.setProperty("--y", (8 + Math.round(10 * Math.abs(Math.sin((i + .5) / n * Math.PI * 8)))) + "px");
    if (!reduced) b.style.animation = `twinkle ${1.2 + (i % 3) * .3}s steps(2,end) ${(i % 4) * .3}s infinite`;
    bulbs.append(b);
  }
  document.querySelectorAll("#title .line").forEach((line, li) => {
    const txt = line.textContent; line.textContent = "";
    [...txt].forEach((ch, i) => { const s = el("span","ch"); s.append(el("span","",ch)); s.style.setProperty("--i", i + li * 5); s.setAttribute("aria-hidden","true"); line.append(s); });
  });
  setTimeout(() => $("title").classList.add("settled"), 1900);
  $("title").addEventListener("mouseover", e => {
    const ch = e.target.closest(".ch"); if (!ch || reduced || !$("title").classList.contains("settled")) return;
    const inner = ch.firstElementChild; if (!inner || inner.classList.contains("hop")) return;
    inner.classList.add("hop"); inner.addEventListener("animationend", () => inner.classList.remove("hop"), {once:true});
  });
})();

function renderHero(){
  const ph = phase(), dl = deadline(), sw = swapAt(), ok = configured(), team = S.cfg.team || "", budget = budgetText();
  $("tagline").textContent = (team ? team + " · " : "") + "Navidad " + new Date().getFullYear();
  $("factBudget").textContent = budget; $("ruleBudget").textContent = budget;
  $("factSwapBox").hidden = !ok; $("factSwap").textContent = ok ? fmtWhen(sw) : "";
  $("step1d").textContent = ok ? "hasta el " + fmtWhen(dl) : "fecha a definir";
  $("step3d").textContent = ok ? fmtWhen(sw) + " en " + place() : "fecha a definir";
  $("ruleDeadline").textContent = ok ? fmtWhen(dl, true) : "cierre que defina el organizador";
  $("ruleSwap").textContent = ok ? cap(fmtWhen(sw, true)) : "A definir";
  $("rulePlace").textContent = "en " + place();
  $("countOf").textContent = S.parts.size === 1 ? "anotado" : "anotados";
  $("setup").hidden = ok || (!!S.db && !S.cfgLoaded);
  $("setupGo").hidden = !S.canEdit;
  $("setupText").textContent = S.canEdit ? "Completá las fechas y el presupuesto. Hasta que lo guardes nadie se puede anotar; mientras tanto ya podés compartir el link." : "El organizador todavía lo está armando. Volvé en un rato.";
  $("step2d").textContent = ph === "drawn" ? (S.draw.test ? "hecho, es de prueba" : "hecho, agitá el árbol") : "lo hace el organizador al cerrar";
  const s = [$("step1"), $("step2"), $("step3")]; s.forEach(x => x.classList.remove("now","done"));
  if (ph === "open") s[0].classList.add("now");
  else if (ph === "closed"){ s[0].classList.add("done"); s[1].classList.add("now"); }
  else if (ph === "drawn"){ s[0].classList.add("done"); s[1].classList.add("done"); s[2].classList.add(Date.now() >= swapAt().getTime() ? "done" : "now"); }
  $("ctaJoin").hidden = !(ph === "open" && S.loaded && !(S.uid && S.parts.get(S.uid)));
  /* Lo de arriba cambia con la etapa: qué pasa, qué te espera y un botón para lo próximo */
  const inDraw = ph === "drawn" && !!myCipher(), after = ok && Date.now() >= sw.getTime(), mineP = S.uid && S.parts.get(S.uid);
  $("lede").textContent = ph === "drawn"
    ? (inDraw ? (after ? "Ya pasó el intercambio. Ahora adiviná quién te regaló: tenés sus pistas." : "¡Salió el sorteo! Agitá el árbol: el adorno que se cae es el de la persona a la que le regalás.") : "Ya salió el sorteo.")
    : ph === "closed" ? "La inscripción cerró. Falta que el organizador haga el sorteo."
    : "Cada persona que se anota cuelga un adorno en el árbol. Cuando salga el sorteo, lo agitás y el adorno que se cae te dice a quién le regalás.";
  const cta = $("ctaMain"); cta.hidden = true; cta.disabled = false;
  if (inDraw && !after){ cta.hidden = S.animating; cta.textContent = S.shown ? "Ver sus pistas" : "Ver a quién le regalo";
    cta.onclick = () => { Snd.ensure(); if (S.shown) goTo("regalas"); else if (wasSeen()) showMine(cta).then(() => goTo("regalas")); else runReveal(); }; }
  else if (inDraw && after && revealed()){ cta.hidden = false; cta.textContent = "Adivinar quién me regaló"; cta.onclick = () => goTo("paravos"); }
  const al = $("heroAlerts"); al.replaceChildren();
  if (inDraw){
    const chip = (text, id) => { const a = el("a","alert",text); a.href = "#" + id; a.onclick = e => { e.preventDefault(); goTo(id); }; return a; };
    const qn = (S.questions || []).filter(q => q.to === S.uid && !q.a && !!q.test === !!S.draw.test).length;
    if (qn && !after) al.append(chip(qn === 1 ? "Tenés 1 pregunta sin responder" : `Tenés ${qn} preguntas sin responder`, "paravos"));
    if (myNotes().length && !(S.noteTexts && S.noteTexts.length)) al.append(chip(noteOpenable() ? "Tenés una nota del duende para abrir" : "Te dejaron una nota del duende", "paravos"));
  }
  $("adminLink").hidden = !S.canEdit; $("adminLink").textContent = ok ? "Ir al panel del organizador" : "Configurar el árbol";
  $("duo").classList.toggle("wide", inDraw && !!mineP && !S.editing);
  $("arena").classList.toggle("solo", !(ph === "open" || ph === "setup" || S.fakeFill));
  $("peopleTitle").textContent = ph === "drawn" ? "Quiénes juegan" : "Ya colgaron su adorno";
  if (S.loaded){ const rk = (mineP ? "1" : "0") + ph; if (S.rulesKey !== rk){ S.rulesKey = rk; $("rulesD").open = !mineP; } }
  tick();
}
function setTile(id, v){ const e = $(id); if (e.textContent !== v){ e.textContent = v; if (!reduced){ e.classList.remove("flip"); void e.offsetWidth; e.classList.add("flip"); } } }
function setTiles(ms){
  const s = Math.max(0, Math.floor(ms / 1000));
  setTile("tD", String(Math.floor(s / 86400)));
  setTile("tH", String(Math.floor(s % 86400 / 3600)).padStart(2, "0"));
  setTile("tM", String(Math.floor(s % 3600 / 60)).padStart(2, "0"));
  setTile("tS", String(s % 60).padStart(2, "0"));
}
function tick(){
  const ph = phase(), now = Date.now(); let msg = "";
  if (ph === "setup"){ $("clockLabel").textContent = "Inscripción"; msg = "Todavía no abrió"; }
  else if (ph === "open"){ $("clockLabel").textContent = "La inscripción cierra en"; setTiles(deadline() - now); }
  else if (ph === "closed"){ $("clockLabel").textContent = "Inscripción cerrada"; msg = "Falta el sorteo"; }
  else if (swapAt() > now){ $("clockLabel").textContent = "El intercambio es en"; setTiles(swapAt() - now); }
  else { $("clockLabel").textContent = "Intercambio"; msg = now - swapAt() < 864e5 ? "¡Llegó el día!" : "Ya pasó"; }
  $("tiles").hidden = !!msg; $("clockMsg").hidden = !msg; $("clockMsg").textContent = msg;
}

function renderFeed(){
  const ids = [...S.parts.entries()].sort((a, b) => String(b[1].joinedAt || "").localeCompare(String(a[1].joinedAt || ""))).slice(0, 6);
  const ul = $("feed"); ul.replaceChildren();
  $("feedEmpty").hidden = ids.length > 0;
  ids.forEach(([uid, p], i) => {
    const li = el("li"); li.style.animationDelay = (i * 60) + "ms";
    const w = el("div","who"); w.append(el("b",null, uid === S.uid ? `${nameOf(uid)} (vos)` : nameOf(uid)), el("span",null, ago(p.joinedAt)));
    li.append(avatarEl(uid, nameOf(uid), 34), w);
    if (isDemo(uid)){ const b = el("span","badge demo","prueba"); b.style.marginLeft = "auto"; li.append(b); }
    ul.append(li);
  });
}
function toast(uid, text){
  const t = el("div","toast");
  t.append(uid ? avatarEl(uid, nameOf(uid), 32) : Object.assign(el("span","av","?"), {style:"background:var(--sun);width:32px;height:32px"}), el("span",null, text || `${nameOf(uid)} colgó su adorno`));
  $("toasts").append(t); setTimeout(() => t.remove(), 4300);
}

/* Redibuja sin perder lo que alguien está escribiendo: guarda borradores, foco y cursor, y los repone */
function keepDrafts(box, fn){
  const saved = {}, act = document.activeElement, focusId = act && box.contains(act) && act.id ? act.id : null;
  let sel = null; if (focusId){ try { sel = [act.selectionStart, act.selectionEnd]; } catch(_){} }
  box.querySelectorAll("textarea[id],select[id],input[id]").forEach(e => { saved[e.id] = e.value; });
  fn();
  for (const id in saved){ const e = document.getElementById(id); if (e && box.contains(e) && e.value !== saved[id]){ e.value = saved[id]; e.dispatchEvent(new Event("input")); } }
  if (focusId){ const f = document.getElementById(focusId); if (f && box.contains(f)){ f.focus({preventScroll:true}); if (sel) try { f.setSelectionRange(sel[0], sel[1]); } catch(_){} } }
}
function renderMine(){ keepDrafts($("mineBody"), () => { renderMineInner(); renderMyLink($("mineBody")); }); }
/* Sin cuentas: tu lugar en esta sala vive en este navegador. Este link lo abre en cualquier otro. */
function copyText(text, st){
  const done = () => { st.textContent = "Copiado."; setTimeout(() => { st.textContent = ""; }, 2500); };
  try { navigator.clipboard.writeText(text).then(done, () => { st.textContent = "No se pudo copiar: seleccionalo y copialo a mano."; }); } catch(_){ st.textContent = "No se pudo copiar: seleccionalo y copialo a mano."; }
}
function renderMyLink(box){
  if (!S.uid || S.editing || !S.parts.get(S.uid)) return;
  const sec = el("details","mylink"); sec.id = "mylink";
  sec.append(el("summary",null,"Tu link personal para entrar desde otro dispositivo"));
  const inp = el("input"); inp.type = "text"; inp.readOnly = true; inp.value = Backend.personalLink(); inp.setAttribute("aria-label","Tu link personal");
  inp.onfocus = () => inp.select();
  const st = el("span","status"), b = el("button","btn","Copiar"); b.type = "button"; b.onclick = () => copyText(inp.value, st);
  const r = el("div","row"); r.append(inp, b, st);
  sec.append(el("p","hint","Guardalo: es tu llave para volver. No lo compartas, porque quien lo tenga entra como vos y ve a quién le regalás."), r);
  box.append(sec);
}
function renderMineInner(){
  const box = $("mineBody"); box.replaceChildren(); box.classList.remove("two");
  if (!S.loaded){ box.append(el("p","lead", S.roomError || "Cargando…")); return; }
  if (!S.uid){
    if (phase() === "open"){ renderForm(box, null); return; }
    box.append(el("p","lead", phase() === "setup" ? "El organizador todavía está armando el amigo invisible. Volvé en un rato." : "La inscripción ya cerró. Si te habías anotado, entrá con tu link personal (el que te dimos al anotarte).")); return;
  }
  const mine = S.parts.get(S.uid), ph = phase();
  if (ph === "setup"){ box.append(el("p","lead", S.canEdit ? "Antes de abrir la inscripción, completá la configuración en el panel de Organizador, abajo de todo." : "El organizador todavía está configurando el amigo invisible. Volvé en un rato.")); return; }
  if (!mine){
    if (ph !== "open"){ box.append(el("p","lead", ph === "drawn" ? "El sorteo ya se hizo y no estabas anotado. El año que viene te esperamos." : "La inscripción ya cerró y no te anotaste. Si es un error, hablalo con el organizador antes del sorteo.")); return; }
    renderForm(box, null); return;
  }
  if (S.editing){ renderForm(box, mine); return; }
  if (ph === "drawn" && myCipher()){ box.classList.add("two"); renderGiver(box); renderReceiver(box, mine); return; }
  const tag = el("div","my-tag");
  const info = el("div"); info.append(el("b",null, `${nameOf(S.uid)}, tu adorno ya está colgado`), el("span",null, ph === "drawn" ? (S.recipient ? "Ya viste a quién le regalás. Si te lo olvidás, volvé a agitar el árbol." : "Ya salió el sorteo. Subí al árbol y agitalo.") : ph === "closed" ? "Entrás al sorteo. La inscripción ya cerró; falta que el organizador sortee." : `Entrás al sorteo. Cierra el ${fmtWhen(deadline(), true)}.`));
  const lk = lookOf(S.uid), mini = lookSvg(lk.shape, lk.tone, 44); mini.classList.add("mini-look");
  tag.append(avatarEl(S.uid, nameOf(S.uid), 52), info, mini);
  box.append(tag);
  const mc = el("div","my-clues"); mc.append(el("b",null,"Tus pistas"));
  if (mine.gustos){ const c = el("div","clue-box"); linkify(c, mine.gustos); mc.append(c); }
  else mc.append(el("p","clue-box","No dejaste pistas. Quien te toque va a tener que adivinar. Todavía estás a tiempo."));
  box.append(mc);
  const row = el("div","row");
  const edit = el("button","btn", "Cambiar adorno o pistas"); edit.type = "button"; edit.hidden = revealed();
  edit.onclick = () => { S.editing = true; renderMine(); };
  row.append(edit);
  if (ph === "open"){ const out = el("button","btn ghost","Darme de baja"); out.type = "button"; out.onclick = () => { S.confirm = "leave"; renderMine(); }; row.append(out); }
  box.append(row);
  renderGift(box);
  renderNoteIn(box);
  renderInbox(box);
  renderGuess(box);
  if (S.confirm === "leave") box.append(confirmBox("Te sacamos del amigo invisible y tu adorno se baja del árbol. Te podés volver a anotar mientras la inscripción siga abierta.", "Sí, darme de baja", leave));
}
/* "Vos regalás": a quién, sus pistas, preguntarle, el regalo y la nota. "Para vos": lo que te llega. */
function renderGiver(box){
  const after = Date.now() >= swapAt().getTime();
  const sec = el("section","panel giver"); sec.id = "regalas"; box.append(sec);
  const head = el("div","panel-head"); head.append(el("span","panel-tag","Vos regalás"));
  const t = S.shown && S.recipient ? target() : null;
  if (t){
    const who = el("div","who-row"), txt = el("div");
    txt.append(el("h3",null, `${after ? "Le regalaste a" : "Le regalás a"} ${t.name}`), el("span",null, t.sub || ""));
    const hide = el("button","btn ghost","Esconder"); hide.type = "button"; hide.onclick = () => { S.shown = false; renderMine(); renderHero(); };
    who.append(avatarEl(t.uid, t.name, 48), txt, hide); head.append(who);
  } else head.append(el("h3",null, after ? "A quién le regalaste" : "A quién le regalás"));
  sec.append(head);
  if (!t){
    const seen = wasSeen(), blk = el("div","blk"), r = el("div","row");
    blk.append(el("p","hint", seen ? "Está tapado para que nadie lo vea de reojo." : "Todavía no lo descubriste: el adorno que se cae del árbol te lo dice."));
    const b = el("button","btn lime", seen ? "Mostrar" : "Agitar el árbol"); b.type = "button";
    b.onclick = () => { Snd.ensure(); if (seen) showMine(b); else runReveal(); };
    r.append(b); blk.append(r);
    if (S.revealErr) blk.append(el("p","hint",S.revealErr));
    sec.append(blk);
  } else {
    const blk = el("div","blk"); blk.append(el("b","blk-title","Sus pistas"));
    const cb = el("div","clue-box");
    if (t.gone) cb.textContent = "Esta persona se dio de baja después del sorteo. Avisale al organizador.";
    else if (t.clues) linkify(cb, t.clues); else cb.textContent = "Todavía no dejó pistas. Si las carga, aparecen acá.";
    blk.append(cb, el("p","hint", `Presupuesto: ${budgetText()}. Intercambio: ${fmtWhen(swapAt(), true)} en ${place()}.`));
    sec.append(blk);
    if (!after){ const ask = el("div","ask"); ask.id = "ask"; sec.append(ask); renderAskInner(); }
  }
  renderGift(sec);
}
function renderReceiver(box, mine){
  const sec = el("section","panel receiver"); sec.id = "paravos"; box.append(sec);
  const head = el("div","panel-head"); head.append(el("span","panel-tag","Para vos"), el("h3",null, revealed() ? "¿Quién te regaló?" : "Lo que te llega"));
  sec.append(head);
  const n0 = sec.childElementCount;
  if (revealed()){ renderNoteIn(sec); renderGuess(sec); renderInbox(sec); }
  else { renderInbox(sec); renderNoteIn(sec); }
  if (sec.childElementCount === n0) sec.append(el("p","hint","Todavía no te llegó nada. Si quien te regala te pregunta algo o te deja una nota, aparece acá."));
  const mc = el("div","blk"), tr = el("div","who-row");
  const lk = lookOf(S.uid), mini = lookSvg(lk.shape, lk.tone, 40);
  const tt = el("div"); tt.append(el("b","blk-title","Lo que ve quien te regala"), el("span",null,"Tu adorno y tus pistas"));
  tr.append(mini, tt); mc.append(tr);
  const c = el("div","clue-box"); if (mine.gustos) linkify(c, mine.gustos); else c.textContent = "No dejaste pistas. Quien te regala va a tener que adivinar."; mc.append(c);
  if (!revealed()){ const e = el("button","btn","Cambiar adorno o pistas"); e.type = "button"; e.onclick = () => { S.editing = true; renderMine(); }; const r = el("div","row"); r.append(e); mc.append(r); }
  sec.append(mc);
}
function confirmBox(msg, okLabel, onOk){
  const c = el("div","confirm"); c.append(el("span",null,msg));
  const r = el("div","row");
  const ok = el("button","btn lime",okLabel); ok.type = "button"; ok.onclick = () => { S.confirm = null; onOk(); };
  const no = el("button","btn","Cancelar"); no.type = "button"; no.onclick = () => { S.confirm = null; renderAll(); };
  r.append(ok, no); c.append(r); return c;
}
function renderForm(box, mine){
  if (!mine) box.append(el("p","lead","Anotate y tu adorno se cuelga en el árbol. Las pistas son opcionales: contale a tu amigo invisible quién sos, no qué comprar."));
  /* Tu nombre: es lo que ven los demás en el árbol y en la lista */
  const f1 = el("div","field");
  const l1 = el("label",null,"Tu nombre"); l1.htmlFor = "myName";
  const nameIn = el("input"); nameIn.type = "text"; nameIn.id = "myName"; nameIn.maxLength = 40; nameIn.autocomplete = "nickname";
  nameIn.placeholder = "Como te conocen en el grupo"; nameIn.value = mine ? (mine.name || "") : (S.me && S.me.name) || "";
  f1.append(l1, nameIn, el("span","hint","Usá el nombre o el apodo con el que te conocen: así te encuentra quien te toque."));
  const f3 = el("div","field look"); f3.setAttribute("role","group"); f3.setAttribute("aria-labelledby","lookLabel");
  const lab3 = el("span",null,"Elegí tu adorno"); lab3.id = "lookLabel"; lab3.style.fontWeight = "800";
  const shapesRow = el("div","look-shapes"), tonesRow = el("div","look-tones");
  const paintLook = () => {
    const cur = lookOf(S.uid);
    shapesRow.replaceChildren(...SHAPES.map(([k, label]) => {
      const b = el("button","lk"); b.type = "button"; b.setAttribute("aria-pressed", String(cur.shape === k));
      b.append(lookSvg(k, cur.tone, 46), el("span",null,label));
      b.onclick = () => { S.lookDraft = {...lookOf(S.uid), shape:k}; Snd.ensure(); Snd.ting(); paintLook(); renderBaubles(); };
      return b;
    }));
    tonesRow.replaceChildren(...TONES.map((t, i) => {
      const b = el("button","sw"); b.type = "button"; b.style.setProperty("--c", `var(${t})`); b.setAttribute("aria-pressed", String(cur.tone === i)); b.setAttribute("aria-label", "Color " + TONE_NAMES[i]);
      b.onclick = () => { S.lookDraft = {...lookOf(S.uid), tone:i}; paintLook(); renderBaubles(); };
      return b;
    }));
  };
  paintLook();
  f3.append(lab3, shapesRow, tonesRow, el("span","hint", mine ? "Se cambia en el árbol apenas lo tocás. Se guarda con el botón." : "Así va a colgar en el árbol."));
  const f2 = el("div","field");
  const l2 = el("label",null,"Pistas para tu amigo invisible"); l2.htmlFor = "gustos";
  const ta = el("textarea"); ta.id = "gustos"; ta.maxLength = MAX_CLUES; ta.placeholder = SAMPLE_CLUES; ta.value = mine ? (mine.gustos || "") : "";
  const counter = el("span","count-chars");
  const upd = () => counter.textContent = `${ta.value.length} / ${MAX_CLUES}`; upd(); ta.oninput = upd;
  const prompts = el("div","prompts");
  PROMPTS.forEach(p => {
    const b = el("button","prompt",p.trim().replace(/:$/, "")); b.type = "button";
    b.onclick = () => { const pre = ta.value && !ta.value.endsWith("\n") ? "\n" : ""; ta.value = (ta.value + pre + p).slice(0, MAX_CLUES); upd(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); };
    prompts.append(b);
  });
  f2.append(l2, el("span","hint","Gustos, hobbies, qué tomás, qué escuchás, qué te sobra. Tocá una idea para arrancar. Las ve solo quien te toque."), prompts, ta, counter);
  const st = el("div","status");
  const row = el("div","row");
  const go = el("button","btn lime big", mine ? "Guardar" : "Colgar mi adorno"); go.type = "button"; go.disabled = !S.canWrite || S.busy;
  go.onclick = () => mine ? saveClues(nameIn.value, ta.value, st, go) : join(nameIn.value, ta.value, st, go);
  row.append(go);
  if (mine){ const c = el("button","btn","Cancelar"); c.type = "button"; c.onclick = () => { S.editing = false; S.lookDraft = null; renderBaubles(); renderMine(); }; row.append(c); }
  box.append(f1, f3, f2, row, st);
}

function renderPeople(){
  const ul = $("people"); ul.replaceChildren();
  const ids = [...S.parts.keys()].sort((a, b) => nameOf(a).localeCompare(nameOf(b), "es"));
  $("count").textContent = ids.length;
  $("peopleEmpty").hidden = ids.length > 0;
  const ph = phase();
  ids.forEach((uid, i) => {
    const li = el("li","pchip"); li.style.animationDelay = Math.min(i * 40, 600) + "ms";
    const who = el("span","who"); who.append(el("b",null,nameOf(uid)), el("span",null,subOf(uid)));
    li.append(avatarEl(uid, nameOf(uid)), who);
    if (uid === S.uid) li.append(el("span","badge you","vos"));
    else if (isDemo(uid)) li.append(el("span","badge demo","prueba"));
    else if (S.parts.get(uid).gustos) li.append(el("span","badge clue","con pistas"));
    if (S.canEdit && ph !== "drawn" && uid !== S.uid){
      const rm = el("button","btn ghost","Sacar"); rm.type = "button"; rm.style.padding = "0 2px"; rm.style.fontSize = "13px";
      rm.onclick = () => { S.confirm = "rm:" + uid; renderAll(); };
      li.append(rm);
    }
    ul.append(li);
    if (S.confirm === "rm:" + uid){ const c = confirmBox(`Sacar a ${nameOf(uid)} del amigo invisible.`, "Sacar", () => removePart(uid)); c.style.flexBasis = "100%"; ul.append(c); }
  });
}

function renderAdmin(){
  $("admin").hidden = !S.canEdit;
  if (!S.canEdit) return;
  $("shareLink").value = Backend.shareLink(); $("ownerLink").value = Backend.personalLink();
  renderMsgText();
  fillCfgForm();
  $("demoClear").disabled = !hasDemo() && !(S.draw && S.draw.test);
  $("demoAdd").disabled = S.busy || !!S.draw;
  $("fillBtn").textContent = S.fakeFill && !S.previewFill ? "Volver al árbol real" : "Ver el árbol lleno";
  const z = $("drawZone"); z.replaceChildren();
  const n = S.parts.size, ph = phase(), demo = hasDemo();
  const keysOk = [...S.parts.values()].every(p => p.pub);
  const row = el("div","row");
  if (ph === "drawn"){
    const when = S.draw.at ? fmtWhen(new Date(S.draw.at)) : "";
    z.append(el("p",null,`${S.draw.test ? "Sorteo de prueba" : "Sorteo"} hecho${when ? " el " + when : ""} con ${Object.keys(S.draw.ciphers || {}).length} personas. Nadie, ni vos, puede ver la lista completa.`));
    renderRevealAdmin(z);
    if (!S.draw.test){ z.append(el("p","hint","Es definitivo: no se puede rehacer, ni sumar ni sacar gente.")); return; }
    const re = el("button","btn","Rehacer el de prueba"); re.type = "button"; re.disabled = S.busy || n < 3;
    re.onclick = () => { S.confirm = "redraw"; renderAdmin(); };
    row.append(re); z.append(row);
    if (S.confirm === "redraw") z.append(confirmBox(`Se tira de nuevo el sorteo de prueba con los ${n} anotados de ahora.`, "Rehacer", () => runDraw()));
    return;
  }
  if (!S.isOwner){ z.append(el("p","hint","Solo el dueño de la página puede hacer el sorteo.")); return; }
  const ready = (ph === "closed" || demo) && n >= 3 && keysOk;
  const go = el("button","btn lime", demo ? "Sorteo de prueba" : "Sortear"); go.type = "button"; go.disabled = S.busy || !ready;
  row.append(go);
  let why;
  if (!demo && ph === "setup") why = "Primero completá y guardá la configuración.";
  else if (!demo && ph === "open") why = `Se habilita cuando cierre la inscripción (${fmtWhen(deadline())}). Para sortear antes, adelantá el cierre.`;
  else if (n < 3) why = "Hacen falta al menos 3 anotados.";
  else if (!keysOk) why = "Hay inscripciones sin llave; que esa persona entre a la página una vez.";
  else why = demo ? `${n} anotados, con personas de prueba. Mientras exista el sorteo de prueba nadie se puede anotar.` : `${n} anotados. El sorteo corre en tu navegador y se guarda cifrado.`;
  row.append(el("span","hint",why));
  go.onclick = () => { S.confirm = "draw"; renderAdmin(); };
  z.append(row);
  if (S.confirm === "draw") z.append(confirmBox(demo ? `Sorteo de prueba entre ${n} personas. Después borralo con "Borrar la prueba".` : `Sortear entre ${n} personas. Es definitivo: después no se puede rehacer, ni sumar ni sacar a nadie.`, demo ? "Sortear de prueba" : "Sortear ahora", () => runDraw()));
}
function renderMsgText(){
  const kind = $("msgKind").value, link = " " + Backend.shareLink(), team = S.cfg.team ? ` de ${S.cfg.team}` : "", budget = budgetText();
  const when = d => configured() ? fmtWhen(d, true) : "(fecha a definir)";
  let t;
  if (kind === "open") t = `Arrancó el amigo invisible${team}. Anótense hasta el ${when(deadline())} en${link}\nCada uno que se anota cuelga un adorno en el árbol, y el árbol se va decorando a medida que somos más.\nPresupuesto: ${budget}. Si quieren, dejen unas pistas sobre ustedes (gustos, hobbies, qué toman): las ve solo quien les toque.\nIntercambio: ${when(swapAt())} en ${place()}. El que no vaya, que deje el regalo antes con un sobre que diga para quién es.`;
  else if (kind === "remind") t = `Recordatorio: la inscripción al amigo invisible${team} cierra el ${when(deadline())}. Ya hay ${S.parts.size} ${S.parts.size === 1 ? "anotado" : "anotados"}. Si todavía no te anotaste:${link}`;
  else if (kind === "reveal") t = `Ya pasó el intercambio del amigo invisible. Entren a${link}: en "Tu lugar" están las pistas de quien les regaló y la nota del duende, si les dejó una. Tienen hasta tres intentos para adivinar quién fue, y hay tabla de adivinos.`;
  else t = `Ya está el sorteo del amigo invisible${team}. Entren a${link}, agiten el árbol y miren qué adorno se cae. No se lo cuenten a nadie.\nIntercambio: ${when(swapAt())} en ${place()}. Presupuesto: ${budget}.`;
  $("msgText").value = t;
}
function fillCfgForm(){
  if (S.cfgDirty) return;
  const c = S.cfg, set = (id, v) => { const e = $(id); if (e && document.activeElement !== e) e.value = v; };
  set("cfgTeam", c.team || ""); set("cfgPlace", c.place || ""); set("cfgMin", c.min || ""); set("cfgMax", c.max || ""); set("cfgGoal", c.goal || "");
  set("cfgDeadline", c.deadline ? toLocalInput(new Date(c.deadline)) : ""); set("cfgSwap", c.swap ? toLocalInput(new Date(c.swap)) : "");
}

function renderAll(){ renderHero(); renderTree(); renderFeed(); renderMine(); renderBoard(); renderPeople(); renderAdmin(); }

/* ---------- Acciones ---------- */
async function myKeys(){
  const ref = S.db.doc(`data/users/${S.uid}/key`);
  const snap = await ref.get();
  if (snap.exists && snap.data().priv && snap.data().pub){ S.key = snap.data(); return S.key; }
  const k = await makeKeys(); const doc = {pub:k.pub, priv:k.priv, at:new Date().toISOString()};
  await ref.set(doc); S.key = doc; return doc;
}
const cleanClues = v => String(v || "").trim().slice(0, MAX_CLUES);
const cleanName = v => String(v || "").replace(/\s+/g, " ").trim().slice(0, 40);
async function join(name, gustos, st, btn){
  if (phase() !== "open") return;
  name = cleanName(name);
  if (!name){ st.textContent = "Poné tu nombre para anotarte."; $("myName") && $("myName").focus(); return; }
  S.busy = true; btn.disabled = true; st.textContent = "Colgando tu adorno…";
  try {
    if (!S.uid){ const me = await Backend.join(name); S.me = me; S.uid = me.id; S.canEdit = !!me.canEdit; S.isOwner = !!me.isOwner; }
    else if (!S.me || S.me.name !== name){ await Backend.rename(name); if (S.me) S.me.name = name; }
    const k = await myKeys(); const now = new Date().toISOString();
    const look = cleanLook(S.lookDraft);
    await S.db.doc(`participants/${S.uid}`).set({name, gustos: cleanClues(gustos), pub: k.pub, joinedAt: now, updatedAt: now, ...(look ? {look} : {})});
    S.lookDraft = null; S.justJoined = true; Snd.ensure();
    $("stage").scrollIntoView({behavior: reduced ? "auto" : "smooth", block:"center"});
    setTimeout(() => { celebrateAt($("stage"), 70); Snd.chime(); }, 500);
  } catch(e){
    st.textContent = "";
    showNotice(e && e.status === 429 ? e.message : "No se pudo guardar la inscripción. Probá de nuevo en un rato.");
  }
  S.busy = false; renderAll();
}
async function saveClues(name, gustos, st, btn){
  name = cleanName(name);
  if (!name){ st.textContent = "Tu nombre no puede quedar vacío."; return; }
  S.busy = true; btn.disabled = true; st.textContent = "Guardando…";
  try { if (!S.me || S.me.name !== name){ await Backend.rename(name); if (S.me) S.me.name = name; }
    const look = cleanLook(S.lookDraft); await S.db.doc(`participants/${S.uid}`).update({name, gustos: cleanClues(gustos), updatedAt: new Date().toISOString(), ...(look ? {look} : {})}); S.editing = false; S.lookDraft = null; }
  catch(_){ showNotice("No se pudieron guardar tus pistas. Probá de nuevo."); }
  S.busy = false; renderAll();
}
async function leave(){ try { await S.db.doc(`participants/${S.uid}`).delete(); } catch(_){ showNotice("No se pudo dar de baja. Probá de nuevo."); } renderAll(); }
async function removePart(uid){ try { await S.db.doc(`participants/${uid}`).delete(); } catch(_){ showNotice("No se pudo sacar a esa persona."); } renderAll(); }
async function runDraw(){
  const entries = [...S.parts.entries()];
  const list = entries.map(([uid, p]) => ({uid, pub: p.pub})).filter(x => x.pub);
  if (list.length !== entries.length){ showNotice("Hay inscripciones sin llave. Que esas personas entren a la página una vez antes de sortear."); return; }
  if (list.length < 3){ showNotice("Hacen falta al menos 3 anotados para sortear."); return; }
  S.busy = true; renderAdmin();
  try {
    const ref = S.db.doc("draw/result");
    const prev = await ref.get();
    if (prev.exists && !prev.data().test) throw new Error("definitivo");
    const test = hasDemo();
    const roster = Object.fromEntries(entries.map(([uid, p]) => [uid, p.name || nameOf(uid)]));
    const built = await buildDraw(list), at = new Date().toISOString();
    if (Object.keys(built.ciphers).length !== list.length || Object.keys(built.from).length !== list.length) throw new Error("asignacion-invalida");
    await S.db.doc(`data/users/${S.uid}/reveal`).set({drawAt: at, k: built.key});
    try { await S.db.doc("reveal/key").delete(); } catch(_){}
    await ref.set({at, ciphers: built.ciphers, from: built.from, roster, n: list.length, test});
    const saved = (await ref.get()).data() || {};
    const keys = Object.keys(saved.ciphers || {});
    if (keys.length !== list.length || !list.every(x => saved.ciphers[x.uid])) throw new Error("no-verificado");
    /* En la prueba, el duende te deja una nota de muestra para que veas cómo llega */
    const myPub = (S.parts.get(S.uid) || {}).pub;
    if (test && myPub && saved.ciphers[S.uid]){ try { await S.db.doc("notes/" + rid()).set({to:S.uid, c: await sealFor(myPub, SAMPLE_NOTE), drawAt:at, at, test:true}); } catch(_){} }
    hideTarget(); $("msgKind").value = "drawn";
  } catch(e){
    const m = e && e.message;
    showNotice(m === "definitivo" ? "El sorteo ya está hecho y es definitivo: no se puede rehacer." :
               m === "asignacion-invalida" ? "El sorteo no pasó la validación (alguien sin regalo, con dos o consigo mismo) y no se guardó. Probá de nuevo." :
               m === "no-verificado" ? "El sorteo se guardó incompleto. Recargá la página y revisá antes de avisar." :
               "No se pudo guardar el sorteo. Probá de nuevo.");
  }
  S.busy = false; renderAll();
}

/* ---------- Organizador ---------- */
$("saveCfg").onclick = async () => {
  const st = $("cfgStatus"), v = id => $(id).value.trim();
  const d = fromLocalInput(v("cfgDeadline")), w = fromLocalInput(v("cfgSwap"));
  const min = Math.round(+v("cfgMin") || 0), max = Math.round(+v("cfgMax") || 0), g = Math.round(+v("cfgGoal") || 0);
  const errs = [];
  if (!d || isNaN(d) || !w || isNaN(w)) errs.push("Completá las dos fechas.");
  else if (w <= d) errs.push("El intercambio tiene que ser después del cierre.");
  if (!(min > 0 && max >= min)) errs.push("Revisá el presupuesto: el máximo tiene que ser igual o mayor al mínimo.");
  if (!(g >= 3 && g <= 80)) errs.push("Cuántos esperan tiene que ir de 3 a 80.");
  if (errs.length){ st.textContent = errs.join(" "); return; }
  const cfg = {team: v("cfgTeam").slice(0, 40), place: v("cfgPlace").slice(0, 60) || "la oficina", min, max, goal: g, deadline: d.toISOString(), swap: w.toISOString()};
  try { await S.db.doc("meta/config").set(cfg); S.cfgDirty = false; st.textContent = "Configuración guardada."; }
  catch(_){ st.textContent = "No se pudo guardar. Probá de nuevo."; }
};
document.querySelectorAll("#admin .cfg input, #admin .cfg textarea").forEach(e => e.addEventListener("input", () => { S.cfgDirty = true; }));
$("previewBtn").onclick = () => {
  if (S.animating) return;
  hideTarget();
  if (treeIds().filter(u => u !== S.uid).length < 3 && !S.fakeFill){ S.fakeFill = true; S.previewFill = true; renderBaubles(); }
  S.preview = {uid:"", name:SAMPLE_NAMES[randInt(SAMPLE_NAMES.length)], sub:"", clues:SAMPLE_CLUES, test:true};
  runReveal();
};
$("fillBtn").onclick = () => { if (S.animating) return; hideTarget(); S.fakeFill = !S.fakeFill; S.previewFill = false; renderAll(); $("stage").scrollIntoView({behavior:"smooth", block:"center", inline:"nearest"}); };
$("demoAdd").onclick = async () => {
  const st = $("demoStatus"); S.busy = true; renderAdmin(); st.textContent = "Creando personas de prueba…";
  try {
    const taken = new Set([...S.parts.values()].map(p => p.name));
    for (const nick of shuffle(SAMPLE_NAMES.filter(n => !taken.has(n))).slice(0, 3)){
      const k = await makeKeys(), now = new Date().toISOString();
      await S.db.doc(`participants/demo-${nick.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`).set({name: nick, gustos: SAMPLE_CLUES, pub: k.pub, joinedAt: now, updatedAt: now, demo: true});
    }
    st.textContent = "Listas. Si no estás anotado, anotate; después tocá Sorteo de prueba.";
  } catch(_){ st.textContent = "No se pudieron crear."; }
  S.busy = false; renderAll();
};
$("demoClear").onclick = async () => {
  const st = $("demoStatus"); st.textContent = "Borrando…";
  try {
    for (const uid of [...S.parts.keys()].filter(isDemo)) await S.db.doc(`participants/${uid}`).delete();
    for (const q of (S.questions || []).filter(q => q.test || isDemo(q.to))) await S.db.doc("questions/" + q.id).delete();
    for (const n of (S.notes || []).filter(n => n.test || isDemo(n.to))) await S.db.doc("notes/" + n.id).delete();
    for (const [u, b] of [...S.bought]) if (b && b.test) await S.db.doc("bought/" + u).delete();
    for (const [u, g] of [...S.guesses]) if (g && g.test) await S.db.doc("guesses/" + u).delete();
    if (S.draw && S.draw.test){ try { await S.db.doc("reveal/key").delete(); } catch(_){} await S.db.doc("draw/result").delete(); }
    hideTarget(); st.textContent = "Prueba borrada. Tu inscripción queda como estaba.";
  } catch(_){ st.textContent = "No se pudo borrar todo. Probá de nuevo."; }
  renderAll();
};
$("msgKind").onchange = renderMsgText;
$("copyShare").onclick = () => copyText($("shareLink").value, $("shareStatus"));
$("copyOwner").onclick = () => copyText($("ownerLink").value, $("ownerStatus"));
$("copyMsg").onclick = () => {
  const t = $("msgText").value, st = $("copyStatus");
  const fallback = () => { $("msgText").select(); st.textContent = "Seleccionado: copialo con Cmd+C."; };
  try { navigator.clipboard.writeText(t).then(() => { st.textContent = "Copiado."; }, fallback); } catch(_){ fallback(); }
};

/* ---------- Arranque ---------- */
if (location.hash === "#thumb"){ document.documentElement.classList.add("thumb"); S.fakeFill = true; S.cfg = {...DEFAULTS, goal:20, deadline:"2026-12-09T18:00:00-03:00", swap:"2026-12-23T14:00:00-03:00"}; }
buildTree(); fxInit();
if (!reduced) requestAnimationFrame(physics);
renderAll();
setInterval(() => { const ph = phase(); tick(); if (ph !== S.lastPhase){ S.lastPhase = ph; renderAll(); } maybeAutoReveal(); }, 1000);
setInterval(renderFeed, 60000);

(async () => {
  let db, user;
  try { [db, user] = await Promise.all([Backend.use("db"), Backend.use("user")]); }
  catch(e){
    S.loaded = true; S.initialDone = true;
    S.roomError = e && e.status === 404 ? "Esta sala no existe. Revisá el link o armá un árbol nuevo desde la página principal." : "No se pudo conectar con el servidor. Probá recargar la página.";
    showNotice(S.roomError); renderAll(); return;
  }
  S.user = user;
  const me = await user.me();
  if (me){ S.me = me; S.uid = me.id; S.canEdit = !!me.canEdit; S.isOwner = !!me.isOwner; }
  if (!db){ S.initialDone = true; renderAll(); return; }
  S.db = db;
  const slow = setTimeout(() => { if (!S.loaded) showNotice("Todavía no se pueden leer los datos. Revisá la conexión; se actualiza solo cuando vuelva."); }, 10000);
  db.collection("participants").onSnapshot(async snap => {
    const before = new Set(S.parts.keys());
    S.parts = new Map(snap.docs.map(d => [d.id, d.data()]));
    if (S.initialDone) [...S.parts.keys()].filter(u => !before.has(u) && u !== S.uid).forEach(toast);
    if (!snap.metadata.fromCache){ S.loaded = true; clearTimeout(slow); if ($("notice").textContent.startsWith("Todavía")) showNotice(""); }
    renderAll(); await refreshProfiles(); renderAll();
    if (S.loaded && !S.initialDone){ setTimeout(() => { S.initialDone = true; }, 300); if (location.hash === "#admin" && S.canEdit) setTimeout(() => goTo("admin"), 400); }
  }, () => { S.loaded = true; clearTimeout(slow); showNotice("Se cortó la conexión con los datos. Recargá la página."); renderAll(); });
  db.doc("meta/config").onSnapshot(snap => { S.cfg = snap.exists ? {...DEFAULTS, ...snap.data()} : {...DEFAULTS}; S.cfgLoaded = true; renderAll(); }, () => {});
  db.doc("draw/result").onSnapshot(snap => {
    const next = snap.exists ? snap.data() : null;
    const changed = JSON.stringify((next || {}).ciphers || null) !== JSON.stringify((S.draw || {}).ciphers || null);
    S.draw = next;
    if (changed){ S.giver = null; S.guess = null; S.autoTried = false; S.noteTexts = null; S.noteEdit = false; }
    if (changed && !S.preview && !S.animating){ S.recipient = null; if (S.opened) hideTarget(); }
    renderAll(); resolveGiver();
  }, () => {});
  db.doc("reveal/key").onSnapshot(snap => {
    const was = revealed();
    S.reveal = snap.exists ? snap.data() : null;
    if (!revealed()){ S.giver = null; S.guess = null; }
    if (!was && revealed() && S.initialDone && S.draw.from[S.uid]){ toast(null, "¡Ya podés adivinar quién te regaló!"); Snd.chime(); }
    renderAll(); resolveGiver();
  }, () => {});
  db.collection("questions").onSnapshot(snap => {
    const before = new Set((S.questions || []).map(q => q.id + (q.a ? "+" : "")));
    S.questions = snap.docs.map(d => ({id:d.id, ...d.data()}));
    if (S.initialDone){
      S.questions.filter(q => q.to === S.uid && !before.has(q.id) && !before.has(q.id + "+") && !q.a).forEach(() => { toast(null, "Tu amigo invisible te hizo una pregunta"); Snd.ting(); });
      S.questions.filter(q => q.to === S.recipient && q.a && !before.has(q.id + "+")).forEach(() => toast(S.recipient, `${nameOf(S.recipient)} respondió tu pregunta`));
    }
    renderMine(); renderAsk(); renderHero();
  }, () => {});
  db.collection("bought").onSnapshot(snap => { S.bought = new Map(snap.docs.map(d => [d.id, d.data()])); renderTree(); renderMine(); }, () => {});
  db.collection("guesses").onSnapshot(snap => { S.guesses = new Map(snap.docs.map(d => [d.id, d.data()])); renderBoard(); }, () => {});
  db.collection("notes").onSnapshot(snap => {
    const before = new Set((S.notes || []).map(n => n.id));
    S.notes = snap.docs.map(d => ({id:d.id, ...d.data()}));
    if (S.initialDone && S.notes.some(n => n.to === S.uid && !before.has(n.id) && S.draw && n.drawAt === S.draw.at)){ toast(null, "El duende te dejó una nota"); Snd.ting(); }
    renderMine(); renderHero();
  }, () => {});
  if (S.uid){ try { const k = await db.doc(`data/users/${S.uid}/key`).get(); if (k.exists) S.key = k.data(); } catch(_){} }
  if (S.uid){ try { const n = await db.doc(`data/users/${S.uid}/note`).get(); if (n.exists) S.myNote = n.data(); renderMine(); } catch(_){} }
})();
