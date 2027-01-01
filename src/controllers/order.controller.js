import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Order from '../models/order.model.js';
import { getCart, clearCart } from '../services/cart.service.js';
import { returnStock, takeStock } from '../services/product.service.js';

const fail = (res, error) => {
  if (error.name === 'ValidationError') {
    return res.status(400).json({ success: false, message: error.message });
  }
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ success: false, message: error.status ? error.message : 'Something went wrong' });
};

const notFound = (res) => res.status(404).json({ success: false, message: 'Order not found' });

// "page" and "limit" come from the URL, so keep them in a sane range
const paging = ({ page, limit }) => ({
  page: Math.max(1, parseInt(page, 10) || 1),
  limit: Math.min(100, Math.max(1, parseInt(limit, 10) || 10)),
});

const findOrders = async (query, req, res) => {
  const { page, limit } = paging(req.query);
  const [orders, total] = await Promise.all([
    Order.find(query).sort({ createdAt: -1 }).limit(limit).skip((page - 1) * limit),
    Order.countDocuments(query),
  ]);
  res.json({ success: true, orders, totalPages: Math.ceil(total / limit), currentPage: page, total });
};

/**
 * POST /api/orders/create
 * 1. read the cart  2. take the stock  3. save the order  4. empty the cart
 */
export const createOrderFromCart = async (req, res) => {
  try {
    const token = req.headers.authorization.split(' ')[1];
    const { shippingAddress, paymentMethod = 'cash', notes } = req.body || {};

    let cart;
    try {
      cart = await getCart(token);
    } catch (error) {
      throw Object.assign(new Error('Cart service is unavailable'), { status: 503, cause: error });
    }
    if (!cart?.items?.length) {
      return res.status(400).json({ success: false, message: 'Cart is empty' });
    }

    const order = new Order({
      orderNumber: `ORD-${Date.now().toString().slice(-8)}-${crypto.randomInt(1e6).toString().padStart(6, '0')}`,
      userId: req.user.id,
      userEmail: req.user.email,
      userName: req.user.name,
      items: cart.items.map(({ productId, productName = 'Product', quantity, price }) => ({
        productId, productName, quantity, price, subtotal: price * quantity,
      })),
      totalAmount: cart.totalAmount,
      totalItems: cart.totalItems,
      shippingAddress,
      paymentMethod,
      notes,
    });
    await order.validate(); // find bad input before touching the stock

    await takeStock(order.items);
    try {
      await order.save();
    } catch (error) {
      await returnStock(order.items);
      throw error;
    }

    // The order exists now, so a cart that fails to empty must not fail the order
    await clearCart(token).catch((error) => console.error('Failed to clear cart:', error.message));

    res.status(201).json({ success: true, message: 'Order created successfully', order });
  } catch (error) {
    fail(res, error);
  }
};

export const getMyOrders = async (req, res) => {
  try {
    const query = { userId: req.user.id };
    if (req.query.status) query.status = String(req.query.status);
    await findOrders(query, req, res);
  } catch (error) {
    fail(res, error);
  }
};

export const getOrderById = async (req, res) => {
  try {
    const { orderId } = req.params;
    if (!mongoose.isValidObjectId(orderId)) return notFound(res);
    const order = await Order.findOne({ _id: orderId, userId: req.user.id });
    if (!order) return notFound(res);
    res.json({ success: true, order });
  } catch (error) {
    fail(res, error);
  }
};

export const getOrderByNumber = async (req, res) => {
  try {
    const order = await Order.findOne({ orderNumber: req.params.orderNumber, userId: req.user.id });
    if (!order) return notFound(res);
    res.json({ success: true, order });
  } catch (error) {
    fail(res, error);
  }
};

export const cancelOrder = async (req, res) => {
  try {
    const { orderId } = req.params;
    if (!mongoose.isValidObjectId(orderId)) return notFound(res);

    // Check and change in one step, so a double click cannot return the stock twice
    const order = await Order.findOneAndUpdate(
      { _id: orderId, userId: req.user.id, status: 'pending' },
      { $set: { status: 'cancelled' } },
      { returnDocument: 'after' }
    );
    if (!order) {
      if (!(await Order.exists({ _id: orderId, userId: req.user.id }))) return notFound(res);
      return res.status(400).json({ success: false, message: 'Only pending orders can be cancelled' });
    }

    await returnStock(order.items);
    res.json({ success: true, message: 'Order cancelled successfully', order });
  } catch (error) {
    fail(res, error);
  }
};

// Admin Controllers
export const getAllOrders = async (req, res) => {
  try {
    const query = {};
    if (req.query.status) query.status = String(req.query.status);
    if (req.query.userId) query.userId = String(req.query.userId);
    await findOrders(query, req, res);
  } catch (error) {
    fail(res, error);
  }
};

export const updateOrderStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { status } = req.body || {};

    if (!['pending', 'processing', 'shipped', 'delivered', 'cancelled'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }
    if (!mongoose.isValidObjectId(orderId)) return notFound(res);

    // A cancelled order has already given its stock back, so it stays cancelled
    const order = await Order.findOneAndUpdate(
      { _id: orderId, status: { $ne: 'cancelled' } },
      { $set: { status } },
      { returnDocument: 'after' }
    );
    if (!order) {
      if (!(await Order.exists({ _id: orderId }))) return notFound(res);
      return res.status(400).json({ success: false, message: 'A cancelled order cannot be changed' });
    }
    if (status === 'cancelled') await returnStock(order.items);

    res.json({ success: true, message: 'Order status updated successfully', order });
  } catch (error) {
    fail(res, error);
  }
};

export const getOrderStats = async (req, res) => {
  try {
    const stats = await Order.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalAmount: { $sum: '$totalAmount' }
        }
      }
    ]);

    const totalOrders = await Order.countDocuments();
    const totalRevenue = await Order.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } }
    ]);

    res.json({
      success: true,
      stats: {
        totalOrders,
        totalRevenue: totalRevenue[0]?.total || 0,
        byStatus: stats
      }
    });
  } catch (error) {
    fail(res, error);
  }
};
