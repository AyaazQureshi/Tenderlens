import React from "react";
import Navbar from "../Components/Navbar";
import DocumentChecklist from "../Components/tools/checklist/DocumentChecklist";
import { GetMyDetailsQuery } from "../api/user";

const DocumentChecklistPage = () => {
  const { data: user } = GetMyDetailsQuery();
  return (
    <div className="page-container flex flex-col">
      <div className="print:hidden"><Navbar user={user} /></div>
      <DocumentChecklist />
    </div>
  );
};

export default DocumentChecklistPage;
