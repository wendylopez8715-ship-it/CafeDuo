import database from "../config/database.js";

export default class OrderService {
  async getAllOrders() {
    const [orders] = await database.query(
      "SELECT * FROM orders ORDER BY id DESC"
    );

    return orders;
  }

  async getOrderById(id) {
    const [orders] = await database.query(
      "SELECT * FROM orders WHERE id = ?",
      [id]
    );

    return orders[0] || null;
  }

  async getOrderItems(orderId) {
    const [items] = await database.query(
      `SELECT oi.*, p.name AS product_name
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       WHERE oi.order_id = ?`,
      [orderId]
    );

    return items;
  }

  async createOrder(customerName, items) {
    if (!customerName || !customerName.trim()) {
      throw new Error("Customer name is required.");
    }

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("The order must contain products.");
    }

    const connection = await database.getConnection();

    try {
      await connection.beginTransaction();

      let total = 0;
      let maxEstimatedMinutes = 8;
      const orderItems = [];
      const startedAt = new Date();

      for (const item of items) {
        const productId = Number(item.productId ?? item.product_id);
        const quantity = Number(item.quantity);

        if (!Number.isInteger(quantity) || quantity <= 0) {
          throw new Error("Invalid product quantity.");
        }

        const [products] = await connection.query(
          "SELECT * FROM products WHERE id = ? FOR UPDATE",
          [productId]
        );

        const product = products[0];

        if (!product || !product.available) {
          throw new Error("Product is not available.");
        }

        const originalPrice = Number(product.price);
        const offerUsed = Boolean(
          product.special_offer &&
            product.offer_price !== null &&
            Number(product.offer_quantity) >= quantity
        );

        const unitPrice = offerUsed ? Number(product.offer_price) : originalPrice;
        const subtotal = Number((unitPrice * quantity).toFixed(2));
        total = Number((total + subtotal).toFixed(2));

        const itemEst = Number(product.estimated_minutes) || 8;
        if (itemEst > maxEstimatedMinutes) {
          maxEstimatedMinutes = itemEst;
        }

        orderItems.push({
          productId,
          productName: product.name,
          quantity,
          originalPrice,
          unitPrice,
          subtotal,
          offerUsed
        });
      }

      const targetAt = new Date(startedAt.getTime() + maxEstimatedMinutes * 60000);

      const [orderResult] = await connection.query(
        `INSERT INTO orders
         (customer_name, total, status, started_at, estimated_minutes, target_at)
         VALUES (?, ?, 'pending', ?, ?, ?)`,
        [customerName.trim(), total, startedAt, maxEstimatedMinutes, targetAt]
      );

      const orderId = orderResult.insertId;

      for (const item of orderItems) {
        await connection.query(
          `INSERT INTO order_items
           (order_id, product_id, quantity, original_price, unit_price, is_offer)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            orderId,
            item.productId,
            item.quantity,
            item.originalPrice,
            item.unitPrice,
            item.offerUsed ? 1 : 0
          ]
        );

        if (item.offerUsed) {
          await connection.query(
            `UPDATE products
             SET offer_quantity = offer_quantity - ?
             WHERE id = ?`,
            [item.quantity, item.productId]
          );

          await connection.query(
            `UPDATE products
             SET special_offer = 0,
                 offer_price = NULL
             WHERE id = ?
               AND offer_quantity <= 0`,
            [item.productId]
          );
        }
      }

      await connection.commit();

      return {
        id: orderId,
        customerName: customerName.trim(),
        total,
        status: "pending",
        startedAt: startedAt.toISOString(),
        estimatedMinutes: maxEstimatedMinutes,
        targetAt: targetAt.toISOString(),
        items: orderItems
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async updateOrderStatus(id, status) {
    const allowedStatuses = [
      "pending",
      "preparing",
      "completed",
      "delivered",
      "cancelled"
    ];

    if (!allowedStatuses.includes(status)) {
      throw new Error("Invalid order status.");
    }

    const current = await this.getOrderById(id);
    if (!current) {
      return null;
    }

    if (status === "completed" || status === "delivered") {
      const deliveredAt = new Date();
      const startedAt = current.started_at ? new Date(current.started_at) : new Date(current.created_at || deliveredAt);
      const actualMinutes = Math.max(0, Math.round((deliveredAt - startedAt) / 60000));
      const estimatedMinutes = Number(current.estimated_minutes) || 8;
      const onTime = actualMinutes <= estimatedMinutes ? 1 : 0;

      await database.query(
        `UPDATE orders
         SET status = ?, delivered_at = ?, actual_minutes = ?, on_time = ?
         WHERE id = ?`,
        [status, deliveredAt, actualMinutes, onTime, id]
      );
    } else {
      await database.query(
        "UPDATE orders SET status = ? WHERE id = ?",
        [status, id]
      );
    }

    return await this.getOrderById(id);
  }
}