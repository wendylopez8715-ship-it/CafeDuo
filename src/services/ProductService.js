import database from "../config/database.js";
import logger from "../utils/logger.js";

export default class ProductService {
  constructor(eventManager = null) {
    this.eventManager = eventManager;
  }

  async getAllProducts() {
    const [rows] = await database.query(
      "SELECT * FROM products ORDER BY id ASC"
    );
    return rows;
  }

  async getProductById(id) {
    const [rows] = await database.query(
      "SELECT * FROM products WHERE id = ?",
      [id]
    );
    return rows[0] || null;
  }

  async getAvailableProducts() {
    const [rows] = await database.query(
      "SELECT * FROM products WHERE available = 1 ORDER BY id ASC"
    );
    return rows;
  }

  async getProductsByCategory(category) {
    const [rows] = await database.query(
      "SELECT * FROM products WHERE category = ? ORDER BY id ASC",
      [category]
    );
    return rows;
  }

  async createProduct(data) {
    const name = data.name;
    const category = data.category || "General";
    const price = Number(data.price);
    const available = data.available ?? 1;
    const specialOffer = data.special_offer ?? data.specialOffer ?? 0;
    const offerPrice = data.offer_price ?? data.offerPrice ?? null;
    const offerQuantity = data.offer_quantity ?? data.offerQuantity ?? 0;
    const estimatedMinutes = data.estimated_minutes ?? data.estimatedMinutes ?? 8;

    const [result] = await database.query(
      "INSERT INTO products (name, category, price, available, special_offer, offer_price, offer_quantity, estimated_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [name, category, price, available, specialOffer, offerPrice, offerQuantity, estimatedMinutes]
    );

    const created = await this.getProductById(result.insertId);
    logger.info("Product added: " + created.name + " (ID: " + created.id + ")");

    if (this.eventManager) {
      this.eventManager.emit("product:created", created);
    }

    return created;
  }

  async updateProduct(id, updatedData) {
    const current = await this.getProductById(id);
    if (!current) {
      logger.warn("Product not found for update (ID: " + id + ")");
      return null;
    }

    const name = updatedData.name !== undefined ? updatedData.name : current.name;
    const category = updatedData.category !== undefined ? updatedData.category : current.category;
    const price = updatedData.price !== undefined ? Number(updatedData.price) : Number(current.price);
    const available = updatedData.available !== undefined ? updatedData.available : current.available;
    const specialOffer = updatedData.special_offer ?? updatedData.specialOffer ?? current.special_offer;
    const offerPrice = updatedData.offer_price ?? updatedData.offerPrice ?? current.offer_price;
    const offerQuantity = updatedData.offer_quantity ?? updatedData.offerQuantity ?? current.offer_quantity;
    const estimatedMinutes =
      updatedData.estimated_minutes ?? updatedData.estimatedMinutes ?? current.estimated_minutes ?? 8;

    await database.query(
      "UPDATE products SET name = ?, category = ?, price = ?, available = ?, special_offer = ?, offer_price = ?, offer_quantity = ?, estimated_minutes = ? WHERE id = ?",
      [name, category, price, available, specialOffer, offerPrice, offerQuantity, estimatedMinutes, id]
    );

    const updated = await this.getProductById(id);
    logger.info("Product updated: " + updated.name + " (ID: " + id + ")");

    if (this.eventManager) {
      this.eventManager.emit("product:updated", updated);
    }

    return updated;
  }

  async setOffer(id, offerData = {}) {
    const current = await this.getProductById(id);
    if (!current) {
      return null;
    }

    const active = offerData.active !== undefined ? Boolean(offerData.active) : true;
    const offerPrice =
      offerData.offer_price !== undefined
        ? Number(offerData.offer_price)
        : offerData.offerPrice !== undefined
        ? Number(offerData.offerPrice)
        : Number(current.price);
    const offerQuantity = Math.max(
      0,
      Number(offerData.offer_quantity ?? offerData.offerQuantity ?? 5)
    );
    const estimatedMinutes = Math.max(
      1,
      Number(offerData.estimated_minutes ?? offerData.estimatedMinutes ?? current.estimated_minutes ?? 8)
    );

    const specialOfferValue = active && offerQuantity > 0 ? 1 : 0;
    const finalOfferPrice = specialOfferValue ? offerPrice : null;
    const finalOfferQuantity = specialOfferValue ? offerQuantity : 0;

    await database.query(
      "UPDATE products SET special_offer = ?, offer_price = ?, offer_quantity = ?, estimated_minutes = ? WHERE id = ?",
      [specialOfferValue, finalOfferPrice, finalOfferQuantity, estimatedMinutes, id]
    );

    const updated = await this.getProductById(id);
    logger.info("Offer updated for product ID: " + id);

    if (this.eventManager) {
      this.eventManager.emit("product:updated", updated);
    }

    return updated;
  }

  async consumeOfferStock(id, quantity = 1) {
    const current = await this.getProductById(id);
    if (!current) {
      return { product: null, offerEnded: false };
    }

    if (!current.special_offer || Number(current.offer_quantity) <= 0) {
      return { product: current, offerEnded: false };
    }

    const qty = Math.max(1, Number(quantity) || 1);
    const nextQuantity = Math.max(0, Number(current.offer_quantity) - qty);
    const offerEnded = nextQuantity === 0;
    const nextSpecialOffer = offerEnded ? 0 : 1;
    const nextOfferPrice = offerEnded ? null : current.offer_price;

    await database.query(
      "UPDATE products SET offer_quantity = ?, special_offer = ?, offer_price = ? WHERE id = ?",
      [nextQuantity, nextSpecialOffer, nextOfferPrice, id]
    );

    const updated = await this.getProductById(id);
    if (offerEnded && this.eventManager) {
      this.eventManager.emit("offer:expired", {
        productId: updated.id,
        productName: updated.name,
        normalPrice: updated.price
      });
    }

    return { product: updated, offerEnded };
  }

  async deleteProduct(id) {
    const [result] = await database.query(
      "DELETE FROM products WHERE id = ?",
      [id]
    );

    const deleted = result.affectedRows > 0;
    if (deleted) {
      logger.info("Product deleted (ID: " + id + ")");
      if (this.eventManager) {
        this.eventManager.emit("product:deleted", id);
      }
    }
    return deleted;
  }
}