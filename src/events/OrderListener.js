import logger from "../utils/logger.js";

export default class OrderListener {
  constructor(eventManager, orderService = null, productService = null) {
    this.eventManager = eventManager;
    this.orderService = orderService;
    this.productService = productService;

    this.handleOrderCreated = this.handleOrderCreated.bind(this);
    this.handleOrderUpdated = this.handleOrderUpdated.bind(this);
    this.handleOrderStatusUpdated = this.handleOrderStatusUpdated.bind(this);
    this.handleOrderDeleted = this.handleOrderDeleted.bind(this);
  }

  register() {
    if (!this.eventManager) {
      logger.warn("EventManager is not available for OrderListener");
      return;
    }

    this.eventManager.on("order:created", this.handleOrderCreated);
    this.eventManager.on("order:updated", this.handleOrderUpdated);
    this.eventManager.on("order:statusUpdated", this.handleOrderStatusUpdated);
    this.eventManager.on("order:deleted", this.handleOrderDeleted);
    logger.info("OrderListener registered");
  }

  unregister() {
    if (!this.eventManager) return;

    this.eventManager.off("order:created", this.handleOrderCreated);
    this.eventManager.off("order:updated", this.handleOrderUpdated);
    this.eventManager.off("order:statusUpdated", this.handleOrderStatusUpdated);
    this.eventManager.off("order:deleted", this.handleOrderDeleted);
    logger.info("OrderListener unregistered");
  }

  handleOrderCreated(order) {
    const orderId = order?.id ?? order?.getId?.() ?? "unknown";
    const eta = order?.estimatedMinutes ?? order?.estimated_minutes ?? 8;
    logger.info(
      "OrderListener: new order created (ID: " + orderId + ", ETA: " + eta + " min)"
    );
  }

  handleOrderUpdated(order) {
    const orderId = order?.id ?? order?.getId?.() ?? "unknown";
    logger.info("OrderListener: order updated (ID: " + orderId + ")");
  }

  handleOrderStatusUpdated(payload) {
    const orderData = payload?.order ?? payload;
    const orderId = payload?.id ?? orderData?.id ?? "unknown";
    const status = payload?.status ?? orderData?.status ?? "unknown";
    logger.info(
      "OrderListener: order " + orderId + " changed status to " + status
    );

    if (
      (status === "completed" || status === "delivered") &&
      orderData &&
      orderData.on_time === 0
    ) {
      const alertInfo = {
        orderId,
        actualMinutes: orderData.actual_minutes,
        estimatedMinutes: orderData.estimated_minutes
      };
      logger.warn(
        "OrderListener: delay alert for order " +
          orderId +
          " (" +
          orderData.actual_minutes +
          " min vs " +
          orderData.estimated_minutes +
          " min)"
      );
      this.eventManager.emit("manager:delayAlert", alertInfo);
    }
  }

  handleOrderDeleted(orderId) {
    logger.info(
      "OrderListener: order deleted (ID: " + (orderId ?? "unknown") + ")"
    );
  }
}