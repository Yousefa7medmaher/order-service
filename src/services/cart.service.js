import axios from 'axios';

const options = (token) => ({ headers: { Authorization: `Bearer ${token}` }, timeout: 5000 });

export const getCart = async (token) => {
  const { data } = await axios.get(process.env.CART_SERVICE_URL, options(token));
  return data.cart;
};

export const clearCart = async (token) => {
  await axios.delete(`${process.env.CART_SERVICE_URL}/clear`, options(token));
};
