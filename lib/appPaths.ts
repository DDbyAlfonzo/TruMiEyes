import { createContext, useContext } from "react";

export type AppPaths = { admin: string; client: string; login: string };

/** Where each area lives. The demo overrides these so its navigation stays inside the demo. */
export const AppPathsContext = createContext<AppPaths>({ admin: "/admin", client: "/client", login: "/login" });
export const useAppPaths = () => useContext(AppPathsContext);
