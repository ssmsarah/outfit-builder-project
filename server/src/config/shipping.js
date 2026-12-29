/*
 * Shipping charge: a flat fee, free once the items in the order add up to
 * FREE_SHIPPING_FROM or more (counted after any discounts).
 */
export const SHIPPING_FEE = 100;
export const FREE_SHIPPING_FROM = 3000;

export const shippingFor = (itemsTotal) =>
  itemsTotal >= FREE_SHIPPING_FROM || itemsTotal <= 0 ? 0 : SHIPPING_FEE;
