import AccountPage from "../../admin/settings";
import { DemoFrame } from "../../../components/DemoFrame";
import { installDemoMocks } from "../../../lib/demoMock";
import { demoState } from "../../../lib/demoStore";

installDemoMocks();

export default function DemoAccount() {
  return <DemoFrame>{() => <AccountPage account={demoState().users.find((user) => user.id === "studio")!} />}</DemoFrame>;
}
