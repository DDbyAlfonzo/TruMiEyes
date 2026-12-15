import NewGalleryPage from "../../../admin/projects/new";
import { DemoFrame } from "../../../../components/DemoFrame";
import { installDemoMocks } from "../../../../lib/demoMock";
import { demoState } from "../../../../lib/demoStore";

installDemoMocks();

export default function DemoNewGallery() {
  return <DemoFrame>{() => <NewGalleryPage clients={demoState().users.filter((user) => user.role === "CLIENT" && user.active)} />}</DemoFrame>;
}
