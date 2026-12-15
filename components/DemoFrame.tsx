import { useEffect, useState, type ReactNode } from "react";
import { AppPathsContext } from "../lib/appPaths";
import { CameraLoader } from "./CameraLoader";

const PATHS = { admin: "/demo/admin", client: "/demo/gallery", login: "/demo/login" };
const LOADING_MS = 1600;
let opened = false;

/**
 * DEMO ONLY: keeps navigation inside the demo and reads the sample data in the browser.
 * The first screen holds the camera for a moment, because sample data loads too fast to show it.
 */
export function DemoFrame({ children }: { children: () => ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        opened = true;
        setReady(true);
      },
      opened ? 0 : LOADING_MS,
    );
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <AppPathsContext.Provider value={PATHS}>
      {ready ? children() : opened ? <div className="gallery-theme min-h-screen" /> : <CameraLoader label="Loading your photos" />}
    </AppPathsContext.Provider>
  );
}
