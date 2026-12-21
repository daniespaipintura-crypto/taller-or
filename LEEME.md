# App del taller

Un perfil maestro que lo gestiona todo y un perfil por operario, que solo ve las OR que tiene asignadas. El permiso se comprueba en el servidor, no solo en la pantalla.

## Instalarla en el PC del taller (Windows)

1. Haz doble clic en `windows\instalar.bat`. Instala Node.js si falta, deja la app arrancando sola al encender el PC y evita que el PC se suspenda.
2. Se abre http://localhost:3000: crea el perfil maestro con el código inicial que sale en la ventana.
3. Para llegar desde los móviles, el túnel de Cloudflare une este PC con el dominio del taller.
4. En cada móvil Android: abre la dirección en Chrome y elige menú > «Añadir a pantalla de inicio».

Los datos y las fotos están en la carpeta `datos`. Cada hora se comprueba la copia de seguridad: una copia de la base de datos por día (se guardan 30) y todas las fotos, en `datos\copias` (o en la carpeta que indique `DIR_COPIAS`).
La app se actualiza sola: cada 10 minutos mira si hay una versión nueva en GitHub (daniespaipintura-crypto/taller-or), la descarga y se reinicia. La versión anterior queda en `datos\anterior`. Si una versión nueva no consigue arrancar tres veces seguidas, la app vuelve sola a la anterior. Los móviles que tengan la app abierta se recargan solos al llegar una versión nueva. La versión instalada se ve abajo en cualquier pantalla. Para desactivarlo, añade `set ACTUALIZAR=0` en `windows\arrancar.bat`. El registro de errores está en `datos\registro.txt`.

## Uso diario

- Cada OR se divide en apartados (Desmontaje, Reparar, Preparación, Pintura, Montaje y Limpieza). La lista se cambia en «Ajustes».
- El operario pone en marcha, para y valida sus apartados. Para validar uno hace falta al menos una foto hecha en ese apartado; la regla vale también para el maestro. De los de sus compañeros solo ve el nombre y cómo van.
- La OR pasa a «Terminada» sola cuando todos los apartados están validados. Solo el maestro puede reabrir uno o marcar la OR como entregada.
- Cada operario solo puede tener un tiempo en marcha. Si empieza otro apartado, el anterior se para solo.
- Si alguien olvida parar, la app lo avisa en rojo al día siguiente (en la OR y en «Operarios»); el maestro lo corrige dentro de la OR, en «Tiempos».
- La app no tiene ningún campo para datos del propietario: esos se quedan en 4DC. No los escribas en notas ni en los detalles.
- Una OR entregada desaparece de su lista.
- Tras 5 contraseñas fallidas, ese usuario espera 15 minutos. Ponerle una contraseña nueva lo desbloquea.
- Los tiempos son por trabajo; no están pensados como registro legal de jornada.
- Descarga de vez en cuando la copia de los datos desde «Ajustes» (no incluye las fotos).

## Si olvidas la contraseña del maestro

En este PC, abre una ventana de comandos en la carpeta de la app y ejecuta: `node server.js --nueva-clave` (con `set DIR_DATOS=datos` antes).

## Probarla en un ordenador

Instala Node.js 22, abre una terminal en esta carpeta y ejecuta `npm start`. La dirección es http://localhost:3000 y el código inicial sale en la terminal. `npm test` ejecuta las pruebas de permisos.
