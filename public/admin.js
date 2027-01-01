(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const normal = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  const CLAVE_TOKEN = "pueyrredonAdminToken";
  let token = localStorage.getItem(CLAVE_TOKEN);
  let estado = null; // { version, grupos }
  let original = "";
  let filtro = "";
  let guardarAlEntrar = false;
  let nuevoPendiente = null;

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
    if (!r.ok) {
      const e = new Error(data.error || "Error " + r.status);
      e.status = r.status;
      throw e;
    }
    return data;
  }

  // ---------- Vistas ----------
  function mostrarLogin(aviso) {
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
  function banner(msg) {
    $("banner").hidden = !msg;
    $("banner").innerHTML = msg || "";
  }

  // ---------- Inicio ----------
  async function iniciar() {
    if (!token) return mostrarLogin();
    try {
      await api("GET", "/api/sesion");
      await cargar();
      mostrarPanel();
    } catch (e) {
      if (e.status === 401) { token = null; localStorage.removeItem(CLAVE_TOKEN); mostrarLogin(); }
      else { mostrarLogin("No se pudo conectar con el servidor. ¿Está encendido?"); }
    }
  }

  async function cargar() {
    const data = await api("GET", "/api/carta");
    estado = { version: data.version, grupos: data.grupos };
    original = JSON.stringify(estado.grupos);
    banner("");
    render();
    actualizarBarra();
    pintarAjustePedidos(data.pedidosActivos);
    pintarCopias();
    cargarMesas();
  }

  // ---------- Pedidos desde la mesa (activar / desactivar) ----------
  function pintarAjustePedidos(on) {
    $("toggle-pedidos").checked = on;
    $("toggle-pedidos-txt").textContent = on ? "Activados" : "Desactivados";
    $("pedidos-ayuda").textContent = on
      ? "Pueden pedir solo quienes escanean el QR de una mesa. El pedido llega a la pantalla de la caja."
      : "La carta se ve normal, pero sin botones para pedir.";
  }

  $("toggle-pedidos").addEventListener("change", async (e) => {
    const on = e.target.checked;
    e.target.disabled = true;
    try {
      const res = await api("PUT", "/api/ajustes", { pedidosActivos: on });
      pintarAjustePedidos(res.pedidosActivos);
      toast(on ? "Pedidos desde la mesa activados." : "Pedidos desde la mesa desactivados.");
    } catch (err) {
      pintarAjustePedidos(!on);
      if (err.status === 401) mostrarLogin("Tu sesión venció. Entrá de nuevo.");
      else toast(err.message || "No se pudo cambiar.", true);
    } finally {
      e.target.disabled = false;
    }
  });

  // ---------- Mesas y QR ----------
  let mesas = [];
  const nombreMesa = (m) => `Mesa ${m.numero}${m.zona ? " · " + m.zona : ""}`;
  const errorPanel = (e) => {
    if (e.status === 401) mostrarLogin("Tu sesión venció. Entrá de nuevo.");
    else toast(e.message || "No se pudo completar.", true);
  };
  const bajarArchivo = (blob, nombre) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };

  async function cargarMesas() {
    try {
      const r = await api("GET", "/api/mesas");
      if (!$("url-qr").value) $("url-qr").value = r.urlQR || location.origin;
      pintarMesas(r.mesas);
    } catch (e) { errorPanel(e); }
  }
  function pintarMesas(nuevas) {
    mesas = nuevas;
    const zonas = [...new Set(mesas.map((m) => m.zona))];
    $("mesas-resumen").textContent = mesas.length
      ? `${mesas.length} ${mesas.length === 1 ? "mesa cargada" : "mesas cargadas"}`
      : "Todavía no hay mesas: sin ellas nadie puede pedir";
    $("zonas").innerHTML = zonas.filter(Boolean).map((z) => `<option value="${esc(z)}"></option>`).join("");
    $("btn-pdf-mesas").hidden = $("btn-borrar-mesas").hidden = !mesas.length;
    $("lista-mesas").innerHTML = zonas.map((z) => {
      const deZona = mesas.filter((m) => m.zona === z);
      return `
      <div class="zona">
        <div class="zona__cab">
          <h3 class="copias__subtitulo">${esc(z || "Sin zona")} (${deZona.length})</h3>
          ${zonas.length > 1 ? `<button class="btn-agregar" type="button" data-pdf="zona" data-zona="${esc(z)}">PDF de esta zona</button>` : ""}
        </div>
        ${deZona.map((m) => `
          <details class="mesa-fila">
            <summary>Mesa ${m.numero}</summary>
            <div class="mesa-fila__acciones">
              <a class="btn-agregar" href="/?m=${m.codigo}" target="_blank" rel="noopener">Probar</a>
              <button class="btn-agregar" type="button" data-pdf="una" data-codigo="${m.codigo}">PDF</button>
              <button class="btn-agregar" type="button" data-mesa="renovar" data-codigo="${m.codigo}">Cambiar código</button>
              <button class="btn-borrar" type="button" data-mesa="borrar" data-codigo="${m.codigo}">Eliminar</button>
            </div>
          </details>`).join("")}
      </div>`;
    }).join("");
    avisoDireccion();
  }
  const direccionProvisoria = () => /(\.railway\.app|localhost|\/\/\d+(\.\d+){3})(:\d+)?(\/|$)/i.test($("url-qr").value.trim());
  function avisoDireccion() {
    $("url-aviso").hidden = !direccionProvisoria();
    $("url-aviso").textContent = "Sirve para probar, pero es una dirección provisoria. Si después usás un dominio propio, conviene esperar para imprimir: la dirección queda fija en el papel.";
  }
  $("url-qr").addEventListener("input", avisoDireccion);

  $("form-mesas").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const r = await api("POST", "/api/mesas", { zona: $("mesa-zona").value, desde: $("mesa-desde").value, hasta: $("mesa-hasta").value });
      pintarMesas(r.mesas);
      $("mesa-desde").value = $("mesa-hasta").value = "";
      toast(r.agregadas === 1 ? "1 mesa agregada." : `${r.agregadas} mesas agregadas.`);
    } catch (err) { errorPanel(err); }
  });

  $("btn-borrar-mesas").addEventListener("click", async () => {
    const cuales = mesas.length === 1 ? "la única mesa cargada" : `las ${mesas.length} mesas`;
    if (!confirm(`¿Eliminar ${cuales}?\n\nTodos los QR impresos dejan de funcionar y nadie va a poder pedir hasta que cargues mesas de nuevo. Si las volvés a cargar, los códigos son otros y hay que reimprimir.`)) return;
    try {
      pintarMesas((await api("POST", "/api/mesas/borrar", { codigos: mesas.map((m) => m.codigo) })).mesas);
      toast("Mesas eliminadas.");
    } catch (err) { errorPanel(err); }
  });

  async function descargarPDF(datos, nombre) {
    try {
      const r = await fetch("/api/mesas/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ url: $("url-qr").value, ...datos }),
      });
      if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error), { status: r.status });
      bajarArchivo(await r.blob(), `qr-${nombre}.pdf`);
    } catch (e) { errorPanel(e); }
  }

  $("mesas").addEventListener("click", async (e) => {
    const pdf = e.target.closest("[data-pdf]");
    if (pdf) {
      const { zona, codigo } = pdf.dataset;
      const deMesas = (elegidas) => ({ codigos: elegidas.map((m) => m.codigo) });
      if (pdf.dataset.pdf === "carta") return descargarPDF({ soloCarta: true }, "carta");
      if (pdf.dataset.pdf === "todas") return descargarPDF(deMesas(mesas), "mesas");
      if (pdf.dataset.pdf === "zona") return descargarPDF(deMesas(mesas.filter((m) => m.zona === zona)), normal(zona || "sin zona").replace(/[^a-z0-9]+/g, "-"));
      const una = mesas.filter((m) => m.codigo === codigo);
      return descargarPDF(deMesas(una), normal(nombreMesa(una[0])).replace(/[^a-z0-9]+/g, "-"));
    }
    const b = e.target.closest("[data-mesa]");
    if (!b) return;
    const mesa = mesas.find((m) => m.codigo === b.dataset.codigo);
    const borrar = b.dataset.mesa === "borrar";
    if (!confirm(`¿${borrar ? "Eliminar" : "Cambiar el código de"} ${nombreMesa(mesa)}?\n\nEl QR que ya esté impreso deja de funcionar${borrar ? "." : " y hay que imprimir uno nuevo."}`)) return;
    try {
      const r = await api(borrar ? "DELETE" : "POST", "/api/mesas/" + mesa.codigo + (borrar ? "" : "/renovar"));
      pintarMesas(r.mesas);
      toast(borrar ? "Mesa eliminada." : "Código cambiado. Imprimí el QR nuevo.");
    } catch (err) { errorPanel(err); }
  });

  // ---------- Copias de seguridad ----------
  const fechaHora = (iso) =>
    new Date(iso).toLocaleString("es-AR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  const cuantos = (n, uno, varios) => (n ? `${n} ${n === 1 ? uno : varios}` : "");

  async function pintarCopias() {
    if (!$("copias").open) return;
    try {
      const copias = await api("GET", "/api/copias");
      $("lista-copias").innerHTML = copias.length
        ? copias.map((c) => {
            const dif = [
              cuantos(c.precios, "precio distinto", "precios distintos"),
              cuantos(c.vuelven, "producto que ya no está", "productos que ya no están"),
              cuantos(c.seVan, "producto menos", "productos menos"),
              cuantos(c.otros, "producto con otros cambios", "productos con otros cambios"),
            ].filter(Boolean).join(" · ") || "Igual a la carta actual";
            return `
            <div class="copia">
              <div>
                <p class="copia__fecha">Carta guardada el ${esc(fechaHora(c.fecha))}</p>
                <p class="ajustes__ayuda">${c.productos} productos. ${esc(dif)}</p>
              </div>
              <button class="btn-agregar" type="button" data-copia="${c.version}" data-fecha="${esc(fechaHora(c.fecha))}">Restaurar</button>
            </div>`;
          }).join("")
        : `<p class="vacio">Todavía no hay copias. Se crea una sola cada vez que guardás cambios.</p>`;
    } catch (e) { errorPanel(e); }
  }

  async function restaurar(datos, cual) {
    const aviso = hayCambios() ? "\n\nOjo: tenés cambios sin guardar y se van a perder." : "";
    if (!confirm(`¿Volver a la carta ${cual}?\n\nCambian precios, descripciones y disponibilidad, y se ve enseguida. La carta actual queda guardada como copia.${datos.mesas?.length ? " También vuelven las mesas del archivo que hoy no estén cargadas, con sus QR." : ""}${aviso}`)) return;
    try {
      await api("POST", "/api/copias/restaurar", { version: estado.version, ...datos });
      await cargar();
      toast("Carta restaurada.");
    } catch (e) { errorPanel(e); }
  }

  $("copias").addEventListener("toggle", pintarCopias);
  $("lista-copias").addEventListener("click", (e) => {
    const b = e.target.closest("[data-copia]");
    if (b) restaurar({ copia: Number(b.dataset.copia) }, `del ${b.dataset.fecha}`);
  });
  $("btn-descargar").addEventListener("click", async () => {
    try {
      const copia = await api("GET", "/api/copias/descarga");
      bajarArchivo(
        new Blob([JSON.stringify(copia, null, 2)], { type: "application/json" }),
        `la-pueyrredon-copia-${new Date().toLocaleDateString("sv-SE")}.json`
      );
    } catch (e) { errorPanel(e); }
  });
  $("btn-archivo").addEventListener("click", () => $("archivo-copia").click());
  $("archivo-copia").addEventListener("change", async (e) => {
    const archivo = e.target.files[0];
    e.target.value = ""; // permite volver a elegir el mismo archivo
    if (!archivo) return;
    let copia;
    try { copia = JSON.parse(await archivo.text()); } catch {}
    if (copia?.tipo !== "copia-la-pueyrredon" || !copia.carta?.grupos) return toast("Ese archivo no es una copia de la carta.", true);
    restaurar({ grupos: copia.carta.grupos, mesas: copia.mesas }, `del archivo "${archivo.name}"`);
  });

  $("form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("login-btn");
    btn.disabled = true;
    $("login-error").textContent = "";
    try {
      const { token: t } = await api("POST", "/api/login", { password: $("login-pass").value });
      token = t;
      localStorage.setItem(CLAVE_TOKEN, t);
      if (!estado) await cargar();
      mostrarPanel();
      if (guardarAlEntrar) { guardarAlEntrar = false; guardar(); }
    } catch (err) {
      $("login-error").textContent = err.status === 401 ? "Contraseña incorrecta." : err.message;
    } finally {
      btn.disabled = false;
    }
  });

  $("btn-salir").addEventListener("click", async () => {
    if (hayCambios() && !confirm("Tenés cambios sin guardar. ¿Salir igual?")) return;
    try { await api("POST", "/api/logout"); } catch {}
    token = null;
    localStorage.removeItem(CLAVE_TOKEN);
    estado = null;
    original = "";
    mostrarLogin();
  });

  // ---------- Render ----------
  function render() {
    const f = normal(filtro.trim());
    let total = 0, off = 0, visibles = 0;
    let nSeccion = 0;
    const saltos = [];

    const html = estado.grupos.map((g, gi) => {
      const secciones = g.categorias.map((c, ci) => {
        total += c.items.length;
        off += c.items.filter((i) => i.disponible === false).length;
        const items = c.items
          .map((item, ii) => ({ item, ii }))
          .filter(({ item }) => !f || normal(item.nombre).includes(f) || normal(item.descripcion || "").includes(f));
        if (f && !items.length) return "";
        visibles += items.length;
        nSeccion++;
        saltos.push(`<a href="#sec-${esc(c.id)}">${esc(c.nombre)}</a>`);
        const offCat = c.items.filter((i) => i.disponible === false).length;
        return `
        <section class="seccion" id="sec-${esc(c.id)}">
          <div class="seccion__cab">
            <div>
              <h3 class="seccion__titulo">${esc(c.nombre)}</h3>
              <p class="seccion__info">${c.items.length} ${c.items.length === 1 ? "producto" : "productos"}${offCat ? ` · ${offCat} no ${offCat === 1 ? "disponible" : "disponibles"}` : ""}</p>
            </div>
            ${f ? "" : `<button class="btn-agregar" type="button" data-accion="agregar" data-g="${gi}" data-c="${ci}">+ Agregar</button>`}
          </div>
          <div class="seccion__items">
            ${items.length ? items.map(({ item, ii }) => tarjeta(item, gi, ci, ii)).join("") : `<p class="vacio">No hay productos en esta sección.</p>`}
          </div>
        </section>`;
      }).join("");
      if (!secciones.trim()) return "";
      return `<h2 class="grupo__titulo">${esc(g.nombre)}</h2>${secciones}`;
    }).join("");

    $("lista").innerHTML = html || `<p class="vacio" style="margin-top:24px">No hay productos que coincidan con “${esc(filtro)}”.</p>`;
    $("saltos").innerHTML = saltos.join("");
    $("resumen").textContent = f
      ? `${visibles} de ${total} productos`
      : `${total} productos${off ? ` · ${off} no ${off === 1 ? "disponible" : "disponibles"}` : ""}`;

    if (nuevoPendiente) {
      const el = document.querySelector(`.prod[data-g="${nuevoPendiente.g}"][data-c="${nuevoPendiente.c}"][data-i="${nuevoPendiente.i}"]`);
      nuevoPendiente = null;
      if (el) {
        el.classList.add("prod--nuevo");
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.querySelector('[data-campo="nombre"]').focus({ preventScroll: true });
      }
    }
  }

  function tarjeta(item, g, c, i) {
    const on = item.disponible !== false;
    const precioOk = Number.isInteger(item.precio) && item.precio >= 0;
    return `
    <article class="prod${on ? "" : " prod--off"}" data-g="${g}" data-c="${c}" data-i="${i}">
      <div class="prod__fila">
        <label class="campo">
          <span>Nombre</span>
          <input type="text" data-campo="nombre" value="${esc(item.nombre)}" maxlength="120" placeholder="Nombre del producto" />
        </label>
        <label class="campo">
          <span>Precio</span>
          <div class="precio${precioOk ? "" : " invalido"}">
            <b aria-hidden="true">$</b>
            <input type="number" data-campo="precio" value="${precioOk ? item.precio : ""}" min="0" step="100" inputmode="numeric" aria-label="Precio de ${esc(item.nombre)}" />
          </div>
        </label>
      </div>
      <label class="campo">
        <span>Descripción (opcional)</span>
        <textarea data-campo="descripcion" rows="${item.descripcion && item.descripcion.length > 60 ? 2 : 1}" maxlength="500" placeholder="Ej.: Con papas fritas">${esc(item.descripcion || "")}</textarea>
      </label>
      <div class="prod__pie">
        <label class="switch">
          <input type="checkbox" data-campo="disponible"${on ? " checked" : ""} />
          <span class="switch__track" aria-hidden="true"></span>
          <span class="switch__txt">${on ? "Disponible" : "No disponible (oculto)"}</span>
        </label>
        <button class="btn-borrar" type="button" data-accion="borrar">Eliminar</button>
      </div>
    </article>`;
  }

  // ---------- Edición ----------
  const itemDe = (el) => {
    const card = el.closest(".prod");
    if (!card) return {};
    const { g, c, i } = card.dataset;
    return { card, item: estado.grupos[g].categorias[c].items[i], lista: estado.grupos[g].categorias[c].items, i: Number(i) };
  };

  $("lista").addEventListener("input", (e) => {
    const campo = e.target.dataset.campo;
    if (!campo) return;
    const { item } = itemDe(e.target);
    if (!item) return;
    if (campo === "nombre") {
      item.nombre = e.target.value;
      e.target.classList.toggle("invalido", !e.target.value.trim());
    } else if (campo === "precio") {
      const v = e.target.value.trim();
      item.precio = v === "" ? null : Number(v);
      const ok = Number.isInteger(item.precio) && item.precio >= 0;
      e.target.closest(".precio").classList.toggle("invalido", !ok);
    } else if (campo === "descripcion") {
      item.descripcion = e.target.value;
    }
    actualizarBarra();
  });

  $("lista").addEventListener("change", (e) => {
    if (e.target.dataset.campo !== "disponible") return;
    const { card, item } = itemDe(e.target);
    item.disponible = e.target.checked;
    card.classList.toggle("prod--off", !item.disponible);
    card.querySelector(".switch__txt").textContent = item.disponible ? "Disponible" : "No disponible (oculto)";
    actualizarResumenRapido();
    actualizarBarra();
  });

  $("lista").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-accion]");
    if (!btn) return;
    if (btn.dataset.accion === "agregar") {
      const items = estado.grupos[btn.dataset.g].categorias[btn.dataset.c].items;
      items.push({ nombre: "", precio: 0, descripcion: "", disponible: true });
      nuevoPendiente = { g: btn.dataset.g, c: btn.dataset.c, i: items.length - 1 };
      render();
      actualizarBarra();
    } else if (btn.dataset.accion === "borrar") {
      const { item, lista, i } = itemDe(btn);
      if (!confirm(`¿Eliminar "${item.nombre || "este producto"}" de la carta?\n\nSi solo se terminó por hoy, mejor desactivá "Disponible".`)) return;
      lista.splice(i, 1);
      render();
      actualizarBarra();
    }
  });

  function actualizarResumenRapido() {
    if (filtro.trim()) return;
    let total = 0, off = 0;
    estado.grupos.forEach((g) => g.categorias.forEach((c) => {
      total += c.items.length;
      off += c.items.filter((i) => i.disponible === false).length;
    }));
    $("resumen").textContent = `${total} productos${off ? ` · ${off} no ${off === 1 ? "disponible" : "disponibles"}` : ""}`;
  }

  $("buscar").addEventListener("input", (e) => {
    filtro = e.target.value;
    render();
  });

  // ---------- Guardar ----------
  const hayCambios = () => estado && JSON.stringify(estado.grupos) !== original;

  function actualizarBarra() {
    const sucio = hayCambios();
    $("barra-guardar").classList.toggle("guardar--sucio", sucio);
    $("estado-cambios").textContent = sucio ? "Hay cambios sin guardar" : "Todo guardado";
    $("btn-guardar").disabled = !sucio;
    $("btn-descartar").disabled = !sucio;
  }

  function validar() {
    for (const g of estado.grupos) for (const c of g.categorias) for (const [i, item] of c.items.entries()) {
      const donde = `.prod[data-g="${estado.grupos.indexOf(g)}"][data-c="${g.categorias.indexOf(c)}"][data-i="${i}"]`;
      if (!String(item.nombre || "").trim()) return { msg: `Hay un producto sin nombre en "${c.nombre}".`, donde, campo: "nombre" };
      if (!Number.isInteger(item.precio) || item.precio < 0) return { msg: `El precio de "${item.nombre}" no es válido. Usá solo números, sin puntos.`, donde, campo: "precio" };
    }
    return null;
  }

  async function guardar() {
    const error = validar();
    if (error) {
      if (filtro) { filtro = ""; $("buscar").value = ""; render(); }
      const el = document.querySelector(error.donde);
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.querySelector(`[data-campo="${error.campo}"]`).focus({ preventScroll: true });
      }
      return toast(error.msg, true);
    }
    const btn = $("btn-guardar");
    btn.disabled = true;
    btn.textContent = "Guardando…";
    try {
      const res = await api("PUT", "/api/carta", { version: estado.version, grupos: estado.grupos });
      estado = { version: res.version, grupos: res.grupos };
      original = JSON.stringify(estado.grupos);
      render();
      toast("Cambios guardados. Ya se ven en la carta.");
      pintarCopias();
    } catch (e) {
      if (e.status === 401) {
        token = null;
        localStorage.removeItem(CLAVE_TOKEN);
        guardarAlEntrar = true;
        mostrarLogin("Tu sesión venció. Entrá de nuevo y se guardan tus cambios.");
      } else if (e.status === 409) {
        banner(`${esc(e.message)} <button class="btn-agregar" type="button" onclick="location.reload()">Recargar</button>`);
        toast("No se guardó: la carta cambió en otro lado.", true);
      } else {
        toast(e.message || "No se pudo guardar.", true);
      }
    } finally {
      btn.textContent = "Guardar cambios";
      actualizarBarra();
    }
  }

  $("btn-guardar").addEventListener("click", guardar);
  $("btn-descartar").addEventListener("click", () => {
    if (!confirm("¿Descartar todos los cambios sin guardar?")) return;
    estado.grupos = JSON.parse(original);
    render();
    actualizarBarra();
  });

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && !$("vista-panel").hidden) {
      e.preventDefault();
      if (hayCambios()) guardar();
    }
  });

  window.addEventListener("beforeunload", (e) => {
    if (hayCambios()) { e.preventDefault(); e.returnValue = ""; }
  });

  iniciar();
})();
