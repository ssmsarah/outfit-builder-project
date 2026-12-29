import { useEffect, useState } from "react";
import api from "../api/axios";

// Used until the server's rule arrives. The server always decides the real charge.
const DEFAULT_RULE = { fee: 100, freeFrom: 3000 };

let cached = null;

export const shippingCharge = (rule, itemsTotal) =>
  itemsTotal <= 0 || itemsTotal >= rule.freeFrom ? 0 : rule.fee;

export const useShippingRule = () => {
  const [rule, setRule] = useState(cached || DEFAULT_RULE);

  useEffect(() => {
    if (cached) return;

    api
      .get("/orders/shipping-rule")
      .then(({ data }) => {
        cached = data;
        setRule(data);
      })
      .catch(() => {});
  }, []);

  return rule;
};
