import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import api from "../../../api/axios";
import { useCart } from "../../../context/CartContext";
import "./PaymentReturn.css";

/*
 * Where eSewa and Khalti send the shopper back to after paying (or giving up).
 * Nothing in the address is trusted: the server asks the gateway itself
 * whether the order was paid before it marks it as paid.
 */
const PaymentReturn = ({ gateway }) => {
  const { orderId, result } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const cart = useCart();

  const [state, setState] = useState("checking"); // checking | failed | pending | late
  const [message, setMessage] = useState("");
  const started = useRef(false);

  const verify = async () => {
    setState("checking");

    try {
      const { data } = await api.post("/payments/verify", {
        orderId,
        data: gateway === "esewa" ? searchParams.get("data") : undefined,
      });

      if (data.paid) {
        await cart.refresh();
        navigate(`/order-confirmation/${orderId}`, { replace: true });
        return;
      }

      // Khalti sends the shopper back as "Pending" while it is still settling
      if (["Pending", "Initiated"].includes(data.state)) {
        setState("pending");
        return;
      }

      await giveUp();
    } catch (error) {
      if (error.response?.status === 409) {
        setState("late");
      } else {
        setState("failed");
      }
      setMessage(error.response?.data?.message || "We couldn't confirm your payment.");
    }
  };

  // Releases the held items so the shopper can try again
  const giveUp = async () => {
    try {
      const { data } = await api.post("/payments/cancel", { orderId });

      if (data.paid) {
        await cart.refresh();
        navigate(`/order-confirmation/${orderId}`, { replace: true });
        return;
      }

      setMessage("Your payment was not completed, and you have not been charged.");
    } catch (error) {
      setMessage(
        error.response?.data?.message ||
          "We couldn't confirm your payment status. If money was taken, it will show on your order shortly."
      );
    }

    setState("failed");
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (!localStorage.getItem("token")) {
      navigate("/login", { replace: true });
      return;
    }

    const cancelled =
      result === "failure" || searchParams.get("status") === "User canceled";

    if (cancelled) giveUp();
    else verify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="payment-return">
      <div className="payment-return-card">
        {state === "checking" && (
          <>
            <div className="payment-spinner" />
            <h1>Confirming your payment…</h1>
            <p>Please don't close this page.</p>
          </>
        )}

        {state === "pending" && (
          <>
            <h1>Payment is still processing</h1>
            <p>Your payment has not been confirmed yet. This can take a minute.</p>
            <div className="payment-return-actions">
              <button className="payment-primary" onClick={verify}>
                Check again
              </button>
              <button className="payment-secondary" onClick={() => navigate("/my-orders")}>
                My Orders
              </button>
            </div>
          </>
        )}

        {state === "late" && (
          <>
            <h1>We received your payment</h1>
            <p>{message}</p>
            <div className="payment-return-actions">
              <button className="payment-primary" onClick={() => navigate("/my-orders")}>
                My Orders
              </button>
            </div>
          </>
        )}

        {state === "failed" && (
          <>
            <h1>Payment not completed</h1>
            <p>{message}</p>
            <div className="payment-return-actions">
              <button className="payment-primary" onClick={() => navigate("/checkout")}>
                Back to Checkout
              </button>
              <button className="payment-secondary" onClick={() => navigate("/cart")}>
                View Cart
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default PaymentReturn;
