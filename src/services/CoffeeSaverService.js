import logger from '../utils/logger.js';

export default class CoffeeSaverService {
    constructor(eventManager = null) {
        this.eventManager = eventManager;
        this.records = [];
        this.offers = new Map();
    }

    setOffer({ productId, productName = '', promoPrice, units }) {
        const cleanId = Number(productId);
        const cleanPrice = Number(promoPrice);
        const cleanUnits = Math.max(0, Math.floor(Number(units) || 0));

        if (!cleanId || Number.isNaN(cleanPrice) || cleanPrice <= 0) {
            throw new Error('Invalid product or offer price');
        }

        const offer = {
            productId: cleanId,
            productName,
            promoPrice: cleanPrice,
            remainingUnits: cleanUnits,
            soldOut: cleanUnits === 0,
            updatedAt: new Date().toISOString()
        };

        this.offers.set(cleanId, offer);
        logger.info(`CoffeeSaver offer set for product ${cleanId} (${cleanUnits} units at $${cleanPrice})`);

        if (this.eventManager) {
            this.eventManager.emit('coffeeSaver:offerSet', offer);
            if (offer.soldOut) {
                this.eventManager.emit('coffeeSaver:soldOut', offer);
            }
        }

        return offer;
    }

    consumeOfferUnit(productId, quantity = 1) {
        const cleanId = Number(productId);
        const qty = Math.max(1, Math.floor(Number(quantity) || 1));
        const offer = this.offers.get(cleanId);

        if (!offer) {
            return null;
        }

        if (offer.remainingUnits <= 0) {
            offer.soldOut = true;
            return { ok: false, soldOut: true, offer };
        }

        if (qty > offer.remainingUnits) {
            return {
                ok: false,
                soldOut: false,
                message: `Only ${offer.remainingUnits} offer units remaining`,
                offer
            };
        }

        offer.remainingUnits -= qty;
        offer.soldOut = offer.remainingUnits === 0;
        offer.updatedAt = new Date().toISOString();

        if (this.eventManager) {
            this.eventManager.emit('coffeeSaver:unitConsumed', { offer, quantity: qty });
            if (offer.soldOut) {
                this.eventManager.emit('coffeeSaver:soldOut', offer);
            }
        }

        return { ok: true, soldOut: offer.soldOut, offer };
    }

    getOffer(productId) {
        return this.offers.get(Number(productId)) || null;
    }

    getAllOffers() {
        return Array.from(this.offers.values());
    }

    async process(payload = null) {
        const entry = {
            id: Date.now(),
            data: payload,
            processedAt: new Date().toISOString()
        };

        this.records.push(entry);
        logger.info(`CoffeeSaverService processed entry (ID: ${entry.id})`);

        if (this.eventManager) {
            this.eventManager.emit('coffeeSaver:processed', entry);
        }

        return entry;
    }

    getAllRecords() {
        return this.records;
    }

    clearRecords() {
        this.records = [];
        this.offers.clear();
    }
}