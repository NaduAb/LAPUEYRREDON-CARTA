# La Pueyrredón · Carta digital y pedidos desde la mesa

Carta digital de **La Pueyrredón** (bar de plaza, Alberdi 3462, Santa Fe), con:

- **Carta pública** para el celular de los clientes.
- **Pedidos desde la mesa**: el cliente escanea el QR de su mesa, arma el pedido y lo envía. Sin el QR, la carta es solo para mirar.
- **Llamar al mozo y pedir la cuenta** (con la forma de pago) desde el mismo QR de la mesa.
- **Pantalla de la caja** (`/barra`): la cajera recibe cada pedido al instante, con sonido, para adicionarlo a la mesa en el sistema de caja. Tiene ventana flotante (Picture-in-Picture) para dejarla encima de otros programas.
- **Panel de admin** (`/admin`): cambiar precios, descripciones y disponibilidad de cada producto, y activar o desactivar los pedidos desde la mesa.

No usa dependencias externas: solo hace falta [Node.js](https://nodejs.org) 18 o superior.

## Cómo usarlo

```bash
node server.js
```

O en Windows, doble clic en `Iniciar carta.bat`.

| Página | Dirección |
|---|---|
| Carta | http://localhost:8080 |
| Pantalla de la caja | http://localhost:8080/barra |
| Panel de admin | http://localhost:8080/admin |

Desde otros dispositivos de la misma red WiFi, reemplazá `localhost` por la IP de la computadora (el servidor la muestra al arrancar).

## Contraseña

La contraseña del panel y de la pantalla de la caja está en `config.json`, que **no se sube al repositorio**. Si no existe, el servidor la crea al arrancar con una contraseña al azar y la muestra en pantalla. También se puede definir con la variable de entorno `ADMIN_PASSWORD`. Para cambiarla, editá `config.json` y reiniciá el servidor.

## Archivos

```
server.js            Servidor: carta, admin, pedidos y pantalla de la caja
lib/                 Generador del PDF con los QR (incluye qrcode-generator, licencia MIT)
public/              Páginas (carta, admin, barra), estilos y dibujos
data/carta.json      Productos, precios y secciones (se editan desde /admin)
data/pedidos.json    Pedidos recibidos (no se sube)
data/ajustes.json    Pedidos activados/desactivados (no se sube)
data/mesas.json      Mesas y los códigos de sus QR (no se sube)
data/copias/         Versiones anteriores de la carta (no se sube)
data/sesiones.json   Sesiones abiertas del panel y la caja (no se sube)
config.json          Contraseña (no se sube; ver config.example.json)
```

El puerto se puede cambiar con la variable de entorno `PORT` (por defecto 8080).

## Mesas y QR

En `/admin`, sección **Mesas y QR**:

1. Cargar las mesas por rango (por ejemplo, zona "Vereda", de la 1 a la 20). El mismo número puede repetirse en zonas distintas.
2. Escribir la dirección definitiva de la carta, que queda fija dentro de cada QR.
3. Descargar el PDF: una página por mesa, 100 × 150 mm, CMYK, vectorial, 3 mm de sangrado, marcas de corte y QR en negro 100%.

**QR solo para ver la carta** baja la misma pieza sin código de mesa: muestra la carta sin botones para pedir y es igual para todo el bar.

Cada mesa tiene un código propio al azar. Si un QR se usa mal, **Cambiar código** lo anula y hay que reimprimir solo ese. Los códigos están en `data/mesas.json`: si se pierde, los QR impresos dejan de funcionar, por eso se incluyen en **Descargar copia**.

## Copias de seguridad

En `/admin`, sección **Copias de seguridad**:

- Cada vez que se guardan cambios queda una copia de la carta anterior. Se conservan las últimas 30 y, además, la última de cada uno de los últimos 30 días con cambios. Se vuelve a cualquiera con **Restaurar**.
- **Descargar copia** baja la carta, los pedidos y los códigos de los QR a la computadora. Conviene hacerlo una vez por semana: las copias automáticas están en el mismo disco que los datos, y el archivo es lo que queda si ese disco falla.
- **Restaurar desde un archivo** recupera la carta de una copia descargada y las mesas que falten, con sus QR originales. Los pedidos quedan en el archivo como historial, no se vuelven a cargar.

## Publicar en Railway

Configuración del servicio, creado a partir de este repositorio de GitHub:

| Ajuste | Valor |
|---|---|
| Variable `ADMIN_PASSWORD` | Una contraseña larga, distinta de la de la compu |
| Volumen | Montado en `/data` |
| Start command | `node server.js` |
| Healthcheck path | `/api/salud` |
| Réplicas | 1 (los pedidos en vivo se manejan en un solo proceso) |
| Región | US East, la más cercana a Santa Fe |
| Serverless | Desactivado |
| Backups del volumen | Requieren el plan Pro. Sin él, usar las copias del panel (ver abajo) |
| Dominio | Settings → Networking → Public Networking → Generate Domain, o + Custom Domain |

Si falta la contraseña o el volumen, el servidor no arranca y lo explica en los logs. `PORT` y la ubicación del volumen las define Railway: no hay que cargarlas.

### Para tener en cuenta

- **La carta que vale es la del volumen.** `data/carta.json` solo se copia en el primer arranque. Después, los precios se cambian desde `/admin`; editar el archivo en GitHub no los modifica.
- **Actualizar con el bar cerrado.** Cada actualización corta el servicio unos segundos. La caja se reconecta sola y no pide la contraseña, pero hay que volver a tocar "Activar sonido" y abrir la ventana flotante.
- **Cambiar `ADMIN_PASSWORD` cierra todas las sesiones** abiertas del panel y de la caja.
- **Imprimir los QR recién con la dirección definitiva**, porque la llevan adentro.
