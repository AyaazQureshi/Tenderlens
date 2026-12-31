import React from "react";
import Navbar from "../Components/Navbar";
import DeadlinePlanner from "../Components/tools/deadline/DeadlinePlanner";
import { GetMyDetailsQuery } from "../api/user";

const DeadlinePlannerPage = () => {
  const { data: user } = GetMyDetailsQuery();
  return (
    <div className="page-container flex flex-col">
      <Navbar user={user} />
      <DeadlinePlanner userId={user?.id} />
    </div>
  );
};

export default DeadlinePlannerPage;
