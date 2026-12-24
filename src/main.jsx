import React,{Suspense} from 'react';
import{createRoot}from'react-dom/client';
import App from './App.jsx';
import './style.css';
createRoot(document.getElementById('root')).render(
 <React.StrictMode>
  <Suspense fallback={<div className="public-loading">Preparando Refrigeración 360…</div>}>
   <App/>
  </Suspense>
 </React.StrictMode>
);