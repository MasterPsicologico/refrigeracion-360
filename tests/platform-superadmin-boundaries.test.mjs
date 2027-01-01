import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the application exposes platform-wide sections only to the configured super administrator', () => {
  const app = read('../src/App.jsx');
  assert.match(app, /platformAdmin=user\.is_platform_super_admin===true/);
  assert.match(app, /\['owner-dashboard','orders','whatsapp','allies','team','payments','ai','catalog','customers'\]\.includes\(id\)\|\|platformAdmin/);
  assert.match(app, /keepTab\('orders',platformAdmin&&<section className="panel">/);
  assert.match(app, /\{\(platformAdmin\|\|admin\)&&<button className="mobile-create-order"/);\n  assert.match(app, /if\(platformAdmin\)\{setShowServicePicker\(true\);return;\}setRentalCreateRequest\(v=>v\+1\);setTab\('orders'\)/);
});

test('organization-wide order creation and detail operations require platform super admin', () => {
  const orders = read('../server/api/orders/index.js');
  const detail = read('../server/api/orders/[id].js');
  assert.match(orders, /await requirePlatformSuperAdmin\(me\)/);
  assert.match(detail, /await requirePlatformSuperAdmin\(me\)/);
  assert.match(detail, /const isAdmin = await isPlatformSuperAdmin\(me\)/);
});

test('global directory, permissions, customers, payments and catalog are protected', () => {
  for (const path of [
    '../server/api/users/index.js',
    '../server/api/permissions/index.js',
    '../server/api/customers/index.js',
    '../server/api/payments/index.js',
    '../server/api/services/index.js',
    '../server/api/technicians/index.js'
  ]) {
    assert.match(read(path), /requirePlatformSuperAdmin|isPlatformSuperAdmin/, path);
  }
});

test('global WhatsApp, AI and notification administration are protected', () => {
  for (const path of [
    '../server/api/whatsapp/conversations.js',
    '../server/api/whatsapp/conversations/[id].js',
    '../server/api/whatsapp/send.js',
    '../server/api/whatsapp/template-send.js',
    '../server/api/whatsapp/interactive-send.js',
    '../server/api/whatsapp/conversations/[id]/order.js',
    '../server/api/ai/knowledge.js',
    '../server/api/ai/metrics.js',
    '../server/api/ai/playground.js',
    '../server/api/ai/meta-readiness.js',
    '../server/api/ai/test.js',
    '../server/api/notifications/health.js'
  ]) {
    assert.match(read(path), /requirePlatformSuperAdmin/, path);
  }
});

test('business admins retain the separate rental analytics and business operations paths', () => {
  const rentalAnalytics = read('../server/api/rentals/analytics.js');
  const businessAccess = read('../server/api/_lib/rental-access.js');
  const analytics = read('../server/api/analytics/dashboard.js');
  assert.match(rentalAnalytics, /rentalBusinessAccess/);
  assert.match(businessAccess, /canManage/);
  assert.match(analytics, /managed_rentals/);
});


test('business admin quick-create opens the active rental business form without exposing the global service picker', () => {
  const app = read('../src/App.jsx');
  const rental = read('../src/components/RentalOperations.jsx');
  assert.match(app, /\(platformAdmin\|\|admin\).*setRentalCreateRequest/);
  assert.match(rental, /openNewOrderRequest>0&&dataLoaded&&permissionVerified&&businessId/);
  assert.match(rental, /data\.business\?\.name\|\|'ALQUILER DE LAVADORAS'/);
  assert.match(rental, /api\('\/rentals\?business_id='\+encodeURIComponent\(businessId\)/);
});
