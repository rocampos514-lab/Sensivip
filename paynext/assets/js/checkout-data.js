/*
 * Orden que muestra el checkout. Al integrar la API, este objeto llega desde
 * GET /v1/orders/{id}; checkout.js solo lee window.PN_CHECKOUT.
 */
window.PN_CHECKOUT = {
  order: {
    id: "ord_8KxQ2mVt",
    reference: "PED-10432",
    items: [{ name: "Auriculares inalámbricos Aura", detail: "Color negro", qty: 1, price: 289000 }],
    shipping: 25000,
    currency: "PYG",
    usdRate: 7350,
    createdAt: "2026-12-19T22:10:00-03:00",
    expiresInSeconds: 1800
  },
  merchant: {
    name: "Kuarahy Electrónica",
    initial: "K",
    returnUrl: "https://kuarahy.com.py/pedido/confirmado"
  },
  bankAccount: {
    bank: "ueno bank",
    holder: "Kuarahy S.A.",
    ruc: "80123456-7",
    type: "Cuenta corriente",
    number: "6104228731",
    alias: "80123456-7"
  },
  binance: { payId: "412908337", nickname: "Kuarahy_PY", asset: "USDT" },
  originBanks: [
    "ueno bank", "Banco Itaú Paraguay", "Banco Continental", "Visión Banco", "Banco Basa", "Banco GNB",
    "Banco Atlas", "Banco Familiar", "Sudameris Bank", "Banco Nacional de Fomento", "Interfisa Banco",
    "Banco Río", "Zeta Banco", "Bancop", "Financiera Paraguayo Japonesa", "Tu Financiera"
  ]
};
