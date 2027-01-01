(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const plata = (n) => "$ " + Number(n).toLocaleString("es-AR", { maximumFractionDigits: 0 });
  const hora = (iso) => new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const minutosDesde = (iso) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));

  const CLAVE_TOKEN = "pueyrredonAdminToken";
  const TITULO = "Pedidos · La Pueyrredón";
  const DEMORA_MIN = 5; // minutos sin adicionar para marcar un pedido como demorado

  let token = localStorage.getItem(CLAVE_TOKEN);
  let fuente = null;
  let pedidos = [];
  let pedidosActivos = true;
  let conocidos = null;
  const recien = new Set();
  let pip = null;

  // ---------- API ----------
  async function api(method, url, body) {
    const r = await fetch(url, {
      method,
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await r.json(); } catch {}
    if (!r.ok) { const e = new Error(data.error || "Error " + r.status); e.status = r.status; throw e; }
    return data;
  }

  let toastTimer;
  function toast(msg, error) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.toggle("toast--error", !!error);
    t.classList.add("toast--visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("toast--visible"), error ? 5000 : 2500);
  }

  // ---------- Ingreso ----------
  function mostrarLogin(aviso) {
    fuente?.close();
    fuente = null;
    $("vista-panel").hidden = true;
    $("vista-login").hidden = false;
    $("login-aviso").hidden = !aviso;
    $("login-aviso").textContent = aviso || "";
    $("login-error").textContent = "";
    $("login-pass").value = "";
    setTimeout(() => $("login-pass").focus(), 50);
  }
  function mostrarPanel() {
    $("vista-login").hidden = true;
    $("vista-panel").hidden = false;
    conectar();
  }

  $("form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("login-btn").disabled = true;
    $("login-error").textContent = "";
    try {
      const { token: t } = await api("POST", "/api/login", { password: $("login-pass").value });
      token = t;
      localStorage.setItem(CLAVE_TOKEN, t);
      mostrarPanel();
    } catch (err) {
      $("login-error").textContent = err.status === 401 ? "Contraseña incorrecta." : err.message;
    } finally {
      $("login-btn").disabled = false;
    }
  });

  $("btn-salir").addEventListener("click", async () => {
    if (!confirm("¿Salir de la pantalla de pedidos? Dejarás de recibir avisos.")) return;
    try { await api("POST", "/api/logout"); } catch {}
    token = null;
    localStorage.removeItem(CLAVE_TOKEN);
    pip?.close();
    mostrarLogin();
  });

  // ---------- Conexión en tiempo real ----------
  function estadoConexion(clase, texto) {
    const el = $("conexion");
    el.className = "conexion" + (clase ? " conexion--" + clase : "");
    el.textContent = texto;
  }

  let reintento;
  function conectar() {
    clearTimeout(reintento);
    fuente?.close();
    estadoConexion("", "Conectando…");
    fuente = new EventSource("/api/pedidos/stream?token=" + encodeURIComponent(token));
    fuente.addEventListener("pedidos", (e) => {
      estadoConexion("ok", "Conectado");
      recibir(JSON.parse(e.data));
    });
    const estaFuente = fuente;
    fuente.onerror = async () => {
      estadoConexion("mal", "Reconectando…");
      // Mientras el servidor se actualiza, el hosting responde con error y el navegador deja de reintentar solo.
      if (estaFuente.readyState === EventSource.CLOSED) {
        clearTimeout(reintento);
        reintento = setTimeout(() => { if (fuente === estaFuente && token) conectar(); }, 3000);
      }
      try {
        await api("GET", "/api/sesion");
      } catch (err) {
        if (err.status === 401) {
          token = null;
          localStorage.removeItem(CLAVE_TOKEN);
          mostrarLogin("Tu sesión venció. Entrá de nuevo para seguir recibiendo pedidos.");
        }
      }
    };
  }

  let arranque = null;
  function recibir(data) {
    // Si el servidor se reinició o actualizó, recargar para usar la versión nueva de esta pantalla
    if (arranque && data.arranque && data.arranque !== arranque) { location.reload(); return; }
    arranque = data.arranque;
    pedidos = data.pedidos;
    pedidosActivos = data.pedidosActivos;
    const nuevos = pedidos.filter((p) => p.estado === "nuevo").map((p) => p.id);
    if (conocidos) {
      const llegaron = nuevos.filter((id) => !conocidos.has(id));
      if (llegaron.length) {
        llegaron.forEach((id) => recien.add(id));
        sonar();
        ultimoAviso = Date.now();
        setTimeout(() => { llegaron.forEach((id) => recien.delete(id)); pintar(); }, 4000);
      }
    }
    conocidos = new Set(pedidos.map((p) => p.id));
    pintar();
  }

  // ---------- Sonido ----------
  let audio = null;
  let sonidoOn = false;
  let ultimoAviso = 0;

  function sonar() {
    if (!sonidoOn || !audio) return;
    const t = audio.currentTime;
    [[880, 0], [1318.5, 0.18], [1760, 0.36]].forEach(([f, d]) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.35, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.6);
      o.connect(g).connect(audio.destination);
      o.start(t + d);
      o.stop(t + d + 0.65);
    });
  }

  $("btn-sonido").addEventListener("click", async () => {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    await audio.resume();
    sonidoOn = !sonidoOn;
    const b = $("btn-sonido");
    b.classList.toggle("chip--destacado", !sonidoOn);
    b.classList.toggle("chip--on", sonidoOn);
    b.textContent = sonidoOn ? "Sonido activado" : "Activar sonido";
    if (sonidoOn) sonar();
  });

  // ---------- Dibujar ----------
  // Llamar al mozo o pedir la cuenta: no tiene productos ni hay nada que adicionar
  const AVISOS = { mozo: "Llama al mozo", cuenta: "Pide la cuenta" };
  function tarjeta(p) {
    const aviso = AVISOS[p.tipo];
    const abierto = p.estado === "nuevo";
    const min = minutosDesde(p.creado);
    const clases = ["tarjeta", "tarjeta--" + p.estado];
    if (aviso) clases.push("tarjeta--aviso");
    if (recien.has(p.id)) clases.push("tarjeta--recien");
    if (abierto && min >= DEMORA_MIN) clases.push("tarjeta--demorado");
    const deshacer = `<button type="button" class="tarjeta__link" data-accion="estado" data-id="${p.id}" data-estado="nuevo">Deshacer</button>`;
    const boton = {
      nuevo: `<button type="button" class="tarjeta__btn" data-accion="estado" data-id="${p.id}" data-estado="cargado">${aviso ? "Listo, ya le avisé al mozo" : "Listo, ya lo adicioné"}</button>
              <button type="button" class="tarjeta__link" data-accion="estado" data-id="${p.id}" data-estado="cancelado">${aviso ? "Descartar aviso" : "Cancelar pedido"}</button>`,
      cargado: `<div class="tarjeta__pie"><span class="tarjeta__etiqueta tarjeta__etiqueta--ok">${aviso ? "Avisado" : "Adicionado"} ${hora(p.actualizado)}</span>${deshacer}</div>`,
      cancelado: `<div class="tarjeta__pie"><span class="tarjeta__etiqueta">Cancelado</span>${deshacer}</div>`,
    }[p.estado] || "";
    return `
      <article class="${clases.join(" ")}">
        <div class="tarjeta__cab">
          <h3 class="tarjeta__mesa">Mesa ${esc(p.mesa)}${p.zona ? `<span class="tarjeta__zona">${esc(p.zona)}</span>` : ""}</h3>
          <span class="tarjeta__hora">${hora(p.creado)}${abierto ? `<br><span class="tarjeta__hace">${min < 1 ? "recién" : `hace ${min} min`}</span>` : ""}</span>
        </div>
        ${aviso ? `<p class="tarjeta__aviso">${aviso}${p.pago ? `<span>Paga con ${esc(p.pago.toLowerCase())}</span>` : ""}</p>` : `
        <p class="tarjeta__num">Pedido #${p.numero}</p>
        <ul class="tarjeta__items">${p.items.map((i) => `<li><strong>${i.cantidad}×</strong> ${esc(i.nombre)}</li>`).join("")}</ul>
        ${p.nota ? `<p class="tarjeta__nota">${esc(p.nota)}</p>` : ""}
        <p class="tarjeta__total">Total ${plata(p.total)}</p>`}
        ${boton}
      </article>`;
  }

  function columnas() {
    const porFecha = (campo, desc) => (a, b) => (desc ? -1 : 1) * (Date.parse(a[campo]) - Date.parse(b[campo]));
    return {
      nuevo: pedidos.filter((p) => p.estado === "nuevo").sort(porFecha("creado")),
      cerrado: pedidos.filter((p) => p.estado === "cargado" || p.estado === "cancelado").sort(porFecha("actualizado", true)),
    };
  }

  function pintar() {
    const col = columnas();
    const vacio = { nuevo: "No hay nada para atender.", cerrado: "Todavía no atendiste nada hoy." };
    const titulos = { nuevo: "Para atender", cerrado: "Ya atendidos" };
    for (const k of Object.keys(col)) {
      $("t-" + k).textContent = `${titulos[k]} (${col[k].length})`;
      $("l-" + k).innerHTML = col[k].length ? col[k].map(tarjeta).join("") : `<p class="vacia">${vacio[k]}</p>`;
    }
    const n = col.nuevo.length;
    const res = $("resumen");
    res.textContent = n === 0 ? "Nada para atender" : `${n} para atender`;
    res.classList.toggle("resumen-barra--alerta", n > 0);
    $("aviso-off").hidden = pedidosActivos;
    document.title = n ? `(${n}) Para atender · La Pueyrredón` : TITULO;
    pintarPip(col);
  }

  // ---------- Botones de las tarjetas ----------
  async function alHacerClick(e) {
    const b = e.target.closest('[data-accion="estado"]');
    if (!b) return;
    const ventana = b.ownerDocument.defaultView;
    if (b.dataset.estado === "cancelado" && !ventana.confirm("¿Cancelarlo? El cliente lo va a ver como cancelado.")) return;
    b.disabled = true;
    try {
      await api("PATCH", "/api/pedidos/" + b.dataset.id, { estado: b.dataset.estado });
    } catch (err) {
      b.disabled = false;
      if (err.status === 401) mostrarLogin("Tu sesión venció. Entrá de nuevo.");
      else toast(err.message, true);
    }
  }
  document.querySelector(".columnas").addEventListener("click", alHacerClick);

  // ---------- Ventana flotante (Document Picture-in-Picture) ----------
  $("btn-pip").addEventListener("click", async () => {
    if (pip) { pip.focus?.(); return; }
    if (!("documentPictureInPicture" in window)) {
      toast("Tu navegador no tiene ventana flotante. Usá Google Chrome o Microsoft Edge actualizados.", true);
      return;
    }
    try {
      pip = await window.documentPictureInPicture.requestWindow({ width: 340, height: 520 });
    } catch (err) {
      toast("No se pudo abrir la ventana flotante.", true);
      return;
    }
    for (const hoja of document.styleSheets) {
      try {
        const css = [...hoja.cssRules].map((r) => r.cssText).join("\n");
        const st = pip.document.createElement("style");
        st.textContent = css;
        pip.document.head.appendChild(st);
      } catch {
        const l = pip.document.createElement("link");
        l.rel = "stylesheet";
        l.href = hoja.href;
        pip.document.head.appendChild(l);
      }
    }
    pip.document.title = "Pedidos";
    pip.document.body.className = "pip";
    pip.document.body.innerHTML = `<div class="pip__cab"><h1 class="pip__titulo">Pedidos</h1><span class="pip__cuenta" id="pip-cuenta"></span></div><div class="pip__lista" id="pip-lista"></div>`;
    pip.document.body.addEventListener("click", alHacerClick);
    pip.addEventListener("pagehide", () => {
      pip = null;
      $("btn-pip").textContent = "Ventana flotante";
    });
    $("btn-pip").textContent = "Ventana flotante abierta";
    pintar();
  });

  function pintarPip(col) {
    if (!pip) return;
    const d = pip.document;
    const n = col.nuevo.length;
    d.body.classList.toggle("pip--alerta", n > 0);
    d.getElementById("pip-cuenta").textContent = n ? `${n} para atender` : "Al día";
    d.getElementById("pip-lista").innerHTML = n ? col.nuevo.map(tarjeta).join("") : `<p class="vacia">No hay nada para atender.</p>`;
  }

  // ---------- Reloj: minutos transcurridos y recordatorio ----------
  setInterval(() => {
    if ($("vista-panel").hidden) return;
    pintar();
    const hayEsperando = pedidos.some((p) => p.estado === "nuevo" && minutosDesde(p.creado) >= 1);
    if (hayEsperando && Date.now() - ultimoAviso > 45e3) { sonar(); ultimoAviso = Date.now(); }
  }, 20e3);

  // ---------- Inicio ----------
  (async () => {
    if (!token) return mostrarLogin();
    try {
      await api("GET", "/api/sesion");
      mostrarPanel();
    } catch (err) {
      if (err.status === 401) { localStorage.removeItem(CLAVE_TOKEN); token = null; mostrarLogin(); }
      else mostrarLogin("No se pudo conectar con el servidor. ¿Está encendido?");
    }
  })();
})();
