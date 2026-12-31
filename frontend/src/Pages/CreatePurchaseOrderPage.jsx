import React from "react";

import Navbar from "../Components/Navbar";
import PurchaseOrderForm from "../Components/purchaseOrders/PurchaseOrderForm";
import { GetMyDetailsQuery } from "../api/user";

const CreatePurchaseOrderPage = () => {
  const { data: user } = GetMyDetailsQuery();
  return (
    <div className="page-container flex flex-col">
      <Navbar user={user} />
      <PurchaseOrderForm mode="create" />
    </div>
  );
};

export default CreatePurchaseOrderPage;
