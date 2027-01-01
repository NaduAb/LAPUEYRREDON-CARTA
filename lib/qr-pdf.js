// PDF para imprenta con los QR de las mesas: una página por mesa, pieza de 100 × 150 mm.
// Todo vectorial y en CMYK, textos en curvas, 3 mm de sangrado y marcas de corte. El QR va en negro 100% (una sola tinta).
const zlib = require("node:zlib");
const qrcode = require("./qrcode.js");
const LETRAS = require("./letras.json"); // contornos de Bowlby One, Jost y Sacramento (licencia OFL)

const ANCHO = 100, ALTO = 150, SANGRADO = 3, MARGEN = 10; // mm
const PT = 72 / 25.4;
const COLOR = {
  rojo: "0 .84 .70 0", crema: ".03 .05 .32 0", verde: ".52 0 .34 0",
  vino: ".45 .90 .65 .60", bordo: ".30 .82 .58 .35", blanco: "0 0 0 0", negro: "0 0 0 1",
};
const n = (v) => String(Math.round(v * 1000) / 1000);

// ---------- Textos convertidos a curvas ----------
function letras(fuente, texto) {
  const f = LETRAS[fuente];
  return [...texto].map((c) => f[c] || f[c.normalize("NFD")[0]]).filter(Boolean);
}
const anchoTexto = (fuente, texto) => letras(fuente, texto).reduce((s, l) => s + l[0], 0) / 1000;
function escribir(fuente, texto, { x, y, tam, color, maximo }) {
  const ancho = anchoTexto(fuente, texto);
  if (maximo && ancho * tam > maximo) tam = maximo / ancho;
  let cx = x === undefined ? (ANCHO - ancho * tam) / 2 : x; // sin x: centrado
  const k = tam / 1000;
  let s = `${COLOR[color]} k\n`;
  for (const [avance, trazo] of letras(fuente, texto)) {
    if (trazo) s += `q ${k.toFixed(6)} 0 0 ${k.toFixed(6)} ${n(cx)} ${n(y)} cm ${trazo} f Q\n`;
    cx += avance * k;
  }
  return s;
}

// ---------- Formas ----------
const rect = (x, y, w, h, color) => `${COLOR[color]} k ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f\n`;
function redondeado(x, y, w, h, r) {
  const c = r * 0.4477, X = x + w, Y = y + h;
  return `${n(x + r)} ${n(y)} m ${n(X - r)} ${n(y)} l ${n(X - c)} ${n(y)} ${n(X)} ${n(y + c)} ${n(X)} ${n(y + r)} c ` +
    `${n(X)} ${n(Y - r)} l ${n(X)} ${n(Y - c)} ${n(X - c)} ${n(Y)} ${n(X - r)} ${n(Y)} c ` +
    `${n(x + r)} ${n(Y)} l ${n(x + c)} ${n(Y)} ${n(x)} ${n(Y - c)} ${n(x)} ${n(Y - r)} c ` +
    `${n(x)} ${n(y + r)} l ${n(x)} ${n(y + c)} ${n(x + c)} ${n(y)} ${n(x + r)} ${n(y)} c h`;
}
function dibujarQR(url, x, y, lado) {
  const qr = qrcode(0, "Q"); // corrección alta: aguanta rayones y manchas
  qr.addData(url);
  qr.make();
  const m = qr.getModuleCount(), t = lado / m;
  let s = `${COLOR.negro} k\n`;
  for (let f = 0; f < m; f++) {
    for (let c = 0; c < m; c++) {
      if (!qr.isDark(f, c)) continue;
      let fin = c;
      while (fin + 1 < m && qr.isDark(f, fin + 1)) fin++;
      // cada tramo baja un pelo sobre la fila siguiente para que no queden hilos blancos
      const solape = f + 1 < m ? 0.01 : 0;
      s += `${n(x + c * t)} ${n(y + lado - (f + 1) * t - solape)} ${n((fin - c + 1) * t)} ${n(t + solape)} re\n`;
      c = fin;
    }
  }
  return s + "f\n";
}
function marcasDeCorte() {
  let s = "/Registro CS 1 SCN .09 w\n";
  const a = SANGRADO + 1, b = MARGEN - 1;
  for (const [x, dx] of [[0, -1], [ANCHO, 1]]) {
    for (const [y, dy] of [[0, -1], [ALTO, 1]]) {
      s += `${n(x + dx * a)} ${n(y)} m ${n(x + dx * b)} ${n(y)} l S ${n(x)} ${n(y + dy * a)} m ${n(x)} ${n(y + dy * b)} l S\n`;
    }
  }
  return s;
}

// ---------- Una pieza ----------
const textosMesa = (mesa) => ({ llamada: "Escaneá y pedí desde tu mesa", titulo: "Mesa " + mesa.numero, pie: mesa.zona });
const SOLO_CARTA = { llamada: "Escaneá y mirá la carta", titulo: "Nuestra carta", pie: "Para pedir, llamá a un mozo" };

function pieza({ llamada, titulo, pie }, url) {
  const B = SANGRADO;
  let s = `q ${n(PT)} 0 0 ${n(PT)} ${n(MARGEN * PT)} ${n(MARGEN * PT)} cm\n`;
  s += `q ${-B} ${-B} ${ANCHO + 2 * B} ${ALTO + 2 * B} re W n\n`;
  s += rect(-B, -B, ANCHO + 2 * B, ALTO + 2 * B, "rojo");
  s += `${COLOR.verde} K .5 w\n`;
  for (let y = 36; y < 170; y += 13) {
    s += `-5 ${y} m 18 ${y + 11} 36 ${y - 11} 60 ${y + 1} c 78 ${y + 10} 92 ${y + 8} 108 ${y + 3} c S\n`;
  }
  // Marca
  s += escribir("script", "La", { x: 10, y: 133, tam: 17, color: "crema" });
  s += escribir("titulo", "PUEYRREDON", { x: 7.8, y: 119.2, tam: 20, maximo: 86, color: "vino" });
  s += escribir("titulo", "PUEYRREDON", { x: 7, y: 120, tam: 20, maximo: 86, color: "crema" });
  // QR
  s += `${COLOR.blanco} k ${COLOR.vino} K .9 w ${redondeado(15, 44, 70, 70, 6)} B\n`;
  s += dibujarQR(url, 23, 52, 54);
  // Pie
  s += `${COLOR.vino} k ${redondeado(11, 33.2, 78, 8.6, 4.3)} f\n`;
  s += escribir("texto", llamada, { y: 35.7, tam: 5.6, maximo: 72, color: "crema" });
  s += rect(-B, -B, ANCHO + 2 * B, 33, "crema");
  s += escribir("titulo", titulo, { y: pie ? 13.5 : 9, tam: 17, maximo: 86, color: "vino" });
  if (pie) s += escribir("texto", pie, { y: 6.5, tam: 5.6, maximo: 86, color: "vino" });
  s += "Q\n" + marcasDeCorte() + "Q\n";
  return s;
}

// ---------- Archivo PDF ----------
const pdfMesas = (mesas, urlDe) => crearPDF(mesas.map((m) => pieza(textosMesa(m), urlDe(m))));
const pdfCarta = (url) => crearPDF([pieza(SOLO_CARTA, url)]);

function crearPDF(piezas) {
  const objetos = [];
  const agregar = (contenido) => objetos.push(Buffer.isBuffer(contenido) ? contenido : Buffer.from(contenido, "latin1"));
  const caja = (m) => `[${[m, m, 2 * MARGEN + ANCHO - m, 2 * MARGEN + ALTO - m].map((v) => n(v * PT)).join(" ")}]`;
  agregar("<< /Type /Catalog /Pages 2 0 R >>");
  agregar(`<< /Type /Pages /Count ${piezas.length} /Kids [${piezas.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] >>`);
  agregar("<< /Title (QR - La Pueyrredon) /Trapped /False >>");
  agregar("[/Separation /All /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [1 1 1 1] /N 1 >>]");
  piezas.forEach((dibujo, i) => {
    agregar(`<< /Type /Page /Parent 2 0 R /MediaBox ${caja(0)} /BleedBox ${caja(MARGEN - SANGRADO)} /TrimBox ${caja(MARGEN)} ` +
      `/Resources << /ColorSpace << /Registro 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    const datos = zlib.deflateSync(Buffer.from(dibujo, "latin1"));
    agregar(Buffer.concat([Buffer.from(`<< /Length ${datos.length} /Filter /FlateDecode >>\nstream\n`), datos, Buffer.from("\nendstream")]));
  });
  const partes = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1")];
  let pos = partes[0].length;
  const posiciones = objetos.map((o, i) => {
    const p = pos;
    const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from("\nendobj\n")]);
    partes.push(b);
    pos += b.length;
    return p;
  });
  partes.push(Buffer.from(`xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n` +
    posiciones.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("") +
    `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${pos}\n%%EOF\n`));
  return Buffer.concat(partes);
}

module.exports = { pdfMesas, pdfCarta };
