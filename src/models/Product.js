import BaseEntity from "./BaseEntity.js";

export default class Product extends BaseEntity {
  constructor(
    id,
    name,
    category,
    price,
    available = 1,
    specialOffer = 0,
    offerPrice = null,
    offerQuantity = 0,
    estimatedMinutes = 8
  ) {
    super(id);

    this.name = name;
    this.category = category;
    this.price = Number(price);
    this.available = Number(available);
    this.specialOffer = Number(specialOffer);
    this.offerPrice = offerPrice !== null && offerPrice !== undefined ? Number(offerPrice) : null;
    this.offerQuantity = Number(offerQuantity);
    this.estimatedMinutes = Number(estimatedMinutes) || 8;
  }

  hasActiveOffer() {
    return Boolean(this.specialOffer) && this.offerPrice !== null && Number(this.offerQuantity) > 0;
  }

  getFinalPrice() {
    if (this.hasActiveOffer()) {
      return Number(this.offerPrice);
    }

    return this.price;
  }

  consumeOfferStock(quantity = 1) {
    const qty = Math.max(1, Number(quantity) || 1);

    if (!this.hasActiveOffer()) {
      return {
        chargedPrice: this.price,
        isOfferSale: false,
        offerDepleted: false
      };
    }

    const chargedPrice = Number(this.offerPrice);
    const remaining = Math.max(0, Number(this.offerQuantity) - qty);
    this.offerQuantity = remaining;

    let offerDepleted = false;
    if (remaining === 0) {
      this.specialOffer = 0;
      this.offerPrice = null;
      offerDepleted = true;
    }

    return {
      chargedPrice,
      isOfferSale: true,
      offerDepleted
    };
  }
}