import React from "react";
import Navbar from "../Components/Navbar";
import BidCostCalculator from "../Components/tools/bidcost/BidCostCalculator";
import { GetMyDetailsQuery } from "../api/user";

const BidCostCalculatorPage = () => {
  const { data: user } = GetMyDetailsQuery();
  return (
    <div className="page-container flex flex-col">
      <Navbar user={user} />
      <BidCostCalculator />
    </div>
  );
};

export default BidCostCalculatorPage;
