export const PERMISSIONS = [
 {key:'dashboard.view',module:'Panel principal',action:'Ver indicadores',description:'Consultar resumen del negocio y estadísticas.'},
 {key:'orders.view',module:'Órdenes',action:'Ver órdenes',description:'Consultar órdenes de servicio de la empresa.'},
 {key:'orders.create',module:'Órdenes',action:'Crear órdenes',description:'Registrar nuevas órdenes de servicio.'},
 {key:'orders.update',module:'Órdenes',action:'Actualizar órdenes',description:'Cambiar estados y agregar notas a órdenes.'},
 {key:'orders.assign',module:'Órdenes',action:'Asignar técnicos',description:'Asignar o reasignar técnicos a servicios.'},
 {key:'team.view',module:'Equipo',action:'Ver equipo',description:'Consultar integrantes y sus perfiles.'},
 {key:'team.manage',module:'Equipo',action:'Administrar equipo',description:'Crear, editar, activar, desactivar y eliminar usuarios.'},
 {key:'whatsapp.view',module:'WhatsApp',action:'Ver conversaciones',description:'Consultar la bandeja y los mensajes.'},
 {key:'whatsapp.reply',module:'WhatsApp',action:'Responder mensajes',description:'Enviar mensajes y plantillas a clientes.'},
 {key:'whatsapp.manage',module:'WhatsApp',action:'Administrar conversaciones',description:'Asignar conversaciones y crear órdenes desde ellas.'},
 {key:'allies.view',module:'Red de aliados',action:'Ver aliados',description:'Consultar perfiles y competencias de técnicos.'},
 {key:'allies.manage',module:'Red de aliados',action:'Administrar aliados',description:'Verificar perfiles, habilidades y certificaciones.'},
 {key:'payments.view',module:'Finanzas',action:'Ver finanzas',description:'Consultar pagos, comisiones y liquidaciones autorizadas.'},
 {key:'payments.manage',module:'Finanzas',action:'Administrar finanzas',description:'Verificar cobros y registrar liquidaciones.'},
 {key:'reports.view',module:'Reportes',action:'Ver reportes',description:'Consultar informes operativos y financieros.'}
];
export const ROLES = ['admin','technician','customer'];
export const DEFAULT_PERMISSIONS = {
 admin: PERMISSIONS.map(p=>p.key).filter(k=>k!=='team.manage'),
 technician: ['dashboard.view','orders.view','orders.update','payments.view'],
 customer: []
};
export const ROLE_LABELS = {owner:'Propietario',admin:'Administrador',technician:'Trabajador',customer:'Cliente'};
