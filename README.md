# La Pueyrredón · Carta digital y pedidos desde la mesa

Carta digital de **La Pueyrredón** (bar de plaza, Alberdi 3462, Santa Fe), con:

- **Carta pública** para el celular de los clientes.
- **Pedidos desde la mesa**: el cliente arma su pedido, escribe su número de mesa y lo envía.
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
| Carta con mesa (para QR) | http://localhost:8080/?mesa=5 |
| Pantalla de la caja | http://localhost:8080/barra |
| Panel de admin | http://localhost:8080/admin |

Desde otros dispositivos de la misma red WiFi, reemplazá `localhost` por la IP de la computadora (el servidor la muestra al arrancar).

## Contraseña

La contraseña del panel y de la pantalla de la caja está en `config.json`, que **no se sube al repositorio**. Si no existe, el servidor la crea al arrancar con una contraseña al azar y la muestra en pantalla. También se puede definir con la variable de entorno `ADMIN_PASSWORD`. Para cambiarla, editá `config.json` y reiniciá el servidor.

## Archivos

```
server.js            Servidor: carta, admin, pedidos y pantalla de la caja
public/              Páginas (carta, admin, barra), estilos y dibujos
data/carta.json      Productos, precios y secciones (se editan desde /admin)
data/pedidos.json    Pedidos recibidos (no se sube)
data/ajustes.json    Pedidos activados/desactivados (no se sube)
config.json          Contraseña (no se sube; ver config.example.json)
```

El puerto se puede cambiar con la variable de entorno `PORT` (por defecto 8080).
