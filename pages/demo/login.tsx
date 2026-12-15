import LoginPage from "../login";
import { installDemoMocks } from "../../lib/demoMock";

installDemoMocks();

/** DEMO ONLY: studio sign-in. Any email and password opens the sample studio. */
export default function DemoLogin() {
  return <LoginPage afterSignIn="/demo/admin" />;
}
