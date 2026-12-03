/* Conexión de la página con el servidor. Expone una base de documentos chiquita (doc/collection/onSnapshot)
   con suscripciones en vivo, así app.js no sabe nada de HTTP. Sesión: un token por sala guardado en este navegador;
   el "link personal" (…/s/CODIGO#k=TOKEN) sirve para entrar desde otro dispositivo. */
const Backend = (() => {
  const m = location.pathname.match(/^\/s\/([A-Za-z0-9]{4,12})/);
  const CODE = m ? m[1].toUpperCase() : null;
  const KEY = "amigo-invisible:" + CODE;
  const ls = {get: k => { try { return localStorage.getItem(k); } catch { return null; } },
              set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
              del: k => { try { localStorage.removeItem(k); } catch {} }};

  /* El link personal trae el token en el fragmento (#k=…), que nunca viaja al servidor */
  const frag = new URLSearchParams(location.hash.slice(1));
  if (CODE && frag.get("k")){ ls.set(KEY, frag.get("k")); history.replaceState(null, "", location.pathname + location.search); }
  /* Si pegan un link personal con la página ya abierta, cambia solo el fragmento: lo tomamos y recargamos */
  addEventListener("hashchange", () => { const k = new URLSearchParams(location.hash.slice(1)).get("k"); if (CODE && k){ ls.set(KEY, k); location.replace(location.pathname + location.search); } });

  let token = CODE ? ls.get(KEY) : null, me = null, store = new Map(), subs = [], names = {}, OFF = 0, clockOn = false;

  /* Reloj movible solo en pruebas (el servidor lo habilita con ALLOW_CLOCK=1) */
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a){ if (a.length === 0) super(RealDate.now() + OFF); else super(...a); } static now(){ return RealDate.now() + OFF; } }

  async function api(path, {method = "GET", body} = {}){
    const r = await fetch(`/api/rooms/${CODE}${path}`, {method, headers:{"Content-Type":"application/json", ...(token ? {Authorization:"Bearer " + token} : {})}, body: body ? JSON.stringify(body) : undefined});
    let j = null; try { j = await r.json(); } catch {}
    if (!r.ok){ const e = new Error((j && j.error) || "Error " + r.status); e.status = r.status; e.code = r.status === 403 ? "permission_denied" : r.status === 401 ? "unauthenticated" : "invalid_argument"; throw e; }
    return j;
  }
  const notify = () => subs.forEach(f => { try { f(); } catch(e){ console.error(e); } });
  function applyClock(){ if (!clockOn) return; const c = store.get("__clock/offset"); OFF = c ? c.ms : 0; }
  async function loadAll(){ const j = await api("/docs"); store = new Map(Object.entries(j.docs)); applyClock(); notify(); }

  /* Actualizaciones en vivo: SSE leído con fetch para poder mandar el token en un header */
  let stream = null, retry = 1000;
  async function listen(){
    if (stream) stream.abort();
    const ctrl = new AbortController(); stream = ctrl;
    try {
      const r = await fetch(`/api/rooms/${CODE}/events`, {headers: token ? {Authorization:"Bearer " + token} : {}, signal:ctrl.signal});
      if (!r.ok || !r.body) throw new Error("sin eventos");
      retry = 1000; await loadAll();
      const reader = r.body.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;){
        const {value, done} = await reader.read(); if (done) break;
        buf += dec.decode(value, {stream:true});
        let i; while ((i = buf.indexOf("\n\n")) >= 0){
          const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
          const line = chunk.split("\n").find(l => l.startsWith("data: "));
          if (!line) continue;
          const {path, data} = JSON.parse(line.slice(6));
          if (data === null) store.delete(path); else store.set(path, data);
          if (path === "__clock/offset") applyClock();
          notify();
        }
      }
    } catch(e){ if (ctrl.signal.aborted) return; }
    if (stream === ctrl){ setTimeout(listen, retry); retry = Math.min(retry * 2, 15000); }
  }

  const clone = x => x == null ? x : JSON.parse(JSON.stringify(x));
  const snapDoc = p => ({id:p.split("/").pop(), exists:store.has(p), data:() => clone(store.get(p)), metadata:{fromCache:false, hasPendingWrites:false}});
  async function write(op, path, data){
    const j = await api("/write", {method:"POST", body:{op, path, data}});
    if (j.data === null) store.delete(path); else store.set(path, j.data);
    notify();
  }
  const rid = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, "0")).join("");
  function docRef(p){ return {
    id:p.split("/").pop(), path:p,
    get: async () => snapDoc(p),
    set: d => write("set", p, d), update: d => write("update", p, d), delete: () => write("delete", p),
    onSnapshot(next){ let last; const f = () => { const s = JSON.stringify(store.get(p) ?? null); if (s !== last){ last = s; next(snapDoc(p)); } }; subs.push(f); setTimeout(f, 0); return () => { subs = subs.filter(x => x !== f); }; }
  }; }
  function colRef(c){ const depth = c.split("/").length + 1; return {
    path:c, doc: id => docRef(c + "/" + (id || rid())),
    onSnapshot(next){ let last; const f = () => { const keys = [...store.keys()].filter(k => k.startsWith(c + "/") && k.split("/").length === depth).sort(); const s = JSON.stringify(keys.map(k => [k, store.get(k)])); if (s !== last){ last = s; const docs = keys.map(snapDoc); next({docs, size:docs.length, empty:!docs.length, metadata:{fromCache:false}}); } }; subs.push(f); setTimeout(f, 0); return () => { subs = subs.filter(x => x !== f); }; }
  }; }
  const db = {doc:docRef, collection:colRef};
  const meView = () => me ? {id:me.uid, name:me.name, email:"", avatarUrl:"", canEdit:me.isOwner, isOwner:me.isOwner} : null;
  const user = {
    me: async () => meView(),
    can: async () => !!me,
    profiles: async ids => { try { names = await api("/names"); } catch {} return Object.fromEntries(ids.map(i => [i, {name:names[i] || "", avatarUrl:""}])); }
  };

  let ready = null;
  async function boot(){
    if (!CODE) throw Object.assign(new Error("Falta el código de la sala."), {status:404});
    await api(""); // 404 si la sala no existe
    if (token){ try { me = await api("/me"); } catch(e){ if (e.status === 401){ token = null; ls.del(KEY); } else throw e; } }
    if (me && me.clock){ clockOn = true; window.Date = FakeDate; }
    listen();
  }

  return {
    code: CODE,
    ready(){ return ready || (ready = boot()); },
    use: async name => { await Backend.ready(); return name === "db" ? db : name === "user" ? user : null; },
    /* Anotarse: crea la sesión de esta persona en la sala */
    async join(name){
      const j = await api("/join", {method:"POST", body:{name}});
      if (j.token){ token = j.token; ls.set(KEY, token); }
      me = await api("/me");
      if (me.clock && !clockOn){ clockOn = true; window.Date = FakeDate; }
      listen();
      return meView();
    },
    async rename(name){ await api("/me", {method:"POST", body:{name}}); if (me) me.name = name; },
    personalLink: () => token ? `${location.origin}/s/${CODE}#k=${token}` : "",
    shareLink: () => `${location.origin}/s/${CODE}`,
    setClock: async ms => write("set", "__clock/offset", {ms})
  };
})();
window.Backend = Backend;
