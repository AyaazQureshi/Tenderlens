import React from "react";
import Navbar from "../Components/Navbar";
import Loading from "../Components/utils/Loading";
import AnalyticsDashboard from "../Components/analytics/AnalyticsDashboard";
import { GetMyDetailsQuery } from "../api/user";

const AnalyticsPage = () => {
  const { data: user, isLoading } = GetMyDetailsQuery();

  if (isLoading) return <Loading />;

  return (
    <div className="page-container flex flex-col h-screen">
      <Navbar user={user} />
      <AnalyticsDashboard user={user} />
    </div>
  );
};

export default AnalyticsPage;
