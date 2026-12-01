import { Link } from "react-router-dom";
import "./InfoPage.css";

const InfoPage = ({ title, children }) => (
  <div className="info-page">
    <h1>{title}</h1>
    <div className="info-page-text">{children}</div>
    <Link to="/" className="info-page-button">
      Back to Home
    </Link>
  </div>
);

export default InfoPage;
