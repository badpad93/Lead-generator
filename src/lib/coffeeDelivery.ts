/**
 * Standard delivery expectation for coffee orders.
 *
 * Kept free of server-only imports so client pages (marketplace,
 * cart, checkout, order detail) and server emails quote the same
 * number. Change it here and every surface follows.
 */
export const COFFEE_DELIVERY_DAYS = 14;

export const DELIVERY_WINDOW = `${COFFEE_DELIVERY_DAYS} business days`;

/** One-line ordering guidance shown wherever an operator places an order. */
export const DELIVERY_ORDERING_GUIDANCE =
  `Standard delivery is ${DELIVERY_WINDOW} from the date your order is placed. ` +
  `Please plan ahead and reorder before your stock runs low so you don't run out.`;
