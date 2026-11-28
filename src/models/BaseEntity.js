export default class DataStructures {
  constructor() {
    this.productMap = new Map();
    this.categories = new Set();
    this.orderQueue = [];
  }

  cacheProduct(product) {
    if (!product || product.id == null) return;
    this.productMap.set(Number(product.id), product);
    if (product.category) {
      this.categories.add(String(product.category));
    }
  }

  enqueueOrder(order) {
    this.orderQueue.push(order);
  }

  dequeueOrder() {
    return this.orderQueue.shift() || null;
  }
}