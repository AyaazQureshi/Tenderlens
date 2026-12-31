import React from "react";
import Navbar from "../Components/Navbar";
import TenderComparison from "../Components/tools/comparison/TenderComparison";
import { GetMyDetailsQuery } from "../api/user";

const TenderComparisonPage = () => {
  const { data: user } = GetMyDetailsQuery();
  return (
    <div className="page-container flex flex-col">
      <Navbar user={user} />
      <TenderComparison />
    </div>
  );
};

export default TenderComparisonPage;
