# CafeDuo - Event-Driven Smart Coffee Shop System

<strong>CafeDuo</strong> is an event-driven web application built with <strong>Node.js</strong>, <strong>Express</strong>, <strong>MariaDB</strong>, and <strong>ES6+ Object-Oriented Programming (OOP)</strong>. Beyond standard product and order management, it introduces <strong>Coffee Saver</strong>, a real-time limited-unit promotional module designed to reduce product waste through automated stock tracking, transactional persistence, and decoupled event notifications.

---

## System Architecture

The project follows a layered, modular architecture using native <strong>ES Modules</strong> (<code>import</code>/<code>export</code>) to decouple domain models, business services, event subscribers, and the web dashboard:

```text
CafeDuo/
├── package.json              # Dependencies, scripts, and "type": "module"
├── .gitignore                # Excludes node_modules/, .env, and local logs
├── README.md                 # Technical documentation and setup guide
├── cafe_duo.sql              # Relational database schema and seed data
├── logs/                     # Audit and event execution logs
├── src/
│   ├── config/
│   │   ├── database.js       # MariaDB connection pool configuration
│   │   └── constants.js      # System constants and event name definitions
│   ├── models/
│   │   ├── BaseEntity.js     # Abstract base class with private fields (#id)
│   │   ├── Product.js        # Derived product entity (Inheritance & Encapsulation)
│   │   └── Order.js          # Derived order entity (Inheritance & Polymorphism)
│   ├── collections/
│   │   ├── DataStructures.js # Custom Queue, Map, and Set utilities
│   │   ├── ProductCollection.js
│   │   └── OrderCollection.js
│   ├── events/
│   │   └── EventManager.js   # Centralized EventEmitter (Publisher/Subscriber engine)
│   ├── listeners/
│   │   ├── OrderListener.js       # Handles order creation and status audit logs
│   │   ├── DashboardListener.js   # Reacts to state changes for dashboard metrics
│   │   └── CoffeeSaverListener.js # Monitors promo unit thresholds and sold-out alerts
│   ├── services/
│   │   ├── ProductService.js      # Product CRUD and stock validation
│   │   ├── OrderService.js        # Transactional order processing (BEGIN/COMMIT/ROLLBACK)
│   │   └── CoffeeSaverService.js  # Promotional offer activation and unit deduction
│   ├── workers/
│   │   └── CoffeeSaverWorker.js   # Background worker for periodic offer checks
│   ├── utils/
│   │   ├── Serializer.js     # Object <-> JSON serialization helpers
│   │   └── FileManager.js    # Asynchronous file logging (fs/promises)
│   └── server.js             # Express REST API, static server, and error handlers
└── public/
    ├── index.html            # Dashboard UI, shopping cart, Coffee Saver & sales canvas
    ├── css/
    │   └── styles.css        # Clean coffee-themed responsive styling
    └── js/
        └── app.js            # DOM events, fetch API integration, and live Canvas chart