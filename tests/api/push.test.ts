import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../helpers/env.ts';
import { asRoot, signTestJwt } from '../helpers/hasura.ts';

/** POST /push/subscribe and /push/unsubscribe end to end (Hapi → Hasura → Postgres). */

let customerId: string;
let token: string;
const ENDPOINT = `https://push.example/api-test-${crypto.randomUUID()}`;
const SUBSCRIPTION = { endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: 'BNcRdreALRFXTkOO', auth: 'tBHItJI5svbpez7K' } };

function post(path: string, body: unknown, auth: string | null = token) {
  return fetch(`${env.apiUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
    body: JSON.stringify(body),
  });
}

async function storedSubscriptions() {
  const result = await asRoot<{ push_subscription: { customer_id: string; p256dh: string; user_agent: string | null }[] }>(
    `query ($endpoint: String!) { push_subscription(where: { endpoint: { _eq: $endpoint } }) { customer_id p256dh user_agent } }`,
    { endpoint: ENDPOINT },
  );
  return result.data!.push_subscription;
}

beforeAll(async () => {
  const result = await asRoot<{ insert_customer_one: { id: string } }>(
    `mutation { insert_customer_one(object: { name: "Push", phone: "79991201", password_hash: "x" }) { id } }`,
  );
  customerId = result.data!.insert_customer_one.id;
  token = await signTestJwt({ role: 'customer', userId: customerId });
});

afterAll(async () => {
  await asRoot(`mutation ($id: uuid!) { delete_customer_by_pk(id: $id) { id } }`, { id: customerId });
});

describe('POST /push/subscribe', () => {
  it('requires a Cliente session', async () => {
    expect((await post('/push/subscribe', SUBSCRIPTION, null)).status).toBe(401);
    expect((await post('/push/subscribe', SUBSCRIPTION, await signTestJwt())).status).toBe(403);
  });

  it('stores the subscription once per endpoint, updating the keys', async () => {
    expect((await post('/push/subscribe', SUBSCRIPTION)).status).toBe(200);
    const again = await post('/push/subscribe', { ...SUBSCRIPTION, keys: { ...SUBSCRIPTION.keys, p256dh: 'Bnueva' } });
    expect(await again.json()).toEqual({ subscribed: true });
    expect(await storedSubscriptions()).toEqual([expect.objectContaining({ customer_id: customerId, p256dh: 'Bnueva' })]);
  });

  it('rejects an invalid subscription', async () => {
    const response = await post('/push/subscribe', { endpoint: ENDPOINT });
    expect(response.status).toBe(400);
  });
});

describe('POST /push/unsubscribe', () => {
  it('deletes the subscription', async () => {
    await post('/push/subscribe', SUBSCRIPTION);
    const response = await post('/push/unsubscribe', { endpoint: ENDPOINT });
    expect(await response.json()).toEqual({ unsubscribed: true });
    expect(await storedSubscriptions()).toEqual([]);
  });
});
