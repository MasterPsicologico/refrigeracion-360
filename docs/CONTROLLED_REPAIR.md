# Protocolo de reparación controlada

## Regla innegociable
Ninguna reparación asistida o automatizada escribe directamente en `main`, en producción ni en la base de datos de producción.

## Flujo
1. Registrar el diagnóstico y el SHA base de `main`.
2. Crear una rama nueva con prefijo `repair/` desde ese SHA.
3. Limitar el cambio a los archivos y objetivo declarados; conservar el diff.
4. Abrir una Pull Request hacia `main`. La PR permanece sin fusionar.
5. Ejecutar el workflow **Controlled Repair Validation** sobre el SHA exacto de la rama.
6. Si falla cualquier control, la PR queda con estado rojo y no se aprueba ni se fusiona. La rama se conserva para diagnosticar y corregir el problema en otro commit aislado. `main` permanece intacta. Los artefactos de prueba quedan retenidos cuando GitHub alcanza a generarlos.
7. Si todos los controles pasan, la PR permanece abierta para revisión humana. No hay auto-merge ni aprobación automática.
8. Solo el propietario/revisor autorizado decide si fusiona. La aprobación no debe ser delegada al asistente.

## Controles actuales
- Auditoría estructural de imports/rutas.
- Pruebas unitarias y de seguridad del asistente.
- Sintaxis de API.
- Diagnóstico en solo lectura.
- Build de producción.
- Pruebas de navegador Chromium: montaje, consola, viewport móvil/escritorio y formulario de acceso.
- Evidencias de navegador como artefactos de Actions.

## Requisitos de protección de GitHub
En Settings > Rules > Rulesets (o Branches > Branch protection rules), crear una regla para `main`:
- Require a pull request before merging.
- Require approvals: al menos 1.
- Require status checks: **Controlled repair - required validation** y los dos checks de calidad/build que se decidan mantener.
- Require branches to be up to date.
- Block force pushes y deletion.
- No permitir bypass administrativo si se quiere que el propietario también esté sujeto a la regla.
- Desactivar auto-merge hasta que el propietario lo habilite expresamente.

CODEOWNERS es una solicitud de revisión, no una protección por sí sola. La regla debe verificarse en GitHub después de guardarla.

## API real de pruebas y producción
La suite de navegador actual prueba el frontend y la validación del formulario; no demuestra autenticación contra PostgreSQL ni un servidor API desplegado. Para eso se requiere un entorno de staging aislado con base de datos propia y credenciales de prueba. Nunca apuntar la suite de mutación a producción.
La comprobación de producción debe ser independiente y de solo lectura (por ejemplo GET /api/health), sin crear usuarios, órdenes ni modificar datos.
