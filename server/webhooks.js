const crypto = require('crypto');
const { getStripe, isStripeEnabled } = require('./services/stripe');
const { getEvents } = require('./services/events');

function handleStripeWebhook(db, req, res) {
  if (!isStripeEnabled()) return res.status(400).send('Stripe not configured');

  const sig = req.headers['stripe-signature'];
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !sig) {
    return res.status(400).send('Webhook signature or secret missing');
  }
  let event;

  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(req.body, sig, secret);
  } catch (err) {
    console.error('[stripe webhook]', err.message);
    return res.status(400).send('Webhook Error: ' + err.message);
  }

  const now = new Date().toISOString();

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      const clientId = session.metadata?.clientId;
      const plan = (session.metadata?.plan || 'standard').toLowerCase();
      if (clientId) {
        // Idempotency: ignore duplicate Stripe webhook deliveries for the same checkout session
        const existingOrder = session.id
          ? db.prepare('SELECT id FROM orders WHERE ref = ?').get(session.id)
          : null;
        if (existingOrder) break;

        const amount = plan === 'premium' ? 79 : 29;
        const orderId = crypto.randomUUID();
        const invoiceId = 'INV-' + Date.now() + '-' + crypto.randomUUID().slice(0, 6);
        db.prepare('UPDATE clients SET is_paid = 1, package = ?, stripe_customer_id = ?, stripe_subscription_id = ?, subscription_status = ? WHERE id = ?').run(
          plan.charAt(0).toUpperCase() + plan.slice(1),
          session.customer,
          session.subscription,
          'active',
          clientId
        );
        const client = db.prepare('SELECT email, listing_id FROM clients WHERE id = ?').get(clientId);
        db.prepare('INSERT INTO orders (id, client_id, email, gateway, amount, plan, status, ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
          orderId, clientId, client?.email, 'stripe', amount, plan, 'success', session.id, now
        );
        db.prepare('INSERT INTO invoices (id, order_id, client_id, amount, plan, gateway, status, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
          invoiceId, orderId, clientId, amount, plan, 'stripe', 'paid', now
        );
        if (client?.listing_id) {
          db.prepare('UPDATE listings SET featured = ?, sticky = ?, level = ?, status = ? WHERE id = ?').run(
            plan === 'premium' ? 1 : 0, plan === 'premium' ? 1 : 0, plan, 'live', client.listing_id
          );
        }
        if (client?.email) {
          getEvents(db).emit('payment.completed', {
            email: client.email,
            amount,
            plan,
            clientId,
            gateway: 'stripe',
            sessionId: session.id,
          }).catch(() => {});
        }
      }
      break;
    }
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object;
      let clientId = sub.metadata?.clientId;
      if (!clientId && sub.id) {
        const bySub = db.prepare('SELECT id FROM clients WHERE stripe_subscription_id = ?').get(sub.id);
        clientId = bySub?.id;
      }
      if (!clientId && sub.customer) {
        const byCust = db.prepare('SELECT id FROM clients WHERE stripe_customer_id = ?').get(sub.customer);
        clientId = byCust?.id;
      }
      if (clientId) {
        const active = sub.status === 'active' || sub.status === 'trialing';
        db.prepare('UPDATE clients SET subscription_status = ?, is_paid = ? WHERE id = ?').run(
          sub.status, active ? 1 : 0, clientId
        );
        if (!active) {
          const client = db.prepare('SELECT listing_id FROM clients WHERE id = ?').get(clientId);
          if (client?.listing_id) {
            db.prepare('UPDATE listings SET featured = 0, sticky = 0, level = ? WHERE id = ?').run('standard', client.listing_id);
          }
        }
        const client = db.prepare('SELECT email FROM clients WHERE id = ?').get(clientId);
        getEvents(db).emit('subscription.updated', {
          clientId,
          email: client?.email,
          status: sub.status,
          active,
        }).catch(() => {});
      }
      break;
    }
    case 'invoice.payment_failed': {
      const inv = event.data.object;
      const customerId = inv.customer;
      const client = db.prepare('SELECT id, email FROM clients WHERE stripe_customer_id = ?').get(customerId);
      if (client) {
        db.prepare('UPDATE clients SET subscription_status = ? WHERE id = ?').run('past_due', client.id);
        getEvents(db).emit('subscription.updated', {
          clientId: client.id,
          email: client.email,
          status: 'past_due',
          active: false,
        }).catch(() => {});
      }
      break;
    }
    default:
      break;
  }

  res.json({ received: true });
}

module.exports = { handleStripeWebhook };