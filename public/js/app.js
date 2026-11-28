let products = [];
let orders = [];
let cart = [];
let promoOffers = {}; // { [productId]: { discount, units } }
let eventHistory = [];
let orderTimestamps = {}; // Registro de tiempos para Turno / Tiempos

document.addEventListener("DOMContentLoaded", () => {
  setupTabs();
  bindEvents();
  loadAllData();
});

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
    showToast("Carrito vaciado.");
  });
  document.getElementById("checkout-btn").addEventListener("click", handleCheckout);
  document.getElementById("refresh-orders-btn").addEventListener("click", loadOrders);
  document.getElementById("saver-form").addEventListener("submit", handleActivateSaver);
  document.getElementById("redraw-chart-btn").addEventListener("click", drawSalesChart);
  document.getElementById("simulate-event-btn").addEventListener("click", () => {
    triggerEventChain("system:ping", "Verificación manual del flujo Pub/Sub y listeners");
  });
}

async function loadAllData() {
  await loadProducts();
  await loadOrders();
  triggerEventChain("system:loaded", "Catálogo y órdenes sincronizados con MariaDB");
}

async function loadProducts() {
  try {
    const res = await fetch("/api/products");
    const data = await res.json();
    products = Array.isArray(data) ? data : data.products || [];
    renderProducts();
    populateSaverSelect();
    renderSaverList();
  } catch (err) {
    console.error("Error cargando productos:", err);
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
        const createdRaw = o.created_at || o.createdAt;
        const createdMs = createdRaw ? new Date(createdRaw).getTime() : now - (idx + 1) * 180000;
        orderTimestamps[id] = {
          createdAt: Number.isNaN(createdMs) ? now - 120000 : createdMs,
          completedAt: o.status === "completed" ? now : null
        };
      }
    });

    renderOrders();
    drawSalesChart();
    renderTimesView();
  } catch (err) {
    console.error("Error cargando órdenes:", err);
  }
}

function renderProducts() {
  const container = document.getElementById("product-list");
  if (!products.length) {
    container.innerHTML = `<p class="item-meta">No hay productos registrados todavía.</p>`;
    return;
  }

  container.innerHTML = products
    .map((p) => {
      const id = p.id || p.product_id;
      const promo = promoOffers[id];
      const basePrice = Number(p.price || 0);
      const finalPrice = promo && promo.units > 0
        ? basePrice * (1 - promo.discount / 100)
        : basePrice;

      const promoTag = promo && promo.units > 0
        ? `<span class="badge badge-ok">Coffee Saver -${promo.discount}% (${promo.units} disp.)</span>`
        : "";

      return `
        <div class="list-item">
          <div>
            <strong>${escapeHtml(p.name)}</strong> ${promoTag}
            <div class="item-meta">Precio: $${finalPrice.toFixed(2)} | Stock: ${p.stock ?? 0}</div>
          </div>
          <button type="button" class="btn-secondary" onclick="addToCart(${id})">+ Agregar</button>
        </div>
      `;
    })
    .join("");
}

window.addToCart = function (productId) {
  const product = products.find((p) => (p.id || p.product_id) === productId);
  if (!product) return;

  if ((product.stock ?? 0) <= 0) {
    showToast("Producto sin stock disponible.");
    return;
  }

  const promo = promoOffers[productId];
  const basePrice = Number(product.price || 0);
  const unitPrice = promo && promo.units > 0
    ? Number((basePrice * (1 - promo.discount / 100)).toFixed(2))
    : basePrice;

  const existing = cart.find((item) => item.productId === productId);
  if (existing) {
    existing.quantity += 1;
  } else {
    cart.push({
      productId,
      name: product.name,
      price: unitPrice,
      quantity: 1
    });
  }

  renderCart();
};

function renderCart() {
  const container = document.getElementById("cart-items");
  const totalEl = document.getElementById("cart-total");

  if (!cart.length) {
    container.innerHTML = `<p class="item-meta">Tu carrito está vacío.</p>`;
    totalEl.textContent = "0.00";
    return;
  }

  let total = 0;
  container.innerHTML = cart
    .map((item, idx) => {
      const subtotal = item.price * item.quantity;
      total += subtotal;
      return `
        <div class="list-item">
          <div>
            <strong>${escapeHtml(item.name)}</strong>
            <div class="item-meta">$${item.price.toFixed(2)} x ${item.quantity} = $${subtotal.toFixed(2)}</div>
          </div>
          <button type="button" class="btn-secondary" onclick="removeFromCart(${idx})">Quitar</button>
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

  if (!name || Number.isNaN(price) || Number.isNaN(stock)) return;

  try {
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, price, stock })
    });

    if (!res.ok) throw new Error("No se pudo crear el producto");

    e.target.reset();
    await loadProducts();
    triggerEventChain("product:created", `Nuevo producto agregado: ${name} ($${price.toFixed(2)})`);
    showToast("Producto guardado en MariaDB.");
  } catch (err) {
    showToast("Error al guardar producto.");
    console.error(err);
  }
}

async function handleCheckout() {
  if (!cart.length) {
    showToast("Agrega al menos un producto al carrito.");
    return;
  }

  const customerName = document.getElementById("customer-name").value.trim() || "Cliente Mostrador";
  const total = cart.reduce((acc, item) => acc + item.price * item.quantity, 0);

  const payload = {
    customer_name: customerName,
    customerName,
    total: Number(total.toFixed(2)),
    items: cart.map((i) => ({
      product_id: i.productId,
      productId: i.productId,
      quantity: i.quantity,
      price: i.price
    }))
  };

  try {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!res.ok) throw new Error("Error al registrar la orden");

    // Descontar unidades promocionales de Coffee Saver si aplicaban
    cart.forEach((item) => {
      const promo = promoOffers[item.productId];
      if (promo && promo.units > 0) {
        promo.units = Math.max(0, promo.units - item.quantity);
        if (promo.units === 0) {
          triggerEventChain("coffeesaver:soldOut", `Oferta agotada para ${item.name}`);
        }
      }
    });

    cart = [];
    document.getElementById("customer-name").value = "";
    renderCart();
    await loadAllData();
    triggerEventChain("order:created", `Orden creada para ${customerName} por $${total.toFixed(2)}`);
    showToast("Orden creada y evento emitido.");
  } catch (err) {
    showToast("No se pudo procesar la compra.");
    console.error(err);
  }
}

function renderOrders() {
  const container = document.getElementById("order-list");
  if (!orders.length) {
    container.innerHTML = `<p class="item-meta">Aún no hay órdenes registradas.</p>`;
    return;
  }

  container.innerHTML = orders
    .map((o) => {
      const id = o.id || o.order_id;
      const customer = o.customer_name || o.customerName || "Cliente";
      const total = Number(o.total || 0).toFixed(2);
      const status = (o.status || "pending").toLowerCase();

      return `
        <div class="list-item">
          <div>
            <strong>Orden #${id} — ${escapeHtml(customer)}</strong>
            <div class="item-meta">Total: $${total} | Estado: <span class="badge badge-${status}">${status}</span></div>
          </div>
          <div class="btn-group">
            ${
              status === "pending"
                ? `<button type="button" class="btn-small btn-complete" onclick="updateOrderStatus(${id}, 'completed')">Completar</button>
                   <button type="button" class="btn-small btn-cancel" onclick="updateOrderStatus(${id}, 'cancelled')">Cancelar</button>`
                : `<span class="item-meta">Finalizada</span>`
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

    if (!res.ok) throw new Error("Error actualizando estado");

    if (orderTimestamps[orderId] && status === "completed") {
      orderTimestamps[orderId].completedAt = Date.now();
    }

    await loadOrders();
    triggerEventChain("order:statusUpdated", `Orden #${orderId} cambió a estado "${status}"`);
    showToast(`Orden #${orderId} marcada como ${status}.`);
  } catch (err) {
    showToast("Error al actualizar estado de orden.");
    console.error(err);
  }
};

/* --- MÓDULO COFFEE SAVER --- */
function populateSaverSelect() {
  const select = document.getElementById("saver-product-select");
  select.innerHTML =
    `<option value="">Selecciona un producto...</option>` +
    products
      .map((p) => {
        const id = p.id || p.product_id;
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

  promoOffers[productId] = { discount, units };
  const prod = products.find((p) => (p.id || p.product_id) === productId);

  e.target.reset();
  renderProducts();
  renderSaverList();
  triggerEventChain(
    "coffeesaver:activated",
    `Oferta ${discount}% OFF activada en ${prod ? prod.name : "producto"} (${units} uds.)`
  );
  showToast("Oferta Coffee Saver activada.");
}

function renderSaverList() {
  const container = document.getElementById("saver-list");
  const entries = Object.entries(promoOffers);

  if (!entries.length) {
    container.innerHTML = `<p class="item-meta">No hay ofertas Coffee Saver activas en este momento.</p>`;
    return;
  }

  container.innerHTML = entries
    .map(([idStr, info]) => {
      const id = Number(idStr);
      const prod = products.find((p) => (p.id || p.product_id) === id);
      const name = prod ? prod.name : `Producto #${id}`;
      const stateBadge =
        info.units > 0
          ? `<span class="badge badge-ok">Activa (${info.units} disponibles)</span>`
          : `<span class="badge badge-late">Agotada</span>`;

      return `
        <div class="list-item">
          <div>
            <strong>${escapeHtml(name)} — ${info.discount}% de descuento</strong>
            <div class="item-meta">Estado: ${stateBadge}</div>
          </div>
        </div>
      `;
    })
    .join("");
}

/* --- GRÁFICA EN CANVAS --- */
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

  const labels = ["Completadas", "Pendientes", "Canceladas"];
  const values = [totals.completed, totals.pending, totals.cancelled];
  const colors = ["#2e7d32", "#d9822b", "#c62828"];

  const maxVal = Math.max(...values, 50);
  const chartTop = 45;
  const chartBottom = 285;
  const chartHeight = chartBottom - chartTop;
  const barWidth = 110;
  const gap = 90;
  const startX = 130;

  // Eje base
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

/* --- INNOVACIÓN 1: CADENA DE EVENTOS --- */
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
    container.innerHTML = `<p class="item-meta">Aún no se han registrado eventos en esta sesión.</p>`;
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

/* --- INNOVACIÓN 2: TURNO Y TIEMPOS --- */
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
    listEl.innerHTML = `<p class="item-meta">No hay órdenes para medir tiempos todavía.</p>`;
    return;
  }

  const rows = orders.map((o) => {
    const id = o.id || o.order_id;
    const customer = o.customer_name || o.customerName || "Cliente";
    const status = (o.status || "pending").toLowerCase();
    const stamp = orderTimestamps[id] || { createdAt: now, completedAt: null };
    const endTime = status === "completed" && stamp.completedAt ? stamp.completedAt : now;
    const mins = Math.max(1, Math.round((endTime - stamp.createdAt) / 60000));

    totalMinutes += mins;
    if (mins > maxMinutes) maxMinutes = mins;
    if (status === "pending") pendingCount += 1;

    let semaphoreClass = "badge-ok";
    let semaphoreText = "A tiempo";
    if (status === "pending" && mins >= 10) {
      semaphoreClass = "badge-late";
      semaphoreText = "Demorada";
    } else if (status === "pending" && mins >= 5) {
      semaphoreClass = "badge-warn";
      semaphoreText = "En preparación";
    } else if (status === "completed") {
      semaphoreClass = "badge-ok";
      semaphoreText = "Entregada";
    }

    return `
      <div class="list-item">
        <div>
          <strong>Orden #${id} — ${escapeHtml(customer)}</strong>
          <div class="item-meta">Tiempo transcurrido: ${mins} min | Estado: ${status}</div>
        </div>
        <span class="badge ${semaphoreClass}">${semaphoreText}</span>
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