import Order from "../models/Order.js";
import Product from "../models/Product.js";

// Gives back stock taken for an order that could not be completed
export const releaseStock = (reserved) =>
  Promise.all(
    reserved.map(({ productId, quantity }) =>
      Product.updateOne({ _id: productId }, { $inc: { stock: quantity } })
    )
  );

/*
 * Cancels an online order that was never paid and puts its stock back.
 * Only touches orders that are still unpaid, so a paid order is never cancelled,
 * and doing it twice never gives the stock back twice.
 */
export const cancelUnpaidOrder = async (orderId) => {
  const order = await Order.findOneAndUpdate(
    { _id: orderId, paymentStatus: "pending", status: "pending" },
    {
      $set: {
        status: "cancelled",
        paymentStatus: "failed",
        "items.$[].status": "cancelled",
      },
    },
    { new: true }
  );

  if (order) {
    await releaseStock(
      order.items.map((item) => ({ productId: item.product, quantity: item.quantity }))
    );
  }

  return order;
};
