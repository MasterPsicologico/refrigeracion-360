import React,{Suspense} from 'react';
import{createRoot}from'react-dom/client';
import App from './App.jsx';
import './style.css';
createRoot(document.getElementById('root')).render(
 <React.StrictMode>
  <Suspense fallback={<div className="startup-splash" role="status" aria-live="polite"><div className="startup-splash-brand"><span className="startup-splash-mark" aria-hidden="true">✳</span><span>REFRIGERACIÓN <b>360°</b></span></div><div className="startup-splash-copy"><span className="startup-splash-kicker">SERVICIO TÉCNICO Y MANTENIMIENTO</span><h1>Tus equipos en<br/>buenas manos.<br/><em>Tu tranquilidad también.</em></h1><p>Solicita mantenimiento o reparación de forma rápida. Nuestro equipo recibe tu solicitud y te informa cada avance.</p><span className="startup-splash-status"><i/> Preparando tu experiencia…</span></div><div className="startup-splash-footer">Reparamos hoy, te damos frescura mañana.</div></div>}>
   <App/>
  </Suspense>
 </React.StrictMode>
);