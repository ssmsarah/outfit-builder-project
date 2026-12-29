import { Link } from "react-router-dom";
import "./InfoPage.css";

/* A help or policy page: a banner, then the content in cards */
const DocPage = ({ title, intro, icon: Icon, numbered = false, children }) => (
  <div className="doc-page">
    <header className="doc-hero">
      {Icon && (
        <span className="doc-hero-icon">
          <Icon size={28} />
        </span>
      )}
      <h1>{title}</h1>
      {intro && <p>{intro}</p>}
    </header>

    <main className={`doc-content ${numbered ? "numbered" : ""}`}>
      {children}

      <Link to="/" className="info-page-button doc-home">
        Back to Home
      </Link>
    </main>
  </div>
);

export const Section = ({ title, icon: Icon, children }) => (
  <section className="doc-section">
    <h2>
      {Icon && (
        <span className="doc-section-icon">
          <Icon size={18} />
        </span>
      )}
      {title}
    </h2>
    {children}
  </section>
);

export default DocPage;
