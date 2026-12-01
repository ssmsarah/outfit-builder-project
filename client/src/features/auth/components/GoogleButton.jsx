import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useCart } from "../../../context/CartContext";
import { useWishlist } from "../../../context/WishlistContext";
import { useSavedOutfits } from "../../../context/SavedOutfitsContext";
import { API_BASE_URL } from "../../../api/axios";
import { saveSession } from "../../../utils/session";
import { GOOGLE_CLIENT_ID } from "../../../config/google";

const SCRIPT_SRC = "https://accounts.google.com/gsi/client";

let scriptPromise;

// Loads Google's sign-in script once, however many times the button mounts.
const loadGoogleScript = () => {
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        scriptPromise = undefined;
        reject(new Error("Could not load Google sign-in"));
      };
      document.head.appendChild(script);
    });
  }

  return scriptPromise;
};

const GoogleButton = ({ onError }) => {
  const navigate = useNavigate();
  const cart = useCart();
  const wishlist = useWishlist();
  const savedOutfits = useSavedOutfits();
  const containerRef = useRef(null);
  const handlerRef = useRef(null);

  // Google keeps the callback it was given, so point it at the latest one.
  handlerRef.current = async ({ credential }) => {
    onError("");

    try {
      const response = await fetch(`${API_BASE_URL}/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Google sign-in failed");
      }

      saveSession(data);

      cart?.refresh();
      wishlist?.refresh();
      savedOutfits?.refresh();

      navigate("/home");
    } catch (err) {
      onError(err.message || "Something went wrong");
    }
  };

  useEffect(() => {
    let cancelled = false;

    loadGoogleScript()
      .then(() => {
        const container = containerRef.current;
        if (cancelled || !container) return;

        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (result) => handlerRef.current(result),
        });

        window.google.accounts.id.renderButton(container, {
          theme: "outline",
          size: "large",
          text: "continue_with",
          // Google caps the button width at 400px
          width: Math.min(container.offsetWidth, 400),
        });
      })
      .catch((err) => {
        if (!cancelled) onError(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, [onError]);

  return <div ref={containerRef} className="google-signin" />;
};

export default GoogleButton;
