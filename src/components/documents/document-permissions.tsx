"use client";

import { createContext, useContext, type ReactNode } from "react";

const DocumentManagementContext = createContext(false);

export function DocumentPermissionsProvider({ canManage, children }: { canManage: boolean; children: ReactNode }) {
  return <DocumentManagementContext.Provider value={canManage}>{children}</DocumentManagementContext.Provider>;
}

export function useDocumentManagement() {
  return useContext(DocumentManagementContext);
}
