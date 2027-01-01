import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// One small server plays auth-service, cart-service and product-service
let calls = [];
let soldOut = null;
const others = http.createServer((req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  calls.push(`${req.method} ${req.url}`);
  if (req.url === '/verify-token') {
    return req.headers.authorization === 'Bearer good' ? send(200, { user: { id: 'u1', role: 'student' } }) : send(401, {});
  }
  if (req.url === '/cart') {
    const item = (productId) => ({ productId, productName: productId, quantity: 1, price: 10 });
    return send(200, { cart: { items: [item('p1'), item('p2')], totalAmount: 20, totalItems: 2 } });
  }
  if (req.url === `/products/${soldOut}/decrease-stock`) return send(409, { error: 'Insufficient stock' });
  send(200, {});
});
const { default: app } = await import('../src/app.js');

const listen = (s) => new Promise((ok) => { const srv = s.listen(0, () => ok(srv)); });
let server, url;
before(async () => {
  const base = `http://127.0.0.1:${(await listen(others)).address().port}`;
  Object.assign(process.env, {
    AUTH_SERVICE_URL: base, CART_SERVICE_URL: `${base}/cart`, PRODUCT_SERVICE_URL: `${base}/products`,
  });
  server = await listen(app);
  url = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(() => { calls = []; soldOut = null; });
after(() => { server.close(); others.close(); });

const create = (body = {}, token = 'good') => fetch(`${url}/api/orders/create`, {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body),
});

test('health is up without a database, ready is not', async () => {
  assert.equal((await fetch(`${url}/health`)).status, 200);
  assert.equal((await fetch(`${url}/ready`)).status, 503);
});

test('the order routes are connected and need a token', async () => {
  assert.equal((await fetch(`${url}/api/orders/my-orders`)).status, 401);
  assert.equal((await create({}, 'bad')).status, 401);
});

test('when one item is sold out, the others go back to stock', async () => {
  soldOut = 'p2';
  const res = await create();
  assert.equal(res.status, 409);
  assert.match((await res.json()).message, /p2/);
  assert.ok(calls.includes('PATCH /products/p1/increase-stock'));
  assert.ok(!calls.includes('DELETE /cart/clear'));
});

test('bad input is refused before the stock changes', async () => {
  assert.equal((await create({ paymentMethod: 'bitcoin' })).status, 400);
  assert.ok(!calls.some((call) => call.includes('decrease-stock')));
});

test('a customer cannot use the admin routes', async () => {
  const res = await fetch(`${url}/api/orders/admin/stats`, { headers: { authorization: 'Bearer good' } });
  assert.equal(res.status, 403);
});
