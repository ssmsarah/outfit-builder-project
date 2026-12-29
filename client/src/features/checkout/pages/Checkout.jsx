import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../../api/axios";
import { useShippingRule, shippingCharge } from "../../../utils/shipping";
import { useCart } from "../../../context/CartContext";
import "../../cart/pages/Cart.css";
import "./Checkout.css";

// eSewa takes the payment details as a form posted from the shopper's browser
const postToGateway = (url, fields) => {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = url;

  Object.entries(fields).forEach(([name, value]) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  });

  document.body.appendChild(form);
  form.submit();
};

const PAYMENT_OPTIONS = [
  { key: "cod", label: "Cash on Delivery", note: "Pay when your order arrives." },
  { key: "esewa", label: "eSewa", note: "Pay now with your eSewa wallet." },
  { key: "khalti", label: "Khalti", note: "Pay now with Khalti." },
];

const Checkout = () => {
  const navigate = useNavigate();
  const cart = useCart();

  const user = JSON.parse(localStorage.getItem("user") || "null");

  const [form, setForm] = useState({
    name: user?.name || "",
    phone: user?.phone || "",
    address: "",
  });
  const [error, setError] = useState("");
  const [placing, setPlacing] = useState(false);
  const [methods, setMethods] = useState({ cod: true });
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [leavingOrder, setLeavingOrder] = useState(null); // online order we are sending to the gateway
  const [gatewaySlow, setGatewaySlow] = useState(false);

  // If the gateway page has not opened after a while, say so and offer a way out
  useEffect(() => {
    if (!leavingOrder) return undefined;
    const timer = setTimeout(() => setGatewaySlow(true), 10000);
    return () => clearTimeout(timer);
  }, [leavingOrder]);

  const handleGiveUpWaiting = async () => {
    try {
      await api.post("/payments/cancel", { orderId: leavingOrder, force: true });
    } catch {
      /* the unpaid order is released automatically within the hour */
    }
    setLeavingOrder(null);
    setGatewaySlow(false);
    setPlacing(false);
    setError("");
  };

  // Only offer the ways of paying that the shop has switched on
  useEffect(() => {
    api
      .get("/payments/methods")
      .then(({ data }) => setMethods({ cod: true, ...data }))
      .catch(() => setMethods({ cod: true }));
  }, []);

  const items = cart?.items || [];

  const unitPrice = (product) => {
    if (!product) return 0;
    return product.discountType && product.discountType !== "none" && product.discountValue > 0
      ? product.finalPrice
      : product.price;
  };

  const subtotal = items.reduce(
    (sum, item) => sum + unitPrice(item.product) * item.quantity,
    0
  );

  const rule = useShippingRule();
  const itemsTotal = subtotal;
  const shipping = shippingCharge(rule, itemsTotal);
  const total = subtotal + shipping;

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setError("");

    if (!form.name || !form.phone || !form.address) {
      setError("Please fill in your name, phone and address.");
      return;
    }

    try {
      setPlacing(true);

      const orderItems = items.map((item) => ({
        productId: item.product._id,
        quantity: item.quantity,
      }));

      const { data } = await api.post("/orders", {
        items: orderItems,
        shippingAddress: form,
        paymentMethod,
      });

      if (paymentMethod === "cod") {
        await cart.refresh();
        navigate(`/order-confirmation/${data._id}`);
        return;
      }

      // Online payment: send the shopper to eSewa or Khalti to pay
      setLeavingOrder(data._id);
      try {
        if (paymentMethod === "khalti") {
          const { data: start } = await api.post("/payments/khalti/initiate", {
            orderId: data._id,
          });
          window.location.assign(start.paymentUrl);
        } else {
          const { data: start } = await api.post("/payments/esewa/initiate", {
            orderId: data._id,
          });
          postToGateway(start.url, start.fields);
        }
        return; // the browser is leaving this page
      } catch (startError) {
        // Could not reach the gateway: free the stock so the cart stays usable
        await api.post("/payments/cancel", { orderId: data._id, force: true }).catch(() => {});
        setLeavingOrder(null);
        throw startError;
      }
    } catch (err) {
      setError(
        err.response?.data?.message || "Failed to place order"
      );
      setPlacing(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="cart-page">
        <div className="cart-empty">
          <h2>Your cart is empty</h2>
          <p>Add products to your cart before checking out.</p>
          <button onClick={() => navigate("/home")}>
            Continue Shopping
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="cart-page">

      <h1>Checkout</h1>

      <form className="checkout-layout" onSubmit={handlePlaceOrder}>

        <div className="checkout-form-card">
          <h3>Shipping Details</h3>

          <div className="checkout-form-group">
            <label>Full Name</label>
            <input
              type="text"
              name="name"
              value={form.name}
              onChange={handleChange}
              placeholder="Enter your full name"
              required
            />
          </div>

          <div className="checkout-form-group">
            <label>Phone Number</label>
            <input
              type="text"
              name="phone"
              value={form.phone}
              onChange={handleChange}
              placeholder="Enter your phone number"
              required
            />
          </div>

          <div className="checkout-form-group">
            <label>Delivery Address</label>
            <textarea
              name="address"
              value={form.address}
              onChange={handleChange}
              placeholder="Enter your full delivery address"
              rows="4"
              required
            />
          </div>

          <div className="checkout-form-group">
            <label>Payment Method</label>
            <div className="checkout-payment-options">
              {PAYMENT_OPTIONS.filter((option) => methods[option.key]).map((option) => (
                <label
                  key={option.key}
                  className={`checkout-payment-option ${
                    paymentMethod === option.key ? "selected" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value={option.key}
                    checked={paymentMethod === option.key}
                    onChange={() => setPaymentMethod(option.key)}
                  />
                  <span>
                    <strong>{option.label}</strong>
                    <small>{option.note}</small>
                  </span>
                </label>
              ))}
            </div>
          </div>

          {error && <p className="checkout-error">{error}</p>}
        </div>

        <div className="cart-summary">
          <h3>Order Summary</h3>

          {items.map((item) => (
            <div className="cart-summary-row" key={item._id}>
              <span>
                {item.product?.name} × {item.quantity}
              </span>
              <span>Rs. {unitPrice(item.product) * item.quantity}</span>
            </div>
          ))}

          <div className="cart-summary-row">
            <span>Shipping</span>
            <span>{shipping === 0 ? "Free" : `Rs. ${shipping}`}</span>
          </div>

          {shipping > 0 && (
            <p className="shipping-hint">
              Add Rs. {rule.freeFrom - itemsTotal} more to get free shipping.
            </p>
          )}

          <div className="cart-summary-row cart-summary-total">
            <span>Total</span>
            <span>Rs. {total}</span>
          </div>

          {gatewaySlow && (
            <div className="checkout-gateway-slow">
              <p>
                {paymentMethod === "esewa" ? "eSewa" : "The payment page"} is taking
                a long time to open. You can keep waiting, or cancel and choose
                another way to pay.
              </p>
              <button type="button" onClick={handleGiveUpWaiting}>
                Cancel and choose another method
              </button>
            </div>
          )}

          <button
            type="submit"
            className="checkout-btn"
            disabled={placing}
          >
            {placing
              ? paymentMethod === "cod"
                ? "Placing Order..."
                : "Taking you to payment..."
              : paymentMethod === "cod"
                ? "Place Order"
                : `Pay Rs. ${total}`}
          </button>
        </div>

      </form>

    </div>
  );
};

export default Checkout;
