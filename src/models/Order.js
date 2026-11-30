}import BaseEntity from "./BaseEntity.js";

export default class Order extends BaseEntity {
  constructor(
    id = null,
    customerName = "",
    items = [],
    status = "pending",
    createdAt = new Date().toISOString(),
    estimatedMinutes = 8
  ) {
    super(id);

    this.customerName = customerName;
    this.items = items;
    this.status = status;
    this.createdAt = createdAt;
    this.startedAt = createdAt;
    this.estimatedMinutes = Number(estimatedMinutes) || 8;
    this.targetAt = new Date(
      new Date(createdAt).getTime() + this.estimatedMinutes * 60000
    ).toISOString();
    this.deliveredAt = null;
    this.actualMinutes = null;
    this.onTime = null;
    this.total = this.calculateTotal();
  }

  addItem(product, quantity = 1) {
    const qty = Math.max(1, Number(quantity) || 1);
    const originalPrice = Number(product.price);
    const isOffer =
      typeof product.hasActiveOffer === "function"
        ? product.hasActiveOffer()
        : Boolean(product.specialOffer && product.offerPrice !== null);
    const unitPrice =
      typeof product.getFinalPrice === "function"
        ? Number(product.getFinalPrice())
        : originalPrice;

    const itemEstMin = Number(product.estimatedMinutes) || 8;
    if (itemEstMin > this.estimatedMinutes) {
      this.estimatedMinutes = itemEstMin;
      this.targetAt = new Date(
        new Date(this.startedAt).getTime() + this.estimatedMinutes * 60000
      ).toISOString();
    }

    const productId =
      typeof product.getId === "function" ? product.getId() : product.id;

    this.items.push({
      productId,
      name: product.name,
      quantity: qty,
      originalPrice,
      unitPrice,
      lineTotal: Number((unitPrice * qty).toFixed(2)),
      isOffer
    });

    this.total = this.calculateTotal();
  }

  calculateTotal() {
    const sum = this.items.reduce((acc, item) => {
      return acc + Number(item.unitPrice) * Number(item.quantity);
    }, 0);
    return Number(sum.toFixed(2));
  }

  setStatus(status) {
    this.status = status;
  }

  markDelivered(deliveredAt = new Date().toISOString()) {
    this.status = "delivered";
    this.deliveredAt = new Date(deliveredAt).toISOString();
    const startMs = new Date(this.startedAt).getTime();
    const endMs = new Date(this.deliveredAt).getTime();
    this.actualMinutes = Math.max(0, Math.round((endMs - startMs) / 60000));
    this.onTime = this.actualMinutes <= Number(this.estimatedMinutes || 8);
    return this.onTime;
  }
}