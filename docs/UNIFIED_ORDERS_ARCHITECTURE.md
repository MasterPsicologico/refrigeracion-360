# Arquitectura propuesta: bandeja unificada de órdenes

## Objetivo

Unificar la consulta y presentación de órdenes de Refrigeración 360 sin duplicar registros ni mezclar los permisos de plataforma con los permisos de cada negocio.

La bandeja será una vista de lectura compuesta. Las fuentes operativas continúan siendo las tablas originales:
- `service_orders`: servicios generales.
- `rental_orders`: alquileres, siempre delimitados por `rental_business_id` y `organization_id`.

No se copiarán alquileres a `service_orders`.

## Modelo de autoridad

### Súper administrador de plataforma
En el modelo actual, la cuenta de plataforma con `users.role = 'owner'` es la única identidad de propietario de la organización (el esquema tiene un índice único parcial para owner por organización). Esa autoridad debe ser la única que habilite la vista global.

- Puede consultar todos los servicios generales de su organización.
- Puede consultar alquileres de todas las empresas de alquiler de su organización.
- Puede filtrar por negocio, categoría, estado y fecha.
- La condición debe validarse en el servidor; ocultar o mostrar componentes React no es control de seguridad.

### Administrador de una empresa de alquiler
El permiso de administración de una tienda procede de `rental_business_members.role = 'admin'`, no de `users.role = 'owner'`.

- Solo consulta órdenes de los `rental_business_id` en los que tenga membresía activa de administración.
- No obtiene vista global por tener acceso de administración a una tienda.
- No puede consultar empresas vecinas ni órdenes de otros negocios.
- Las acciones de gestión siguen pasando por `rentalBusinessAccess`.

### Trabajador
- Consulta únicamente órdenes asignadas a él y permitidas por las reglas existentes de `rentalBusinessAccess`.
- No recibe la vista global ni las órdenes de otras personas.

## Arquitectura de lectura

1. Crear una consulta/read-model para la bandeja, sin escribir ni duplicar datos.
2. Para el súper administrador, combinar mediante `UNION ALL` (o consultas separadas normalizadas en el servidor) las filas de `service_orders` y `rental_orders` de su organización.
3. Para administradores de negocio, consultar solo `rental_orders` de las empresas donde su membresía activa tenga `role='admin'`. Los servicios generales no tienen actualmente una relación explícita con `rental_business_id`; no se deben exponer a administradores de tienda hasta que exista una asociación de negocio verificable.
4. Para trabajadores, mantener el alcance asignado actual; no ampliar permisos como efecto secundario de la unificación.
5. Normalizar campos de presentación sin borrar la identidad original:
   - `source_type`: `service` o `rental`.
   - `source_id`: ID de la tabla original.
   - `business_id` y `business_name` para alquileres.
   - `category_slug`, `category_name`, `status`, `created_at`, `last_activity_at`.
   - Datos de cliente y asignación, con nombres separados para entrega y recogida cuando aplique.
6. Las acciones sobre una tarjeta deben dirigir al endpoint original correspondiente. Nunca enviar un ID de alquiler al endpoint de servicios generales ni viceversa.

## Reglas de estados

- Un alquiler debe aparecer en la bandeja desde su creación, aunque esté sin trabajador o sin entrega.
- La falta de asignación no oculta la tarjeta: se presenta como pendiente de asignación.
- Se muestra el estado logístico real del alquiler (entrega, en uso, recogida, finalizado o cancelado) sin convertirlo artificialmente en un estado de reparación.
- El fin de la entrega no equivale al fin del alquiler; el ciclo de recogida permanece separado.
- Los servicios generales conservan sus estados e historial actuales.

## Filtros y sincronización

- Filtros por negocio, categoría, estado, fecha y búsqueda de cliente/dirección.
- La fecha de un alquiler se basa en su fecha de creación/operación según la regla acordada; no se debe usar una fecha nula de agenda de servicios.
- Los contadores y calendario deben calcularse sobre el mismo conjunto autorizado que alimenta las tarjetas.
- Refrescos/realtime deben volver a consultar la misma fuente unificada; no mantener contadores independientes que discrepen de las tarjetas.
- Orden estable por actividad más reciente, con desempate por creación.

## Seguridad y aislamiento

- La autorización se resuelve en servidor usando usuario autenticado, organización y membresías activas.
- No confiar en `business_id`, `role` ni `is_global` enviados por el cliente.
- Toda consulta de alquiler exige coincidencia de `organization_id` y `rental_business_id`.
- Un administrador de tienda nunca recibe el conjunto de empresas de la organización.
- Mantener `orders.view` como permiso de módulo para servicios generales; la membresía de negocio delimita el acceso a alquileres.
- No cambiar roles existentes ni promover administradores de negocio a owner.

## Plan de implementación en esta rama

### Fase 1 — Auditoría de contratos (sin migraciones)
- Confirmar los campos reales de `rental_orders`, `rental_businesses`, `rental_business_members`, `service_orders` y permisos.
- Identificar las acciones de cada tarjeta y separarlas por tipo de fuente.
- Definir un esquema de respuesta común versionado para el tablero.

### Fase 2 — API de lectura segura
- Implementar un endpoint/read-model específico para la bandeja.
- Añadir ramas explícitas: súper administrador, administrador de negocio y trabajador.
- Rechazar acceso si no hay organización o membresía válida.
- Mantener el endpoint de creación de servicios sin cambios.

### Fase 3 — Interfaz unificada
- Súper administrador: panel global con filtros de negocio y categoría.
- Administrador de negocio: solo su tienda y sus alquileres autorizados.
- Trabajador: su bandeja asignada.
- Tarjetas visualmente identificables por negocio y tipo de operación.
- Acciones y detalles despachados al endpoint correcto según `source_type`.

### Fase 4 — Pruebas
- Owner ve servicios generales y alquileres de todas las empresas de su organización.
- Admin de LavaExpress ve solo LavaExpress.
- Admin de otra tienda ve solo su propia tienda, aunque ambas pertenezcan a la misma organización.
- Trabajador A no ve órdenes asignadas al trabajador B.
- Alquiler sin asignar aparece como pendiente.
- Alquiler en uso sigue visible hasta la recogida/cierre.
- Filtros, fechas, contadores y búsqueda coinciden con las tarjetas.
- Acceso directo por API a un ID de otra empresa devuelve 403/404 sin filtrar datos.
- Servicios generales siguen funcionando y no se duplican alquileres.

### Fase 5 — Entrega para revisión
- Ejecutar pruebas automatizadas y build.
- Revisar diff contra el commit base.
- No fusionar a `main`, no desplegar a producción y no ejecutar cambios de datos hasta aprobación explícita.

## Restricciones de esta rama

- No alterar registros reales ni ejecutar migraciones destructivas.
- No cambiar la creación ni el flujo operativo de alquileres salvo que una prueba demuestre un contrato incompatible y el cambio sea aislado.
- No desplegar ni fusionar sin aprobación.
