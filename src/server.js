import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import ProductService from "./services/ProductService.js";
import OrderService from "./services/OrderService.js";
import CoffeeSaverService from "./services/CoffeeSaverService.js";
import EventManager from "./events/EventManager.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, "..", "public");

const app = express();
const PORT = process.env.PORT || 3000;

const eventManager = new EventManager();
const productService = new ProductService();
const orderService = new OrderService();
const coffeeSaverService = new CoffeeSaverService(eventManager);

async function setupListeners() {
  try {
    const { default: OrderListener } = await import("./events/OrderListener.js");
    const orderListener = new OrderListener(eventManager, orderService, productService);
    orderListener.register();
  } catch (err) {
    console.warn("OrderListener warning:", err.message);
  }

  try {
    const { default: DashboardListener } = await import("./events/DashboardListener.js");
    const dashboardListener = new DashboardListener(eventManager);
    dashboardListener.register();
  } catch (err) {
    console.warn("DashboardListener warning:", err.message);
  }

  try {
    const { default: CoffeeSaverListener } = await import("./events/CoffeeSaverListener.js");
    const coffeeSaverListener = new CoffeeSaverListener(eventManager, coffeeSaverService, productService);
    coffeeSaverListener.register();
  } catch (err) {
    console.warn("CoffeeSaverListener warning:", err.message);
  }
}

setupListeners();

app.use(express.json());
app.use(express.static(publicDir));

app.get("/", (req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", project: "CafeDuo" });
});

app.get("/api/products", async (req, res, next) => {
  try {
    const products = await productService.getAllProducts();
    res.json(products);
  } catch (error) {
    next(error);
  }
});

app.get("/api/products/:id", async (req, res, next) => {
  try {
    const product = await productService.getProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: "Product not found" });
    }
    res.json(product);
  } catch (error) {
    next(error);
  }
});

app.post("/api/products", async (req, res, next) => {
  try {
    const created = await productService.createProduct(req.body);
    res.status(201).json(created);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.put("/api/products/:id", async (req, res, next) => {
  try {
    const updated = await productService.updateProduct(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ error: "Product not found" });
    }
    res.json(updated);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.patch("/api/products/:id/offer", async (req, res, next) => {
  try {
    const updated = await productService.setOffer(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ error: "Product not found" });
    }
    eventManager.emit("offer:activated", updated);
    res.json(updated);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.delete("/api/products/:id", async (req, res, next) => {
  try {
    const deleted = await productService.deleteProduct(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "Product not found" });
    }
    res.json({ deleted: true });
  } catch (error) {
    next(error);
  }
});

app.get("/api/orders", async (req, res, next) => {
  try {
    const orders = await orderService.getAllOrders();
    res.json(orders);
  } catch (error) {
    next(error);
  }
});

app.get("/api/orders/:id", async (req, res, next) => {
  try {
    const order = await orderService.getOrderById(req.params.id);
    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }
    const items = await orderService.getOrderItems(req.params.id);
    res.json({ ...order, items });
  } catch (error) {
    next(error);
  }
});

app.post("/api/orders", async (req, res, next) => {
  try {
    const { customerName, customer_name, items } = req.body;
    const order = await orderService.createOrder(customerName || customer_name, items);
    eventManager.emit("order:created", order);
    res.status(201).json(order);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.patch("/api/orders/:id/status", async (req, res, next) => {
  try {
    const updated = await orderService.updateOrderStatus(req.params.id, req.body.status);
    if (!updated) {
      return res.status(404).json({ error: "Order not found" });
    }
    eventManager.emit("order:statusUpdated", {
      id: req.params.id,
      status: req.body.status,
      order: updated
    });
    res.json(updated);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.use((err, req, res, next) => {
  console.error("Unhandled server error:", err);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log("Server is running on port " + PORT);
});