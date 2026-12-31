import React from "react";
import { useParams } from "react-router-dom";
import Navbar from "../Components/Navbar";
import PurchaseOrderForm from "../Components/purchaseOrders/PurchaseOrderForm";
import { GetMyDetailsQuery } from "../api/user";

const EditPurchaseOrderPage = () => {
  const { data: user } = GetMyDetailsQuery();
  const { id } = useParams();
  return (
    <div className="page-container flex flex-col">
      <Navbar user={user} />
      <PurchaseOrderForm mode="edit" poId={id} />
    </div>
  );
};

export default EditPurchaseOrderPage;
