/*
 * Datos de la cuenta que muestra el panel.
 * Este archivo es la única fuente de datos de la interfaz mientras no exista
 * conexión con la API. Al integrar el backend se reemplaza por llamadas reales
 * y panel.js no necesita cambios de estructura: solo consume window.PN_DATA.
 */
(function () {
  "use strict";

  // Generador determinista para que los datos sean estables entre recargas.
  let seed = 20261219;
  function rand() {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  }
  function pick(list) { return list[Math.floor(rand() * list.length)]; }
  function between(min, max) { return Math.floor(min + rand() * (max - min + 1)); }

  const TODAY = new Date("2026-12-19T21:40:00-03:00");
  const DAY = 86400000;

  const merchant = {
    tradeName: "Kuarahy Electrónica",
    legalName: "Kuarahy S.A.",
    ruc: "80123456-7",
    category: "Electrónica y accesorios",
    city: "Asunción",
    address: "Av. Mariscal López 3421, Villa Morra",
    email: "ventas@kuarahy.com.py",
    phone: "+595 981 452 310",
    website: "https://kuarahy.com.py",
    merchantId: "mch_7Hq2xK9vLp",
    createdAt: "2026-08-04",
    verifiedAt: "2026-08-06",
    defaultCurrency: "PYG"
  };

  const user = {
    name: "Lucía Benítez",
    initials: "LB",
    email: "lucia@kuarahy.com.py",
    phone: "+595 971 208 664",
    role: "Propietaria",
    twoFactor: true,
    lastPasswordChange: "2026-10-02",
    sessions: [
      { id: "s1", device: "Chrome en Windows", place: "Asunción, PY", ip: "181.124.32.18", last: "Ahora", current: true },
      { id: "s2", device: "Safari en iPhone", place: "Asunción, PY", ip: "181.124.40.77", last: "Hace 3 horas", current: false },
      { id: "s3", device: "Firefox en macOS", place: "San Lorenzo, PY", ip: "190.104.155.9", last: "12 dic. 2026", current: false }
    ]
  };

  const channels = {
    bank: [
      { id: "acc_ueno", bank: "ueno bank", holder: "Kuarahy S.A.", number: "6104228731", currency: "PYG", type: "Cuenta corriente", status: "active" },
      { id: "acc_itau", bank: "Banco Itaú Paraguay", holder: "Kuarahy S.A.", number: "3004821192", currency: "USD", type: "Caja de ahorro", status: "active" }
    ],
    mailbox: { address: "pagos.kuarahy@gmail.com", status: "connected", lastRead: "Hace 2 min", read24h: 63 },
    binance: { payId: "412908337", nickname: "Kuarahy_PY", keyLabel: "Solo lectura", status: "connected", lastSync: "Hace 40 s" }
  };

  const fees = { perVerification: { PYG: 1200, USD: 0.16 } };

  const products = [
    { id: "prd_01", name: "Auriculares inalámbricos Aura", sku: "AUR-BT-01", price: 289000, currency: "PYG", stock: 42, active: true, sold: 118 },
    { id: "prd_02", name: "Cargador GaN 65 W", sku: "CHG-GAN-65", price: 245000, currency: "PYG", stock: 30, active: true, sold: 96 },
    { id: "prd_03", name: "Cable USB-C trenzado 2 m", sku: "CBL-C-2M", price: 59000, currency: "PYG", stock: 210, active: true, sold: 341 },
    { id: "prd_04", name: "Parlante Bluetooth Ñandutí", sku: "SPK-NDT", price: 410000, currency: "PYG", stock: 12, active: true, sold: 57 },
    { id: "prd_05", name: "Smartwatch Pulse S2", sku: "SW-PLS-S2", price: 89, currency: "USD", stock: 18, active: true, sold: 64 },
    { id: "prd_06", name: "Teclado mecánico K87", sku: "KB-K87-RD", price: 74, currency: "USD", stock: 9, active: true, sold: 38 },
    { id: "prd_07", name: "Funda MagSafe transparente", sku: "CASE-MS-15", price: 95000, currency: "PYG", stock: 0, active: false, sold: 142 },
    { id: "prd_08", name: "Power bank 20.000 mAh", sku: "PB-20K", price: 189000, currency: "PYG", stock: 51, active: true, sold: 109 },
    { id: "prd_09", name: "Mouse ergonómico Vértice", sku: "MS-VRT", price: 39, currency: "USD", stock: 27, active: true, sold: 45 }
  ];

  const customers = [
    "Martín Giménez", "Sofía Ayala", "Diego Villalba", "Camila Ortiz", "Jorge Cáceres", "Valeria Rojas",
    "Nicolás Duarte", "Fernanda Acosta", "Matías Benítez", "Paula Insfrán", "Lucas Riquelme", "Andrea Franco",
    "Rodrigo Báez", "Gabriela Torres", "Sebastián Núñez", "Natalia Cabrera", "Hugo Escobar", "Lorena Vera"
  ];
  const banksFrom = ["ueno bank", "Banco Itaú", "Banco Continental", "Visión Banco", "Banco Basa", "Banco GNB", "Banco Atlas"];

  // Órdenes: las más recientes primero.
  const orders = [];
  let t = TODAY.getTime() - 4 * 60000;
  for (let i = 0; i < 64; i++) {
    const product = pick(products.filter(function (p) { return p.id !== "prd_07" || rand() > 0.7; }));
    const qty = product.price < 100000 && product.currency === "PYG" && rand() > 0.6 ? 2 : 1;
    const method = product.currency === "USD" ? (rand() > 0.25 ? "binance" : "transfer") : (rand() > 0.82 ? "binance" : "transfer");
    const currency = method === "binance" ? "USD" : product.currency;
    let amount = product.price * qty;
    if (currency !== product.currency) amount = product.currency === "PYG" ? Math.round(amount / 7350) : amount * 7350;
    let status = "verified";
    const r = rand();
    if (i < 3) status = i === 0 ? "pending" : (i === 1 ? "review" : "verified");
    else if (r > 0.93) status = "expired";
    else if (r > 0.89) status = "rejected";
    else if (r > 0.86) status = "pending";
    const created = new Date(t);
    const verifySeconds = method === "binance" ? between(3, 14) : between(22, 140);
    const ref = method === "binance" ? String(between(280000000, 289999999)) + String(between(100000, 999999)) : String(between(10000000, 99999999));
    orders.push({
      id: "ORD-" + (24781 - i),
      createdAt: created.toISOString(),
      customer: pick(customers),
      email: null,
      product: product.name,
      productId: product.id,
      qty: qty,
      amount: amount,
      currency: currency,
      method: method,
      status: status,
      reference: ref,
      fromBank: method === "transfer" ? pick(banksFrom) : null,
      verifySeconds: status === "verified" ? verifySeconds : null,
      link: rand() > 0.6 ? "lnk_" + pick(["aura", "gan65", "pulse", "combo"]) : null
    });
    t -= between(18, 190) * 60000;
  }
  orders.forEach(function (o) {
    o.email = o.customer.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(" ", ".") + "@gmail.com";
  });

  // Serie diaria de los últimos 90 días (montos en guaraníes y en dólares, por método).
  const daily = [];
  for (let d = 89; d >= 0; d--) {
    const date = new Date(TODAY.getTime() - d * DAY);
    const dow = date.getDay();
    const weekFactor = dow === 0 ? 0.45 : dow === 6 ? 0.8 : 1;
    const trend = 0.7 + (89 - d) / 89 * 0.45;
    const december = date.getMonth() === 11 ? 1.25 : 1;
    const base = trend * weekFactor * december;
    const transferCount = Math.round((14 + rand() * 9) * base);
    const binanceCount = Math.round((4 + rand() * 4) * base);
    daily.push({
      date: new Date(date.getTime() - 3 * 3600000).toISOString().slice(0, 10),
      transfer: { count: transferCount, pyg: transferCount * between(185000, 260000), failed: between(0, 2) },
      binance: { count: binanceCount, usd: binanceCount * between(38, 72), failed: rand() > 0.7 ? 1 : 0 },
      created: transferCount + binanceCount + between(2, 7)
    });
  }

  const links = [
    { id: "lnk_aura", title: "Auriculares Aura · negro", slug: "aura-negro", amount: 289000, currency: "PYG", methods: ["transfer", "binance"], uses: 46, limit: null, expires: null, active: true, created: "2026-10-11" },
    { id: "lnk_gan65", title: "Cargador GaN 65 W", slug: "gan-65w", amount: 245000, currency: "PYG", methods: ["transfer"], uses: 31, limit: null, expires: null, active: true, created: "2026-10-19" },
    { id: "lnk_pulse", title: "Smartwatch Pulse S2", slug: "pulse-s2", amount: 89, currency: "USD", methods: ["binance", "transfer"], uses: 22, limit: 40, expires: "2027-01-31", active: true, created: "2026-11-02" },
    { id: "lnk_combo", title: "Combo Navidad: Aura + power bank", slug: "combo-navidad", amount: 439000, currency: "PYG", methods: ["transfer", "binance"], uses: 17, limit: 60, expires: "2026-12-26", active: true, created: "2026-12-01" },
    { id: "lnk_libre", title: "Pago a cuenta", slug: "pago-a-cuenta", amount: null, currency: "PYG", methods: ["transfer"], uses: 9, limit: null, expires: null, active: true, created: "2026-09-14" },
    { id: "lnk_k87", title: "Teclado K87 · preventa", slug: "k87-preventa", amount: 74, currency: "USD", methods: ["binance"], uses: 20, limit: 20, expires: "2026-11-30", active: false, created: "2026-11-05" }
  ];

  const apiKeys = {
    publishable: "pn_pub_51Kq7HxR2mVt9aLp3Wc8zN",
    secret: "pn_sec_9fT2kLq8XvRm4ZpB7nWc3Hd6YsJ1aEu",
    createdAt: "2026-08-06",
    lastUsed: "Hace 1 min",
    allowlist: ["181.124.32.18", "34.95.12.204"],
    requests24h: 1842,
    errors24h: 7
  };

  const webhook = {
    url: "https://api.kuarahy.com.py/webhooks/paynext",
    secret: "pn_whk_Lq28VnXk4Rt7mPz1cB9wHy3D",
    events: ["order.verified", "order.rejected", "order.expired"],
    active: true
  };
  const webhookEvents = [
    { id: "order.created", label: "Orden creada" },
    { id: "order.paid", label: "Pago detectado" },
    { id: "order.verified", label: "Pago verificado" },
    { id: "order.review", label: "Pago en revisión" },
    { id: "order.rejected", label: "Pago rechazado" },
    { id: "order.expired", label: "Orden vencida" },
    { id: "link.disabled", label: "Link de pago desactivado" }
  ];
  const deliveries = orders.slice(0, 18).filter(function (o) { return o.status !== "pending"; }).map(function (o, i) {
    const code = i === 4 ? 500 : i === 9 ? 408 : 200;
    return {
      id: "evt_" + (91240 - i),
      event: o.status === "verified" ? "order.verified" : o.status === "rejected" ? "order.rejected" : o.status === "expired" ? "order.expired" : "order.review",
      order: o.id,
      at: o.createdAt,
      code: code,
      ms: code === 408 ? 10000 : between(84, 420),
      attempts: code === 200 ? 1 : 3
    };
  });

  const notifications = {
    rows: [
      { id: "verified", label: "Pago verificado", detail: "Cada orden confirmada en tu cuenta bancaria o Binance Pay" },
      { id: "review", label: "Pago en revisión", detail: "El monto o la referencia no coinciden exactamente" },
      { id: "rejected", label: "Pago rechazado", detail: "Comprobante duplicado o inexistente" },
      { id: "webhook", label: "Fallas de webhook", detail: "Tres intentos de entrega sin respuesta 2xx" },
      { id: "mailbox", label: "Conexión de correo o Binance", detail: "Pérdida de acceso a la bandeja o a la API de lectura" },
      { id: "summary", label: "Resumen diario", detail: "Cobros, órdenes y comisiones del día anterior" }
    ],
    channels: ["email", "telegram", "panel"],
    prefs: {
      verified: { email: false, telegram: true, panel: true },
      review: { email: true, telegram: true, panel: true },
      rejected: { email: true, telegram: false, panel: true },
      webhook: { email: true, telegram: true, panel: true },
      mailbox: { email: true, telegram: true, panel: true },
      summary: { email: true, telegram: false, panel: false }
    },
    telegram: "@lucia_kuarahy",
    email: "lucia@kuarahy.com.py"
  };

  const settings = {
    timezone: "America/Asuncion",
    language: "es-PY",
    orderExpiry: 30,
    tolerancePYG: 0,
    toleranceUSD: 0.01,
    autoReview: true,
    requireName: true,
    receiptEmail: true,
    dateFormat: "dd/mm/aaaa"
  };

  window.PN_DATA = {
    today: TODAY.toISOString(),
    payBase: "pay.paynext.com.py/kuarahy/",
    merchant: merchant,
    user: user,
    channels: channels,
    fees: fees,
    products: products,
    orders: orders,
    daily: daily,
    links: links,
    apiKeys: apiKeys,
    webhook: webhook,
    webhookEvents: webhookEvents,
    deliveries: deliveries,
    notifications: notifications,
    settings: settings
  };
})();
