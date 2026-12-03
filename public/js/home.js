/* Portada: armar un árbol nuevo o entrar a uno con su código */
(() => {
  const $ = id => document.getElementById(id);
  const PREFIX = "amigo-invisible:";

  /* Luces de la guirnalda, como en la sala */
  const bulbs = $("bulbs"), colors = ["--lime","--sky","--violet","--mint","--sun","--blue","--coral"];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, n = Math.max(9, Math.min(24, Math.round(innerWidth / 62)));
  for (let i = 0; i < n; i++){
    const b = document.createElement("span"); b.className = "bulb"; b.style.setProperty("--c", `var(${colors[i % colors.length]})`);
    b.style.setProperty("--y", (8 + Math.round(10 * Math.abs(Math.sin((i + .5) / n * Math.PI * 8)))) + "px");
    if (!reduced) b.style.animation = `twinkle ${1.2 + (i % 3) * .3}s steps(2,end) ${(i % 4) * .3}s infinite`;
    bulbs.append(b);
  }

  const save = (code, token) => { try { localStorage.setItem(PREFIX + code, token); } catch {} };
  const mine = () => { try { return Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).map(k => k.slice(PREFIX.length)).filter(c => /^[A-Z0-9]{4,12}$/.test(c)); } catch { return []; } };

  $("createBtn").onclick = async () => {
    const btn = $("createBtn"), st = $("createStatus");
    btn.disabled = true; st.textContent = "Armando el árbol…";
    try {
      const r = await fetch("/api/rooms", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({name:$("ownerName").value})});
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "No se pudo crear.");
      save(j.code, j.token);
      location.href = `/s/${j.code}#admin`;
    } catch(e){ st.textContent = e.message || "No se pudo crear. Probá de nuevo."; btn.disabled = false; }
  };

  $("joinForm").onsubmit = async e => {
    e.preventDefault();
    const st = $("joinStatus"), raw = $("joinCode").value.trim();
    const code = (raw.match(/\/s\/([A-Za-z0-9]{4,12})/) || [, raw])[1].toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length < 4){ st.textContent = "Escribí el código que te pasaron (o pegá el link)."; return; }
    st.textContent = "Buscando…";
    const r = await fetch(`/api/rooms/${code}`);
    if (!r.ok){ st.textContent = "No encontramos esa sala. Revisá el código."; return; }
    location.href = `/s/${code}`;
  };

  /* Salas guardadas en este navegador; las que ya no existen en el servidor se olvidan */
  (async () => {
    const codes = [];
    for (const c of mine()){
      try { const r = await fetch(`/api/rooms/${c}`); if (r.status === 404){ try { localStorage.removeItem(PREFIX + c); } catch {} continue; } } catch {}
      codes.push(c);
    }
    if (!codes.length) return;
    $("mine").hidden = false;
    $("mineList").replaceChildren(...codes.map(c => {
      const li = document.createElement("li"), a = document.createElement("a"), b = document.createElement("span"), s = document.createElement("small");
      a.href = `/s/${c}`; b.textContent = c; s.textContent = "entrar"; a.append(b, s); li.append(a); return li;
    }));
  })();
})();
