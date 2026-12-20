# App del taller

Un perfil maestro que lo gestiona todo y un perfil por operario, que solo ve las OR que tiene asignadas. El permiso se comprueba en el servidor, no solo en la pantalla.

## Publicarla en internet (Render)

1. Crea una cuenta en github.com y un repositorio **privado**. Pulsa «uploading an existing file» y arrastra el contenido de esta carpeta (incluida la carpeta `public`). `render.yaml` debe quedar en la raíz.
2. Crea una cuenta en render.com con un método de pago. Pulsa **New > Blueprint** y elige ese repositorio.
3. Te pedirá `CODIGO_INICIAL`: inventa un código largo y apúntalo. Solo sirve para crear el perfil maestro.
4. Cuando termine, abre la dirección `https://….onrender.com` y crea el perfil maestro **enseguida**.
5. En «Operarios», crea uno por persona con su usuario y su contraseña (mínimo 8 caracteres). Crea primero la OR en 4DC. Después, en «Órdenes», créala con ese mismo número, marca las piezas en el dibujo, añade los apartados que necesite y asigna cada uno a un operario.
6. En cada móvil Android: abre la dirección en Chrome y elige menú > «Añadir a pantalla de inicio».

No quites el disco `datos` del servicio: ahí están la base de datos y las fotos.

## Uso diario

- Cada OR se divide en apartados (Desmontaje, Reparar, Preparación, Pintura, Montaje y Limpieza). La lista se cambia en «Ajustes».
- El operario pone en marcha, para y valida sus apartados. Para validar uno hace falta al menos una foto hecha en ese apartado; la regla vale también para el maestro. De los de sus compañeros solo ve el nombre y cómo van.
- La OR pasa a «Terminada» sola cuando todos los apartados están validados. Solo el maestro puede reabrir uno o marcar la OR como entregada.
- Cada operario solo puede tener un tiempo en marcha. Si empieza otro apartado, el anterior se para solo.
- Si alguien olvida parar, el maestro lo corrige dentro de la OR, en «Tiempos».
- La app no tiene ningún campo para datos del propietario: esos se quedan en 4DC. No los escribas en notas ni en los detalles.
- Una OR entregada desaparece de su lista.
- Tras 5 contraseñas fallidas, ese usuario espera 15 minutos. Ponerle una contraseña nueva lo desbloquea.
- Los tiempos son por trabajo; no están pensados como registro legal de jornada.
- Descarga de vez en cuando la copia de los datos desde «Ajustes» (no incluye las fotos).

## Si olvidas la contraseña del maestro

En Render, abre «Shell» del servicio y ejecuta: `node server.js --nueva-clave`

## Probarla en un ordenador

Instala Node.js 22, abre una terminal en esta carpeta y ejecuta `npm start`. La dirección es http://localhost:3000 y el código inicial sale en la terminal. `npm test` ejecuta las pruebas de permisos.
