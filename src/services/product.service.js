import axios from 'axios';

// The customer's token cannot change stock, so these calls use the shared
// service key (INTERNAL_SERVICE_KEY) that product-service also holds.
const changeStock = (action, { productId, quantity }) =>
  axios.patch(
    `${process.env.PRODUCT_SERVICE_URL}/${encodeURIComponent(productId)}/${action}`,
    { quantity },
    { headers: { 'x-service-key': process.env.INTERNAL_SERVICE_KEY || '' }, timeout: 5000 }
  );

export const returnStock = async (items) => {
  const results = await Promise.allSettled(items.map((item) => changeStock('increase-stock', item)));
  results.forEach((result, i) => {
    // Needs a person: log what to fix by hand
    if (result.status === 'rejected') {
      console.error(`STOCK_NOT_RETURNED product=${items[i].productId} quantity=${items[i].quantity}: ${result.reason.message}`);
    }
  });
};

/**
 * Takes every item out of stock, or none of them.
 * The databases are separate, so there is no shared transaction. When one item
 * fails, the ones already taken are put back (the saga pattern).
 */
export const takeStock = async (items) => {
  const taken = [];
  for (const item of items) {
    try {
      await changeStock('decrease-stock', item);
      taken.push(item);
    } catch (error) {
      await returnStock(taken);
      const status = error.response?.status;
      if (status === 409 || status === 404) {
        throw Object.assign(new Error(`${item.productName} does not have enough stock`), { status: 409, cause: error });
      }
      throw Object.assign(new Error('Product service is unavailable'), { status: 503, cause: error });
    }
  }
};
