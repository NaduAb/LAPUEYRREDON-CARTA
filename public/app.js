const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plata = (n) => "$ " + Number(n).toLocaleString("es-AR", { maximumFractionDigits: 0 });
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const params = new URLSearchParams(location.search);
const nombreMesa = (m) => `Mesa ${m.mesa ?? m.numero}${m.zona ? " · " + m.zona : ""}`;

// ---------- Mesa desde el QR: /?m=CODIGO ----------
// El código se guarda solo en esta pestaña, por unas horas, y se saca de la dirección:
// así quien comparte el enlace de la carta no comparte el permiso para pedir en su mesa.
const K_QR = "pueyQR";
const HORAS_QR = 6;
function codigoQR() {
  const nuevo = params.get("m");
  if (nuevo) {
    sessionStorage.setItem(K_QR, JSON.stringify({ codigo: nuevo, hora: Date.now() }));
    history.replaceState(null, "", location.pathname + location.hash);
    return nuevo;
  }
  try {
    const g = JSON.parse(sessionStorage.getItem(K_QR));
    if (Date.now() - g.hora < HORAS_QR * 3600e3) return g.codigo;
  } catch {}
  return null;
}
async function buscarMesa() {
  const codigo = codigoQR();
  if (!codigo) return null;
  const r = await fetch("/api/mesa/" + encodeURIComponent(codigo), { cache: "no-store" });
  if (r.status === 404) {
    sessionStorage.removeItem(K_QR);
    return { invalido: true };
  }
  if (!r.ok) throw new Error("HTTP " + r.status);
  return { codigo, ...(await r.json()) };
}
const buscarCarta = async () => {
  const r = await fetch("/api/carta", { cache: "no-store" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
};

Promise.all([buscarCarta(), buscarMesa()])
  .then(([data, mesa]) => {
    data.mesa = mesa && !mesa.invalido ? mesa : null;
    data.qrInvalido = Boolean(mesa?.invalido);
    data.pedidosActivos = data.pedidosActivos && Boolean(data.mesa); // sin QR de mesa, la carta es solo para mirar
    armarCarta(data);
    Pedido.iniciar(data);
  })
  .catch((e) => {
    console.error(e);
    $("carta").innerHTML =
      '<p class="wrap" style="padding:40px 20px;font-size:18px">No pudimos cargar la carta. Probá recargar la página.</p>';
  });

// =====================================================================
//  CARTA
// =====================================================================
function armarCarta({ bar, grupos, pedidosActivos, mesa, qrInvalido }) {
  const ICONOS = window.ICONOS;

  // ---------- Encabezado: ondas y copa ----------
  $("ondas").innerHTML = Array.from({ length: 9 }, (_, i) => {
    const y = 20 + i * 46;
    return `<path d="M-10 ${y}C80 ${y - 46} 150 ${y + 44} 250 ${y - 6}S380 ${y - 46} 460 ${y - 18}" fill="none" stroke="#78D2BA" stroke-width="2" vector-effect="non-scaling-stroke" opacity="0.75"></path>`;
  }).join("");

  const S = ICONOS.S;
  const estrella = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -10Q1.2 -1.2 10 0Q1.2 1.2 0 10Q-1.2 1.2 -10 0Q-1.2 -1.2 0 -10Z" fill="#F6EABA"></path>`;
  const asterisco = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -10V10M-10 0H10M-6 -6L6 6M-6 6L6 -6" stroke="#F6EABA" stroke-width="1.6" stroke-linecap="round"></path>`;

  $("copa").innerHTML =
    estrella(30, 26, 1.3) + asterisco(128, 250, 1) + estrella(20, 236, 0.7) +
    `<g transform="rotate(12 80 130)">${ICONOS.rodaja(112, 52, 27, 20.5, 19.4, "#78D2BA")}
    <path d="M32 50H122C134 122 112 160 77 160C42 160 20 122 32 50Z" fill="#fff" ${S}></path>
    <path d="M27 92C50 78 92 104 127 89C128 130 108 152 77 152C46 152 26 130 27 92Z" fill="#78D2BA" ${S}></path>
    <rect x="50" y="98" width="24" height="24" fill="#F6EABA" ${S} transform="rotate(16 62 110)"></rect>
    <rect x="78" y="112" width="22" height="22" fill="#F6EABA" ${S} transform="rotate(-14 89 123)"></rect>
    <path d="M36 100C37 118 43 130 52 138" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"></path>
    <path d="M77 160V222" stroke="#803C44" stroke-width="7"></path><path d="M77 160V222" stroke="#fff" stroke-width="3.5"></path>
    <path d="M44 230Q77 210 110 230Z" fill="#fff" ${S}></path></g>`;

  // ---------- Links ----------
  $("link-wa").href = "https://wa.me/" + bar.whatsapp;
  $("link-ig").href = "https://www.instagram.com/" + bar.instagram;
  $("link-mapa").href = bar.mapa;

  // ---------- Mesa ----------
  if (mesa || qrInvalido) {
    $("mesa").textContent = mesa ? nombreMesa(mesa) : "Este QR ya no funciona. Pedile a un mozo.";
    $("mesa").hidden = false;
  }

  // ---------- Secciones ----------
  const destellos = (verde) =>
    `<svg class="cabecera__destellos" aria-hidden="true" viewBox="0 0 40 108">${
      verde ? estrella(14, 24, 0.9) + asterisco(28, 84, 0.5) : asterisco(16, 26, 0.8) + estrella(26, 86, 0.6)
    }</svg>`;

  let n = 0;
  const todas = [];
  $("carta").innerHTML = grupos
    .map((g) => {
      const secciones = g.categorias
        .map((c) => ({ ...c, items: c.items.filter((i) => i.disponible !== false) }))
        .filter((c) => c.items.length)
        .map((c) => {
          const verde = n++ % 2 === 0;
          const ico = ICONOS[c.id];
          todas.push(c);
          return `
      <section class="categoria" id="${esc(c.id)}">
        <div class="cabecera ${verde ? "cabecera--verde" : "cabecera--rojo"}">
          <div class="wrap cabecera__inner">
            <h3 class="cabecera__titulo${c.tituloChico ? " cabecera__titulo--chico" : ""}">${esc(c.nombre)}</h3>
            ${ico ? `<div class="cabecera__dibujo">${ico.destellos ? destellos(verde) : ""}<svg class="cabecera__icono" aria-hidden="true" viewBox="0 0 120 120">${ico.svg}</svg></div>` : ""}
          </div>
        </div>
        <div class="wrap items">
          ${c.items.map((i) => itemHTML(i, c, pedidosActivos)).join("")}
        </div>
      </section>`;
        })
        .join("");
      return `<div class="grupo" id="${esc(g.id)}"><div class="wrap"><h2 class="grupo__titulo">${esc(g.nombre)}</h2></div>${secciones}</div>`;
    })
    .join("");

  // ---------- Navegación ----------
  $("tabs").innerHTML = todas.map((c) => `<a href="#${esc(c.id)}" data-id="${esc(c.id)}">${esc(c.nombre)}</a>`).join("");
  const tabs = [...document.querySelectorAll("#tabs a")];
  const nav = $("tabs");
  const obs = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        tabs.forEach((t) => {
          const on = t.dataset.id === e.target.id;
          t.classList.toggle("activa", on);
          if (on) nav.scrollTo({ left: t.offsetLeft - nav.clientWidth / 2 + t.clientWidth / 2, behavior: "smooth" });
        });
      });
    },
    { rootMargin: "-35% 0px -60% 0px" }
  );
  document.querySelectorAll(".categoria").forEach((s) => obs.observe(s));
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
}

function itemHTML(i, c, pedible) {
  const id = i.id || c.id + "-" + slug(i.nombre);
  return `
    <div class="item${pedible ? " item--pedible" : ""}" data-id="${esc(id)}">
      <div class="item__cuerpo">
        <div class="item__fila">
          <h4 class="item__nombre">${esc(i.nombre)}</h4>
          <span class="item__puntos" aria-hidden="true"></span>
          <span class="item__precio">${plata(i.precio)}</span>
        </div>
        ${i.descripcion ? `<p class="item__desc">${esc(i.descripcion)}</p>` : ""}
      </div>
      ${pedible ? `<div class="item__ctrl" data-ctrl="${esc(id)}"></div>` : ""}
    </div>`;
}

// =====================================================================
//  PEDIDO DESDE LA MESA
// =====================================================================
const Pedido = (() => {
  const K_CARRITO = "pueyCarrito";
  const K_ACTUAL = "pueyPedido";
  const K_AVISOS = "pueyAvisos";
  const PAGOS = ["Efectivo", "Tarjeta", "Transferencia"];
  const FINALES = ["cargado", "cancelado"];
  const ESTADOS = {
    nuevo: { corto: "Enviado", titulo: "Pedido enviado", texto: (m) => `Ya le llegó a la caja para la ${m}. En un momento lo confirman.` },
    cargado: { corto: "Confirmado", titulo: "Pedido confirmado", texto: (m) => `Ya está cargado en la ${m}. Te lo llevamos enseguida.` },
    cancelado: { corto: "Cancelado", titulo: "Pedido cancelado", texto: () => "La caja no pudo tomar tu pedido. Consultale a un mozo." },
  };

  let activo = false;
  let mesa = null; // {codigo, numero, zona}
  const productos = new Map(); // id -> {id, nombre, precio}
  let carrito = new Map(); // id -> cantidad
  let actual = null; // {id, codigo, numero, mesa, estado}
  let vista = null; // null | "carrito" | "estado"
  let consultaTimer = null;
  let enviando = false;
  let avisos = {}; // mozo / cuenta -> {id, codigo, estado, pago}
  let avisosTimer = null;
  let ultimoFoco = null;

  const leer = (k) => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } };
  const guardarCarrito = () => sessionStorage.setItem(K_CARRITO, JSON.stringify([...carrito]));
  const guardarActual = () => (actual ? sessionStorage.setItem(K_ACTUAL, JSON.stringify(actual)) : sessionStorage.removeItem(K_ACTUAL));
  const cantidadTotal = () => [...carrito.values()].reduce((a, b) => a + b, 0);
  const importeTotal = () => [...carrito].reduce((s, [id, q]) => s + (productos.get(id)?.precio || 0) * q, 0);

  function iniciar(data) {
    activo = !!data.pedidosActivos;
    mesa = data.mesa;
    data.grupos.forEach((g) => g.categorias.forEach((c) => c.items.forEach((i) => {
      if (i.disponible !== false && i.id) productos.set(i.id, { id: i.id, nombre: i.nombre, precio: i.precio });
    })));
    carrito = new Map((leer(K_CARRITO) || []).filter(([id, q]) => productos.has(id) && q > 0));
    actual = leer(K_ACTUAL);
    if (!activo) carrito.clear();
    if (!activo && !actual) return;

    crearInterfaz();
    document.body.classList.add("con-pedido");
    document.querySelectorAll("[data-ctrl]").forEach((el) => pintarControl(el.dataset.ctrl));
    pintarBarra();
    if (actual && !FINALES.includes(actual.estado)) consultarEstado();
    avisos = Object.fromEntries(Object.entries(leer(K_AVISOS) || {}).filter(([, a]) => a.mesa === mesa?.codigo)); // si cambió de mesa, no valen
    consultarAvisos();
  }

  function crearInterfaz() {
    const barra = document.createElement("div");
    barra.className = "pedido-barra";
    barra.innerHTML = `<button type="button" class="pedido-barra__btn" id="pedido-btn"></button>${activo ? `<button type="button" class="pedido-barra__mozo" id="mozo-btn">Mozo<br>o cuenta</button>` : ""}`;
    document.body.appendChild(barra);

    const hoja = document.createElement("div");
    hoja.className = "hoja";
    hoja.id = "hoja";
    hoja.hidden = true;
    hoja.innerHTML = `
      <div class="hoja__panel" role="dialog" aria-modal="true" aria-labelledby="hoja-titulo">
        <div class="hoja__cab">
          <h2 class="hoja__titulo" id="hoja-titulo">Tu pedido</h2>
          <button type="button" class="hoja__cerrar" data-accion="cerrar" aria-label="Cerrar">×</button>
        </div>
        <div class="hoja__cuerpo" id="hoja-cuerpo"></div>
        <div class="hoja__pie" id="hoja-pie"></div>
      </div>`;
    document.body.appendChild(hoja);

    $("pedido-btn").addEventListener("click", () => {
      if (cantidadTotal()) abrir("carrito");
      else if (actual) abrir("estado");
    });
    $("mozo-btn")?.addEventListener("click", () => abrir("ayuda"));
    $("carta").addEventListener("click", (e) => {
      const b = e.target.closest("[data-accion]");
      if (b && (b.dataset.accion === "mas" || b.dataset.accion === "menos")) cambiar(b.dataset.id, b.dataset.accion === "mas" ? 1 : -1);
    });
    hoja.addEventListener("click", (e) => {
      if (e.target === hoja) return cerrar();
      const b = e.target.closest("[data-accion]");
      if (!b) return;
      const a = b.dataset.accion;
      if (a === "cerrar" || a === "seguir") cerrar();
      else if (a === "mas" || a === "menos") cambiar(b.dataset.id, a === "mas" ? 1 : -1);
      else if (a === "enviar") enviar();
      else if (a === "aviso") avisar(b.dataset.tipo, b.dataset.pago);
      else if (a === "otro") { actual = FINALES.includes(actual?.estado) ? null : actual; guardarActual(); cerrar(); pintarBarra(); }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && vista) cerrar(); });
  }

  // ---------- Carrito ----------
  function cambiar(id, d) {
    if (!productos.has(id) || !activo) return;
    const q = Math.max(0, Math.min(50, (carrito.get(id) || 0) + d));
    if (q) carrito.set(id, q); else carrito.delete(id);
    guardarCarrito();
    pintarControl(id);
    pintarBarra();
    if (vista === "carrito") pintarHoja();
  }

  function pintarControl(id) {
    const el = document.querySelector(`[data-ctrl="${CSS.escape(id)}"]`);
    if (!el) return;
    const q = carrito.get(id) || 0;
    const nombre = esc(productos.get(id)?.nombre || "");
    el.closest(".item").classList.toggle("item--en-pedido", q > 0);
    el.innerHTML = activo
      ? (q
        ? `<button type="button" class="ctrl ctrl--menos" data-accion="menos" data-id="${esc(id)}" aria-label="Quitar un ${nombre}">−</button>
           <span class="ctrl__q" aria-live="polite">${q}</span>`
        : "") +
        `<button type="button" class="ctrl ctrl--mas" data-accion="mas" data-id="${esc(id)}" aria-label="Agregar un ${nombre}">+</button>`
      : "";
  }

  function pintarBarra() {
    const btn = $("pedido-btn");
    if (!btn) return;
    const n = cantidadTotal();
    btn.className = "pedido-barra__btn";
    btn.disabled = false;
    btn.parentElement.hidden = false;
    if (n) {
      btn.innerHTML = `<span>Ver pedido (${n})</span><span>${plata(importeTotal())}</span>`;
    } else if (actual) {
      btn.classList.add("pedido-barra__btn--estado");
      btn.innerHTML = `<span>Pedido #${actual.numero} · Mesa ${esc(actual.mesa)}</span><span>${ESTADOS[actual.estado]?.corto || ""}</span>`;
    } else if (activo) {
      btn.classList.add("pedido-barra__btn--vacio");
      btn.disabled = true;
      btn.textContent = "Tocá + para sumar al pedido";
    } else {
      btn.parentElement.hidden = true;
    }
  }

  // ---------- Hoja (carrito / estado) ----------
  function abrir(v) {
    ultimoFoco = document.activeElement;
    vista = v;
    $("hoja").hidden = false;
    document.body.classList.add("sin-scroll");
    pintarHoja();
    setTimeout(() => $("hoja").querySelector(".hoja__cerrar").focus(), 30);
  }
  function cerrar() {
    vista = null;
    $("hoja").hidden = true;
    document.body.classList.remove("sin-scroll");
    ultimoFoco?.focus?.();
  }

  function pintarHoja() {
    const cuerpo = $("hoja-cuerpo");
    const pie = $("hoja-pie");
    if (vista === "ayuda") return pintarAyuda(cuerpo, pie);
    if (vista === "carrito") {
      $("hoja-titulo").textContent = "Tu pedido";
      const lineas = [...carrito].map(([id, q]) => ({ ...productos.get(id), q }));
      if (!lineas.length) {
        cuerpo.innerHTML = `<p class="hoja__vacio">Tu pedido está vacío. Tocá + en los productos de la carta para sumarlos.</p>`;
        pie.innerHTML = `<button type="button" class="btn-hoja btn-hoja--oscuro" data-accion="seguir">Volver a la carta</button>`;
        return;
      }
      const notaPrevia = $("pedido-nota")?.value ?? "";
      cuerpo.innerHTML = `
        ${lineas.map((l) => `
          <div class="linea">
            <div class="linea__info">
              <span class="linea__nombre">${esc(l.nombre)}</span>
              <span class="linea__sub">${plata(l.precio * l.q)}</span>
            </div>
            <div class="item__ctrl">
              <button type="button" class="ctrl ctrl--menos" data-accion="menos" data-id="${esc(l.id)}" aria-label="Quitar un ${esc(l.nombre)}">−</button>
              <span class="ctrl__q">${l.q}</span>
              <button type="button" class="ctrl ctrl--mas" data-accion="mas" data-id="${esc(l.id)}" aria-label="Agregar un ${esc(l.nombre)}">+</button>
            </div>
          </div>`).join("")}
        <div class="total"><span>Total</span><span>${plata(importeTotal())}</span></div>
        <div class="pedido-mesa">
          <p class="pedido-mesa__nombre">${esc(nombreMesa(mesa))}</p>
          <p class="pedido-mesa__ayuda">¿Te cambiaste de lugar? Escaneá el QR de tu mesa nueva.</p>
        </div>
        <div class="campo-nota">
          <label for="pedido-nota">¿Alguna aclaración?</label>
          <textarea id="pedido-nota" rows="2" maxlength="200" placeholder="Ej.: sin hielo">${esc(notaPrevia)}</textarea>
        </div>
        <p class="hoja__error" id="pedido-error" role="alert"></p>`;
      pie.innerHTML = `
        <button type="button" class="btn-hoja btn-hoja--enviar" data-accion="enviar" id="btn-enviar">Enviar pedido · ${plata(importeTotal())}</button>
        <button type="button" class="btn-hoja btn-hoja--texto" data-accion="seguir">Seguir eligiendo</button>`;
    } else if (vista === "estado" && actual) {
      const e = ESTADOS[actual.estado] || ESTADOS.nuevo;
      const paso = { nuevo: 0, cargado: 1 }[actual.estado];
      $("hoja-titulo").textContent = nombreMesa(actual);
      cuerpo.innerHTML = `
        <div class="estado" aria-live="polite">
          <svg aria-hidden="true" viewBox="0 0 120 120">${window.ICONOS.cervezas.svg}</svg>
          <p class="estado__numero">Pedido #${actual.numero}</p>
          <h3 class="estado__titulo">${e.titulo}</h3>
          <p class="estado__texto">${e.texto(esc(nombreMesa(actual)))}</p>
          ${paso !== undefined ? `<ol class="pasos">${["Enviado", "Confirmado"].map((t, i) => `<li class="${i <= paso ? "hecho" : ""}">${t}</li>`).join("")}</ol>` : ""}
        </div>`;
      pie.innerHTML = `<button type="button" class="btn-hoja btn-hoja--oscuro" data-accion="otro">${FINALES.includes(actual.estado) ? "Pedir algo más" : "Volver a la carta"}</button>`;
    }
  }

  // ---------- Llamar al mozo / pedir la cuenta ----------
  function pintarAyuda(cuerpo, pie) {
    $("hoja-titulo").textContent = nombreMesa(mesa);
    const bloque = (tipo, titulo, botones) => {
      const a = avisos[tipo];
      const texto = a && {
        nuevo: tipo === "mozo" ? "Avisado. Enseguida se acercan a tu mesa." : `Cuenta pedida (${a.pago}). Enseguida te la llevan.`,
        cargado: "La caja ya le avisó al mozo. Está en camino.",
        cancelado: "No pudimos tomar el aviso. Probá de nuevo o acercate a la caja.",
      }[a.estado];
      return `
        <section class="ayuda">
          <h3 class="ayuda__titulo">${titulo}</h3>
          ${texto ? `<p class="ayuda__estado" role="status">${esc(texto)}</p>` : ""}
          ${a?.estado === "nuevo" ? "" : botones}
        </section>`;
    };
    const boton = (tipo, txt, pago = "") =>
      `<button type="button" class="btn-hoja btn-hoja--oscuro" data-accion="aviso" data-tipo="${tipo}" data-pago="${pago}">${txt}</button>`;
    cuerpo.innerHTML =
      bloque("mozo", "¿Necesitás un mozo?", boton("mozo", "Llamar al mozo")) +
      bloque("cuenta", "¿Querés la cuenta?", `
        ${cantidadTotal() ? `<p class="ayuda__nota">Ojo: tenés productos elegidos sin enviar.</p>` : ""}
        <p class="ayuda__nota">Decinos cómo vas a pagar y la pedimos.</p>
        <div class="ayuda__pagos">${PAGOS.map((p) => boton("cuenta", p, p)).join("")}</div>`) +
      `<p class="hoja__error" id="aviso-error" role="alert"></p>`;
    pie.innerHTML = `<button type="button" class="btn-hoja btn-hoja--texto" data-accion="seguir">Volver a la carta</button>`;
  }

  async function avisar(tipo, pago) {
    if (enviando) return;
    enviando = true;
    document.querySelectorAll('[data-accion="aviso"]').forEach((b) => (b.disabled = true));
    let error = "";
    try {
      const r = await fetch("/api/avisos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo: mesa.codigo, tipo, pago }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo avisar. Probá de nuevo.");
      avisos[tipo] = { ...d, pago, mesa: mesa.codigo };
      sessionStorage.setItem(K_AVISOS, JSON.stringify(avisos));
      consultarAvisos();
    } catch (e) {
      error = e.message === "Failed to fetch" ? "No hay conexión. Revisá internet e intentá de nuevo." : e.message;
    } finally {
      enviando = false;
    }
    if (vista === "ayuda") { pintarHoja(); $("aviso-error").textContent = error; }
  }

  function consultarAvisos() {
    clearTimeout(avisosTimer);
    const abiertos = Object.entries(avisos).filter(([, a]) => a.estado === "nuevo");
    if (!abiertos.length) return;
    avisosTimer = setTimeout(async () => {
      let cambio = false;
      for (const [tipo, a] of abiertos) {
        try {
          const r = await fetch(`/api/pedidos/${a.id}?c=${a.codigo}`, { cache: "no-store" });
          if (r.status === 404) { delete avisos[tipo]; cambio = true; continue; }
          const d = await r.json();
          if (d.estado && d.estado !== a.estado) { a.estado = d.estado; cambio = true; }
        } catch {}
      }
      if (cambio) {
        sessionStorage.setItem(K_AVISOS, JSON.stringify(avisos));
        if (vista === "ayuda" && !enviando) pintarHoja();
      }
      consultarAvisos();
    }, 5000);
  }

  // ---------- Enviar ----------
  async function enviar() {
    if (enviando) return;
    const error = $("pedido-error");
    error.textContent = "";
    enviando = true;
    const btn = $("btn-enviar");
    btn.disabled = true;
    btn.textContent = "Enviando…";
    try {
      const r = await fetch("/api/pedidos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigo: mesa.codigo,
          nota: $("pedido-nota").value,
          items: [...carrito].map(([id, cantidad]) => ({ id, cantidad })),
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (r.status === 403) { activo = false; document.querySelectorAll("[data-ctrl]").forEach((el) => pintarControl(el.dataset.ctrl)); }
        throw new Error(data.error || "No se pudo enviar el pedido.");
      }
      actual = { id: data.id, codigo: data.codigo, numero: data.numero, mesa: data.mesa, zona: data.zona, estado: data.estado };
      guardarActual();
      carrito.clear();
      guardarCarrito();
      document.querySelectorAll("[data-ctrl]").forEach((el) => pintarControl(el.dataset.ctrl));
      pintarBarra();
      vista = "estado";
      pintarHoja();
      consultarEstado();
    } catch (e) {
      error.textContent = e.message === "Failed to fetch" ? "No hay conexión. Revisá internet e intentá de nuevo." : e.message;
      btn.disabled = false;
      btn.textContent = `Enviar pedido · ${plata(importeTotal())}`;
    } finally {
      enviando = false;
    }
  }

  // ---------- Seguimiento del estado ----------
  function consultarEstado() {
    clearTimeout(consultaTimer);
    if (!actual || FINALES.includes(actual.estado)) return;
    consultaTimer = setTimeout(async () => {
      try {
        const r = await fetch(`/api/pedidos/${actual.id}?c=${actual.codigo}`, { cache: "no-store" });
        if (r.status === 404) { actual = null; guardarActual(); pintarBarra(); if (vista === "estado") cerrar(); return; }
        const d = await r.json();
        if (d.estado && d.estado !== actual.estado) {
          actual.estado = d.estado;
          guardarActual();
          pintarBarra();
          if (vista === "estado") pintarHoja();
        }
      } catch {}
      consultarEstado();
    }, 5000);
  }

  return { iniciar };
})();
