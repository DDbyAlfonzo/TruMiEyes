import StudioHome from "../../admin";
import { DemoFrame } from "../../../components/DemoFrame";
import { installDemoMocks } from "../../../lib/demoMock";
import { clientOf, demoState } from "../../../lib/demoStore";

installDemoMocks();

export default function DemoStudio() {
  return (
    <DemoFrame>
      {() => (
        <StudioHome
          galleries={demoState().projects.map((project) => ({
            id: project.id,
            title: project.title,
            clientName: clientOf(project)?.name || clientOf(project)?.email || "Client",
            status: project.status,
            createdAt: project.createdAt,
            photoCount: project.photos.length,
            coverUrl: project.photos[0]?.src ?? null,
            newRequests: project.uploads.filter((upload) => upload.status === "NEW").length,
            selectionWaiting: project.selection?.approvalStatus === "SUBMITTED" && project.status !== "IN_REVIEW",
          }))}
        />
      )}
    </DemoFrame>
  );
}
