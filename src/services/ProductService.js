import database from '../config/database.js';
import logger from '../utils/logger.js';

export default class ProductService {
    constructor(eventManager = null) {
        this.eventManager = eventManager;
    }

    async getAllProducts() {
        const [rows] = await database.query(
            'SELECT * FROM products ORDER BY id ASC'
        );
        return rows;
    }

    async getProductById(id) {
        const [rows] = await database.query(
            'SELECT * FROM products WHERE id = ?',
            [id]
        );
        return rows[0] || null;
    }

    async getAvailableProducts() {
        const [rows] = await database.query(
            'SELECT * FROM products WHERE available = 1 ORDER BY id ASC'
        );
        return rows;
    }

    async getProductsByCategory(category) {
        const [rows] = await database.query(
            'SELECT * FROM products WHERE category = ? ORDER BY id ASC',
            [category]
        );
        return rows;
    }

    async createProduct(data) {
        const name = data.name;
        const category = data.category;
        const price = Number(data.price);
        const available = data.available ?? 1;
        const specialOffer = data.special_offer ?? data.specialOffer ?? 0;
        const offerPrice = data.offer_price ?? data.offerPrice ?? null;
        const offerQuantity = data.offer_quantity ?? data.offerQuantity ?? 0;

        const [result] = await database.query(
            'INSERT INTO products (name, category, price, available, special_offer, offer_price, offer_quantity) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [name, category, price, available, specialOffer, offerPrice, offerQuantity]
        );

        const created = await this.getProductById(result.insertId);
        logger.info('Product added: ' + created.name + ' (ID: ' + created.id + ')');

        if (this.eventManager) {
            this.eventManager.emit('product:created', created);
        }

        return created;
    }

    async updateProduct(id, updatedData) {
        const current = await this.getProductById(id);
        if (!current) {
            logger.warn('Product not found for update (ID: ' + id + ')');
            return null;
        }

        const name = updatedData.name !== undefined ? updatedData.name : current.name;
        const category = updatedData.category !== undefined ? updatedData.category : current.category;
        const price = updatedData.price !== undefined ? Number(updatedData.price) : Number(current.price);
        const available = updatedData.available !== undefined ? updatedData.available : current.available;
        const specialOffer = updatedData.special_offer ?? updatedData.specialOffer ?? current.special_offer;
        const offerPrice = updatedData.offer_price ?? updatedData.offerPrice ?? current.offer_price;
        const offerQuantity = updatedData.offer_quantity ?? updatedData.offerQuantity ?? current.offer_quantity;

        await database.query(
            'UPDATE products SET name = ?, category = ?, price = ?, available = ?, special_offer = ?, offer_price = ?, offer_quantity = ? WHERE id = ?',
            [name, category, price, available, specialOffer, offerPrice, offerQuantity, id]
        );

        const updated = await this.getProductById(id);
        logger.info('Product updated: ' + updated.name + ' (ID: ' + id + ')');

        if (this.eventManager) {
            this.eventManager.emit('product:updated', updated);
        }

        return updated;
    }

    async deleteProduct(id) {
        const [result] = await database.query(
            'DELETE FROM products WHERE id = ?',
            [id]
        );

        const deleted = result.affectedRows > 0;
        if (deleted) {
            logger.info('Product deleted (ID: ' + id + ')');
            if (this.eventManager) {
                this.eventManager.emit('product:deleted', id);
            }
        }
        return deleted;
    }
}