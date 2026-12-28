import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Takes the ordered quantity out of a product's stock.
 * The customer's token cannot change stock, so this call uses the shared
 * service key (INTERNAL_SERVICE_KEY) that product-service also holds.
 */
export const updateProductStock = async (productId, quantity) => {
  try {
    const response = await axios.patch(
      `${process.env.PRODUCT_SERVICE_URL}/${productId}/decrease-stock`,
      { quantity },
      {
        headers: { 'x-service-key': process.env.INTERNAL_SERVICE_KEY || '' }
      }
    );
    return response.data;
  } catch (error) {
    console.error(
      `Failed to update stock for product ${productId}:`,
      error.response?.status || '',
      error.message
    );
    // Continue even if stock update fails
  }
};
