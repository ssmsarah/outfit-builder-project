import { Navigate, Outlet } from "react-router-dom";

// Keeps visitors who are not signed in as a seller out of seller pages. The
// server checks every request as well; this only avoids showing an empty page.
const RequireSeller = () => {
  const user = JSON.parse(localStorage.getItem("user") || "null");

  if (!localStorage.getItem("token") || user?.role !== "seller") {
    return <Navigate to="/seller" replace />;
  }

  return <Outlet />;
};

export default RequireSeller;
