// Servidor de La Pueyrredón: carta, panel de admin, pedidos desde la mesa y pantalla de la barra.
// Sin dependencias externas. Iniciar con:  node server.js
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pdfMesas, pdfCarta } = require("./lib/qr-pdf.js");

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
// En Railway los datos van al volumen (Railway avisa dónde está montado). En la compu, a la carpeta data/.
// DATA_DIR permite elegir otra carpeta a mano.
const EN_RAILWAY = Boolean(process.env.RAILWAY_ENVIRONMENT_ID || process.env.RAILWAY_PROJECT_ID);
const DISCO = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH;
const DATA_DIR = DISCO ? path.resolve(DISCO) : path.join(ROOT, "data");
const CARTA_INICIAL = path.join(ROOT, "data", "carta.json"); // la carta que viene en el repositorio
const CARTA_FILE = path.join(DATA_DIR, "carta.json");
const COPIAS_DIR = path.join(DATA_DIR, "copias"); // versiones anteriores de la carta
const PEDIDOS_FILE = path.join(DATA_DIR, "pedidos.json");
const MESAS_FILE = path.join(DATA_DIR, "mesas.json"); // ¡los QR impresos dependen de este archivo!
const AJUSTES_FILE = path.join(DATA_DIR, "ajustes.json");
const SESIONES_FILE = path.join(DATA_DIR, "sesiones.json");
const CONFIG = path.join(ROOT, "config.json");
const PORT = Number(process.env.PORT) || 8080;
const SESION_DIAS = 7;
const MAX_MESAS = 300;
const MAX_PEDIDOS_GUARDADOS = 5000;
const COPIAS_RECIENTES = 30; // se guardan las últimas 30 versiones…
const COPIAS_DIAS = 30; // …y además la última de cada uno de los últimos 30 días con cambios

// ---------- Controles antes de arrancar en Railway ----------
// Sin estas dos cosas parecería funcionar, pero cada actualización borraría precios y pedidos o cambiaría la contraseña.
if (EN_RAILWAY) {
  const faltan = [];
  if (!process.env.ADMIN_PASSWORD) faltan.push("la variable ADMIN_PASSWORD con la contraseña del panel");
  if (!DISCO) faltan.push("un volumen conectado al servicio, montado en /data");
  if (faltan.length) {
    console.error("No se puede arrancar. Falta configurar en Railway: " + faltan.join(" y ") + ". Ver README.md.");
    process.exit(1);
  }
}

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
fs.mkdirSync(COPIAS_DIR, { recursive: true });
if (!fs.existsSync(CARTA_FILE)) {
  fs.copyFileSync(CARTA_INICIAL, CARTA_FILE);
  console.log("Carta inicial copiada a " + CARTA_FILE);
}

// ---------- Datos en memoria ----------
let carta = JSON.parse(fs.readFileSync(CARTA_FILE, "utf8"));
let ajustes = { pedidosActivos: true, ...leerJSON(AJUSTES_FILE, {}) };
let mesas = leerJSON(MESAS_FILE, []); // [{ codigo, numero, zona }]
let pedidos = leerJSON(PEDIDOS_FILE, []);
let ultimoNumero = pedidos.reduce((m, p) => Math.max(m, p.numero || 0), 0);

function guardarCarta(nueva) {
  escribirJSON(archivoCopia(carta.version), carta);
  escribirJSON(CARTA_FILE, nueva);
  carta = nueva;
  podarCopias();
}
function guardarPedidos() {
  if (pedidos.length > MAX_PEDIDOS_GUARDADOS) pedidos = pedidos.slice(-MAX_PEDIDOS_GUARDADOS);
  escribirJSON(PEDIDOS_FILE, pedidos);
}

// ---------- Copias de seguridad de la carta ----------
// Antes de cada cambio se guarda la versión que estaba publicada: copias/carta-12.json
const archivoCopia = (version) => path.join(COPIAS_DIR, `carta-${version}.json`);
const diaArgentina = (iso) => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10);

function leerCopias() {
  return fs.readdirSync(COPIAS_DIR)
    .filter((f) => /^carta-\d+\.json$/.test(f))
    .map((f) => leerJSON(path.join(COPIAS_DIR, f), null))
    .filter((c) => c && Array.isArray(c.grupos) && !Number.isNaN(Date.parse(c.actualizado)))
    .sort((a, b) => b.version - a.version);
}
function podarCopias() {
  try {
    const dias = new Set();
    leerCopias().forEach((c, n) => {
      const dia = diaArgentina(c.actualizado);
      const ultimaDelDia = !dias.has(dia) && dias.size < COPIAS_DIAS;
      if (ultimaDelDia) dias.add(dia);
      if (n >= COPIAS_RECIENTES && !ultimaDelDia) fs.unlinkSync(archivoCopia(c.version));
    });
  } catch (e) {
    console.error("No se pudieron ordenar las copias:", e.message); // la carta ya quedó guardada
  }
}
const productosDe = (grupos) => new Map(grupos.flatMap((g) => g.categorias.flatMap((c) => c.items.map((i) => [i.id, i]))));
// Qué cambiaría en la carta de hoy si se restaura esta copia
function compararConActual(grupos) {
  const copia = productosDe(grupos), hoy = productosDe(carta.grupos);
  let precios = 0, otros = 0, vuelven = 0, seVan = 0;
  for (const [id, i] of copia) {
    const h = hoy.get(id);
    if (!h) { vuelven++; continue; }
    if (h.precio !== i.precio) precios++;
    if (h.nombre !== i.nombre || (h.descripcion || "") !== (i.descripcion || "") || h.disponible !== i.disponible) otros++;
  }
  for (const id of hoy.keys()) if (!copia.has(id)) seVan++;
  return { productos: copia.size, precios, otros, vuelven, seVan };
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

// ---------- Mesas ----------
// Cada mesa tiene un código al azar que va en su QR (/?m=CODIGO). Sin ese código no se puede pedir.
const LETRAS_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sin I, L, O, 0 ni 1, que se confunden
const ES_CODIGO = /^[A-HJKMNP-Z2-9]{8}$/;
const buscarMesa = (codigo) => mesas.find((x) => x.codigo === codigo);
const mismaMesa = (a, b) => a.numero === b.numero && slug(a.zona) === slug(b.zona);
function codigoNuevo() {
  const c = Array.from({ length: 8 }, () => LETRAS_CODIGO[crypto.randomInt(LETRAS_CODIGO.length)]).join("");
  return buscarMesa(c) ? codigoNuevo() : c;
}
function guardarMesas(nuevas) {
  nuevas.sort((a, b) => a.zona.localeCompare(b.zona, "es") || a.numero - b.numero);
  escribirJSON(MESAS_FILE, nuevas);
  mesas = nuevas;
}
function numeroDeMesa(v) {
  const num = Number(v);
  if (!Number.isInteger(num) || num < 1 || num > 999) falla("Los números de mesa van de 1 a 999.");
  return num;
}
function limpiarZona(v) {
  const zona = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  if (zona.length > 30) falla("El nombre de la zona es demasiado largo (máx. 30).");
  return zona;
}
// Solo la dirección del sitio, sin lo que venga después de la barra
function limpiarDireccion(v) {
  try {
    const u = new URL(String(v).trim());
    if (u.protocol === "https:" || u.protocol === "http:") return u.origin;
  } catch {}
  falla("Escribí la dirección completa, por ejemplo https://carta.tubar.com.ar");
}
// Agrega las mesas de una copia que hoy no estén, con su código original, para que los QR impresos vuelvan a andar
function recuperarMesas(copia) {
  const nuevas = [...mesas];
  for (const x of copia) {
    if (!x || !ES_CODIGO.test(x.codigo)) falla("Las mesas de esa copia no son válidas.");
    const mesa = { codigo: x.codigo, numero: numeroDeMesa(x.numero), zona: limpiarZona(x.zona) };
    if (!nuevas.some((y) => y.codigo === mesa.codigo || mismaMesa(y, mesa))) nuevas.push(mesa);
  }
  if (nuevas.length > MAX_MESAS) falla(`Se pueden cargar hasta ${MAX_MESAS} mesas.`);
  return nuevas;
}

// ---------- Sesiones ----------
// Se guardan en disco para que la caja no tenga que entrar de nuevo cada vez que se actualiza el servidor.
// Se guarda una huella hecha con la contraseña, no el token: si cambia la contraseña, las sesiones viejas dejan de valer.
const huella = (token) => crypto.createHmac("sha256", String(PASSWORD)).update(String(token)).digest("hex");
const sesiones = new Map(leerJSON(SESIONES_FILE, [])); // huella del token -> vence (ms)
const guardarSesiones = () => escribirJSON(SESIONES_FILE, [...sesiones]);
function crearSesion() {
  const token = crypto.randomBytes(24).toString("hex");
  sesiones.set(huella(token), Date.now() + SESION_DIAS * 24 * 3600e3);
  guardarSesiones();
  return token;
}
function cerrarSesion(token) {
  if (sesiones.delete(huella(token))) guardarSesiones();
}
function tokenValido(token) {
  const vence = sesiones.get(huella(token));
  return Boolean(vence) && vence > Date.now();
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

// ---------- Límite de pedidos ----------
// Todos los celulares en el WiFi del bar salen a internet con la misma IP: el límite fino va por mesa
// y el de la IP es amplio, solo para frenar un abuso.
const MAX_POR_MESA = 5; // por minuto
const MAX_POR_IP = 60; // por minuto
const envios = new Map(); // clave -> [timestamps]
function demasiadosPedidos(ip, codigo) {
  const ahora = Date.now();
  const recientes = (clave) => (envios.get(clave) || []).filter((t) => ahora - t < 60e3);
  const deMesa = recientes(ip + "|" + codigo);
  const deIp = recientes(ip);
  if (deMesa.length >= MAX_POR_MESA || deIp.length >= MAX_POR_IP) return true;
  envios.set(ip + "|" + codigo, [...deMesa, ahora]);
  envios.set(ip, [...deIp, ahora]);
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
  for (const [clave, l] of envios) if (!l.some((t) => ahora - t < 60e3)) envios.delete(clave);
  for (const [ip, f] of fallos) if (ahora - f.desde > VENTANA_FALLOS) fallos.delete(ip);
  const antes = sesiones.size;
  for (const [h, vence] of sesiones) if (vence < ahora) sesiones.delete(h);
  if (sesiones.size !== antes) guardarSesiones();
}, 10 * 60e3).unref();

// ---------- Pantalla de la barra en tiempo real (Server-Sent Events) ----------
const pantallas = new Set();
const ESTADOS = ["nuevo", "cargado", "cancelado"]; // cargado = la cajera ya lo adicionó a la mesa
const ESTADOS_VIEJOS = { preparando: "cargado", entregado: "cargado" }; // por si queda abierta una pantalla vieja
const ARRANQUE = crypto.randomBytes(4).toString("hex"); // cambia en cada reinicio: la pantalla se recarga sola
const AVISOS = ["mozo", "cuenta"];
const PAGOS = ["Efectivo", "Tarjeta", "Transferencia"];
const sinCodigo = ({ codigo, codigoMesa, ...p }) => p;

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

  // Copias de seguridad
  if (pathname.startsWith("/api/copias")) {
    if (!autorizado(req)) return json(res, 401, { error: "Tu sesión venció. Entrá de nuevo." });
    if (pathname === "/api/copias" && m === "GET") {
      return json(res, 200, leerCopias().map((c) => ({ version: c.version, fecha: c.actualizado, ...compararConActual(c.grupos) })));
    }
    if (pathname === "/api/copias/descarga" && m === "GET") {
      return json(res, 200, { tipo: "copia-la-pueyrredon", creada: new Date().toISOString(), carta, ajustes, mesas, pedidos: pedidos.map(sinCodigo) });
    }
    if (pathname === "/api/copias/restaurar" && m === "POST") {
      const body = await leerCuerpo(req);
      if (body.version !== carta.version) {
        return json(res, 409, { error: "La carta se modificó desde otro dispositivo. Recargá para ver la última versión." });
      }
      let grupos = body.grupos; // desde un archivo descargado
      if (body.copia !== undefined) { // desde la lista del panel
        const copia = Number.isInteger(body.copia) ? leerJSON(archivoCopia(body.copia), null) : null;
        if (!copia) return json(res, 404, { error: "Esa copia ya no está. Recargá la página." });
        grupos = copia.grupos;
      }
      const limpios = limpiarGrupos(grupos);
      if (!productosDe(limpios).size) falla("Esa copia no tiene productos.");
      const conMesas = body.mesas === undefined ? null : recuperarMesas(lista(body.mesas));
      guardarCarta({ version: carta.version + 1, actualizado: new Date().toISOString(), bar: carta.bar, grupos: limpios });
      if (conMesas) guardarMesas(conMesas);
      return json(res, 200, { version: carta.version });
    }
  }

  // Mesas: el celular pregunta de qué mesa es el QR que escaneó
  const mMesa = /^\/api\/mesa\/([A-Z0-9]{1,20})$/.exec(pathname);
  if (mMesa && m === "GET") {
    const mesa = buscarMesa(mMesa[1]);
    return mesa ? json(res, 200, { numero: mesa.numero, zona: mesa.zona }) : json(res, 404, { error: "Ese QR ya no es válido." });
  }

  // Mesas: panel
  if (pathname === "/api/mesas" || pathname.startsWith("/api/mesas/")) {
    if (!autorizado(req)) return json(res, 401, { error: "Tu sesión venció. Entrá de nuevo." });
    const respuesta = () => ({ mesas, urlQR: ajustes.urlQR || "" });
    if (pathname === "/api/mesas" && m === "GET") return json(res, 200, respuesta());
    if (pathname === "/api/mesas" && m === "POST") {
      const body = await leerCuerpo(req);
      const desde = numeroDeMesa(body.desde), hasta = numeroDeMesa(body.hasta);
      if (hasta < desde) falla("El segundo número tiene que ser mayor o igual que el primero.");
      let zona = limpiarZona(body.zona);
      zona = mesas.find((x) => slug(x.zona) === slug(zona))?.zona ?? zona; // "vereda" se suma a "Vereda"
      const nuevas = [...mesas];
      for (let numero = desde; numero <= hasta; numero++) {
        if (!nuevas.some((x) => mismaMesa(x, { numero, zona }))) nuevas.push({ codigo: codigoNuevo(), numero, zona });
      }
      if (nuevas.length > MAX_MESAS) falla(`Se pueden cargar hasta ${MAX_MESAS} mesas.`);
      const agregadas = nuevas.length - mesas.length;
      if (!agregadas) falla("Esas mesas ya estaban cargadas.");
      guardarMesas(nuevas);
      return json(res, 201, { ...respuesta(), agregadas });
    }
    if (pathname === "/api/mesas/pdf" && m === "POST") {
      const body = await leerCuerpo(req);
      const urlQR = limpiarDireccion(body.url);
      // soloCarta: un QR sin código de mesa, que muestra la carta sin botones para pedir
      const elegidas = body.soloCarta ? [] : body.codigos === undefined ? mesas : mesas.filter((x) => lista(body.codigos).includes(x.codigo));
      if (!body.soloCarta && !elegidas.length) falla("No hay mesas para imprimir.");
      const pdf = body.soloCarta ? pdfCarta(urlQR + "/") : pdfMesas(elegidas, (x) => `${urlQR}/?m=${x.codigo}`);
      if (ajustes.urlQR !== urlQR) {
        ajustes = { ...ajustes, urlQR };
        escribirJSON(AJUSTES_FILE, ajustes);
      }
      res.writeHead(200, { ...SEGURIDAD, "Content-Type": "application/pdf", "Cache-Control": "no-store" });
      return res.end(pdf);
    }
    if (pathname === "/api/mesas/borrar" && m === "POST") {
      const codigos = new Set(lista((await leerCuerpo(req)).codigos));
      guardarMesas(mesas.filter((x) => !codigos.has(x.codigo)));
      return json(res, 200, respuesta());
    }
    const mUna = /^\/api\/mesas\/([A-Z0-9]{8})(\/renovar)?$/.exec(pathname);
    if (mUna && (mUna[2] ? m === "POST" : m === "DELETE")) {
      if (!buscarMesa(mUna[1])) return json(res, 404, { error: "Esa mesa ya no está. Recargá la página." });
      guardarMesas(mUna[2]
        ? mesas.map((x) => (x.codigo === mUna[1] ? { ...x, codigo: codigoNuevo() } : x))
        : mesas.filter((x) => x.codigo !== mUna[1]));
      return json(res, 200, respuesta());
    }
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
    cerrarSesion(tokenDe(req));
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
    const body = await leerCuerpo(req);
    const mesa = buscarMesa(body.codigo);
    if (!mesa) return json(res, 403, { error: "Para pedir, escaneá el QR de tu mesa." });
    if (demasiadosPedidos(ipCliente(req), mesa.codigo)) {
      return json(res, 429, { error: "Mandaste varios pedidos seguidos. Esperá un momento o llamá a un mozo." });
    }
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
      mesa: mesa.numero,
      zona: mesa.zona,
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
    return json(res, 201, { id: pedido.id, codigo: pedido.codigo, numero: pedido.numero, mesa: pedido.mesa, zona: pedido.zona, estado: pedido.estado });
  }

  // Avisos desde la mesa: llamar al mozo o pedir la cuenta. Viajan como los pedidos, con "tipo" y sin número ni productos.
  if (pathname === "/api/avisos" && m === "POST") {
    if (!ajustes.pedidosActivos) return json(res, 403, { error: "Los avisos desde la mesa están desactivados en este momento." });
    const body = await leerCuerpo(req);
    const mesa = buscarMesa(body.codigo);
    if (!mesa) return json(res, 403, { error: "Para avisar, escaneá el QR de tu mesa." });
    if (!AVISOS.includes(body.tipo)) falla("Aviso inválido.");
    const pago = body.tipo === "cuenta" ? body.pago : "";
    if (body.tipo === "cuenta" && !PAGOS.includes(pago)) falla("Elegí cómo vas a pagar.");
    // Si ya hay uno igual esperando, no se repite en la caja
    let aviso = pedidos.find((p) => p.estado === "nuevo" && p.tipo === body.tipo && p.codigoMesa === mesa.codigo);
    if (!aviso) {
      if (demasiadosPedidos(ipCliente(req), mesa.codigo)) {
        return json(res, 429, { error: "Mandaste varios avisos seguidos. Esperá un momento." });
      }
      const ahora = new Date().toISOString();
      aviso = {
        id: crypto.randomUUID(), codigo: crypto.randomBytes(8).toString("hex"), codigoMesa: mesa.codigo,
        tipo: body.tipo, pago, mesa: mesa.numero, zona: mesa.zona, items: [], nota: "", total: 0,
        estado: "nuevo", creado: ahora, actualizado: ahora,
      };
      pedidos.push(aviso);
    } else if (aviso.pago !== pago) {
      aviso.pago = pago; // cambió de idea sobre cómo pagar
    }
    guardarPedidos();
    avisarPantallas();
    return json(res, 201, { id: aviso.id, codigo: aviso.codigo, estado: aviso.estado });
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

// ---------- Apagado prolijo ----------
// Railway manda SIGTERM en cada actualización. Los datos ya están en disco; se cierran las conexiones y se sale.
function apagar() {
  console.log("Apagando el servidor…");
  server.close(() => process.exit(0));
  for (const res of pantallas) res.end();
  server.closeIdleConnections?.();
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGTERM", apagar);
process.on("SIGINT", apagar);
