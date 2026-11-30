import logger from "../utils/logger.js";

export default class CoffeeSaverListener {
  constructor(eventManager, coffeeSaverService, productService = null) {
    this.eventManager = eventManager;
    this.coffeeSaverService = coffeeSaverService;
    this.productService = productService;

    this.handleOrderCreated = this.handleOrderCreated.bind(this);
    this.handleCoffeeSaverProcessed = this.handleCoffeeSaverProcessed.bind(this);
    this.handleOfferSoldOut = this.handleOfferSoldOut.bind(this);
  }

  register() {
    if (!this.eventManager) {
      logger.warn("EventManager is not available for CoffeeSaverListener");
      return;
    }

    this.eventManager.on("order:created", this.handleOrderCreated);
    this.eventManager.on("coffeeSaver:processed", this.handleCoffeeSaverProcessed);
    this.eventManager.on("coffeeSaver:soldOut", this.handleOfferSoldOut);
    logger.info("CoffeeSaverListener registered");
  }

  unregister() {
    if (!this.eventManager) return;

    this.eventManager.off("order:created", this.handleOrderCreated);
    this.eventManager.off("coffeeSaver:processed", this.handleCoffeeSaverProcessed);
    this.eventManager.off("coffeeSaver:soldOut", this.handleOfferSoldOut);
    logger.info("CoffeeSaverListener unregistered");
  }

  async handleOrderCreated(order) {
    const orderId = order?.id ?? order?.getId?.() ?? "unknown";
    logger.info("CoffeeSaverListener received order:created (ID: " + orderId + ")");

    if (this.coffeeSaverService) {
      await this.coffeeSaverService.process(order);

      const items = Array.isArray(order?.items) ? order.items : [];
      for (const item of items) {
        if (item.offerUsed) {
          const productId = item.productId ?? item.product_id;
          this.coffeeSaverService.consumeOfferUnit(productId, item.quantity);
        }
      }
    }
  }

  handleCoffeeSaverProcessed(entry) {
    const entryId = entry?.id ?? "unknown";
    logger.info("CoffeeSaverListener confirmed entry processed (ID: " + entryId + ")");
  }

  handleOfferSoldOut(offer) {
    const productId = offer?.productId ?? "unknown";
    logger.info(
      "CoffeeSaverListener: offer stock depleted for product ID " +
        productId +
        ", reverting to regular price"
    );
  }
}