/**
 * Production-build regression against a synthetic v3 SQLite fixture.
 * No Turso, SMTP, WhatsApp, or production services are used.
 * Run: npm run build && node --test tests/owner-controls.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { mkdtemp, readFile, rm, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import net from 'node:net';
import { once } from 'node:events';
import { createRequire } from 'node:module';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const password = 'synthetic-owner-password-test';
const cashierPassword = 'synthetic-shop-password-test';

async function port() {
  const s = net.createServer();
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  const p = s.address().port;
  await new Promise((resolve) => s.close(resolve));
  return p;
}

function shopMonth() {
  return new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 7);
}

function boundary(month) {
  return new Date(Date.parse(month + '-01T00:00:00Z') - 5 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
}

function previousMonth(month) {
  const d = new Date(month + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

function rows(result) {
  return result.rows.map((r) => Object.fromEntries(Object.keys(r).map((k) => [k, r[k]])));
}

test('v3 migration, owner authorization, monthly cash flow, reconciliation, and cashier regression', { timeout: 120_000 }, async (t) => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'hafiz-pos-test-'));
  const db = createClient({ url: 'file:' + path.join(dataDir, 'pos.db') });
  const month = shopMonth();
  const prior = previousMonth(month);
  const start = boundary(month);
  const old = boundary(prior);
  await db.executeMultiple(await readFile(new URL('./fixtures/schema-v3.sql', import.meta.url), 'utf8'));
  const statement = (sql, ...args) => ({ sql, args });
  await db.batch([
    "INSERT INTO settings (key,value) VALUES ('shopName','Synthetic Shop'),('receiptFooter','Thank you'),('privateTestKey','private-value'),('reportEmails','nobody@example.invalid')",
    "INSERT INTO items (id,name,name_key,category,cost_price,sale_price,quantity) VALUES (1,'Test pen','testpen','Test',20,50,100)",
    "INSERT INTO stock_batches (item_id, quantity, cost_price) VALUES (1,100,20)",
    "INSERT INTO customers (id,name,balance) VALUES (1,'Synthetic customer',600)",
    "INSERT INTO suppliers (id,name,balance) VALUES (1,'Synthetic supplier',400)",
    statement("INSERT INTO bills (id,bill_number,payment_type,total,status,created_at) VALUES (1,'CASH1','CASH',1000,'PARTIAL_RETURN',?)",start),
    statement("INSERT INTO bills (id,bill_number,payment_type,total,status,created_at) VALUES (2,'CARD1','CARD',500,'RETURNED',?)",start),
    statement("INSERT INTO bills (id,bill_number,payment_type,total,status,created_at) VALUES (3,'OLD1','CASH',1000,'PARTIAL_RETURN',?)",old),
    statement("INSERT INTO bills (id,bill_number,customer_id,payment_type,total,created_at) VALUES (4,'UD1',1,'UDHAAR',900,?)",start),
    "INSERT INTO bill_items (bill_id,item_id,name,quantity,price,total,cost_price) VALUES(1,1,'Test pen',20,50,1000,20)",
    statement("INSERT INTO customer_ledger (customer_id,amount,type,date,method) VALUES (1,200,'PAYMENT',?,'CARD')",start),
    statement("INSERT INTO customer_ledger (customer_id,amount,type,bill_id,date) VALUES (1,70,'PAYMENT',4,?)",start),
    statement("INSERT INTO returns (return_number,bill_id,refund_amount,refund_method,created_at) VALUES ('RET1',2,500,'CASH',?),('RET2',3,100,'CASH',?),('RET3',4,30,'CASH',?),('RET4',4,70,'UDHAAR_ADJUST',?)",start,start,start,start),
    statement("INSERT INTO purchases (id,purchase_number,supplier_id,supplier_name,payment_type,total,created_at,notes) VALUES (1,'PO1',1,'Synthetic supplier','CASH',350,?,'School supplies'),(2,'PO2',1,'Synthetic supplier','CREDIT',400,?,'On account'),(3,'POOLD',1,'Synthetic supplier','CREDIT',600,?,'Prior credit')",start,start,old),
    "INSERT INTO purchase_items (purchase_id,item_id,name,quantity,cost_price,total) VALUES (1,1,'Synthetic notebooks',5,70,350),(2,1,'Synthetic pencils',20,20,400)",
    statement("INSERT INTO supplier_ledger (supplier_id,amount,type,date,notes) VALUES (1,100,'PAYMENT',?,'Partial invoice payment')",start),
    statement("INSERT INTO expenses (category,description,amount,payment_method,expense_date) VALUES ('Electricity','Shop power bill',50,'CASH',?),('Rent','Basement rent',20,'CARD',?)",month+'-01',month+'-01'),
    "INSERT INTO activity_log (action,item_id,item_name,reason,details) VALUES ('ADJUST',1,'Test pen','test','test activity')",
    "INSERT INTO report_runs (kind,period) VALUES ('daily','2025-01-01')",
  ], 'write');
  async function snapshot() {
    const tables = rows(await db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'monthly_net_adjustments' ORDER BY name"));
    const result = {};
    for (const {name} of tables) {
      const tableRows = rows(await db.execute('SELECT * FROM '+name));
      result[name] = name === 'settings' ? tableRows.filter((r) => r.key !== 'schema_version') : tableRows;
    }
    return result;
  }
  const before = await snapshot();
  const p = await port();
  await cp('public', '.next/standalone/public', { recursive: true });
  await cp('.next/static', '.next/standalone/.next/static', { recursive: true });
  const env = {
    ...process.env, DATA_DIR: dataDir, APP_PASSWORD: cashierPassword, OWNER_PASSWORD: password,
    TURSO_DATABASE_URL: '', TURSO_AUTH_TOKEN: '', SMTP_USER: '', SMTP_PASS: '',
    OWNER_REPORT_EMAIL: '', CRON_SECRET: '', DISABLE_REPORT_SCHEDULER: '1', NODE_ENV: 'production',
    HOSTNAME: '127.0.0.1', PORT: String(p),
  };
  const server = spawn(process.execPath, ['.next/standalone/server.js'], { env, stdio: ['ignore','pipe','pipe'] });
  let logs = '';
  server.stdout.on('data', (d) => logs += d);
  server.stderr.on('data', (d) => logs += d);
  t.after(async () => {
    if (server.exitCode === null) { server.kill(); await Promise.race([once(server,'exit'),pause(3000)]); }
    db.close();
    await rm(dataDir,{recursive:true,force:true});
  });
  const base = 'http://127.0.0.1:' + p;
  async function request(route, { method='GET', body, cookie='', status=200 }={}) {
    const res = await fetch(base + route, {
      method, redirect:'manual', headers:{...(cookie ? { Cookie:cookie } : {}), ...(body !== undefined ? {'Content-Type':'application/json'} : {})},
      ...(body !== undefined ? { body:JSON.stringify(body) } : {}),
    });
    assert.equal(res.status, status, method+' '+route+' '+res.status+' '+(res.status >= 500 ? await res.clone().text() : '')+'\n'+logs);
    return res;
  }
  for (let i=0;i<60;i++) {
    try { await fetch(base+'/login'); break; } catch { if (i===59) throw Error(logs); await pause(250); }
  }
  // Whole-app lock stays intact.
  await request('/api/items', {status:401});
  await request('/api/auth/login',{method:'POST',body:{password:'wrong'},status:401});
  const login = await request('/api/auth/login',{method:'POST',body:{password:cashierPassword}});
  const shop = login.headers.get('set-cookie').split(';')[0];
  await request('/api/dashboard',{cookie:shop});
  assert.deepEqual(await snapshot(), before, 'migration must not modify existing rows');
  assert.equal((await db.execute("SELECT value FROM settings WHERE key='schema_version'")).rows[0].value,'4');
  console.log('PASS: existing v3 rows unchanged after v4 migration');

  for (const route of ['/stock/manage','/expenses','/activity','/net-total','/settings']) {
    const res=await request(route,{cookie:shop,status:307});
    assert.match(res.headers.get('location'), /\/owner-unlock\?next=/);
  }
  for (const route of ['/api/expenses','/api/activity','/api/net-total','/api/items?id=1&history=1','/api/items?duplicates=1','/api/settings?owner=1']) {
    await request(route,{cookie:shop,status:403});
  }
  for (const [route,method] of [['/api/settings','PUT'],['/api/items','POST'],['/api/items','PUT'],['/api/items?id=1','DELETE'],['/api/items/adjust','POST'],['/api/items/merge','POST'],['/api/expenses','POST'],['/api/expenses?id=1','DELETE'],['/api/net-total','POST']]) {
    await request(route,{cookie:shop,method,body:{},status:403});
  }
  for (const route of ['/billing','/stock','/purchases','/udhaar','/reports','/send-report','/api/items','/api/purchases','/api/customers','/api/suppliers','/api/bills','/api/reports/monthly']) await request(route,{cookie:shop});
  const publicSettings=await (await request('/api/settings',{cookie:shop})).json();
  assert.equal(publicSettings.shopName, 'Synthetic Shop');
  assert.equal(publicSettings.reportEmails, undefined);
  assert.equal(publicSettings.privateTestKey, undefined);
  await request('/api/auth/owner',{cookie:shop,method:'POST',body:{password:cashierPassword},status:401});
  const unlock=await request('/api/auth/owner',{cookie:shop,method:'POST',body:{password}});
  const token=unlock.headers.get('set-cookie');
  assert.match(token,/HttpOnly/i); assert.match(token,/Secure/i); assert.match(token,/Max-Age=900/i);
  const owner=shop+'; '+token.split(';')[0];
  await request('/api/net-total',{cookie:shop+'; hp_owner=fake',status:403});
  const expiredPayload = (Date.now()-1000) + '.' + '0'.repeat(32);
  const expiredToken = expiredPayload + '.' + createHmac('sha256',password).update('hp-owner-v1:'+expiredPayload).digest('hex');
  await request('/api/net-total',{cookie:shop+'; hp_owner='+expiredToken,status:403});
  assert.equal((await (await request('/api/auth/owner',{cookie:owner})).json()).configured,true);
  for (const route of ['/stock/manage','/expenses','/activity','/net-total','/settings','/api/activity','/api/expenses','/api/items?id=1&history=1']) await request(route,{cookie:owner});
  assert.equal((await (await request('/api/settings?owner=1',{cookie:owner})).json()).reportEmails,'nobody@example.invalid');
  // Clear the fake email before testing send: no real transport is ever called.
  await request('/api/settings',{method:'PUT',cookie:owner,body:{reportEmails:''}});
  const reportResponse = await (await request('/api/reports/send',{method:'POST',cookie:shop,body:{kind:'daily',period:'1900-01-01'},status:400})).json();
  assert.equal(reportResponse.status,'no-recipients');
  assert.notEqual(reportResponse.period,'1900-01-01');
  assert.equal(reportResponse.emailed,undefined); assert.equal(reportResponse.errors,undefined);
  console.log('PASS: protected pages and APIs; cashier checkout/report access; private recipients redacted');

  const getNet=async (m=month)=> (await (await request('/api/net-total?month='+m,{cookie:owner})).json());
  const initial=await getNet();
  assert.deepEqual([initial.cashSales,initial.cardSales,initial.udhaarReceived,initial.cashRefunds,initial.totalSales,initial.cashPurchases,initial.creditPurchases,initial.supplierPayments,initial.expenses,initial.openingBalance,initial.monthlyMovement,initial.calculated,initial.netTotal],[1000,500,200,630,1070,350,400,100,70,1000,550,1550,1550]);
  assert.equal((await getNet(prior)).netTotal,1000);
  assert.equal((await getNet(prior)).openingBalance,0);
  assert.equal((await getNet(previousMonth(prior))).netTotal,0);
  assert.equal(initial.purchaseDetails.length,2);
  assert.equal(initial.purchaseDetails.find(p=>p.number==='PO1').items[0].name,'Synthetic notebooks');
  assert.equal(initial.purchaseDetails.find(p=>p.number==='PO2').paymentType,'CREDIT');
  assert.equal(initial.expenseDetails.find(e=>e.category==='Electricity').description,'Shop power bill');
  assert.equal(initial.supplierPaymentDetails[0].notes,'Partial invoice payment');
  // A historical correction carries through into the selected month's opening balance.
  const pastCorrection=await (await request('/api/net-total',{method:'POST',cookie:owner,body:{month:prior,expected:1000,actual:1100,reason:'Prior cash count',clientRef:randomUUID()}})).json();
  assert.equal(pastCorrection.netTotal,1100);
  assert.equal((await getNet()).openingBalance,1100);
  assert.equal((await getNet()).netTotal,1650);
  await request('/api/net-total?month=2026-99',{cookie:owner,status:400});
  const reconcile=async (actual,expected,reason,clientRef=randomUUID(),status=200)=> (await (await request('/api/net-total',{method:'POST',cookie:owner,body:{month,expected,actual,reason,clientRef},status})).json());
  const ref=randomUUID();
  assert.equal((await reconcile(1700,1650,'cash count',ref)).netTotal,1700);
  assert.equal((await reconcile(1700,1650,'cash count',ref)).adjustments.length,1);
  assert.equal((await reconcile(1675.25,1700,'cash shortage')).netTotal,1675.25);
  await reconcile(1690,1650,'stale amount',randomUUID(),409);
  await reconcile(1680,1675.25,'',randomUUID(),400);
  assert.equal((await getNet(prior)).netTotal,1100);
  const after=await snapshot();
  for(const table of Object.keys(before).filter((k)=>k !== 'settings')) assert.deepEqual(after[table],before[table],table+' changed during reconciliation');
  console.log('PASS: Karachi month boundaries, full/partial refunds, cash vs credit purchases, supplier payments, udhaar, paisa precision, idempotency, stale correction rejection');

  // A genuine cashier bill and purchase must still work without owner credentials.
  const bill=await (await request('/api/bills',{method:'POST',cookie:shop,status:201,body:{items:[{itemId:1,name:'Test pen',quantity:1,price:50,total:50,costPrice:20}],discount:0,paymentType:'CASH',clientRef:randomUUID()}})).json();
  assert.equal(bill.total,50);
  assert.equal((await (await request('/api/items?id=1',{cookie:shop})).json()).quantity,99);
  assert.equal((await getNet()).netTotal,1725.25);
  const purchase=await (await request('/api/purchases',{method:'POST',cookie:shop,status:201,body:{supplierId:1,supplierName:'Synthetic supplier',paymentType:'CASH',items:[{itemId:1,name:'Test pen',quantity:2,costPrice:20,expiryDate:null}]}})).json();
  assert.equal(purchase.total,40);
  assert.equal((await getNet()).netTotal,1685.25);
  // Optional browser smoke coverage. Install Playwright and Chromium locally and
  // run RUN_UI_TESTS=1 npm run test:owner. This still uses only the synthetic DB.
  if (process.env.RUN_UI_TESTS === '1') {
    const { chromium } = createRequire(import.meta.url)('playwright');
    const browser = await chromium.launch({
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
      headless: true, args: ['--no-sandbox'],
    });
    try {
      const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
      page.setDefaultTimeout(12_000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('dialog', (d) => d.accept());
      await page.goto(base+'/stock');
      await page.getByPlaceholder('Password', {exact:true}).fill(cashierPassword);
      await page.getByRole('button',{name:'Unlock',exact:true}).click();
      await page.getByRole('cell',{name:'Test pen',exact:true}).waitFor();
      assert.equal(await page.getByRole('button',{name:'Add Item',exact:true}).count(),0);
      await page.getByRole('link',{name:'Unlock stock controls'}).waitFor();
      await page.getByTitle('Net Total (owner only)').click();
      await page.getByRole('heading',{name:'Owner access'}).waitFor();
      await page.getByLabel('Owner password').fill(password);
      await page.getByRole('button',{name:'Unlock owner controls'}).click();
      await page.getByText('Calculated balance',{exact:true}).waitFor();
      assert.ok(await page.getByText('Rs. 1,685.25',{exact:true}).first().isVisible());
      await page.getByRole('button',{name:'Expenses (2)'}).click();
      await page.getByText('Shop power bill',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Supplier payments (1)'}).click();
      await page.getByText('Partial invoice payment',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Purchases (3)'}).click();
      await page.getByLabel('Search transactions').fill('Synthetic notebooks');
      await page.getByRole('cell',{name:'Synthetic notebooks',exact:true}).waitFor();
      await page.getByLabel('Search transactions').fill('');
      await page.getByLabel('Actual amount (Rs.)').fill('1690.25');
      await page.getByLabel('Reason',{exact:true}).fill('Synthetic browser correction');
      await page.getByRole('button',{name:'Save correction'}).click();
      await page.getByText('Correction recorded.',{exact:true}).waitFor();
      await page.getByText('Synthetic browser correction',{exact:true}).waitFor();
      if (process.env.UI_SCREENSHOT) await page.screenshot({path:process.env.UI_SCREENSHOT, fullPage:true});
      await page.getByRole('button',{name:'Lock owner controls',exact:true}).click();
      await page.waitForURL(base+'/');
      await page.goto(base+'/net-total');
      await page.getByRole('heading',{name:'Owner access'}).waitFor();
      await page.goto(base+'/billing');
      const search = page.getByPlaceholder('Scan barcode or search products... (press Space to focus)');
      await search.fill('Test pen');
      // Pressing Enter on the highlighted catalog item adds it to the cart.
      await page.getByText('Test pen',{exact:true}).filter({visible:true}).first().waitFor();
      await search.press('Enter');
      const checkout = page.getByTitle('Checkout without printing a receipt (F10)');
      await checkout.waitFor();
      assert.ok(await checkout.isEnabled());
      // F2 selects card, but must not check out. F10 submits the actual sale.
      const originalCount = Number((await db.execute('SELECT COUNT(*) AS c FROM bills')).rows[0].c);
      await page.keyboard.press('F2');
      await pause(200);
      assert.equal(Number((await db.execute('SELECT COUNT(*) AS c FROM bills')).rows[0].c),originalCount);
      const [billResponse] = await Promise.all([
        page.waitForResponse((r)=>r.url().endsWith('/api/bills') && r.request().method()==='POST'),
        page.keyboard.press('F10'),
      ]);
      assert.equal(billResponse.status(),201);
      assert.equal((await billResponse.json()).total,50);
      assert.equal((await getNet()).netTotal,1740.25);
      assert.deepEqual(errors,[]);
      console.log('PASS: Chromium UI login, owner lock, stock controls, reconciliation, relock, and F2/F10 cashier checkout');
    } finally { await browser.close(); }
  }
  await request('/api/auth/owner',{method:'DELETE',cookie:owner});
  // Browser removes the owner cookie; cashier cookie is untouched.
  await request('/api/net-total',{cookie:shop,status:403});
  await request('/api/items',{cookie:shop});
  await request('/api/auth/logout',{method:'POST',cookie:owner});
  console.log('PASS: live-style checkout and stock deduction, purchases and running balance, owner relock without changing shop access');
});
