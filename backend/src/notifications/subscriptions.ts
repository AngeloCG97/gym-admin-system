import type { HasuraRequest } from '../hasura.ts';

/** A browser's `PushSubscription` (already validated by the route) plus the device's user agent. */
export interface NewPushSubscription {
  /** Push service URL (https), unique per device and browser. */
  endpoint: string;
  /** base64url keys of `subscription.toJSON().keys`. */
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * Persistence port for `push_subscription` (no Hasura permissions for any role: only Hapi uses it);
 * swapped for an in-memory fake in unit tests.
 */
export interface PushSubscriptionStore {
  /**
   * Saves the device's subscription for the Cliente. The same `endpoint` again (re-subscribe, or another
   * Cliente logging in on the same device) replaces the keys and the owner.
   */
  save(customerId: string, subscription: NewPushSubscription): Promise<void>;
  /** Deletes the Cliente's subscription with that endpoint; `false` when there was none. */
  remove(customerId: string, endpoint: string): Promise<boolean>;
  listByCustomer(customerId: string): Promise<StoredPushSubscription[]>;
  /** Deletes subscriptions the push service no longer knows (404/410). */
  removeByIds(ids: string[]): Promise<void>;
  /** Sets `last_success_at = now()` on subscriptions that accepted a push. */
  markSuccess(ids: string[]): Promise<void>;
}

export function hasuraPushSubscriptionStore(request: HasuraRequest): PushSubscriptionStore {
  return {
    async save(customerId, subscription) {
      await request(
        `mutation SavePushSubscription($object: push_subscription_insert_input!) {
          insert_push_subscription_one(
            object: $object
            on_conflict: {
              constraint: push_subscription_endpoint_key
              update_columns: [customer_id, p256dh, auth, user_agent]
            }
          ) { id }
        }`,
        {
          object: {
            customer_id: customerId,
            endpoint: subscription.endpoint,
            p256dh: subscription.p256dh,
            auth: subscription.auth,
            user_agent: subscription.userAgent,
          },
        },
      );
    },

    async remove(customerId, endpoint) {
      const data = await request<{ delete_push_subscription: { affected_rows: number } }>(
        `mutation RemovePushSubscription($customerId: uuid!, $endpoint: String!) {
          delete_push_subscription(where: { customer_id: { _eq: $customerId }, endpoint: { _eq: $endpoint } }) {
            affected_rows
          }
        }`,
        { customerId, endpoint },
      );
      return data.delete_push_subscription.affected_rows > 0;
    },

    async listByCustomer(customerId) {
      const data = await request<{ push_subscription: StoredPushSubscription[] }>(
        `query PushSubscriptions($customerId: uuid!) {
          push_subscription(where: { customer_id: { _eq: $customerId } }) { id endpoint p256dh auth }
        }`,
        { customerId },
      );
      return data.push_subscription;
    },

    async removeByIds(ids) {
      if (ids.length === 0) return;
      await request(
        `mutation RemovePushSubscriptions($ids: [uuid!]!) {
          delete_push_subscription(where: { id: { _in: $ids } }) { affected_rows }
        }`,
        { ids },
      );
    },

    async markSuccess(ids) {
      if (ids.length === 0) return;
      await request(
        `mutation MarkPushSuccess($ids: [uuid!]!) {
          update_push_subscription(where: { id: { _in: $ids } }, _set: { last_success_at: "now()" }) { affected_rows }
        }`,
        { ids },
      );
    },
  };
}
