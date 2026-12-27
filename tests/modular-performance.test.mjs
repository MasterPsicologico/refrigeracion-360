import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('RentalOperations de administración solo se monta dentro de Pedidos', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /keepTab\('orders',\['owner','admin'\]\.includes\(user\.role\)&&<ModuleBoundary><RentalOperations user=\{user\} isVisible=\{tab==='orders'\} openNewOrderRequest=/);
  assert.doesNotMatch(app, /rentalModuleMounted|display:tab==='orders'\?'contents':'none'/);
});

test('no conserva el panel de pedidos de trabajador desactivado ni sus estilos', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /worker-general-orders|user\.role==='technician'&&false/);
  assert.doesNotMatch(css, /worker-general-orders/);
});

test('los módulos diferidos principales tienen límites de carga locales', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  for (const component of ['DashboardInsights','NotificationHealth','OwnerBusinessDashboard','RentalBusinessInsights','RentalOperations','WhatsAppInbox','AIControlCenter','ServiceCatalog','TechnicianNetwork','PaymentsCenter','CustomerBook','PermissionsManager','HelpCenter','ServiceHub','QuickOrderModal','ServiceLanding','RentalLaundryLanding']) {
    assert.match(app, new RegExp('<ModuleBoundary><' + component + '(?:\\s|/>)'));
  }
});
