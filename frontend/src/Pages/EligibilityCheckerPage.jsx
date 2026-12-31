import React from "react";
import Navbar from "../Components/Navbar";
import EligibilityChecker from "../Components/tools/eligibility/EligibilityChecker";
import { GetMyDetailsQuery } from "../api/user";

const EligibilityCheckerPage = () => {
  const { data: user } = GetMyDetailsQuery();
  return (
    <div className="page-container flex flex-col">
      <Navbar user={user} />
      <EligibilityChecker />
    </div>
  );
};

export default EligibilityCheckerPage;
