import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Mail,
  Phone,
  Package,
  CreditCard,
  Store,
  Search,
  ChevronDown,
  MessageCircle,
  HelpCircle,
  Truck,
  RotateCcw,
  ShieldCheck,
  FileText,
  MapPin,
  Wallet,
  Clock,
  Undo2,
  BadgeCheck,
  PackageCheck,
} from "lucide-react";
import DocPage, { Section } from "./DocPage";
import {
  SITE_NAME,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
  RETURN_DAYS,
  SHIPPING_FEE,
  FREE_SHIPPING_FROM,
} from "../../../config/site";

/* ------------------------------------------------------------------ */

export const ContactPage = () => (
  <DocPage
    title="Contact Us"
    icon={MessageCircle}
    intro={`We're happy to help with your ${SITE_NAME} orders, products and account.`}
  >
    {(SUPPORT_EMAIL || SUPPORT_PHONE) && (
      <Section title="Get in touch" icon={MessageCircle}>
        {SUPPORT_EMAIL && (
          <p className="doc-contact-row">
            <Mail size={16} />
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </p>
        )}
        {SUPPORT_PHONE && (
          <p className="doc-contact-row">
            <Phone size={16} />
            <a href={`tel:${SUPPORT_PHONE}`}>{SUPPORT_PHONE}</a>
          </p>
        )}
      </Section>
    )}

    <div className="doc-cards">
      <Section title="Your order" icon={Package}>
        <p>
          Open <Link to="/my-orders">My Orders</Link> to see the status of each item. Every item is
          sent by the store that sells it, so its status can differ from the other items in the
          same order.
        </p>
        <p>When you contact us, include your order number (the code starting with #).</p>
      </Section>

      <Section title="A payment problem" icon={CreditCard}>
        <p>
          If money was taken through eSewa or Khalti but your order does not show as paid, contact
          us with your order number and the payment reference from eSewa or Khalti. We can match it
          and fix your order.
        </p>
      </Section>

      <Section title="Sell on Shoppea" icon={Store}>
        <p>
          Visit <Link to="/seller/register">Become a Seller</Link> to apply. New stores are checked
          and approved before they can list products.
        </p>
      </Section>
    </div>
  </DocPage>
);

/* ------------------------------------------------------------------ */

const FAQS = [
  [
    "How does the Outfit Builder work?",
    "Pick a top, a bottom or a full dress and we suggest matching pieces, then shoes and accessories. Each suggestion shows a match percentage, and you can add the whole look to your cart in one go.",
  ],
  [
    "How can I pay?",
    "You can pay with Cash on Delivery, eSewa or Khalti. Online payment options appear at checkout when they are available.",
  ],
  [
    "How much is shipping?",
    `Delivery is Rs. ${SHIPPING_FEE} per order, and free when your items add up to Rs. ${FREE_SHIPPING_FROM.toLocaleString()} or more. Checkout shows the exact charge before you pay.`,
  ],
  [
    "Can I order from more than one store at once?",
    "Yes. Put items from different stores in your cart and check out once. Each store packs and sends its own items, so they may arrive separately.",
  ],
  [
    "How do I track my order?",
    "Go to My Orders. Each item shows its own status: pending, processing, shipped, delivered or cancelled.",
  ],
  [
    "Can I cancel an order?",
    "If an item has not shipped yet, contact us with your order number as soon as possible. Once an item has shipped it can no longer be cancelled, but you can ask for a return after delivery.",
  ],
  [
    "I paid online but my order says unpaid. What now?",
    "Wait a minute and refresh My Orders, as confirmation can take a short while. If it still shows unpaid, contact us with your order number and your eSewa or Khalti payment reference.",
  ],
  [
    "I forgot my password.",
    "Online password reset is not available yet. If you signed up with a Gmail address, you can use Continue with Google on the login page with that same address.",
  ],
  [
    "How do I become a seller?",
    "Use Become a Seller in the footer to apply. We review each store before it can list products.",
  ],
];

export const FaqPage = () => {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const shown = FAQS.filter(
    ([question, answer]) =>
      !q || question.toLowerCase().includes(q) || answer.toLowerCase().includes(q)
  );

  return (
    <DocPage
      title="Frequently Asked Questions"
      icon={HelpCircle}
      intro="Quick answers to the things shoppers ask most."
    >
      <div className="doc-faq-search">
        <Search size={18} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the questions..."
          aria-label="Search the questions"
        />
      </div>

      <div className="doc-faq">
        {shown.map(([question, answer]) => (
          <details key={question}>
            <summary>
              {question}
              <ChevronDown size={20} />
            </summary>
            <p>{answer}</p>
          </details>
        ))}

        {!shown.length && (
          <div className="doc-empty">
            No questions match "{query}". Try another word, or{" "}
            <Link to="/contact">contact us</Link>.
          </div>
        )}
      </div>
    </DocPage>
  );
};

/* ------------------------------------------------------------------ */

export const ShippingPage = () => (
  <DocPage title="Shipping & Delivery" icon={Truck} intro="How your order gets from our stores to your door.">
    <Section title="Who sends your order" icon={Store}>
      <p>
        {SITE_NAME} is a marketplace, so each store packs and sends its own products. If your order
        has items from several stores, they can arrive on different days.
      </p>
    </Section>

    <Section title="Delivery charge" icon={Wallet}>
      <p>
        Delivery costs a flat Rs. {SHIPPING_FEE} per order. It is free when the items in your order
        add up to Rs. {FREE_SHIPPING_FROM.toLocaleString()} or more, after any discounts. This is
        a single charge for the whole order, even if it has items from several stores.
      </p>
      <p>The charge is shown in your cart and in your order summary at checkout before you pay.</p>
    </Section>

    <Section title="Delivery time" icon={Clock}>
      <p>
        Delivery time depends on the store and on your location. You can follow each item in{" "}
        <Link to="/my-orders">My Orders</Link>: it moves from pending to processing, shipped and
        then delivered.
      </p>
    </Section>

    <Section title="Delivery address" icon={MapPin}>
      <p>
        Please enter your full name, a phone number we can reach, and a complete address with a
        landmark if you can. A wrong or incomplete address can delay or cancel a delivery.
      </p>
    </Section>

    <Section title="Paying on delivery" icon={PackageCheck}>
      <p>
        If you chose Cash on Delivery, pay the delivery person when your order arrives. Please keep
        your phone on so they can reach you.
      </p>
    </Section>
  </DocPage>
);

/* ------------------------------------------------------------------ */

export const ReturnsPage = () => (
  <DocPage title="Returns & Refunds" icon={RotateCcw} intro="If something is not right with your order, we want to fix it.">
    <Section title="When you can return an item" icon={Undo2}>
      <ul>
        <li>The item arrived damaged or faulty.</li>
        <li>You received a different item from the one you ordered.</li>
        <li>The size or product is clearly different from its description.</li>
      </ul>
      <p>
        Please contact us within {RETURN_DAYS} days of delivery, with your order number and a photo
        of the problem where possible.
      </p>
    </Section>

    <Section title="Condition of the item" icon={BadgeCheck}>
      <p>
        Items should be unworn, unwashed, and in their original packaging with any tags still
        attached.
      </p>
    </Section>

    <Section title="Refunds" icon={Wallet}>
      <p>
        Once a return is approved, the refund goes back through the way you paid. Orders paid
        through eSewa or Khalti are refunded to the same account. For Cash on Delivery orders we
        will arrange the refund with you directly.
      </p>
    </Section>

    <Section title="Cancelled and unpaid orders" icon={CreditCard}>
      <p>
        If you started an online payment and did not complete it, you have not been charged and the
        items go back on sale automatically.
      </p>
    </Section>

    <Section title="Contact us" icon={MessageCircle}>
      <p>
        To start a return, go to the <Link to="/contact">Contact Us</Link> page.
      </p>
    </Section>
  </DocPage>
);

/* ------------------------------------------------------------------ */

export const PrivacyPage = () => (
  <DocPage
    title="Privacy Policy"
    icon={ShieldCheck}
    numbered
    intro={`How ${SITE_NAME} collects and uses your information.`}
  >
    <Section title="What we collect">
      <ul>
        <li>Your name, email address and phone number when you create an account.</li>
        <li>Your delivery name, phone number and address when you place an order.</li>
        <li>
          Your activity in the shop: your cart, wishlist, orders, reviews and saved outfits, and the
          products you view and buy.
        </li>
        <li>
          If you sign in with Google, your name and email address from your Google account. We never
          see your Google password.
        </li>
      </ul>
    </Section>

    <Section title="How we use it">
      <ul>
        <li>To run your account and deliver your orders.</li>
        <li>To show you your orders and to share delivery details with the store that sells the item.</li>
        <li>To suggest products and outfits that suit what you like.</li>
        <li>To keep the shop safe and prevent fraud.</li>
      </ul>
    </Section>

    <Section title="Who sees your information">
      <p>
        The store that sells an item receives your name, phone number and delivery address so it can
        send your order. We do not sell your personal information.
      </p>
    </Section>

    <Section title="Payments">
      <p>
        Online payments are handled by eSewa and Khalti. We never see or store your wallet PIN or
        card details. We only keep the payment reference they send us, to confirm your order is paid.
      </p>
    </Section>

    <Section title="Passwords and security">
      <p>
        Passwords are stored in a scrambled form that we cannot read. You stay signed in on your
        device using a secure token, and you can sign out at any time with Logout.
      </p>
    </Section>

    <Section title="Your choices">
      <p>
        You can ask us to correct or delete your account information. Contact us from the{" "}
        <Link to="/contact">Contact Us</Link> page and we will help.
      </p>
    </Section>

    <Section title="Changes to this policy">
      <p>If we change how we use your information, we will update this page.</p>
    </Section>
  </DocPage>
);

/* ------------------------------------------------------------------ */

export const TermsPage = () => (
  <DocPage
    title="Terms & Conditions"
    icon={FileText}
    numbered
    intro={`By using ${SITE_NAME} you agree to these terms.`}
  >
    <Section title="Our marketplace">
      <p>
        {SITE_NAME} lets independent stores sell their products to shoppers. Each store is
        responsible for its products, their descriptions and for sending your orders.
      </p>
    </Section>

    <Section title="Your account">
      <ul>
        <li>Give correct information when you sign up and when you order.</li>
        <li>Keep your password private. You are responsible for activity on your account.</li>
        <li>We may suspend an account that breaks these terms or is used to cheat or harm others.</li>
      </ul>
    </Section>

    <Section title="Orders and prices">
      <p>
        Prices are shown in Nepali rupees (Rs.). An order is placed when you complete checkout. We
        may cancel an order if an item is out of stock, a price was shown wrongly, or we cannot
        verify the payment.
      </p>
    </Section>

    <Section title="Payments">
      <p>
        You can pay with Cash on Delivery, eSewa or Khalti. Online orders must be paid within about
        an hour, otherwise they are cancelled and the items go back on sale.
      </p>
    </Section>

    <Section title="Returns and refunds">
      <p>
        Returns and refunds are covered by our <Link to="/returns">Returns & Refunds</Link> page.
      </p>
    </Section>

    <Section title="Reviews and content">
      <p>
        Reviews and other content you post must be honest and respectful. We may remove content that
        is false, abusive or unlawful.
      </p>
    </Section>

    <Section title="Sellers">
      <p>
        Sellers must list only products they are allowed to sell, describe them accurately, and send
        orders promptly. We may remove products or stores that break these rules.
      </p>
    </Section>

    <Section title="Changes">
      <p>We may update these terms from time to time. Using the shop after a change means you accept it.</p>
    </Section>
  </DocPage>
);
