import React from "react";

import Navbar from "../Components/Navbar";
import PurchaseOrderList from "../Components/purchaseOrders/PurchaseOrderList";
import { GetMyDetailsQuery } from "../api/user";

const PurchaseOrdersPage = () => {
  const { data: user } = GetMyDetailsQuery();
  return (
    <div className="page-container flex flex-col">
      <Navbar user={user} />
      <PurchaseOrderList />
    </div>
  );
};

export default PurchaseOrdersPage;
