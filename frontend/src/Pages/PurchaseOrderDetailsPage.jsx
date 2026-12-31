import React from "react";
import { useParams } from "react-router-dom";
import Navbar from "../Components/Navbar";
import PurchaseOrderDetail from "../Components/purchaseOrders/PurchaseOrderDetail";
import { GetMyDetailsQuery } from "../api/user";

const PurchaseOrderDetailsPage = () => {
  const { data: user } = GetMyDetailsQuery();
  const { id } = useParams();
  return (
    <div className="page-container flex flex-col">
      <Navbar user={user} />
      <PurchaseOrderDetail poId={id} />
    </div>
  );
};

export default PurchaseOrderDetailsPage;
