const checkBtn = document.getElementById("checkServer");
const loadBtn = document.getElementById("loadData");
const statusMsg = document.getElementById("statusMsg");
const productsList = document.getElementById("productsList");
const ordersList = document.getElementById("ordersList");

const orderForm = document.getElementById("orderForm");
const customerInput = document.getElementById("customerName");
const productSelect = document.getElementById("productSelect");
const quantityInput = document.getElementById("quantityInput");
const addToCartBtn = document.getElementById("addToCartBtn");
const cartList = document.getElementById("cartList");
const orderTotalSpan = document.getElementById("orderTotal");

const offerForm = document.getElementById("offerForm");
const offerProductSelect = document.getElementById("offerProductSelect");
const promoPriceInput = document.getElementById("promoPriceInput");
const promoUnitsInput = document.getElementById("promoUnitsInput");
const offersList = document.getElementById("offersList");

const salesSummary = document.getElementById("salesSummary");
const salesChart = document.getElementById("salesChart");

let currentProducts = [];
let cartItems = [];
const activeOffers = new Map();

function hasActiveOffer(productId) {
  const offer = activeOffers.get(Number(productId));
  return Boolean(offer && !offer.soldOut && offer.remainingUnits > 0);
}

function getEffectiveUnitPrice(product) {
  if (!product) return 0;
  if (hasActiveOffer(product.id)) {
    return Number(activeOffers.get(Number(product.id)).promoPrice);
  }
  return Number(product.price) || 0;
}

function calculateCartTotal() {
  return cartItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
}

function renderCart() {
  if (!cartList || !orderTotalSpan) return;
  cartList.innerHTML = "";

  if (cartItems.length === 0) {
    const emptyLi = document.createElement("li");
    emptyLi.textContent = "No items in cart yet";
    cartList.appendChild(emptyLi);
    orderTotalSpan.textContent = "0.00";
    return;
  }

  for (let i = 0; i < cartItems.length; i++) {
    const item = cartItems[i];
    const li = document.createElement("li");
    const subtotal = (item.unitPrice * item.quantity).toFixed(2);
    li.textContent =
      item.name +
      " x" +
      item.quantity +
      " - $" +
      subtotal +
      (item.usedPromo ? " (Offer)" : "") +
      " ";

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => {
      cartItems.splice(i, 1);
      renderCart();
    });

    li.appendChild(removeBtn);
    cartList.appendChild(li);
  }

  orderTotalSpan.textContent = calculateCartTotal().toFixed(2);
}

function fillProductSelect(products) {
  if (!productSelect) return;
  productSelect.innerHTML = "";

  for (const item of products) {
    const option = document.createElement("option");
    option.value = item.id;
    const price = getEffectiveUnitPrice(item);
    option.textContent = item.name + " - $" + price.toFixed(2);
    productSelect.appendChild(option);
  }
}

function syncProductSelectors(products) {
  fillProductSelect(products);
  if (!offerProductSelect) return;
  offerProductSelect.innerHTML = "";

  for (const item of products) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.name + " - $" + Number(item.price).toFixed(2);
    offerProductSelect.appendChild(option);
  }
}

function renderOffers() {
  if (!offersList) return;
  offersList.innerHTML = "";

  for (const offer of activeOffers.values()) {
    const li = document.createElement("li");
    const statusText = offer.soldOut
      ? " - SOLD OUT"
      : " - Available: " + offer.remainingUnits;
    li.textContent =
      offer.productName + ": $" + Number(offer.promoPrice).toFixed(2) + statusText;
    offersList.appendChild(li);
  }
}

function renderSalesChart(orders) {
  if (!salesChart) return;
  const ctx = salesChart.getContext("2d");
  if (!ctx) return;

  let completedTotal = 0;
  let pendingTotal = 0;
  let cancelledTotal = 0;

  for (const order of orders) {
    const amount = Number(order.total) || 0;
    if (order.status === "completed") {
      completedTotal += amount;
    } else if (order.status === "cancelled") {
      cancelledTotal += amount;
    } else {
      pendingTotal += amount;
    }
  }

  if (salesSummary) {
    salesSummary.textContent =
      "Completed sales: $" +
      completedTotal.toFixed(2) +
      " | Pending orders: $" +
      pendingTotal.toFixed(2);
  }

  const width = salesChart.width;
  const height = salesChart.height;
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = "#faf7f2";
  ctx.fillRect(0, 0, width, height);

  const values = [
    { label: "Completed", value: completedTotal, color: "#2e7d32" },
    { label: "Pending", value: pendingTotal, color: "#d97706" },
    { label: "Cancelled", value: cancelledTotal, color: "#b91c1c" }
  ];

  const maxVal = Math.max(...values.map((v) => v.value), 10);
  const chartBottom = height - 36;
  const chartTop = 26;
  const maxBarHeight = chartBottom - chartTop;
  const barWidth = 90;
  const gap = 55;
  const startX = 65;

  ctx.strokeStyle = "#cbd5e1";
  ctx.beginPath();
  ctx.moveTo(40, chartBottom);
  ctx.lineTo(width - 25, chartBottom);
  ctx.stroke();

  values.forEach((item, index) => {
    const x = startX + index * (barWidth + gap);
    const barHeight = (item.value / maxVal) * maxBarHeight;
    const y = chartBottom - barHeight;

    ctx.fillStyle = item.color;
    ctx.fillRect(x, y, barWidth, barHeight);

    ctx.fillStyle = "#1f2937";
    ctx.font = "13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("$" + item.value.toFixed(2), x + barWidth / 2, y - 6);
    ctx.fillText(item.label, x + barWidth / 2, chartBottom + 18);
  });
}

async function updateOrderStatus(orderId, status) {
  try {
    const resp = await fetch("/api/orders/" + orderId + "/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status })
    });

    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || "Could not update order status");
    }

    if (statusMsg) {
      statusMsg.textContent = "Order #" + orderId + " marked as " + status;
    }
    await loadOrders();
  } catch (error) {
    if (statusMsg) {
      statusMsg.textContent = error.message;
    }
  }
}

if (checkBtn && statusMsg) {
  checkBtn.addEventListener("click", async () => {
    try {
      const resp = await fetch("/api/health");
      const data = await resp.json();
      statusMsg.textContent = "Status: " + data.status + " - " + data.project;
    } catch (error) {
      statusMsg.textContent = "Could not connect to the server";
    }
  });
}

async function loadProducts() {
  const resp = await fetch("/api/products");
  const products = await resp.json();
  currentProducts = products;
  syncProductSelectors(products);

  if (!productsList) return;
  productsList.innerHTML = "";

  for (const item of products) {
    const li = document.createElement("li");
    li.textContent =
      item.name + " (" + item.category + ") - $" + Number(item.price).toFixed(2);
    productsList.appendChild(li);
  }
}

async function loadOrders() {
  const resp = await fetch("/api/orders");
  const orders = await resp.json();
  renderSalesChart(orders);

  if (!ordersList) return;
  ordersList.innerHTML = "";

  for (const order of orders) {
    const li = document.createElement("li");
    li.textContent =
      "#" +
      order.id +
      " - " +
      order.customer_name +
      " - $" +
      Number(order.total).toFixed(2) +
      " (" +
      order.status +
      ") ";

    if (order.status === "pending") {
      const completeBtn = document.createElement("button");
      completeBtn.type = "button";
      completeBtn.textContent = "Complete";
      completeBtn.addEventListener("click", () => {
        updateOrderStatus(order.id, "completed");
      });

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.textContent = "Cancel";
      cancelBtn.addEventListener("click", () => {
        updateOrderStatus(order.id, "cancelled");
      });

      li.appendChild(completeBtn);
      li.appendChild(cancelBtn);
    }

    ordersList.appendChild(li);
  }
}

async function refreshAllData() {
  await Promise.all([loadProducts(), loadOrders()]);
}

if (addToCartBtn) {
  addToCartBtn.addEventListener("click", () => {
    const productId = productSelect ? Number(productSelect.value) : null;
    const quantity = quantityInput ? Math.max(1, Number(quantityInput.value) || 1) : 1;
    const product = currentProducts.find((item) => Number(item.id) === productId);

    if (!product) return;

    const existing = cartItems.find((item) => item.productId === productId);
    const alreadyInCart = existing ? existing.quantity : 0;
    const totalRequested = alreadyInCart + quantity;

    let usedPromo = false;
    let unitPrice = Number(product.price) || 0;

    if (hasActiveOffer(productId)) {
      const offer = activeOffers.get(productId);
      if (totalRequested > offer.remainingUnits) {
        if (statusMsg) {
          statusMsg.textContent =
            "Only " + offer.remainingUnits + " promo units available for " + product.name;
        }
        return;
      }
      usedPromo = true;
      unitPrice = Number(offer.promoPrice);
    }

    if (existing) {
      existing.quantity += quantity;
      existing.unitPrice = unitPrice;
      existing.usedPromo = usedPromo;
    } else {
      cartItems.push({
        productId,
        name: product.name,
        quantity,
        unitPrice,
        usedPromo
      });
    }

    if (quantityInput) {
      quantityInput.value = "1";
    }
    if (statusMsg) {
      statusMsg.textContent = product.name + " added to cart";
    }
    renderCart();
  });
}

if (orderForm) {
  orderForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const customerName = customerInput ? customerInput.value.trim() : "";
    if (!customerName) return;

    if (cartItems.length === 0) {
      if (statusMsg) {
        statusMsg.textContent = "Add at least one product to the cart first";
      }
      return;
    }

    const totalAmount = calculateCartTotal();

    try {
      const resp = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          items: cartItems.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice
          }))
        })
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Could not complete purchase");
      }

      for (const item of cartItems) {
        if (item.usedPromo && activeOffers.has(item.productId)) {
          const offer = activeOffers.get(item.productId);
          const used = Math.min(item.quantity, offer.remainingUnits);
          offer.remainingUnits -= used;
          offer.soldOut = offer.remainingUnits <= 0;
        }
      }

      renderOffers();
      fillProductSelect(currentProducts);

      cartItems = [];
      renderCart();

      if (customerInput) {
        customerInput.value = "";
        customerInput.focus();
      }
      if (statusMsg) {
        statusMsg.textContent =
          "Purchase completed for " + customerName + " ($" + totalAmount.toFixed(2) + ")";
      }

      await loadOrders();
    } catch (error) {
      if (statusMsg) {
        statusMsg.textContent = error.message;
      }
    }
  });
}

if (offerForm) {
  offerForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const productId = offerProductSelect ? Number(offerProductSelect.value) : null;
    const promoPrice = promoPriceInput ? Number(promoPriceInput.value) : 0;
    const units = promoUnitsInput
      ? Math.max(1, Math.floor(Number(promoUnitsInput.value) || 1))
      : 1;
    const product = currentProducts.find((item) => Number(item.id) === productId);

    if (!product || Number.isNaN(promoPrice) || promoPrice <= 0) return;

    activeOffers.set(productId, {
      productId,
      productName: product.name,
      promoPrice,
      remainingUnits: units,
      soldOut: false
    });

    renderOffers();
    fillProductSelect(currentProducts);

    if (promoPriceInput) promoPriceInput.value = "";
    if (promoUnitsInput) promoUnitsInput.value = "3";
    if (statusMsg) {
      statusMsg.textContent = "Offer activated for " + product.name;
    }
  });
}

if (loadBtn) {
  loadBtn.addEventListener("click", async () => {
    try {
      await refreshAllData();
      if (statusMsg) {
        statusMsg.textContent = "Data loaded from MariaDB";
      }
    } catch (error) {
      if (statusMsg) {
        statusMsg.textContent = "Error loading products or orders";
      }
    }
  });
}

window.addEventListener("DOMContentLoaded", async () => {
  renderCart();
  if (customerInput) {
    customerInput.focus();
  }
  try {
    await refreshAllData();
  } catch (error) {
    if (statusMsg) {
      statusMsg.textContent = "Server ready, click Refresh data";
    }
  }
});