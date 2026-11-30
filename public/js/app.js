const MANAGER_PIN = "1234";

let products = [];
let orders = [];
let cart = [];
let promoOffers = {};
let eventHistory = [];
let orderTimestamps = {};
let managerAlerts = [];
let latestEta = null;
let managerAuthorized = false;

document.addEventListener("DOMContentLoaded", () => {
  setupRoleSwitch();
  setupTabs();
  bindEvents();
  loadAllData();
});

function setupRoleSwitch() {
  const customerBtn = document.getElementById("role-customer-btn");
  const managerBtn = document.getElementById("role-manager-btn");
  const exitManagerBtn = document.getElementById("exit-manager-btn");
  const pinModal = document.getElementById("manager-pin-modal");
  const pinInput = document.getElementById("manager-pin-input");
  const confirmPinBtn = document.getElementById("confirm-pin-btn");
  const cancelPinBtn = document.getElementById("cancel-pin-btn");
  const pinError = document.getElementById("pin-error-text");

  customerBtn.addEventListener("click", () => {
    showCustomerView();
  });

  exitManagerBtn.addEventListener("click", () => {
    managerAuthorized = false;
    showCustomerView();
  });

  managerBtn.addEventListener("click", () => {
    if (managerAuthorized) {
      showManagerView();
      return;
    }
    pinError.textContent = "";
    pinInput.value = "";
    pinModal.classList.remove("hidden");
    pinInput.focus();
  });

  cancelPinBtn.addEventListener("click", () => {
    pinModal.classList.add("hidden");
  });

  confirmPinBtn.addEventListener("click", () => {
    if (pinInput.value.trim() === MANAGER_PIN) {
      managerAuthorized = true;
      pinModal.classList.add("hidden");
      showManagerView();
    } else {
      pinError.textContent = "Invalid manager PIN.";
    }
  });
}

function showCustomerView() {
  document.getElementById("customer-view").classList.add("active");
  document.getElementById("customer-view").classList.remove("hidden");
  document.getElementById("manager-view").classList.remove("active");
  document.getElementById("manager-view").classList.add("hidden");
  document.getElementById("role-customer-btn").classList.add("active");
  document.getElementById("role-manager-btn").classList.remove("active");
}

function showManagerView() {
  document.getElementById("customer-view").classList.remove("active");
  document.getElementById("customer-view").classList.add("hidden");
  document.getElementById("manager-view").classList.add("active");
  document.getElementById("manager-view").classList.remove("hidden");
  document.getElementById("role-customer-btn").classList.remove("active");
  document.getElementById("role-manager-btn").classList.add("active");
  renderManagerAlerts();
  renderOrders();
  renderTimesView();
  drawSalesChart();
}

function setupTabs() {
  const buttons = document.querySelectorAll(".tab-btn");
  const panels = document.querySelectorAll(".tab-panel");

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.tab;

      buttons.forEach((b) => b.classList.remove("active"));
      panels.forEach((p) => p.classList.remove("active"));

      btn.classList.add("active");
      const targetPanel = document.getElementById(targetId);
      if (targetPanel) targetPanel.classList.add("active");

      if (targetId === "chart-tab") drawSalesChart();
      if (targetId === "times-tab") renderTimesView();
    });
  });
}

function bindEvents() {
  document.getElementById("product-form").addEventListener("submit", handleCreateProduct);
  document.getElementById("clear-cart-btn").addEventListener("click", () => {
    cart = [];
    renderCart();
    showToast("Cart cleared.");
  });
  document.getElementById("checkout-btn").addEventListener("click", handleCheckout);
  document.getElementById("refresh-orders-btn").addEventListener("click", loadOrders);
  document.getElementById("saver-form").addEventListener("submit", handleActivateSaver);
  document.getElementById("redraw-chart-btn").addEventListener("click", drawSalesChart);
  document.getElementById("simulate-event-btn").addEventListener("click", () => {
    triggerEventChain("system:ping", "Manual check of Pub/Sub flow and listeners");
  });
}

async function loadAllData() {
  await loadProducts();
  await loadOrders();
  triggerEventChain("system:loaded", "Catalog and orders synced with MariaDB");
}

function syncOffersFromProducts() {
  products.forEach((p) => {
    const id = Number(p.id || p.product_id);
    const dbOffer = Boolean(p.special_offer);
    const dbOfferPrice = p.offer_price !== null && p.offer_price !== undefined ? Number(p.offer_price) : null;
    const dbOfferQty = Number(p.offer_quantity || 0);
    const basePrice = Number(p.price || 0);

    if (dbOffer && dbOfferQty > 0 && dbOfferPrice !== null && basePrice > 0) {
      const pct = Math.max(1, Math.round((1 - dbOfferPrice / basePrice) * 100));
      promoOffers[id] = {
        discount: pct,
        offerPrice: dbOfferPrice,
        units: dbOfferQty
      };
    } else if (promoOffers[id] && promoOffers[id].units <= 0) {
      delete promoOffers[id];
    }
  });
}

async function loadProducts() {
  try {
    const res = await fetch("/api/products");
    const data = await res.json();
    products = Array.isArray(data) ? data : data.products || [];
    syncOffersFromProducts();
    renderCustomerOffers();
    renderProducts();
    renderManagerProducts();
    populateSaverSelect();
    renderSaverList();
  } catch (err) {
    console.error("Error loading products:", err);
  }
}

async function loadOrders() {
  try {
    const res = await fetch("/api/orders");
    const data = await res.json();
    orders = Array.isArray(data) ? data : data.orders || [];

    const now = Date.now();
    orders.forEach((o, idx) => {
      const id = o.id || o.order_id;
      if (!orderTimestamps[id]) {
        const createdRaw = o.started_at || o.created_at || o.createdAt;
        const createdMs = createdRaw ? new Date(createdRaw).getTime() : now - (idx + 1) * 180000;
        const completedRaw = o.delivered_at;
        const completedMs = completedRaw ? new Date(completedRaw).getTime() : o.status === "completed" ? now : null;
        const estMin = Number(o.estimated_minutes || 8);

        orderTimestamps[id] = {
          createdAt: Number.isNaN(createdMs) ? now - 120000 : createdMs,
          estimatedMinutes: estMin,
          completedAt: completedMs
        };
      }
    });

    renderOrders();
    renderManagerAlerts();
    drawSalesChart();
    renderTimesView();
  } catch (err) {
    console.error("Error loading orders:", err);
  }
}

function getPricingForProduct(product) {
  const id = Number(product.id || product.product_id);
  const basePrice = Number(product.price || 0);
  const promo = promoOffers[id];

  if (promo && promo.units > 0) {
    const unitPrice =
      promo.offerPrice !== undefined && promo.offerPrice !== null
        ? Number(promo.offerPrice)
        : Number((basePrice * (1 - promo.discount / 100)).toFixed(2));
    return {
      unitPrice,
      originalPrice: basePrice,
      isOffer: true,
      unitsLeft: promo.units,
      discount: promo.discount
    };
  }

  return {
    unitPrice: basePrice,
    originalPrice: basePrice,
    isOffer: false,
    unitsLeft: 0,
    discount: 0
  };
}

function renderCustomerOffers() {
  const container = document.getElementById("customer-offers-list");
  if (!container) return;

  const activeOffers = products.filter((p) => {
    const pricing = getPricingForProduct(p);
    return pricing.isOffer && pricing.unitsLeft > 0;
  });

  if (!activeOffers.length) {
    container.innerHTML = `<p class="item-meta">No active offers right now.</p>`;
    return;
  }

  container.innerHTML = activeOffers
    .map((p) => {
      const id = Number(p.id || p.product_id);
      const pricing = getPricingForProduct(p);
      return `
        <div class="offer-card">
          <div>
            <strong>${escapeHtml(p.name)}</strong>
            <span class="offer-label-red">OFFER</span>
          </div>
          <div class="item-meta">
            <span class="price-strike">$${pricing.originalPrice.toFixed(2)}</span>
            <strong>$${pricing.unitPrice.toFixed(2)}</strong>
          </div>
          <div class="item-meta">Available at offer price: ${pricing.unitsLeft} left</div>
          <button type="button" class="btn-small btn-complete" onclick="addToCart(${id})">Order Offer</button>
        </div>
      `;
    })
    .join("");
}

function renderCustomerEta() {
  const box = document.getElementById("customer-eta-box");
  const text = document.getElementById("customer-eta-text");
  if (!box || !text) return;

  if (!latestEta) {
    box.classList.add("hidden");
    return;
  }

  box.classList.remove("hidden");
  text.textContent = `Your order will be ready in approximately ${latestEta.minutes} min (target time: ${latestEta.targetClock}).`;
}

function renderProducts() {
  const container = document.getElementById("product-list");
  if (!products.length) {
    container.innerHTML = `<p class="item-meta">No products registered yet.</p>`;
    return;
  }

  container.innerHTML = products
    .map((p) => {
      const id = Number(p.id || p.product_id);
      const pricing = getPricingForProduct(p);
      const estMin = Number(p.estimated_minutes || 8);
      const stockVal = p.stock ?? (p.available ? "Available" : "Out");

      const offerBadge = pricing.isOffer
        ? `<span class="offer-label-red">OFFER</span> <span class="item-meta">(${pricing.unitsLeft} left)</span>`
        : "";

      const priceText = pricing.isOffer
        ? `<span class="price-strike">$${pricing.originalPrice.toFixed(2)}</span> <strong>$${pricing.unitPrice.toFixed(2)}</strong>`
        : `<strong>$${pricing.unitPrice.toFixed(2)}</strong>`;

      return `
        <div class="list-item">
          <div>
            <strong>${escapeHtml(p.name)}</strong> ${offerBadge}
            <div class="item-meta">Price: ${priceText} | Est. time: ${estMin} min | Stock: ${stockVal}</div>
          </div>
          <button type="button" class="btn-secondary" onclick="addToCart(${id})">+ Add</button>
        </div>
      `;
    })
    .join("");
}

function renderManagerProducts() {
  const container = document.getElementById("manager-product-list");
  if (!container) return;

  if (!products.length) {
    container.innerHTML = `<p class="item-meta">No products registered yet.</p>`;
    return;
  }

  container.innerHTML = products
    .map((p) => {
      const id = Number(p.id || p.product_id);
      const pricing = getPricingForProduct(p);
      const estMin = Number(p.estimated_minutes || 8);
      const tag = pricing.isOffer ? `<span class="offer-label-red">OFFER</span>` : "";

      return `
        <div class="list-item">
          <div>
            <strong>${escapeHtml(p.name)}</strong> ${tag}
            <div class="item-meta">Base: $${pricing.originalPrice.toFixed(2)} | Current: $${pricing.unitPrice.toFixed(2)} | Est: ${estMin} min</div>
          </div>
        </div>
      `;
    })
    .join("");
}

window.addToCart = function (productId) {
  const product = products.find((p) => Number(p.id || p.product_id) === Number(productId));
  if (!product) return;

  if (product.stock !== undefined && Number(product.stock) <= 0) {
    showToast("Product out of stock.");
    return;
  }

  const pricing = getPricingForProduct(product);
  const existing = cart.find((item) => item.productId === Number(productId));
  const currentQty = existing ? existing.quantity : 0;

  if (pricing.isOffer && currentQty + 1 > pricing.unitsLeft) {
    showToast(`Only ${pricing.unitsLeft} offer unit(s) left for ${product.name}.`);
    return;
  }

  if (existing) {
    existing.quantity += 1;
    existing.unitPrice = pricing.unitPrice;
    existing.originalPrice = pricing.originalPrice;
    existing.isOffer = pricing.isOffer;
  } else {
    cart.push({
      productId: Number(productId),
      name: product.name,
      unitPrice: pricing.unitPrice,
      originalPrice: pricing.originalPrice,
      isOffer: pricing.isOffer,
      quantity: 1
    });
  }

  renderCart();
};

function renderCart() {
  const container = document.getElementById("cart-items");
  const totalEl = document.getElementById("cart-total");

  if (!cart.length) {
    container.innerHTML = `<p class="item-meta">Your cart is empty.</p>`;
    totalEl.textContent = "0.00";
    return;
  }

  let total = 0;
  container.innerHTML = cart
    .map((item, idx) => {
      const subtotal = Number((item.unitPrice * item.quantity).toFixed(2));
      total = Number((total + subtotal).toFixed(2));
      const tag = item.isOffer ? `<span class="offer-label-red">OFFER</span>` : "";

      return `
        <div class="list-item">
          <div>
            <strong>${escapeHtml(item.name)}</strong> ${tag}
            <div class="item-meta">$${item.unitPrice.toFixed(2)} x ${item.quantity} = $${subtotal.toFixed(2)}</div>
          </div>
          <button type="button" class="btn-secondary" onclick="removeFromCart(${idx})">Remove</button>
        </div>
      `;
    })
    .join("");

  totalEl.textContent = total.toFixed(2);
}

window.removeFromCart = function (index) {
  cart.splice(index, 1);
  renderCart();
};

async function handleCreateProduct(e) {
  e.preventDefault();
  const name = document.getElementById("prod-name").value.trim();
  const price = parseFloat(document.getElementById("prod-price").value);
  const stock = parseInt(document.getElementById("prod-stock").value, 10);
  const estimatedMinutes = parseInt(document.getElementById("prod-est-min").value, 10) || 8;

  if (!name || Number.isNaN(price) || Number.isNaN(stock)) return;

  try {
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        category: "General",
        price,
        stock,
        estimated_minutes: estimatedMinutes
      })
    });

    if (!res.ok) throw new Error("Could not create product");

    e.target.reset();
    document.getElementById("prod-est-min").value = "8";
    await loadProducts();
    triggerEventChain("product:created", `New product added: ${name} ($${price.toFixed(2)})`);
    showToast("Product saved to MariaDB.");
  } catch (err) {
    showToast("Error saving product.");
    console.error(err);
  }
}

async function handleCheckout() {
  if (!cart.length) {
    showToast("Add at least one product to the cart.");
    return;
  }

  const customerName = document.getElementById("customer-name").value.trim() || "Counter Customer";
  const chargedTotal = Number(
    cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0).toFixed(2)
  );
  const hasAnyOffer = cart.some((item) => item.isOffer);

  let maxEstMin = 8;
  cart.forEach((item) => {
    const prod = products.find((p) => Number(p.id || p.product_id) === item.productId);
    const est = Number(prod?.estimated_minutes || 8);
    if (est > maxEstMin) maxEstMin = est;
  });

  const payload = {
    customer_name: customerName,
    customerName,
    total: chargedTotal,
    is_offer: hasAnyOffer ? 1 : 0,
    estimated_minutes: maxEstMin,
    items: cart.map((i) => ({
      product_id: i.productId,
      productId: i.productId,
      quantity: i.quantity,
      price: i.unitPrice,
      unit_price: i.unitPrice,
      original_price: i.originalPrice,
      is_offer: i.isOffer ? 1 : 0
    }))
  };

  try {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!res.ok) throw new Error("Error creating order");

    const createdOrder = await res.json();
    const orderId = createdOrder.id || createdOrder.order_id || Date.now();
    const startMs = Date.now();
    const targetMs = startMs + maxEstMin * 60000;

    orderTimestamps[orderId] = {
      createdAt: startMs,
      estimatedMinutes: maxEstMin,
      completedAt: null,
      chargedTotal,
      hasOffer: hasAnyOffer
    };

    latestEta = {
      minutes: maxEstMin,
      targetClock: new Date(targetMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };

    cart.forEach((item) => {
      const promo = promoOffers[item.productId];
      if (promo && promo.units > 0) {
        promo.units = Math.max(0, promo.units - item.quantity);
        if (promo.units === 0) {
          delete promoOffers[item.productId];
          triggerEventChain("coffeesaver:soldOut", `Offer ended for ${item.name}; reverted to regular price`);
        }
      }
    });

    cart = [];
    document.getElementById("customer-name").value = "";
    const statusEl = document.getElementById("customer-order-status");
    if (statusEl) {
      statusEl.textContent = `Order confirmed! Estimated time: ${maxEstMin} min (around ${latestEta.targetClock}). Total charged: $${chargedTotal.toFixed(2)}.`;
    }

    renderCart();
    renderCustomerEta();
    await loadAllData();
    triggerEventChain("order:created", `Order #${orderId} placed for ${customerName} ($${chargedTotal.toFixed(2)})`);
    showToast(`Order placed. Est. time: ${maxEstMin} min.`);
  } catch (err) {
    showToast("Could not complete order.");
    console.error(err);
  }
}

function renderOrders() {
  const container = document.getElementById("order-list");
  if (!orders.length) {
    container.innerHTML = `<p class="item-meta">No orders registered yet.</p>`;
    return;
  }

  container.innerHTML = orders
    .map((o) => {
      const id = o.id || o.order_id;
      const customer = o.customer_name || o.customerName || "Customer";
      const localMeta = orderTimestamps[id] || {};
      const chargedAmount = Number(o.total ?? localMeta.chargedTotal ?? 0).toFixed(2);
      const status = (o.status || "pending").toLowerCase();
      const isOfferSale = Boolean(o.is_offer || localMeta.hasOffer);
      const offerBadge = isOfferSale ? `<span class="offer-label-red">OFFER</span>` : "";

      const estMin = Number(o.estimated_minutes || localMeta.estimatedMinutes || 8);
      const actualMin = o.actual_minutes !== null && o.actual_minutes !== undefined
        ? Number(o.actual_minutes)
        : localMeta.completedAt
        ? Math.max(1, Math.round((localMeta.completedAt - localMeta.createdAt) / 60000))
        : null;

      let timeIndicator = "";
      if (actualMin !== null) {
        const onTime = o.on_time !== undefined && o.on_time !== null
          ? Boolean(o.on_time)
          : actualMin <= estMin;
        timeIndicator = onTime
          ? `<span class="badge badge-ok">On Time (${actualMin}/${estMin} min)</span>`
          : `<span class="badge badge-late">Late (${actualMin}/${estMin} min)</span>`;
      } else {
        timeIndicator = `<span class="badge badge-warn">Est. ${estMin} min</span>`;
      }

      return `
        <div class="list-item">
          <div>
            <strong>Order #${id} — ${escapeHtml(customer)}</strong> ${offerBadge}
            <div class="item-meta">
              Charged: <strong>$${chargedAmount}</strong> | Status: <span class="badge badge-${status}">${status}</span> | ${timeIndicator}
            </div>
          </div>
          <div class="btn-group">
            ${
              status === "pending" || status === "preparing"
                ? `<button type="button" class="btn-small btn-complete" onclick="updateOrderStatus(${id}, 'completed')">Complete</button>
                   <button type="button" class="btn-small btn-cancel" onclick="updateOrderStatus(${id}, 'cancelled')">Cancel</button>`
                : `<span class="item-meta">Closed</span>`
            }
          </div>
        </div>
      `;
    })
    .join("");
}

window.updateOrderStatus = async function (orderId, status) {
  try {
    const res = await fetch(`/api/orders/${orderId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status })
    });

    if (!res.ok) throw new Error("Error updating status");

    const now = Date.now();
    if (!orderTimestamps[orderId]) {
      orderTimestamps[orderId] = { createdAt: now - 120000, estimatedMinutes: 8, completedAt: null };
    }
    if (status === "completed" || status === "delivered") {
      orderTimestamps[orderId].completedAt = now;
      const elapsedMin = Math.max(
        1,
        Math.round((now - orderTimestamps[orderId].createdAt) / 60000)
      );
      const estMin = Number(orderTimestamps[orderId].estimatedMinutes || 8);

      if (elapsedMin > estMin) {
        const alertMsg = `Delay Alert: Order #${orderId} took ${elapsedMin} min (estimated ${estMin} min).`;
        managerAlerts.unshift({ id: Date.now(), message: alertMsg });
        renderManagerAlerts();
        showToast(alertMsg);
      }
    }

    await loadOrders();
    triggerEventChain("order:statusUpdated", `Order #${orderId} changed to "${status}"`);
    showToast(`Order #${orderId} marked as ${status}.`);
  } catch (err) {
    showToast("Error updating order status.");
    console.error(err);
  }
};

function renderManagerAlerts() {
  const box = document.getElementById("manager-alerts-box");
  if (!box) return;

  if (!managerAlerts.length) {
    box.innerHTML = "";
    return;
  }

  box.innerHTML = managerAlerts
    .slice(0, 5)
    .map((a) => `<div class="alert-card">${escapeHtml(a.message)}</div>`)
    .join("");
}

/* --- OFFERS AND STOCK MODULE --- */
function populateSaverSelect() {
  const select = document.getElementById("saver-product-select");
  select.innerHTML =
    `<option value="">Select a product...</option>` +
    products
      .map((p) => {
        const id = Number(p.id || p.product_id);
        return `<option value="${id}">${escapeHtml(p.name)} ($${Number(p.price || 0).toFixed(2)})</option>`;
      })
      .join("");
}

function handleActivateSaver(e) {
  e.preventDefault();
  const productId = parseInt(document.getElementById("saver-product-select").value, 10);
  const discount = parseInt(document.getElementById("saver-discount").value, 10);
  const units = parseInt(document.getElementById("saver-units").value, 10);

  if (!productId || Number.isNaN(discount) || Number.isNaN(units)) return;

  const prod = products.find((p) => Number(p.id || p.product_id) === productId);
  const basePrice = Number(prod?.price || 0);
  const offerPrice = Number((basePrice * (1 - discount / 100)).toFixed(2));

  promoOffers[productId] = { discount, offerPrice, units };

  fetch(`/api/products/${productId}/offer`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      active: true,
      offer_price: offerPrice,
      offer_quantity: units
    })
  }).catch(() => {});

  e.target.reset();
  renderCustomerOffers();
  renderProducts();
  renderManagerProducts();
  renderSaverList();
  triggerEventChain(
    "coffeesaver:activated",
    `${discount}% OFF deal activated on ${prod ? prod.name : "product"} (${units} units)`
  );
  showToast("Offer activated with unit limit.");
}

function renderSaverList() {
  const container = document.getElementById("saver-list");
  const entries = Object.entries(promoOffers).filter(([, info]) => info.units > 0);

  if (!entries.length) {
    container.innerHTML = `<p class="item-meta">No active offers right now.</p>`;
    return;
  }

  container.innerHTML = entries
    .map(([idStr, info]) => {
      const id = Number(idStr);
      const prod = products.find((p) => Number(p.id || p.product_id) === id);
      const name = prod ? prod.name : `Product #${id}`;

      return `
        <div class="list-item">
          <div>
            <strong>${escapeHtml(name)}</strong> <span class="offer-label-red">OFFER</span>
            <div class="item-meta">Discount: ${info.discount}% ($${Number(info.offerPrice || 0).toFixed(2)}) | Units left: ${info.units}</div>
          </div>
          <span class="badge badge-ok">Active (${info.units} left)</span>
        </div>
      `;
    })
    .join("");
}

/* --- CANVAS CHART --- */
function drawSalesChart() {
  const canvas = document.getElementById("salesChart");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const totals = { completed: 0, pending: 0, cancelled: 0 };
  orders.forEach((o) => {
    const st = (o.status || "pending").toLowerCase();
    const val = Number(o.total || 0);
    if (totals[st] !== undefined) totals[st] += val;
  });

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const labels = ["Completed", "Pending", "Cancelled"];
  const values = [totals.completed, totals.pending, totals.cancelled];
  const colors = ["#2e7d32", "#d9822b", "#c62828"];

  const maxVal = Math.max(...values, 50);
  const chartTop = 45;
  const chartBottom = 285;
  const chartHeight = chartBottom - chartTop;
  const barWidth = 110;
  const gap = 90;
  const startX = 130;

  ctx.strokeStyle = "#b8a89a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(80, chartBottom);
  ctx.lineTo(680, chartBottom);
  ctx.stroke();

  labels.forEach((label, i) => {
    const val = values[i];
    const barHeight = (val / maxVal) * (chartHeight - 20);
    const x = startX + i * (barWidth + gap);
    const y = chartBottom - barHeight;

    ctx.fillStyle = colors[i];
    ctx.fillRect(x, y, barWidth, barHeight);

    ctx.fillStyle = "#2c221e";
    ctx.font = "bold 14px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText(`$${val.toFixed(2)}`, x + barWidth / 2, y - 10);
    ctx.fillText(label, x + barWidth / 2, chartBottom + 24);
  });
}

/* --- EVENT CHAIN --- */
function triggerEventChain(eventName, detail) {
  const timeStr = new Date().toLocaleTimeString();
  eventHistory.unshift({ eventName, detail, timeStr });
  if (eventHistory.length > 15) eventHistory.pop();

  renderEventLog();
  animatePipeline();
}

function animatePipeline() {
  const steps = document.querySelectorAll(".pipe-step");
  steps.forEach((step) => step.classList.remove("active-step"));

  steps.forEach((step, idx) => {
    setTimeout(() => {
      steps.forEach((s) => s.classList.remove("active-step"));
      step.classList.add("active-step");
    }, idx * 220);
  });
}

function renderEventLog() {
  const container = document.getElementById("event-log-list");
  if (!container) return;

  if (!eventHistory.length) {
    container.innerHTML = `<p class="item-meta">No events recorded in this session yet.</p>`;
    return;
  }

  container.innerHTML = eventHistory
    .map(
      (ev) => `
      <div class="list-item">
        <div>
          <strong>${escapeHtml(ev.eventName)}</strong>
          <div class="item-meta">${escapeHtml(ev.detail)}</div>
        </div>
        <span class="badge badge-ok">${ev.timeStr}</span>
      </div>
    `
    )
    .join("");
}

/* --- DELIVERY TIMES --- */
function renderTimesView() {
  const avgEl = document.getElementById("kpi-avg-time");
  const maxEl = document.getElementById("kpi-max-time");
  const pendingEl = document.getElementById("kpi-pending-count");
  const listEl = document.getElementById("times-order-list");
  if (!listEl) return;

  const now = Date.now();
  let totalMinutes = 0;
  let maxMinutes = 0;
  let pendingCount = 0;

  if (!orders.length) {
    avgEl.textContent = "0 min";
    maxEl.textContent = "0 min";
    pendingEl.textContent = "0";
    listEl.innerHTML = `<p class="item-meta">No orders to measure times yet.</p>`;
    return;
  }

  const rows = orders.map((o) => {
    const id = o.id || o.order_id;
    const customer = o.customer_name || o.customerName || "Customer";
    const status = (o.status || "pending").toLowerCase();
    const stamp = orderTimestamps[id] || { createdAt: now, estimatedMinutes: 8, completedAt: null };
    const estMin = Number(o.estimated_minutes || stamp.estimatedMinutes || 8);

    const endTime = status === "completed" && stamp.completedAt ? stamp.completedAt : now;
    const mins =
      o.actual_minutes !== null && o.actual_minutes !== undefined
        ? Number(o.actual_minutes)
        : Math.max(1, Math.round((endTime - stamp.createdAt) / 60000));

    totalMinutes += mins;
    if (mins > maxMinutes) maxMinutes = mins;
    if (status === "pending" || status === "preparing") pendingCount += 1;

    const startClock = new Date(stamp.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const endClock =
      status === "completed" && stamp.completedAt
        ? new Date(stamp.completedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : "-";

    let badgeClass = "badge-ok";
    let badgeText = "On Time";
    if (mins > estMin) {
      badgeClass = "badge-late";
      badgeText = "Delayed";
    } else if (status === "pending" || status === "preparing") {
      badgeClass = "badge-warn";
      badgeText = "In Progress";
    }

    return `
      <div class="list-item">
        <div>
          <strong>Order #${id} — ${escapeHtml(customer)}</strong>
          <div class="item-meta">Start: ${startClock} | Est: ${estMin} min | Delivered: ${endClock} | Elapsed: ${mins} min</div>
        </div>
        <span class="badge ${badgeClass}">${badgeText}</span>
      </div>
    `;
  });

  const avg = Math.round(totalMinutes / orders.length);
  avgEl.textContent = `${avg} min`;
  maxEl.textContent = `${maxMinutes} min`;
  pendingEl.textContent = `${pendingCount}`;
  listEl.innerHTML = rows.join("");
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2600);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}