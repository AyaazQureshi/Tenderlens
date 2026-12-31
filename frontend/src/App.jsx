import "./App.css";
import { Routes, Route } from "react-router-dom";
//import { Toaster, toast, useToasterStore } from "react-hot-toast";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { useEffect } from "react";
import RegisterPage from "./Pages/RegisterPage";
import LoginPage from "./Pages/LoginPage";
import MyProfilePage from "./Pages/MyProfilePage";
import UserProfilePage from "./Pages/UserProfilePage";
import TenderDetailsPage from "./Pages/TenderDetailsPage";
import HomePage from "./Pages/HomePage";
import LandingPage from "./Pages/LandingPage";
import CreateTenderPage from "./Pages/CreateTenderPage";
import UpdateTenderPage from "./Pages/UpdateTenderPage";
import AdminDashboardPage from "./Pages/AdminDashboardPage";
import AnalyticsPage from "./Pages/AnalyticsPage";
import ExploreToolsPage from "./Pages/ExploreToolsPage";
import TenderComparisonPage from "./Pages/TenderComparisonPage";
import DeadlinePlannerPage from "./Pages/DeadlinePlannerPage";
import DocumentChecklistPage from "./Pages/DocumentChecklistPage";
import BidCostCalculatorPage from "./Pages/BidCostCalculatorPage";
import EligibilityCheckerPage from "./Pages/EligibilityCheckerPage";
import PurchaseOrdersPage from "./Pages/PurchaseOrdersPage";
import CreatePurchaseOrderPage from "./Pages/CreatePurchaseOrderPage";
import PurchaseOrderDetailsPage from "./Pages/PurchaseOrderDetailsPage";
import EditPurchaseOrderPage from "./Pages/EditPurchaseOrderPage";

function App() {
  const showToast = (message, type = "error") => {
    toast[type](message, {
      position: "top-center",
      autoClose: 5000,
      hideProgressBar: true,
      closeOnClick: true,
      pauseOnHover: true,
      draggable: true,
      progress: undefined,
      theme: "light",
    });
  };
  function isJWTValid() {
    const token = localStorage.getItem("token");
    if (token) {
      return true;
    }
    return false;
  }
  useEffect(() => {
    if (!isJWTValid()) {
      let val = localStorage.getItem("token");
      if (val !== null) {
        showToast("Session Expired! Please Login", "error");
      }
      if (val === null) {
        showToast("Please Login!", "success");
      }
    }
  }, []);

  return (
    <div className="App">
      <Routes>
        <Route path="/">
          <Route path="/" element={<LandingPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/home" element={<HomePage />} />
          <Route path="/createtender" element={<CreateTenderPage />} />
          <Route
            path="/updatetender/:tenderId"
            element={<UpdateTenderPage />}
          />
          <Route path="/tender/:tenderId" element={<TenderDetailsPage />} />
          <Route path="/myprofile" element={<MyProfilePage />} />
          <Route path="/profile/:userId" element={<UserProfilePage />} />
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/explore-tools" element={<ExploreToolsPage />} />
          <Route path="/explore-tools/tender-comparison" element={<TenderComparisonPage />} />
          <Route path="/explore-tools/deadline-planner" element={<DeadlinePlannerPage />} />
          <Route path="/explore-tools/document-checklist" element={<DocumentChecklistPage />} />
          <Route path="/explore-tools/bid-cost-calculator" element={<BidCostCalculatorPage />} />
          <Route path="/explore-tools/eligibility-checker" element={<EligibilityCheckerPage />} />
          <Route path="/purchase-orders" element={<PurchaseOrdersPage />} />
          <Route path="/purchase-orders/new" element={<CreatePurchaseOrderPage />} />
          <Route path="/purchase-orders/:id" element={<PurchaseOrderDetailsPage />} />
          <Route path="/purchase-orders/:id/edit" element={<EditPurchaseOrderPage />} />
        </Route>
      </Routes>
    </div>
  );
}

export default App;
