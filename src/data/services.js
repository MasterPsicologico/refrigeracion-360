export const DEFAULT_SERVICES = [
  {
    "slug": "alquiler-lavadoras",
    "name": "Alquiler de lavadoras",
    "short_name": "Alquiler",
    "description": "Lavadoras listas para usar, con opciones de duración, entrega y recogida.",
    "equipment": "Lavadora",
    "service_type": "Alquiler",
    "icon": "washing-machine",
    "color": "#0ea5e9",
    "sort_order": 10
  },
  {
    "slug": "reparacion-lavadoras",
    "name": "Reparación de lavadoras",
    "short_name": "Lavadoras",
    "description": "Diagnóstico y reparación de lavadoras domésticas de diferentes marcas y capacidades.",
    "equipment": "Lavadora",
    "service_type": "Reparación",
    "icon": "washing-machine",
    "color": "#f59e0b",
    "sort_order": 20
  },
  {
    "slug": "reparacion-neveras",
    "name": "Reparación de neveras y congeladores",
    "short_name": "Neveras",
    "description": "Atención para neveras, nevecones y congeladores domésticos y comerciales.",
    "equipment": "Nevera o congelador",
    "service_type": "Reparación",
    "icon": "refrigerator",
    "color": "#22c55e",
    "sort_order": 30
  },
  {
    "slug": "aires-acondicionados",
    "name": "Aires acondicionados",
    "short_name": "Aires acondicionados",
    "description": "Instalación, reparación, limpieza y mantenimiento de sistemas de aire acondicionado.",
    "equipment": "Aire acondicionado",
    "service_type": "Mantenimiento",
    "icon": "wind",
    "color": "#06b6d4",
    "sort_order": 40
  },
  {
    "slug": "refrigeracion-comercial",
    "name": "Refrigeración comercial e industrial",
    "short_name": "Refrigeración comercial",
    "description": "Cuartos fríos, vitrinas, congeladores comerciales, máquinas de hielo y equipos industriales.",
    "equipment": "Equipo de refrigeración comercial o industrial",
    "service_type": "Mantenimiento",
    "icon": "factory",
    "color": "#8b5cf6",
    "sort_order": 50
  },
  {
    "slug": "mantenimiento-empresarial",
    "name": "Mantenimiento y contratos empresariales",
    "short_name": "Planes empresariales",
    "description": "Planes preventivos, visitas programadas y mantenimiento recurrente para empresas.",
    "equipment": "Sistemas de refrigeración y climatización",
    "service_type": "Mantenimiento",
    "icon": "clipboard-check",
    "color": "#ec4899",
    "sort_order": 60
  }
];
export const SERVICE_PATHS = DEFAULT_SERVICES.map(service => ({ slug: service.slug, path: '/servicios/' + service.slug }));
