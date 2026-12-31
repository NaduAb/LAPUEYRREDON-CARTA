// Servidor de La Pueyrredón: carta, panel de admin, pedidos desde la mesa y pantalla de la barra.
// Sin dependencias externas. Iniciar con:  node server.js
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
// En el hosting, DATA_DIR apunta al disco permanente (ej.: /data). En la compu, a la carpeta data/.
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, "data");
const CARTA_INICIAL = path.join(ROOT, "data", "carta.json"); // la carta que viene en el repositorio
const CARTA_FILE = path.join(DATA_DIR, "carta.json");
const CARTA_BACKUP = path.join(DATA_DIR, "carta.backup.json");
const PEDIDOS_FILE = path.join(DATA_DIR, "pedidos.json");
const AJUSTES_FILE = path.join(DATA_DIR, "ajustes.json");
const CONFIG = path.join(ROOT, "config.json");
const PORT = Number(process.env.PORT) || 8080;
const SESION_DIAS = 7;
const MAX_PEDIDOS_GUARDADOS = 5000;

// ---------- Utilidades de archivos ----------
function leerJSON(file, porDefecto) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return porDefecto; }
}
function escribirJSON(file, data) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

// ---------- Configuración / contraseña ----------
// En el hosting se usa la variable ADMIN_PASSWORD. En la compu, config.json (se crea solo si falta).
let PASSWORD = process.env.ADMIN_PASSWORD;
if (!PASSWORD) {
  if (!fs.existsSync(CONFIG)) {
    const pw = "pueyrredon-" + crypto.randomBytes(3).toString("hex");
    fs.writeFileSync(CONFIG, JSON.stringify({ adminPassword: pw }, null, 2));
    console.log("Se creó config.json. Contraseña del panel: " + pw);
  }
  PASSWORD = JSON.parse(fs.readFileSync(CONFIG, "utf8")).adminPassword;
}

// ---------- Primer arranque en un disco nuevo: copiar la carta del repositorio ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(CARTA_FILE)) {
  fs.copyFileSync(CARTA_INICIAL, CARTA_FILE);
  console.log("Carta inicial copiada a " + CARTA_FILE);
}

// ---------- Datos en memoria ----------
let carta = JSON.parse(fs.readFileSync(CARTA_FILE, "utf8"));
let ajustes = { pedidosActivos: true, ...leerJSON(AJUSTES_FILE, {}) };
let pedidos = leerJSON(PEDIDOS_FILE, []);
let ultimoNumero = pedidos.reduce((m, p) => Math.max(m, p.numero || 0), 0);

function guardarCarta(nueva) {
  fs.copyFileSync(CARTA_FILE, CARTA_BACKUP);
  escribirJSON(CARTA_FILE, nueva);
  carta = nueva;
}
function guardarPedidos() {
  if (pedidos.length > MAX_PEDIDOS_GUARDADOS) pedidos = pedidos.slice(-MAX_PEDIDOS_GUARDADOS);
  escribirJSON(PEDIDOS_FILE, pedidos);
}

// ---------- Validación ----------
const slug = (s) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

class ErrorValidacion extends Error {}
const falla = (m) => { throw new ErrorValidacion(m); };
const texto = (v, max, que) => {
  if (typeof v !== "string" || !v.trim()) falla(`Falta ${que}.`);
  if (v.trim().length > max) falla(`${que} es demasiado largo (máx. ${max}).`);
  return v.trim();
};
const lista = (v) => (Array.isArray(v) ? v : falla("Formato inválido."));

function limpiarGrupos(grupos) {
  const ids = new Set();
  return lista(grupos).map((g) => ({
    id: texto(g.id, 40, "el id de un grupo"),
    nombre: texto(g.nombre, 60, "el nombre de un grupo"),
    categorias: lista(g.categorias).map((c) => {
      const cat = {
        id: texto(c.id, 40, "el id de una sección"),
        nombre: texto(c.nombre, 60, "el nombre de una sección"),
      };
      if (c.tituloChico) cat.tituloChico = true;
      cat.items = lista(c.items).map((i) => {
        const nombre = texto(i.nombre, 120, `el nombre de un producto en "${cat.nombre}"`);
        let id = typeof i.id === "string" && /^[a-z0-9-]{1,80}$/.test(i.id) ? i.id : slug(cat.id + "-" + nombre) || "item";
        const base = id;
        for (let n = 2; ids.has(id); n++) id = base + "-" + n;
        ids.add(id);
        const precio = Number(i.precio);
        if (!Number.isInteger(precio) || precio < 0 || precio > 100000000) falla(`El precio de "${nombre}" no es válido.`);
        const item = { id, nombre, precio };
        const desc = typeof i.descripcion === "string" ? i.descripcion.trim() : "";
        if (desc.length > 500) falla(`La descripción de "${nombre}" es demasiado larga (máx. 500).`);
        if (desc) item.descripcion = desc;
        item.disponible = i.disponible !== false;
        return item;
      });
      return cat;
    }),
  }));
}

function buscarItem(id) {
  for (const g of carta.grupos) for (const c of g.categorias) for (const i of c.items) if (i.id === id) return i;
  return null;
}

// ---------- Sesiones ----------
const sesiones = new Map(); // token -> vence (ms)
function crearSesion() {
  const token = crypto.randomBytes(24).toString("hex");
  sesiones.set(token, Date.now() + SESION_DIAS * 24 * 3600e3);
  return token;
}
function tokenValido(token) {
  const vence = sesiones.get(token);
  if (!vence) return false;
  if (vence < Date.now()) { sesiones.delete(token); return false; }
  return true;
}
const tokenDe = (req) => (req.headers.authorization || "").replace(/^Bearer /, "");
const autorizado = (req) => tokenValido(tokenDe(req));
function claveCorrecta(intento) {
  const a = crypto.createHash("sha256").update(String(intento)).digest();
  const b = crypto.createHash("sha256").update(String(PASSWORD)).digest();
  return crypto.timingSafeEqual(a, b);
}

// ---------- IP real del cliente ----------
// En el hosting todos los pedidos pasan por un proxy; la IP real viene en estos encabezados.
function ipCliente(req) {
  const real = req.headers["x-real-ip"];
  if (real) return String(real).trim();
  const xff = req.headers["x-forwarded-for"];
  if (xff) return String(xff).split(",")[0].trim();
  return req.socket.remoteAddress || "?";
}

// ---------- Límite de pedidos por dispositivo ----------
const envios = new Map(); // ip -> [timestamps]
function demasiadosPedidos(ip) {
  const ahora = Date.now();
  const lista = (envios.get(ip) || []).filter((t) => ahora - t < 60e3);
  envios.set(ip, lista);
  if (lista.length >= 5) return true;
  lista.push(ahora);
  return false;
}

// ---------- Freno a quien prueba contraseñas ----------
const MAX_FALLOS = 10;
const VENTANA_FALLOS = 15 * 60e3;
const fallos = new Map(); // ip -> { n, desde }
function loginBloqueado(ip) {
  const f = fallos.get(ip);
  if (!f) return false;
  if (Date.now() - f.desde > VENTANA_FALLOS) { fallos.delete(ip); return false; }
  return f.n >= MAX_FALLOS;
}
function registrarFallo(ip) {
  const f = fallos.get(ip);
  if (!f || Date.now() - f.desde > VENTANA_FALLOS) fallos.set(ip, { n: 1, desde: Date.now() });
  else f.n++;
}

// Limpieza periódica de los registros en memoria
setInterval(() => {
  const ahora = Date.now();
  for (const [ip, l] of envios) if (!l.some((t) => ahora - t < 60e3)) envios.delete(ip);
  for (const [ip, f] of fallos) if (ahora - f.desde > VENTANA_FALLOS) fallos.delete(ip);
  for (const [t, vence] of sesiones) if (vence < ahora) sesiones.delete(t);
}, 10 * 60e3).unref();

// ---------- Pantalla de la barra en tiempo real (Server-Sent Events) ----------
const pantallas = new Set();
const ESTADOS = ["nuevo", "cargado", "cancelado"]; // cargado = la cajera ya lo adicionó a la mesa
const ESTADOS_VIEJOS = { preparando: "cargado", entregado: "cargado" }; // por si queda abierta una pantalla vieja
const ARRANQUE = crypto.randomBytes(4).toString("hex"); // cambia en cada reinicio: la pantalla se recarga sola
const sinCodigo = ({ codigo, ...p }) => p;

function pedidosParaBarra() {
  const desde = Date.now() - 12 * 3600e3;
  const abiertos = pedidos.filter((p) => p.estado === "nuevo");
  const cerrados = pedidos
    .filter((p) => (p.estado === "cargado" || p.estado === "cancelado") && Date.parse(p.actualizado) > desde)
    .slice(-40);
  return [...abiertos, ...cerrados].map(sinCodigo);
}
function mensajeBarra() {
  return `event: pedidos\ndata: ${JSON.stringify({ pedidos: pedidosParaBarra(), pedidosActivos: ajustes.pedidosActivos, arranque: ARRANQUE })}\n\n`;
}
function avisarPantallas() {
  const msg = mensajeBarra();
  for (const res of pantallas) res.write(msg);
}
setInterval(() => { for (const res of pantallas) res.write(": ping\n\n"); }, 25e3);

// ---------- Utilidades HTTP ----------
const SEGURIDAD = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "SAMEORIGIN" };
function json(res, status, data) {
  res.writeHead(status, { ...SEGURIDAD, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}
function leerCuerpo(req) {
  return new Promise((ok, mal) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > 1e6) { mal(new ErrorValidacion("Los datos son demasiado grandes.")); req.destroy(); }
      else chunks.push(c);
    });
    req.on("end", () => {
      try { ok(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); }
      catch { mal(new ErrorValidacion("Los datos no son JSON válido.")); }
    });
    req.on("error", mal);
  });
}

const TIPOS = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon",
};
const PAGINAS = { "/": "/index.html", "/admin": "/admin.html", "/admin/": "/admin.html", "/barra": "/barra.html", "/barra/": "/barra.html" };
function servirArchivo(req, res, pathname) {
  pathname = PAGINAS[pathname] || pathname;
  let archivo;
  try { archivo = path.join(PUBLIC, decodeURIComponent(pathname)); } catch { archivo = ""; }
  if (!archivo.startsWith(PUBLIC + path.sep)) return json(res, 404, { error: "No encontrado" });
  fs.readFile(archivo, (err, data) => {
    if (err) return json(res, 404, { error: "No encontrado" });
    res.writeHead(200, { ...SEGURIDAD, "Content-Type": TIPOS[path.extname(archivo)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(data);
  });
}

// ---------- Rutas ----------
async function rutas(req, res, url) {
  const { pathname } = url;
  const m = req.method;

  // Carta
  if (pathname === "/api/carta" && m === "GET") {
    return json(res, 200, { version: carta.version, bar: carta.bar, grupos: carta.grupos, pedidosActivos: ajustes.pedidosActivos });
  }
  if (pathname === "/api/carta" && m === "PUT") {
    if (!autorizado(req)) return json(res, 401, { error: "Tu sesión venció. Entrá de nuevo." });
    const body = await leerCuerpo(req);
    if (body.version !== carta.version) {
      return json(res, 409, { error: "La carta se modificó desde otro dispositivo. Recargá para ver la última versión." });
    }
    const nueva = { version: carta.version + 1, actualizado: new Date().toISOString(), bar: carta.bar, grupos: limpiarGrupos(body.grupos) };
    guardarCarta(nueva);
    return json(res, 200, { version: nueva.version, grupos: nueva.grupos });
  }

  // Sesión
  if (pathname === "/api/login" && m === "POST") {
    const ip = ipCliente(req);
    if (loginBloqueado(ip)) {
      return json(res, 429, { error: "Demasiados intentos fallidos. Esperá 15 minutos y probá de nuevo." });
    }
    const { password } = await leerCuerpo(req);
    if (!claveCorrecta(password)) {
      registrarFallo(ip);
      await new Promise((r) => setTimeout(r, 600));
      return json(res, 401, { error: "Contraseña incorrecta." });
    }
    fallos.delete(ip);
    return json(res, 200, { token: crearSesion() });
  }
  if (pathname === "/api/salud" && m === "GET") return json(res, 200, { ok: true });
  if (pathname === "/api/logout" && m === "POST") {
    sesiones.delete(tokenDe(req));
    return json(res, 200, { ok: true });
  }
  if (pathname === "/api/sesion" && m === "GET") {
    return autorizado(req) ? json(res, 200, { ok: true }) : json(res, 401, { error: "Sesión vencida." });
  }

  // Ajustes
  if (pathname === "/api/ajustes" && m === "GET") return json(res, 200, ajustes);
  if (pathname === "/api/ajustes" && m === "PUT") {
    if (!autorizado(req)) return json(res, 401, { error: "Tu sesión venció. Entrá de nuevo." });
    const body = await leerCuerpo(req);
    if (typeof body.pedidosActivos !== "boolean") falla("Valor inválido.");
    ajustes = { ...ajustes, pedidosActivos: body.pedidosActivos };
    escribirJSON(AJUSTES_FILE, ajustes);
    avisarPantallas();
    return json(res, 200, ajustes);
  }

  // Pedidos: el cliente envía
  if (pathname === "/api/pedidos" && m === "POST") {
    if (!ajustes.pedidosActivos) {
      return json(res, 403, { error: "Los pedidos desde la mesa están desactivados en este momento. Pedile a un mozo." });
    }
    if (demasiadosPedidos(ipCliente(req))) {
      return json(res, 429, { error: "Mandaste varios pedidos seguidos. Esperá un momento o llamá a un mozo." });
    }
    const body = await leerCuerpo(req);
    const mesa = Number(body.mesa);
    if (!Number.isInteger(mesa) || mesa < 1 || mesa > 999) falla("Escribí un número de mesa válido.");
    const lineas = lista(body.items);
    if (!lineas.length) falla("El pedido está vacío.");
    if (lineas.length > 40) falla("El pedido tiene demasiados productos distintos.");
    const porId = new Map();
    for (const l of lineas) {
      const item = buscarItem(l && l.id);
      if (!item) falla("Un producto de tu pedido ya no está en la carta. Recargá la página.");
      if (item.disponible === false) falla(`"${item.nombre}" no está disponible ahora. Sacalo del pedido.`);
      const cantidad = Number(l.cantidad);
      if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50) falla("Hay una cantidad inválida en el pedido.");
      const previo = porId.get(item.id);
      porId.set(item.id, { id: item.id, nombre: item.nombre, precio: item.precio, cantidad: Math.min(50, (previo ? previo.cantidad : 0) + cantidad) });
    }
    const items = [...porId.values()];
    const nota = typeof body.nota === "string" ? body.nota.trim().slice(0, 200) : "";
    const ahora = new Date().toISOString();
    const pedido = {
      id: crypto.randomUUID(),
      codigo: crypto.randomBytes(8).toString("hex"),
      numero: ++ultimoNumero,
      mesa,
      items,
      nota,
      total: items.reduce((s, i) => s + i.precio * i.cantidad, 0),
      estado: "nuevo",
      creado: ahora,
      actualizado: ahora,
    };
    pedidos.push(pedido);
    guardarPedidos();
    avisarPantallas();
    return json(res, 201, { id: pedido.id, codigo: pedido.codigo, numero: pedido.numero, mesa, estado: pedido.estado });
  }

  // Pedidos: la barra escucha en tiempo real
  if (pathname === "/api/pedidos/stream" && m === "GET") {
    if (!tokenValido(url.searchParams.get("token") || "")) return json(res, 401, { error: "Sesión vencida." });
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write("retry: 3000\n\n" + mensajeBarra());
    pantallas.add(res);
    req.on("close", () => pantallas.delete(res));
    return;
  }

  // Pedidos: estado de uno (cliente con su código, o la barra)
  const mPedido = /^\/api\/pedidos\/([0-9a-f-]{36})$/.exec(pathname);
  if (mPedido) {
    const pedido = pedidos.find((p) => p.id === mPedido[1]);
    if (m === "GET") {
      const permitido = pedido && (autorizado(req) || url.searchParams.get("c") === pedido.codigo);
      if (!permitido) return json(res, 404, { error: "Pedido no encontrado." });
      return json(res, 200, { numero: pedido.numero, mesa: pedido.mesa, estado: pedido.estado });
    }
    if (m === "PATCH") {
      if (!autorizado(req)) return json(res, 401, { error: "Tu sesión venció. Entrá de nuevo." });
      if (!pedido) return json(res, 404, { error: "Pedido no encontrado." });
      const cuerpo = await leerCuerpo(req);
      const estado = ESTADOS_VIEJOS[cuerpo.estado] || cuerpo.estado;
      if (!ESTADOS.includes(estado)) falla("Estado inválido. Recargá la página con Ctrl + F5.");
      pedido.estado = estado;
      pedido.actualizado = new Date().toISOString();
      guardarPedidos();
      avisarPantallas();
      return json(res, 200, sinCodigo(pedido));
    }
  }

  if (pathname.startsWith("/api/")) return json(res, 404, { error: "No encontrado" });
  if (m !== "GET" && m !== "HEAD") return json(res, 405, { error: "Método no permitido" });
  servirArchivo(req, res, pathname);
}

const server = http.createServer(async (req, res) => {
  try {
    await rutas(req, res, new URL(req.url, "http://localhost"));
  } catch (e) {
    if (e instanceof ErrorValidacion) return json(res, 400, { error: e.message });
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: "Error interno del servidor." });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  const ips = Object.values(require("node:os").networkInterfaces()).flat()
    .filter((n) => n && n.family === "IPv4" && !n.internal).map((n) => n.address);
  console.log(`Datos guardados en: ${DATA_DIR}`);
  console.log(`Carta:              http://localhost:${PORT}`);
  console.log(`Panel de admin:     http://localhost:${PORT}/admin`);
  console.log(`Pantalla de barra:  http://localhost:${PORT}/barra`);
  ips.forEach((ip) => console.log(`En la red local:    http://${ip}:${PORT}`));
});
