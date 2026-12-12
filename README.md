# Refrigeración 360

Aplicación de gestión de servicios con API propia desplegable en Vercel y PostgreSQL compartido.

## Stack
- React + Vite
- Vercel Functions en `/api`
- PostgreSQL mediante `DATABASE_URL`
- Sesiones JWT en cookie HttpOnly y contraseñas con bcrypt

## Configuración para Vercel
1. Importa este repositorio en Vercel.
2. Añade una base PostgreSQL compatible y copia su cadena de conexión en `DATABASE_URL`.
3. Define `JWT_SECRET` con una cadena aleatoria de al menos 32 caracteres.
4. Ejecuta el contenido de `database/schema.sql` una sola vez en la base PostgreSQL.
5. Despliega el proyecto.

## Primer acceso
En la pantalla de acceso selecciona "Primera vez: crear empresa". La primera cuenta crea la empresa y recibe el rol propietario. Luego el propietario puede crear administradores, trabajadores y clientes.

## Variables obligatorias
- `DATABASE_URL`: conexión PostgreSQL con SSL.
- `JWT_SECRET`: secreto aleatorio privado, solo en variables de entorno de Vercel.

No uses claves privadas en variables `VITE_*` ni las subas al repositorio.

## Estado
La API inicial incluye creación de propietario, inicio/cierre de sesión, consulta y creación de usuarios, órdenes y cambios de estado. Los módulos avanzados (edición de perfil/contraseña, asignación automática, inventario, finanzas completas y eventos push en tiempo real) quedan para las siguientes iteraciones.


## GitHub Pages (frontend estático)

El repositorio puede publicar una versión estática del frontend en GitHub Pages. Vite usa automáticamente la base `/refrigeracion-360/` para ese destino; en Vercel conserva `/`.

**Importante:** GitHub Pages no ejecuta las funciones de servidor de `/api` ni conecta PostgreSQL por sí solo. Para que el frontend publicado allí pueda iniciar sesión, crear solicitudes y usar los módulos, configura en GitHub → Settings → Secrets and variables → Actions → Variables una variable de repositorio:

- `VITE_API_BASE_URL`: origen HTTPS público del backend desplegado en Vercel, sin barra final (por ejemplo, el dominio de producción real del proyecto).

El backend debe permitir solicitudes CORS desde `https://masterpsicologico.github.io` y cookies/sesiones entre orígenes deben estar configuradas correctamente. Si esta variable no está definida, el frontend estático puede cargar, pero las operaciones que requieren `/api` no funcionarán desde GitHub Pages.

El workflow `.github/workflows/pages.yml` compila y publica `dist/` automáticamente al hacer push a `main`. En Vercel no se activa la base path de GitHub Pages.
